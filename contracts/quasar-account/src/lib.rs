//! # Quasar Account
//!
//! A Soroban custom account (`C...` address) whose root of trust is a
//! **post-quantum ML-DSA-65 Guardian key** (CAP-0087, Protocol 30), with two
//! bounded tiers beneath it:
//!
//! | Tier      | Signer                         | May authorize                                        |
//! |-----------|--------------------------------|------------------------------------------------------|
//! | Guardian  | ML-DSA-65 (FIPS 204)           | anything                                             |
//! | Operator  | Ed25519 key or WebAuthn passkey | token transfers within per-token limits, revoke agent |
//! | Agent     | Ed25519 session key            | payments to allow-listed recipients within its grant  |
//!
//! Recipients can be muxed (`M...` / `W...`, CAP-0084) addresses; policies
//! match on the base address so an agent can pay e.g. invoice `#42` of an
//! allow-listed provider.

#![no_std]

mod policy;
mod storage;
mod types;
mod webauthn;

#[cfg(test)]
mod test;

pub use types::*;

use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contractevent, contractimpl,
    crypto::Hash,
    Address, Bytes, BytesN, Env, Vec,
};

#[contractevent(topics = ["quasar", "guardian_rotated"])]
pub struct GuardianRotated {}

#[contractevent(topics = ["quasar", "operator_set"])]
pub struct OperatorSet {
    #[topic]
    pub public_key: BytesN<32>,
    pub enabled: bool,
}

#[contractevent(topics = ["quasar", "delegate_set"])]
pub struct DelegateSet {
    #[topic]
    pub delegate: Address,
    pub enabled: bool,
}

#[contractevent(topics = ["quasar", "passkey_set"])]
pub struct PasskeySet {
    pub key_id: Bytes,
    pub enabled: bool,
}

#[contractevent(topics = ["quasar", "limit_set"])]
pub struct OperatorLimitSet {
    #[topic]
    pub token: Address,
    pub limit: Option<SpendLimit>,
}

#[contractevent(topics = ["quasar", "agent_granted"])]
pub struct AgentGranted {
    #[topic]
    pub public_key: BytesN<32>,
    pub grant: AgentGrant,
}

#[contractevent(topics = ["quasar", "agent_revoked"])]
pub struct AgentRevoked {
    #[topic]
    pub public_key: BytesN<32>,
}

#[contractevent(topics = ["quasar", "channel_set"])]
pub struct ChannelSet {
    pub channel: Option<Address>,
}

#[contract]
pub struct QuasarAccount;

#[contractimpl]
impl QuasarAccount {
    /// Creates the account with its post-quantum Guardian key and an initial
    /// Operator key.
    pub fn __constructor(env: Env, guardian: BytesN<1952>, operator: BytesN<32>) {
        storage::set_guardian(&env, &guardian);
        storage::set_operator(&env, &operator, true);
    }

    // ----- Guardian-only administration --------------------------------

    /// Replaces the Guardian (post-quantum root) key.
    pub fn rotate_guardian(env: Env, guardian: BytesN<1952>) {
        env.current_contract_address().require_auth();
        storage::set_guardian(&env, &guardian);
        GuardianRotated {}.publish(&env);
    }

    pub fn set_operator(env: Env, public_key: BytesN<32>, enabled: bool) {
        env.current_contract_address().require_auth();
        storage::set_operator(&env, &public_key, enabled);
        OperatorSet { public_key, enabled }.publish(&env);
    }

    /// Registers (or removes) a Protocol 27 delegated signer (`G...` or `C...`
    /// address) at the Operator tier (`env.custom_account().delegate_auth`).
    pub fn set_delegate(env: Env, delegate: Address, enabled: bool) {
        env.current_contract_address().require_auth();
        storage::set_delegate(&env, &delegate, enabled);
        DelegateSet { delegate, enabled }.publish(&env);
    }

    /// Registers (or removes, with `None`) a passkey as an Operator-tier signer.
    pub fn set_passkey(env: Env, key_id: Bytes, public_key: Option<BytesN<65>>) {
        env.current_contract_address().require_auth();
        if key_id.is_empty() || key_id.len() > 128 {
            panic_with(&env, QuasarError::InvalidWebAuthn);
        }
        let enabled = public_key.is_some();
        storage::set_passkey(&env, &key_id, public_key);
        PasskeySet { key_id, enabled }.publish(&env);
    }

    /// Sets the Operator spend limit for a token. `None` means Operators can
    /// not move this token at all (Guardian only).
    pub fn set_operator_limit(env: Env, token: Address, limit: Option<SpendLimit>) {
        env.current_contract_address().require_auth();
        if let Some(l) = &limit {
            if !policy::limit_is_valid(l) {
                panic_with(&env, QuasarError::InvalidLimit);
            }
        }
        storage::set_operator_limit(&env, &token, &limit);
        OperatorLimitSet { token, limit }.publish(&env);
    }

    /// Delegates a bounded budget to an agent session key.
    pub fn grant_agent(env: Env, public_key: BytesN<32>, grant: AgentGrant) {
        env.current_contract_address().require_auth();
        if !policy::limit_is_valid(&grant.limit)
            || grant.expires_at <= env.ledger().timestamp()
            || grant.recipients.is_empty()
            || grant.recipients.len() > MAX_AGENT_RECIPIENTS
        {
            panic_with(&env, QuasarError::InvalidGrant);
        }
        storage::set_agent(
            &env,
            &public_key,
            &AgentSession { grant: grant.clone(), window: SpendWindow::default() },
        );
        AgentGranted { public_key, grant }.publish(&env);
    }

    /// Kills an agent session. Operators may call this too (kill switch).
    pub fn revoke_agent(env: Env, public_key: BytesN<32>) {
        env.current_contract_address().require_auth();
        storage::remove_agent(&env, &public_key);
        AgentRevoked { public_key }.publish(&env);
    }

    /// Registers the trusted payment-channel contract agents may fund.
    pub fn set_channel(env: Env, channel: Option<Address>) {
        env.current_contract_address().require_auth();
        storage::set_channel(&env, &channel);
        ChannelSet { channel }.publish(&env);
    }

    pub fn upgrade(env: Env, wasm_hash: BytesN<32>) {
        env.current_contract_address().require_auth();
        env.deployer()
            .update_current_contract(soroban_sdk::ContractExecutable::Wasm(wasm_hash));
    }

    // ----- Views -------------------------------------------------------

    pub fn guardian(env: Env) -> BytesN<1952> {
        storage::guardian(&env)
    }

    pub fn is_operator(env: Env, public_key: BytesN<32>) -> bool {
        storage::is_operator(&env, &public_key)
    }

    pub fn is_delegate(env: Env, delegate: Address) -> bool {
        storage::is_delegate(&env, &delegate)
    }

    pub fn passkey(env: Env, key_id: Bytes) -> Option<BytesN<65>> {
        storage::passkey(&env, &key_id)
    }

    pub fn operator_limit(env: Env, token: Address) -> Option<SpendLimit> {
        storage::operator_limit(&env, &token)
    }

    pub fn operator_window(env: Env, token: Address) -> SpendWindow {
        storage::operator_window(&env, &token)
    }

    pub fn agent(env: Env, public_key: BytesN<32>) -> Option<AgentSession> {
        storage::agent(&env, &public_key)
    }

    pub fn channel(env: Env) -> Option<Address> {
        storage::channel(&env)
    }
}

#[contractimpl]
impl CustomAccountInterface for QuasarAccount {
    type Signature = Vec<Signer>;
    type Error = QuasarError;

    fn __check_auth(
        env: Env,
        signature_payload: Hash<32>,
        signatures: Vec<Signer>,
        auth_contexts: Vec<Context>,
    ) -> Result<(), QuasarError> {
        let roles = policy::authenticate(&env, &signature_payload, &signatures)?;
        policy::authorize(&env, &roles, &auth_contexts)
    }
}

fn panic_with(env: &Env, err: QuasarError) -> ! {
    soroban_sdk::panic_with_error!(env, err)
}
