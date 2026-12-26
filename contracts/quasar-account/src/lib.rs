//! # Quasar Account
//!
//! A Soroban custom account (`C...` address) whose root of trust is a
//! **post-quantum ML-DSA-65 Guardian key** (CAP-0087, Protocol 30), with two
//! bounded tiers beneath it:
//!
//! | Tier      | Signer                         | May authorize                                                     |
//! |-----------|--------------------------------|-------------------------------------------------------------------|
//! | Guardian  | ML-DSA-65 (FIPS 204)           | anything (including `unfreeze`, policy, key rotation & upgrades)  |
//! | Operator  | Ed25519, RP-bound Passkey, P27 | token transfers within token + SEP-40 USD caps, `revoke_agent`, `freeze` |
//! | Agent     | Ed25519 session key            | allow-listed `C...`/`W...` payments & exact-matched channel opens |

#![no_std]

mod oracle;
mod policy;
mod storage;
mod types;
mod webauthn;

#[cfg(test)]
mod test;
#[cfg(test)]
mod test_attacks;

pub use types::*;

use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contractevent, contractimpl,
    crypto::Hash,
    Address, Bytes, BytesN, Env, Vec,
};

#[contractevent(topics = ["quasar", "guardian_rotated"])]
pub struct GuardianRotated {}

#[contractevent(topics = ["quasar", "vault_frozen"])]
pub struct VaultFrozen {}

#[contractevent(topics = ["quasar", "vault_unfrozen"])]
pub struct VaultUnfrozen {}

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

#[contractevent(topics = ["quasar", "oracle_set"])]
pub struct OracleSet {
    #[topic]
    pub token: Address,
    pub config: Option<OracleConfig>,
}

#[contractevent(topics = ["quasar", "usd_cap_set"])]
pub struct UsdCapSet {
    #[topic]
    pub token: Address,
    pub max_usd_per_window: Option<i128>,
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

    /// Registers (or removes, with `None`) an RP-ID & origin-bound WebAuthn
    /// passkey as an Operator-tier signer.
    pub fn set_passkey(env: Env, key_id: Bytes, record: Option<PasskeyRecord>) {
        env.current_contract_address().require_auth();
        if key_id.is_empty() || key_id.len() > 128 {
            panic_with(&env, QuasarError::InvalidWebAuthn);
        }
        if let Some(rec) = &record {
            if rec.origin.is_empty() || rec.origin.len() > 256 {
                panic_with(&env, QuasarError::InvalidWebAuthn);
            }
        }
        let enabled = record.is_some();
        storage::set_passkey(&env, &key_id, record);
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

    /// Binds (or clears) a SEP-40 price oracle for real-time USD cap enforcement.
    pub fn set_oracle(env: Env, token: Address, config: Option<OracleConfig>) {
        env.current_contract_address().require_auth();
        if let Some(c) = &config {
            if !oracle::config_is_valid(c) {
                panic_with(&env, QuasarError::InvalidOracleConfig);
            }
        }
        storage::set_oracle(&env, &token, &config);
        OracleSet { token, config }.publish(&env);
    }

    /// Sets an optional 7-decimal USD rolling-window cap on Operator transfers
    /// of `token` (`10_000_000` = `$1.00`). Fails closed if oracle is unset/stale.
    pub fn set_operator_usd_cap(env: Env, token: Address, max_usd_per_window: Option<i128>) {
        env.current_contract_address().require_auth();
        if let Some(cap) = max_usd_per_window {
            if cap <= 0 {
                panic_with(&env, QuasarError::InvalidLimit);
            }
        }
        storage::set_operator_usd_cap(&env, &token, max_usd_per_window);
        UsdCapSet { token, max_usd_per_window }.publish(&env);
    }

    /// Sets an optional 7-decimal USD rolling-window cap on an Agent session.
    pub fn set_agent_usd_cap(env: Env, public_key: BytesN<32>, max_usd_per_window: Option<i128>) {
        env.current_contract_address().require_auth();
        if storage::agent(&env, &public_key).is_none() {
            panic_with(&env, QuasarError::UnknownAgent);
        }
        if let Some(cap) = max_usd_per_window {
            if cap <= 0 {
                panic_with(&env, QuasarError::InvalidLimit);
            }
        }
        storage::set_agent_usd_cap(&env, &public_key, max_usd_per_window);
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

    /// Emergency circuit breaker. Callable by either an Operator or the
    /// ML-DSA-65 Guardian; freezes all Operator & Agent operations until
    /// unfrozen by the post-quantum Guardian.
    pub fn freeze(env: Env) {
        env.current_contract_address().require_auth();
        storage::set_frozen(&env, true);
        VaultFrozen {}.publish(&env);
    }

    /// Restores normal Operator & Agent operations (ML-DSA-65 Guardian only).
    pub fn unfreeze(env: Env) {
        env.current_contract_address().require_auth();
        storage::set_frozen(&env, false);
        VaultUnfrozen {}.publish(&env);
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

    pub fn is_frozen(env: Env) -> bool {
        storage::is_frozen(&env)
    }

    pub fn is_operator(env: Env, public_key: BytesN<32>) -> bool {
        storage::is_operator(&env, &public_key)
    }

    pub fn is_delegate(env: Env, delegate: Address) -> bool {
        storage::is_delegate(&env, &delegate)
    }

    pub fn passkey(env: Env, key_id: Bytes) -> Option<PasskeyRecord> {
        storage::passkey(&env, &key_id)
    }

    pub fn operator_limit(env: Env, token: Address) -> Option<SpendLimit> {
        storage::operator_limit(&env, &token)
    }

    pub fn operator_window(env: Env, token: Address) -> SpendWindow {
        storage::operator_window(&env, &token)
    }

    pub fn operator_usd_cap(env: Env, token: Address) -> Option<i128> {
        storage::operator_usd_cap(&env, &token)
    }

    pub fn operator_usd_window(env: Env, token: Address) -> SpendWindow {
        storage::operator_usd_window(&env, &token)
    }

    pub fn agent(env: Env, public_key: BytesN<32>) -> Option<AgentSession> {
        storage::agent(&env, &public_key)
    }

    pub fn agent_usd_cap(env: Env, public_key: BytesN<32>) -> Option<i128> {
        storage::agent_usd_cap(&env, &public_key)
    }

    pub fn agent_usd_window(env: Env, public_key: BytesN<32>) -> SpendWindow {
        storage::agent_usd_window(&env, &public_key)
    }

    pub fn oracle(env: Env, token: Address) -> Option<OracleConfig> {
        storage::oracle(&env, &token)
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
