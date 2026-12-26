//! Authentication (who signed) and authorization (what they may do).

use soroban_sdk::{
    auth::Context, crypto::Hash, Address, Bytes, BytesN, Env, MuxedAddress, Symbol, TryFromVal,
    Vec,
};

use crate::{
    oracle, storage,
    types::{QuasarError, Signer, SpendLimit, SpendWindow, GUARDIAN_CONTEXT, MAX_SIGNATURES},
    webauthn,
};

/// The verified signer roles present in one authorization.
#[derive(Default)]
pub struct Roles {
    pub guardian: bool,
    pub operator: bool,
    pub agent: Option<BytesN<32>>,
}

/// What a single auth context asks this account to approve.
pub enum Action {
    /// A call into this account itself (administration).
    Admin(Symbol),
    /// `token.transfer(self, to, amount)`; `to` is the de-muxed base address.
    Transfer { token: Address, to: Address, amount: i128 },
    /// `channel.open(self, payee, token, commitment_key, deposit, ttl_secs)` on
    /// the registered channel contract.
    ChannelOpen {
        payee: Address,
        token: Address,
        commitment_key: BytesN<32>,
        deposit: i128,
        ttl_secs: u64,
    },
    /// Anything else (other contract calls, contract deployment, approvals...).
    External,
}

pub fn limit_is_valid(l: &SpendLimit) -> bool {
    l.max_per_tx > 0 && l.max_per_window >= l.max_per_tx && l.window_secs > 0
}

/// Charges `amount` against a fixed window, resetting it when expired.
pub fn charge(
    w: &mut SpendWindow,
    l: &SpendLimit,
    amount: i128,
    now: u64,
) -> Result<(), QuasarError> {
    if amount < 0 {
        return Err(QuasarError::InvalidAmount);
    }
    if amount > l.max_per_tx {
        return Err(QuasarError::LimitExceeded);
    }
    if now >= w.start.saturating_add(l.window_secs) {
        w.start = now;
        w.spent = 0;
    }
    let total = w.spent.checked_add(amount).ok_or(QuasarError::LimitExceeded)?;
    if total > l.max_per_window {
        return Err(QuasarError::LimitExceeded);
    }
    w.spent = total;
    Ok(())
}

/// Verifies every attached signature and any Protocol 27 delegated signers.
/// Any invalid signature fails the whole authorization.
pub fn authenticate(
    env: &Env,
    payload: &Hash<32>,
    signatures: &Vec<Signer>,
) -> Result<Roles, QuasarError> {
    let n = signatures.len();
    if n > MAX_SIGNATURES {
        return Err(QuasarError::TooManySignatures);
    }
    let mut roles = Roles::default();

    // Protocol 27 delegated auth (`SorobanCredentials::AddressWithDelegates`)
    // passes an empty top-level `Vec<Signer>` and attaches delegated addresses
    // at the credentials layer.
    if n == 0 {
        let delegates = env.custom_account().get_delegated_signers();
        if delegates.is_empty() {
            return Err(QuasarError::NoSignatures);
        }
        if delegates.len() > MAX_SIGNATURES {
            return Err(QuasarError::TooManySignatures);
        }
        for d in delegates.iter() {
            if !storage::is_delegate(env, &d) {
                return Err(QuasarError::UnknownDelegate);
            }
            env.custom_account().delegate_auth(&d);
            roles.operator = true;
        }
        return Ok(roles);
    }

    let message = Bytes::from_array(env, &payload.to_array());

    for s in signatures.iter() {
        match s {
            Signer::Guardian(sig) => {
                if roles.guardian {
                    return Err(QuasarError::DuplicateSigner);
                }
                let pk = storage::guardian(env);
                let ctx = Bytes::from_slice(env, GUARDIAN_CONTEXT);
                env.crypto().ml_dsa_65_verify(&pk, &message, &sig, &ctx);
                roles.guardian = true;
            }
            Signer::Operator(sig) => {
                if roles.operator {
                    return Err(QuasarError::DuplicateSigner);
                }
                if !storage::is_operator(env, &sig.public_key) {
                    return Err(QuasarError::UnknownOperator);
                }
                env.crypto().ed25519_verify(&sig.public_key, &message, &sig.signature);
                roles.operator = true;
            }
            Signer::Passkey(sig) => {
                if roles.operator {
                    return Err(QuasarError::DuplicateSigner);
                }
                let rec = storage::passkey(env, &sig.key_id).ok_or(QuasarError::UnknownPasskey)?;
                webauthn::verify(env, payload, &rec, &sig)?;
                roles.operator = true;
            }
            Signer::Agent(sig) => {
                // Agent keys are never combined with other signers:
                // a grant is a sandbox, not a co-signer.
                if n != 1 {
                    return Err(QuasarError::MixedAgentSignature);
                }
                if storage::agent(env, &sig.public_key).is_none() {
                    return Err(QuasarError::UnknownAgent);
                }
                env.crypto().ed25519_verify(&sig.public_key, &message, &sig.signature);
                roles.agent = Some(sig.public_key);
            }
        }
    }
    Ok(roles)
}

fn malformed<T, E>(_: E) -> Result<T, QuasarError> {
    Err(QuasarError::MalformedContext)
}

pub fn classify(env: &Env, ctx: &Context, channel: &Option<Address>) -> Result<Action, QuasarError> {
    let c = match ctx {
        Context::Contract(c) => c,
        _ => return Ok(Action::External),
    };
    let me = env.current_contract_address();
    if c.contract == me {
        return Ok(Action::Admin(c.fn_name.clone()));
    }

    if c.fn_name == Symbol::new(env, "transfer") && c.args.len() == 3 {
        let from = Address::try_from_val(env, &c.args.get_unchecked(0)).or_else(malformed)?;
        if from != me {
            return Ok(Action::External);
        }
        let to = MuxedAddress::try_from_val(env, &c.args.get_unchecked(1))
            .or_else(malformed)?
            .address();
        let amount = i128::try_from_val(env, &c.args.get_unchecked(2)).or_else(malformed)?;
        if amount < 0 {
            return Err(QuasarError::InvalidAmount);
        }
        return Ok(Action::Transfer { token: c.contract.clone(), to, amount });
    }

    if channel.as_ref() == Some(&c.contract)
        && c.fn_name == Symbol::new(env, "open")
        && c.args.len() == 6
    {
        let funder = Address::try_from_val(env, &c.args.get_unchecked(0)).or_else(malformed)?;
        if funder != me {
            return Ok(Action::External);
        }
        let deposit = i128::try_from_val(env, &c.args.get_unchecked(4)).or_else(malformed)?;
        if deposit <= 0 {
            return Err(QuasarError::InvalidAmount);
        }
        return Ok(Action::ChannelOpen {
            payee: Address::try_from_val(env, &c.args.get_unchecked(1)).or_else(malformed)?,
            token: Address::try_from_val(env, &c.args.get_unchecked(2)).or_else(malformed)?,
            commitment_key: BytesN::<32>::try_from_val(env, &c.args.get_unchecked(3))
                .or_else(malformed)?,
            deposit,
            ttl_secs: u64::try_from_val(env, &c.args.get_unchecked(5)).or_else(malformed)?,
        });
    }

    Ok(Action::External)
}

pub fn authorize(env: &Env, roles: &Roles, contexts: &Vec<Context>) -> Result<(), QuasarError> {
    // The post-quantum Guardian is the root of trust (always retains recovery
    // authority even while the vault is frozen).
    if roles.guardian {
        return Ok(());
    }
    // Emergency circuit breaker: block all Operator & Agent operations when frozen.
    if storage::is_frozen(env) {
        return Err(QuasarError::VaultFrozen);
    }
    let channel = storage::channel(env);
    let now = env.ledger().timestamp();
    if let Some(key) = &roles.agent {
        return authorize_agent(env, key, contexts, &channel, now);
    }
    if roles.operator {
        return authorize_operator(env, contexts, &channel, now);
    }
    Err(QuasarError::GuardianRequired)
}

fn authorize_operator(
    env: &Env,
    contexts: &Vec<Context>,
    channel: &Option<Address>,
    now: u64,
) -> Result<(), QuasarError> {
    for ctx in contexts.iter() {
        match classify(env, &ctx, channel)? {
            Action::Admin(f) => {
                if f != Symbol::new(env, "revoke_agent") && f != Symbol::new(env, "freeze") {
                    return Err(QuasarError::GuardianRequired);
                }
            }
            Action::Transfer { token, amount, .. } => {
                let limit =
                    storage::operator_limit(env, &token).ok_or(QuasarError::GuardianRequired)?;
                let mut w = storage::operator_window(env, &token);
                charge(&mut w, &limit, amount, now)?;
                storage::set_operator_window(env, &token, &w);

                if let Some(usd_cap) = storage::operator_usd_cap(env, &token) {
                    let mut uw = storage::operator_usd_window(env, &token);
                    oracle::check_and_charge_usd(
                        env,
                        storage::oracle(env, &token),
                        &mut uw,
                        usd_cap,
                        limit.window_secs,
                        amount,
                        now,
                    )?;
                    storage::set_operator_usd_window(env, &token, &uw);
                }
            }
            // The deposit itself is a `transfer` sub-context and is limited above.
            Action::ChannelOpen { .. } => {}
            Action::External => return Err(QuasarError::GuardianRequired),
        }
    }
    Ok(())
}

fn authorize_agent(
    env: &Env,
    key: &BytesN<32>,
    contexts: &Vec<Context>,
    channel: &Option<Address>,
    now: u64,
) -> Result<(), QuasarError> {
    let mut session = storage::agent(env, key).ok_or(QuasarError::UnknownAgent)?;
    let grant = session.grant.clone();
    if now >= grant.expires_at {
        return Err(QuasarError::AgentExpired);
    }

    let usd_cap = storage::agent_usd_cap(env, key);
    let mut usd_window = if usd_cap.is_some() {
        storage::agent_usd_window(env, key)
    } else {
        SpendWindow::default()
    };

    let mut expected_channel_deposit: i128 = 0;
    let mut actual_channel_transfer: i128 = 0;

    for ctx in contexts.iter() {
        match classify(env, &ctx, channel)? {
            Action::Admin(_) | Action::External => {
                return Err(QuasarError::AgentContextNotAllowed)
            }
            Action::Transfer { token, to, amount } => {
                if token != grant.token {
                    return Err(QuasarError::AgentContextNotAllowed);
                }
                let to_channel = channel.as_ref() == Some(&to);
                if to_channel {
                    actual_channel_transfer = actual_channel_transfer
                        .checked_add(amount)
                        .ok_or(QuasarError::LimitExceeded)?;
                } else if !grant.recipients.contains(&to) {
                    return Err(QuasarError::RecipientNotAllowed);
                }
                charge(&mut session.window, &grant.limit, amount, now)?;

                if let Some(cap) = usd_cap {
                    oracle::check_and_charge_usd(
                        env,
                        storage::oracle(env, &token),
                        &mut usd_window,
                        cap,
                        grant.limit.window_secs,
                        amount,
                        now,
                    )?;
                }
            }
            Action::ChannelOpen { payee, token, commitment_key, deposit, ttl_secs } => {
                if token != grant.token || commitment_key != *key {
                    return Err(QuasarError::AgentContextNotAllowed);
                }
                if !grant.recipients.contains(&payee) {
                    return Err(QuasarError::RecipientNotAllowed);
                }
                // The channel must not outlive the grant.
                if now.saturating_add(ttl_secs) > grant.expires_at {
                    return Err(QuasarError::AgentContextNotAllowed);
                }
                expected_channel_deposit = expected_channel_deposit
                    .checked_add(deposit)
                    .ok_or(QuasarError::LimitExceeded)?;
            }
        }
    }
    // Prevent untracked raw transfers to the channel contract address.
    if actual_channel_transfer != expected_channel_deposit {
        return Err(QuasarError::RecipientNotAllowed);
    }
    storage::set_agent(env, key, &session);
    if usd_cap.is_some() {
        storage::set_agent_usd_window(env, key, &usd_window);
    }
    Ok(())
}
