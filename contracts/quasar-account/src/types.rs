use soroban_sdk::{contracterror, contracttype, Address, Bytes, BytesN, Symbol, Vec};

/// ML-DSA-65 (FIPS 204, security category 3) encoded verifying key length.
pub const ML_DSA_65_PK_LEN: u32 = 1952;
/// ML-DSA-65 encoded signature length.
pub const ML_DSA_65_SIG_LEN: u32 = 3309;
/// FIPS 204 context string used for every Guardian signature. Domain-separates
/// Quasar authorizations from any other use of the same ML-DSA key.
pub const GUARDIAN_CONTEXT: &[u8] = b"quasar:guardian:v1";

/// Max signatures accepted in a single authorization.
pub const MAX_SIGNATURES: u32 = 3;
/// Max recipients an agent grant may allow-list.
pub const MAX_AGENT_RECIPIENTS: u32 = 16;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum QuasarError {
    NoSignatures = 1,
    TooManySignatures = 2,
    DuplicateSigner = 3,
    UnknownOperator = 4,
    UnknownPasskey = 5,
    UnknownAgent = 6,
    MixedAgentSignature = 7,
    GuardianRequired = 8,
    AgentExpired = 9,
    LimitExceeded = 10,
    RecipientNotAllowed = 11,
    AgentContextNotAllowed = 12,
    InvalidAmount = 13,
    MalformedContext = 14,
    InvalidWebAuthn = 15,
    InvalidGrant = 16,
    InvalidLimit = 17,
    UnknownDelegate = 18,
    VaultFrozen = 19,
    OraclePriceUnavailable = 20,
    OraclePriceStale = 21,
    UsdLimitExceeded = 22,
    InvalidOracleConfig = 23,
}

/// Ed25519 signature produced by an Operator or Agent key.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Ed25519Signature {
    pub public_key: BytesN<32>,
    pub signature: BytesN<64>,
}

/// WebAuthn (passkey, secp256r1/ES256) assertion over the auth payload.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WebAuthnSignature {
    pub key_id: Bytes,
    pub authenticator_data: Bytes,
    pub client_data_json: Bytes,
    pub signature: BytesN<64>,
}

/// Stored WebAuthn passkey bound to a specific RP ID hash and origin.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PasskeyRecord {
    pub public_key: BytesN<65>,
    /// `SHA-256(rp_id)` verified against `authenticatorData[0..32]`.
    pub rp_id_hash: BytesN<32>,
    /// Exact expected `"origin"` string verified inside `clientDataJSON`.
    pub origin: Bytes,
    /// When true, enforces User Verified (`UV = 0x04`) in addition to `UP`.
    pub require_uv: bool,
}

/// One signer's contribution to an authorization. `__check_auth` receives a
/// `Vec<Signer>`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Signer {
    /// Post-quantum root key (ML-DSA-65). Authorizes everything.
    Guardian(BytesN<3309>),
    /// Daily-ops Ed25519 key. Bounded by per-token operator limits.
    Operator(Ed25519Signature),
    /// Daily-ops passkey. Same tier as `Operator`.
    Passkey(WebAuthnSignature),
    /// Scoped session key for an autonomous agent.
    Agent(Ed25519Signature),
}

/// A per-token spending limit with a fixed rolling window.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SpendLimit {
    pub max_per_tx: i128,
    pub max_per_window: i128,
    pub window_secs: u64,
}

/// Spend accounting for the current window.
#[contracttype]
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct SpendWindow {
    pub start: u64,
    pub spent: i128,
}

/// SEP-40 oracle asset identifier (Reflector / Pyth compatible).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum OracleAsset {
    Stellar(Address),
    Other(Symbol),
}

/// Per-token SEP-40 price oracle binding for real-time USD policy enforcement.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OracleConfig {
    pub oracle: Address,
    pub asset: OracleAsset,
    pub token_decimals: u32,
    pub oracle_decimals: u32,
    pub max_age_secs: u64,
}

/// Parameters the Guardian supplies when delegating a budget to an agent.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AgentGrant {
    pub token: Address,
    pub limit: SpendLimit,
    /// Unix timestamp (seconds) after which the session key is dead.
    pub expires_at: u64,
    /// Base addresses the agent may pay. Muxed (`M...`/`W...`) destinations
    /// are matched on their base address.
    pub recipients: Vec<Address>,
}

/// Stored agent session.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AgentSession {
    pub grant: AgentGrant,
    pub window: SpendWindow,
}
