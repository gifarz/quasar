use soroban_sdk::{contracttype, Address, Bytes, BytesN, Env};

use crate::types::{AgentSession, OracleConfig, PasskeyRecord, SpendLimit, SpendWindow};

/// ~30 days of 5s ledgers.
const TTL_EXTEND_TO: u32 = 518_400;
const TTL_THRESHOLD: u32 = TTL_EXTEND_TO - 17_280;

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Guardian,
    Operator(BytesN<32>),
    Delegate(Address),
    Passkey(Bytes),
    OperatorLimit(Address),
    OperatorWindow(Address),
    OperatorUsdCap(Address),
    OperatorUsdWindow(Address),
    Agent(BytesN<32>),
    AgentUsdCap(BytesN<32>),
    AgentUsdWindow(BytesN<32>),
    TokenOracle(Address),
    Channel,
    Frozen,
}

fn bump_instance(env: &Env) {
    env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn get<V: soroban_sdk::TryFromVal<Env, soroban_sdk::Val>>(env: &Env, key: &DataKey) -> Option<V> {
    let store = env.storage().persistent();
    let v = store.get::<DataKey, V>(key);
    if v.is_some() {
        store.extend_ttl(key, TTL_THRESHOLD, TTL_EXTEND_TO);
    }
    v
}

fn put<V: soroban_sdk::IntoVal<Env, soroban_sdk::Val>>(env: &Env, key: &DataKey, v: &V) {
    let store = env.storage().persistent();
    store.set(key, v);
    store.extend_ttl(key, TTL_THRESHOLD, TTL_EXTEND_TO);
    bump_instance(env);
}

pub fn guardian(env: &Env) -> BytesN<1952> {
    bump_instance(env);
    get(env, &DataKey::Guardian).expect("guardian not set")
}

pub fn set_guardian(env: &Env, pk: &BytesN<1952>) {
    put(env, &DataKey::Guardian, pk);
}

pub fn is_frozen(env: &Env) -> bool {
    bump_instance(env);
    env.storage().instance().get(&DataKey::Frozen).unwrap_or(false)
}

pub fn set_frozen(env: &Env, frozen: bool) {
    env.storage().instance().set(&DataKey::Frozen, &frozen);
    bump_instance(env);
}

pub fn is_operator(env: &Env, pk: &BytesN<32>) -> bool {
    get::<bool>(env, &DataKey::Operator(pk.clone())).unwrap_or(false)
}

pub fn set_operator(env: &Env, pk: &BytesN<32>, enabled: bool) {
    let key = DataKey::Operator(pk.clone());
    if enabled {
        put(env, &key, &true);
    } else {
        env.storage().persistent().remove(&key);
    }
}

pub fn is_delegate(env: &Env, addr: &Address) -> bool {
    get::<bool>(env, &DataKey::Delegate(addr.clone())).unwrap_or(false)
}

pub fn set_delegate(env: &Env, addr: &Address, enabled: bool) {
    let key = DataKey::Delegate(addr.clone());
    if enabled {
        put(env, &key, &true);
    } else {
        env.storage().persistent().remove(&key);
    }
}

pub fn passkey(env: &Env, key_id: &Bytes) -> Option<PasskeyRecord> {
    get(env, &DataKey::Passkey(key_id.clone()))
}

pub fn set_passkey(env: &Env, key_id: &Bytes, record: Option<PasskeyRecord>) {
    let key = DataKey::Passkey(key_id.clone());
    match record {
        Some(rec) => put(env, &key, &rec),
        None => env.storage().persistent().remove(&key),
    }
}

pub fn operator_limit(env: &Env, token: &Address) -> Option<SpendLimit> {
    get(env, &DataKey::OperatorLimit(token.clone()))
}

pub fn set_operator_limit(env: &Env, token: &Address, limit: &Option<SpendLimit>) {
    let key = DataKey::OperatorLimit(token.clone());
    match limit {
        Some(l) => put(env, &key, l),
        None => env.storage().persistent().remove(&key),
    }
}

pub fn operator_window(env: &Env, token: &Address) -> SpendWindow {
    get(env, &DataKey::OperatorWindow(token.clone())).unwrap_or_default()
}

pub fn set_operator_window(env: &Env, token: &Address, w: &SpendWindow) {
    put(env, &DataKey::OperatorWindow(token.clone()), w);
}

pub fn operator_usd_cap(env: &Env, token: &Address) -> Option<i128> {
    get(env, &DataKey::OperatorUsdCap(token.clone()))
}

pub fn set_operator_usd_cap(env: &Env, token: &Address, cap: Option<i128>) {
    let key = DataKey::OperatorUsdCap(token.clone());
    match cap {
        Some(c) => put(env, &key, &c),
        None => env.storage().persistent().remove(&key),
    }
}

pub fn operator_usd_window(env: &Env, token: &Address) -> SpendWindow {
    get(env, &DataKey::OperatorUsdWindow(token.clone())).unwrap_or_default()
}

pub fn set_operator_usd_window(env: &Env, token: &Address, w: &SpendWindow) {
    put(env, &DataKey::OperatorUsdWindow(token.clone()), w);
}

pub fn agent(env: &Env, pk: &BytesN<32>) -> Option<AgentSession> {
    get(env, &DataKey::Agent(pk.clone()))
}

pub fn set_agent(env: &Env, pk: &BytesN<32>, s: &AgentSession) {
    put(env, &DataKey::Agent(pk.clone()), s);
}

pub fn remove_agent(env: &Env, pk: &BytesN<32>) {
    env.storage().persistent().remove(&DataKey::Agent(pk.clone()));
    env.storage().persistent().remove(&DataKey::AgentUsdCap(pk.clone()));
    env.storage().persistent().remove(&DataKey::AgentUsdWindow(pk.clone()));
}

pub fn agent_usd_cap(env: &Env, pk: &BytesN<32>) -> Option<i128> {
    get(env, &DataKey::AgentUsdCap(pk.clone()))
}

pub fn set_agent_usd_cap(env: &Env, pk: &BytesN<32>, cap: Option<i128>) {
    let key = DataKey::AgentUsdCap(pk.clone());
    match cap {
        Some(c) => {
            put(env, &key, &c);
            put(env, &DataKey::AgentUsdWindow(pk.clone()), &SpendWindow::default());
        }
        None => {
            env.storage().persistent().remove(&key);
            env.storage().persistent().remove(&DataKey::AgentUsdWindow(pk.clone()));
        }
    }
}

pub fn agent_usd_window(env: &Env, pk: &BytesN<32>) -> SpendWindow {
    get(env, &DataKey::AgentUsdWindow(pk.clone())).unwrap_or_default()
}

pub fn set_agent_usd_window(env: &Env, pk: &BytesN<32>, w: &SpendWindow) {
    put(env, &DataKey::AgentUsdWindow(pk.clone()), w);
}

pub fn oracle(env: &Env, token: &Address) -> Option<OracleConfig> {
    get(env, &DataKey::TokenOracle(token.clone()))
}

pub fn set_oracle(env: &Env, token: &Address, cfg: &Option<OracleConfig>) {
    let key = DataKey::TokenOracle(token.clone());
    match cfg {
        Some(c) => put(env, &key, c),
        None => env.storage().persistent().remove(&key),
    }
}

pub fn channel(env: &Env) -> Option<Address> {
    bump_instance(env);
    env.storage().instance().get(&DataKey::Channel)
}

pub fn set_channel(env: &Env, channel: &Option<Address>) {
    match channel {
        Some(c) => env.storage().instance().set(&DataKey::Channel, c),
        None => env.storage().instance().remove(&DataKey::Channel),
    }
    bump_instance(env);
}
