//! # Quasar Channel
//!
//! A unidirectional payment channel for high-frequency machine payments.
//!
//! 1. The funder (e.g. a Quasar account acting through an agent session key)
//!    calls [`QuasarChannel::open`], escrowing `deposit` tokens and naming the
//!    Ed25519 `commitment_key` that will sign payments.
//! 2. For every API call the payer sends the payee an off-chain *cumulative*
//!    commitment: `sign(commitment_key, message(channel, id, amount))`. No
//!    transaction per call.
//! 3. The payee settles whenever it wants with the highest commitment
//!    ([`QuasarChannel::claim`]), and finally [`QuasarChannel::close`]s,
//!    refunding the remainder to the funder.
//! 4. If the payee disappears, the funder [`QuasarChannel::reclaim`]s the
//!    unclaimed balance after expiry.
//!
//! Commitment message (all fields big-endian, network-bound):
//! `"quasar-channel-v2" || network_id:[u8;32] || XDR(ScVal::Address(channel_contract)) || id:u64 || amount:i128`

#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error,
    token::TokenClient, xdr::ToXdr, Address, Bytes, BytesN, Env,
};

#[cfg(test)]
mod test;
#[cfg(test)]
mod test_security;

pub const COMMITMENT_DOMAIN: &[u8] = b"quasar-channel-v2";
const TTL_EXTEND_TO: u32 = 518_400;
const TTL_THRESHOLD: u32 = TTL_EXTEND_TO - 17_280;
const MAX_TTL_SECS: u64 = 30 * 24 * 3600;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum ChannelError {
    NotFound = 1,
    Closed = 2,
    InvalidAmount = 3,
    InvalidTtl = 4,
    NotExpired = 5,
    Expired = 6,
    StaleCommitment = 7,
    ExceedsDeposit = 8,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Channel {
    pub funder: Address,
    pub payee: Address,
    pub token: Address,
    pub commitment_key: BytesN<32>,
    pub deposit: i128,
    /// Total already paid out to the payee.
    pub claimed: i128,
    pub expires_at: u64,
    pub closed: bool,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    NextId,
    Channel(u64),
}

#[contractevent(topics = ["channel", "opened"])]
pub struct Opened {
    #[topic]
    pub id: u64,
    #[topic]
    pub funder: Address,
    #[topic]
    pub payee: Address,
    pub token: Address,
    pub deposit: i128,
    pub expires_at: u64,
}

#[contractevent(topics = ["channel", "claimed"])]
pub struct Claimed {
    #[topic]
    pub id: u64,
    pub cumulative: i128,
    pub paid: i128,
}

#[contractevent(topics = ["channel", "closed"])]
pub struct Closed {
    #[topic]
    pub id: u64,
    pub paid_total: i128,
    pub refunded: i128,
}

#[contract]
pub struct QuasarChannel;

fn safe_ttl_bounds(env: &Env) -> (u32, u32) {
    let max_ttl = env
        .ledger()
        .max_live_until_ledger()
        .saturating_sub(env.ledger().sequence())
        .saturating_sub(1);
    let extend_to = TTL_EXTEND_TO.min(max_ttl).max(1);
    let threshold = TTL_THRESHOLD.min(extend_to);
    (threshold, extend_to)
}

fn load(env: &Env, id: u64) -> Channel {
    let key = DataKey::Channel(id);
    let ch: Channel = env
        .storage()
        .persistent()
        .get(&key)
        .unwrap_or_else(|| panic_with_error!(env, ChannelError::NotFound));
    let (threshold, extend_to) = safe_ttl_bounds(env);
    env.storage().persistent().extend_ttl(&key, threshold, extend_to);
    ch
}

fn save(env: &Env, id: u64, ch: &Channel) {
    let key = DataKey::Channel(id);
    env.storage().persistent().set(&key, ch);
    let (threshold, extend_to) = safe_ttl_bounds(env);
    env.storage().persistent().extend_ttl(&key, threshold, extend_to);
}

/// Builds the exact network-bound byte string the commitment key signs.
pub fn commitment_message(env: &Env, channel: &Address, id: u64, amount: i128) -> Bytes {
    let mut msg = Bytes::from_slice(env, COMMITMENT_DOMAIN);
    msg.extend_from_array(&env.ledger().network_id().to_array());
    msg.append(&channel.clone().to_xdr(env));
    msg.extend_from_array(&id.to_be_bytes());
    msg.extend_from_array(&amount.to_be_bytes());
    msg
}

#[contractimpl]
impl QuasarChannel {
    /// Opens a channel and escrows `deposit`. Argument order is relied upon by
    /// the Quasar account's agent policy.
    pub fn open(
        env: Env,
        funder: Address,
        payee: Address,
        token: Address,
        commitment_key: BytesN<32>,
        deposit: i128,
        ttl_secs: u64,
    ) -> u64 {
        funder.require_auth();
        if deposit <= 0 {
            panic_with_error!(&env, ChannelError::InvalidAmount);
        }
        if ttl_secs == 0 || ttl_secs > MAX_TTL_SECS {
            panic_with_error!(&env, ChannelError::InvalidTtl);
        }
        let me = env.current_contract_address();
        TokenClient::new(&env, &token).transfer(&funder, &me, &deposit);

        let id: u64 = env.storage().instance().get(&DataKey::NextId).unwrap_or(0);
        let next_id = id
            .checked_add(1)
            .unwrap_or_else(|| panic_with_error!(&env, ChannelError::InvalidTtl));
        env.storage().instance().set(&DataKey::NextId, &next_id);
        let (threshold, extend_to) = safe_ttl_bounds(&env);
        env.storage().instance().extend_ttl(threshold, extend_to);

        let expires_at = env
            .ledger()
            .timestamp()
            .checked_add(ttl_secs)
            .unwrap_or_else(|| panic_with_error!(&env, ChannelError::InvalidTtl));
        let ch = Channel {
            funder: funder.clone(),
            payee: payee.clone(),
            token: token.clone(),
            commitment_key,
            deposit,
            claimed: 0,
            expires_at,
            closed: false,
        };
        save(&env, id, &ch);
        Opened { id, funder, payee, token, deposit, expires_at }.publish(&env);
        id
    }

    /// Settles up to `cumulative` using a commitment signature. Callable by
    /// anyone; funds always go to the payee. Only valid before expiry.
    pub fn claim(env: Env, id: u64, cumulative: i128, signature: BytesN<64>) -> i128 {
        let mut ch = load(&env, id);
        let paid = Self::settle(&env, id, &mut ch, cumulative, &signature);
        save(&env, id, &ch);
        paid
    }

    /// Payee settles the final commitment and refunds the remainder to the
    /// funder. Pass `cumulative = claimed` with any signature to close without
    /// a new payment only if nothing new is owed (signature is still checked).
    pub fn close(env: Env, id: u64, cumulative: i128, signature: BytesN<64>) -> i128 {
        let mut ch = load(&env, id);
        ch.payee.require_auth();
        Self::settle(&env, id, &mut ch, cumulative, &signature);
        let refund = Self::finish(&env, &mut ch);
        save(&env, id, &ch);
        Closed { id, paid_total: ch.claimed, refunded: refund }.publish(&env);
        refund
    }

    /// Funder recovers the unclaimed balance once the channel has expired.
    pub fn reclaim(env: Env, id: u64) -> i128 {
        let mut ch = load(&env, id);
        ch.funder.require_auth();
        if ch.closed {
            panic_with_error!(&env, ChannelError::Closed);
        }
        if env.ledger().timestamp() < ch.expires_at {
            panic_with_error!(&env, ChannelError::NotExpired);
        }
        let refund = Self::finish(&env, &mut ch);
        save(&env, id, &ch);
        Closed { id, paid_total: ch.claimed, refunded: refund }.publish(&env);
        refund
    }

    pub fn channel(env: Env, id: u64) -> Channel {
        load(&env, id)
    }

    pub fn message(env: Env, id: u64, cumulative: i128) -> Bytes {
        commitment_message(&env, &env.current_contract_address(), id, cumulative)
    }

    fn settle(env: &Env, id: u64, ch: &mut Channel, cumulative: i128, sig: &BytesN<64>) -> i128 {
        if ch.closed {
            panic_with_error!(env, ChannelError::Closed);
        }
        if env.ledger().timestamp() >= ch.expires_at {
            panic_with_error!(env, ChannelError::Expired);
        }
        if cumulative > ch.deposit {
            panic_with_error!(env, ChannelError::ExceedsDeposit);
        }
        if cumulative < ch.claimed {
            panic_with_error!(env, ChannelError::StaleCommitment);
        }
        let msg = commitment_message(env, &env.current_contract_address(), id, cumulative);
        env.crypto().ed25519_verify(&ch.commitment_key, &msg, sig);

        let paid = cumulative - ch.claimed;
        if paid > 0 {
            TokenClient::new(env, &ch.token).transfer(
                &env.current_contract_address(),
                &ch.payee,
                &paid,
            );
            ch.claimed = cumulative;
            Claimed { id, cumulative, paid }.publish(env);
        }
        paid
    }

    fn finish(env: &Env, ch: &mut Channel) -> i128 {
        let refund = ch.deposit - ch.claimed;
        ch.closed = true;
        if refund > 0 {
            TokenClient::new(env, &ch.token).transfer(
                &env.current_contract_address(),
                &ch.funder,
                &refund,
            );
        }
        refund
    }
}
