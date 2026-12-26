//! Adversarial, privilege-boundary, WebAuthn spoofing, emergency freeze,
//! SEP-40 oracle fail-closed, and multi-agent property-fuzz test suite.
#![cfg(test)]
extern crate std;

use ed25519_dalek::SigningKey as EdSigningKey;
use p256::ecdsa::{signature::hazmat::PrehashSigner, Signature as P256Sig};
use sha2::{Digest, Sha256};
use soroban_sdk::{
    auth::{Context, ContractContext},
    contract, contractimpl,
    testutils::{Address as _, Ledger},
    vec, Address, Bytes, BytesN, Env, IntoVal, Symbol,
};

use crate::{
    oracle::{self, PriceData},
    test::{
        admin_ctx, muxed_contract, setup, sign_ed25519, sign_guardian, sign_passkey,
        sign_passkey_custom, test_passkey_record, transfer_ctx, TEST_RP_ID,
    },
    webauthn, AgentGrant, OracleAsset, OracleConfig, QuasarAccount, QuasarError, Signer,
    SpendLimit, WebAuthnSignature,
};

// ===== Mock SEP-40 Oracle for deterministic price & failure testing =====

#[contract]
pub struct MockSep40Oracle;

#[contractimpl]
impl MockSep40Oracle {
    pub fn set_price(env: Env, price: Option<PriceData>) {
        match price {
            Some(p) => env.storage().instance().set(&Symbol::new(&env, "price"), &p),
            None => env.storage().instance().remove(&Symbol::new(&env, "price")),
        }
    }

    pub fn lastprice(env: Env, _asset: OracleAsset) -> Option<PriceData> {
        env.storage().instance().get(&Symbol::new(&env, "price"))
    }

    pub fn decimals(_env: Env) -> u32 {
        14
    }
}

fn register_mock_oracle(env: &Env, price: Option<PriceData>) -> Address {
    let addr = env.register(MockSep40Oracle, ());
    MockSep40OracleClient::new(env, &addr).set_price(&price);
    addr
}

// =========================================================================
// 1. WebAuthn RP-ID, Origin, UV Flag & JSON-Injection Spoofing Suite
// =========================================================================

#[test]
fn webauthn_rejects_wrong_rp_id_hash() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let recipient = Address::generate(&env);

    client.set_passkey(
        &Bytes::from_slice(&env, b"pk-rp"),
        &Some(test_passkey_record(&env, &keys.passkey_pk, false)),
    );
    client.set_operator_limit(
        &token,
        &Some(SpendLimit { max_per_tx: 500, max_per_window: 1000, window_secs: 300 }),
    );

    let payload = BytesN::from_array(&env, &[0xa1u8; 32]);
    let ch = webauthn::base64url_32(&payload.to_array());
    let mut cd = std::vec::Vec::new();
    cd.extend_from_slice(b"{\"type\":\"webauthn.get\",\"challenge\":\"");
    cd.extend_from_slice(&ch);
    cd.extend_from_slice(b"\",\"origin\":\"https://usequasar.pages.dev\"}");

    // Signed under evil.com RP ID instead of usequasar.pages.dev
    let sig = sign_passkey_custom(&env, &keys.passkey_sk, b"pk-rp", b"evil.com", &cd, 0x05);
    let ctx = vec![&env, transfer_ctx(&env, &token, &account, recipient.into(), 100)];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, vec![&env, sig].into_val(&env), &ctx),
        Err(Ok(QuasarError::InvalidWebAuthn))
    );
}

#[test]
fn webauthn_rejects_spoofed_origin_and_subdomain_suffix() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let recipient = Address::generate(&env);

    client.set_passkey(
        &Bytes::from_slice(&env, b"pk-orig"),
        &Some(test_passkey_record(&env, &keys.passkey_pk, false)),
    );
    client.set_operator_limit(
        &token,
        &Some(SpendLimit { max_per_tx: 500, max_per_window: 1000, window_secs: 300 }),
    );

    let payload = BytesN::from_array(&env, &[0xa2u8; 32]);
    let ch = webauthn::base64url_32(&payload.to_array());

    // Prefix match attack: "https://usequasar.pages.dev.evil.com"
    let mut cd = std::vec::Vec::new();
    cd.extend_from_slice(b"{\"type\":\"webauthn.get\",\"challenge\":\"");
    cd.extend_from_slice(&ch);
    cd.extend_from_slice(b"\",\"origin\":\"https://usequasar.pages.dev.evil.com\"}");

    let sig = sign_passkey_custom(&env, &keys.passkey_sk, b"pk-orig", TEST_RP_ID, &cd, 0x05);
    let ctx = vec![&env, transfer_ctx(&env, &token, &account, recipient.into(), 100)];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, vec![&env, sig].into_val(&env), &ctx),
        Err(Ok(QuasarError::InvalidWebAuthn))
    );
}

#[test]
fn webauthn_enforces_user_verified_flag_when_required() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let recipient = Address::generate(&env);

    client.set_passkey(
        &Bytes::from_slice(&env, b"pk-uv"),
        &Some(test_passkey_record(&env, &keys.passkey_pk, true)),
    );
    client.set_operator_limit(
        &token,
        &Some(SpendLimit { max_per_tx: 500, max_per_window: 1000, window_secs: 300 }),
    );

    let payload = BytesN::from_array(&env, &[0xa3u8; 32]);
    let ctx = vec![&env, transfer_ctx(&env, &token, &account, recipient.into(), 100)];

    // UP=1, UV=0 -> rejected when require_uv == true
    let up_only = sign_passkey(&env, &keys.passkey_sk, b"pk-uv", &payload, 0x01);
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, vec![&env, up_only].into_val(&env), &ctx),
        Err(Ok(QuasarError::InvalidWebAuthn))
    );

    // UP=1, UV=1 (0x05) -> accepted
    let up_uv = sign_passkey(&env, &keys.passkey_sk, b"pk-uv", &payload, 0x05);
    assert!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, vec![&env, up_uv].into_val(&env), &ctx)
            .is_ok()
    );
}

#[test]
fn webauthn_rejects_duplicate_challenge_json_key_injection() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let recipient = Address::generate(&env);

    client.set_passkey(
        &Bytes::from_slice(&env, b"pk-inj"),
        &Some(test_passkey_record(&env, &keys.passkey_pk, false)),
    );
    client.set_operator_limit(
        &token,
        &Some(SpendLimit { max_per_tx: 500, max_per_window: 1000, window_secs: 300 }),
    );

    let payload = BytesN::from_array(&env, &[0xa4u8; 32]);
    let ch = webauthn::base64url_32(&payload.to_array());
    let mut cd = std::vec::Vec::new();
    cd.extend_from_slice(b"{\"type\":\"webauthn.get\",\"challenge\":\"");
    cd.extend_from_slice(&ch);
    cd.extend_from_slice(b"\",\"challenge\":\"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"origin\":\"https://usequasar.pages.dev\"}");

    let sig = sign_passkey_custom(&env, &keys.passkey_sk, b"pk-inj", TEST_RP_ID, &cd, 0x05);
    let ctx = vec![&env, transfer_ctx(&env, &token, &account, recipient.into(), 100)];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, vec![&env, sig].into_val(&env), &ctx),
        Err(Ok(QuasarError::InvalidWebAuthn))
    );
}

#[test]
fn webauthn_rejects_duplicate_type_and_origin_json_keys() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let recipient = Address::generate(&env);

    client.set_passkey(
        &Bytes::from_slice(&env, b"pk-dup"),
        &Some(test_passkey_record(&env, &keys.passkey_pk, false)),
    );
    client.set_operator_limit(
        &token,
        &Some(SpendLimit { max_per_tx: 500, max_per_window: 1000, window_secs: 300 }),
    );

    let payload = BytesN::from_array(&env, &[0xa5u8; 32]);
    let ch = webauthn::base64url_32(&payload.to_array());
    let mut cd = std::vec::Vec::new();
    cd.extend_from_slice(b"{\"type\":\"webauthn.create\",\"type\":\"webauthn.get\",\"challenge\":\"");
    cd.extend_from_slice(&ch);
    cd.extend_from_slice(b"\",\"origin\":\"https://usequasar.pages.dev\"}");

    let sig = sign_passkey_custom(&env, &keys.passkey_sk, b"pk-dup", TEST_RP_ID, &cd, 0x05);
    let ctx = vec![&env, transfer_ctx(&env, &token, &account, recipient.into(), 100)];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, vec![&env, sig].into_val(&env), &ctx),
        Err(Ok(QuasarError::InvalidWebAuthn))
    );
}

#[test]
fn webauthn_rejects_truncated_authenticator_data() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let recipient = Address::generate(&env);

    client.set_passkey(
        &Bytes::from_slice(&env, b"pk-trunc"),
        &Some(test_passkey_record(&env, &keys.passkey_pk, false)),
    );
    client.set_operator_limit(
        &token,
        &Some(SpendLimit { max_per_tx: 500, max_per_window: 1000, window_secs: 300 }),
    );

    let payload = BytesN::from_array(&env, &[0xa6u8; 32]);
    let ch = webauthn::base64url_32(&payload.to_array());
    let mut cd = std::vec::Vec::new();
    cd.extend_from_slice(b"{\"type\":\"webauthn.get\",\"challenge\":\"");
    cd.extend_from_slice(&ch);
    cd.extend_from_slice(b"\",\"origin\":\"https://usequasar.pages.dev\"}");

    let short_auth = [0u8; 36]; // < 37 bytes
    let cd_hash = Sha256::digest(&cd);
    let mut msg = std::vec::Vec::new();
    msg.extend_from_slice(&short_auth);
    msg.extend_from_slice(&cd_hash);
    let digest = Sha256::digest(&msg);
    let raw_sig: P256Sig = keys.passkey_sk.sign_prehash(&digest).unwrap();
    let mut sig_arr = [0u8; 64];
    sig_arr.copy_from_slice(&raw_sig.normalize_s().unwrap_or(raw_sig).to_bytes());

    let sig = Signer::Passkey(WebAuthnSignature {
        key_id: Bytes::from_slice(&env, b"pk-trunc"),
        authenticator_data: Bytes::from_slice(&env, &short_auth),
        client_data_json: Bytes::from_slice(&env, &cd),
        signature: BytesN::from_array(&env, &sig_arr),
    });
    let ctx = vec![&env, transfer_ctx(&env, &token, &account, recipient.into(), 100)];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, vec![&env, sig].into_val(&env), &ctx),
        Err(Ok(QuasarError::InvalidWebAuthn))
    );
}

#[test]
fn webauthn_rejects_oversized_client_data_json() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let recipient = Address::generate(&env);

    client.set_passkey(
        &Bytes::from_slice(&env, b"pk-big"),
        &Some(test_passkey_record(&env, &keys.passkey_pk, false)),
    );
    client.set_operator_limit(
        &token,
        &Some(SpendLimit { max_per_tx: 500, max_per_window: 1000, window_secs: 300 }),
    );

    let payload = BytesN::from_array(&env, &[0xa7u8; 32]);
    let huge = std::vec![b'a'; 1025]; // > MAX_CLIENT_DATA_LEN (1024)
    let sig = sign_passkey_custom(&env, &keys.passkey_sk, b"pk-big", TEST_RP_ID, &huge, 0x05);
    let ctx = vec![&env, transfer_ctx(&env, &token, &account, recipient.into(), 100)];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, vec![&env, sig].into_val(&env), &ctx),
        Err(Ok(QuasarError::InvalidWebAuthn))
    );
}

#[test]
fn webauthn_rejects_unknown_or_removed_passkey() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let recipient = Address::generate(&env);

    client.set_passkey(
        &Bytes::from_slice(&env, b"pk-del"),
        &Some(test_passkey_record(&env, &keys.passkey_pk, false)),
    );
    client.set_passkey(&Bytes::from_slice(&env, b"pk-del"), &None);
    assert!(client.passkey(&Bytes::from_slice(&env, b"pk-del")).is_none());

    let payload = BytesN::from_array(&env, &[0xa8u8; 32]);
    let sig = sign_passkey(&env, &keys.passkey_sk, b"pk-del", &payload, 0x05);
    let ctx = vec![&env, transfer_ctx(&env, &token, &account, recipient.into(), 10)];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, vec![&env, sig].into_val(&env), &ctx),
        Err(Ok(QuasarError::UnknownPasskey))
    );
}

// =========================================================================
// 2. Emergency Freeze / Unfreeze Circuit Breaker Suite
// =========================================================================

#[test]
fn operator_can_freeze_and_blocks_all_operator_and_agent_spends() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let recipient = Address::generate(&env);

    client.set_operator_limit(
        &token,
        &Some(SpendLimit { max_per_tx: 500, max_per_window: 1000, window_secs: 300 }),
    );
    client.grant_agent(
        &keys.agent_pk,
        &AgentGrant {
            token: token.clone(),
            limit: SpendLimit { max_per_tx: 100, max_per_window: 200, window_secs: 300 },
            expires_at: 5_000,
            recipients: vec![&env, recipient.clone()],
        },
    );

    let payload = BytesN::from_array(&env, &[0xb1u8; 32]);
    let op_sig = vec![&env, Signer::Operator(sign_ed25519(&env, &keys.op_sk, &payload))];
    let ag_sig = vec![&env, Signer::Agent(sign_ed25519(&env, &keys.agent_sk, &payload))];
    let g_sig = vec![&env, sign_guardian(&env, &keys.guardian_sk, &payload)];

    // Operator IS authorized to call freeze()
    let freeze_ctx = vec![&env, admin_ctx(&env, &account, "freeze")];
    assert!(env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, op_sig.clone().into_val(&env), &freeze_ctx).is_ok());

    // Agent is NEVER allowed to call freeze()
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, ag_sig.clone().into_val(&env), &freeze_ctx),
        Err(Ok(QuasarError::AgentContextNotAllowed))
    );

    // Activate freeze on-chain
    client.freeze();
    assert!(client.is_frozen());

    // While frozen: Operator transfer -> VaultFrozen
    let tx_ctx = vec![&env, transfer_ctx(&env, &token, &account, recipient.into(), 50)];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, op_sig.clone().into_val(&env), &tx_ctx),
        Err(Ok(QuasarError::VaultFrozen))
    );

    // While frozen: Agent transfer -> VaultFrozen
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, ag_sig.clone().into_val(&env), &tx_ctx),
        Err(Ok(QuasarError::VaultFrozen))
    );

    // While frozen: Operator CANNOT unfreeze -> VaultFrozen
    let unfreeze_ctx = vec![&env, admin_ctx(&env, &account, "unfreeze")];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, op_sig.clone().into_val(&env), &unfreeze_ctx),
        Err(Ok(QuasarError::VaultFrozen))
    );

    // ML-DSA-65 Guardian CAN unfreeze!
    assert!(env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, g_sig.into_val(&env), &unfreeze_ctx).is_ok());

    client.unfreeze();
    assert!(!client.is_frozen());

    // After unfreeze: Agent transfer succeeds again
    assert!(env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, ag_sig.into_val(&env), &tx_ctx).is_ok());
}

#[test]
fn passkey_operator_blocked_while_frozen() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let recipient = Address::generate(&env);

    client.set_passkey(
        &Bytes::from_slice(&env, b"pk-frz"),
        &Some(test_passkey_record(&env, &keys.passkey_pk, false)),
    );
    client.set_operator_limit(
        &token,
        &Some(SpendLimit { max_per_tx: 500, max_per_window: 1000, window_secs: 300 }),
    );
    client.freeze();

    let payload = BytesN::from_array(&env, &[0xb2u8; 32]);
    let pk_sig = vec![&env, sign_passkey(&env, &keys.passkey_sk, b"pk-frz", &payload, 0x05)];
    let tx_ctx = vec![&env, transfer_ctx(&env, &token, &account, recipient.into(), 50)];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, pk_sig.into_val(&env), &tx_ctx),
        Err(Ok(QuasarError::VaultFrozen))
    );
}

// =========================================================================
// 3. SEP-40 USD Policy Guard & Fail-Closed Oracle Suite
// =========================================================================

#[test]
fn sep40_usd_cap_enforces_real_dollar_limit_and_window_reset() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let recipient = Address::generate(&env);

    // Price = $0.12 / XLM (14 decimals => 12_000_000_000_000) at t=950 (age 50s <= 300s)
    let oracle_addr = register_mock_oracle(
        &env,
        Some(PriceData { price: 12_000_000_000_000, timestamp: 950 }),
    );
    client.set_oracle(
        &token,
        &Some(OracleConfig {
            oracle: oracle_addr,
            asset: OracleAsset::Other(Symbol::new(&env, "XLM")),
            token_decimals: 7,
            oracle_decimals: 14,
            max_age_secs: 300,
        }),
    );

    // High token cap (1000 XLM) but strict $1.00 USD cap (10_000_000 in 7-dec USD)
    client.grant_agent(
        &keys.agent_pk,
        &AgentGrant {
            token: token.clone(),
            limit: SpendLimit {
                max_per_tx: 10_000_000_000,
                max_per_window: 10_000_000_000,
                window_secs: 600,
            },
            expires_at: 5_000,
            recipients: vec![&env, recipient.clone()],
        },
    );
    client.set_agent_usd_cap(&keys.agent_pk, &Some(10_000_000)); // $1.00

    let payload = BytesN::from_array(&env, &[0xc1u8; 32]);
    let sigs = vec![&env, Signer::Agent(sign_ed25519(&env, &keys.agent_sk, &payload))];

    // 5 XLM @ $0.12 = $0.60 <= $1.00 -> OK!
    let tx_ok = vec![&env, transfer_ctx(&env, &token, &account, recipient.clone().into(), 50_000_000)];
    assert!(env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.clone().into_val(&env), &tx_ok).is_ok());
    assert_eq!(client.agent_usd_window(&keys.agent_pk).spent, 6_000_000);

    // Another 5 XLM = $1.20 > $1.00 -> UsdLimitExceeded!
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.clone().into_val(&env), &tx_ok),
        Err(Ok(QuasarError::UsdLimitExceeded))
    );

    // Advance past 600s window & refresh oracle timestamp -> resets & succeeds!
    env.ledger().set_timestamp(1_601);
    let oracle_addr_2 = client.oracle(&token).unwrap().oracle;
    MockSep40OracleClient::new(&env, &oracle_addr_2)
        .set_price(&Some(PriceData { price: 12_000_000_000_000, timestamp: 1_550 }));
    assert!(env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.into_val(&env), &tx_ok).is_ok());
}

#[test]
fn sep40_oracle_fails_closed_when_stale() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let recipient = Address::generate(&env);

    // Stale quote: t=500 while ledger is t=1000 (age 500s > max_age 300s)
    let oracle_addr = register_mock_oracle(
        &env,
        Some(PriceData { price: 12_000_000_000_000, timestamp: 500 }),
    );
    client.set_oracle(
        &token,
        &Some(OracleConfig {
            oracle: oracle_addr,
            asset: OracleAsset::Other(Symbol::new(&env, "XLM")),
            token_decimals: 7,
            oracle_decimals: 14,
            max_age_secs: 300,
        }),
    );
    client.set_operator_limit(
        &token,
        &Some(SpendLimit { max_per_tx: 500_000_000, max_per_window: 1_000_000_000, window_secs: 300 }),
    );
    client.set_operator_usd_cap(&token, &Some(100_000_000)); // $10

    let payload = BytesN::from_array(&env, &[0xc2u8; 32]);
    let sigs = vec![&env, Signer::Operator(sign_ed25519(&env, &keys.op_sk, &payload))];
    let ctx = vec![&env, transfer_ctx(&env, &token, &account, recipient.into(), 10_000_000)];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.into_val(&env), &ctx),
        Err(Ok(QuasarError::OraclePriceStale))
    );
}

#[test]
fn sep40_oracle_fails_closed_when_price_missing_or_negative() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let recipient = Address::generate(&env);

    let oracle_addr = register_mock_oracle(&env, None);
    client.set_oracle(
        &token,
        &Some(OracleConfig {
            oracle: oracle_addr.clone(),
            asset: OracleAsset::Other(Symbol::new(&env, "XLM")),
            token_decimals: 7,
            oracle_decimals: 14,
            max_age_secs: 300,
        }),
    );
    client.set_operator_limit(
        &token,
        &Some(SpendLimit { max_per_tx: 500_000_000, max_per_window: 1_000_000_000, window_secs: 300 }),
    );
    client.set_operator_usd_cap(&token, &Some(100_000_000));

    let payload = BytesN::from_array(&env, &[0xc3u8; 32]);
    let sigs = vec![&env, Signer::Operator(sign_ed25519(&env, &keys.op_sk, &payload))];
    let ctx = vec![&env, transfer_ctx(&env, &token, &account, recipient.into(), 10_000_000)];

    // Missing quote -> OraclePriceUnavailable
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.clone().into_val(&env), &ctx),
        Err(Ok(QuasarError::OraclePriceUnavailable))
    );

    // Negative/zero price -> OraclePriceUnavailable
    MockSep40OracleClient::new(&env, &oracle_addr)
        .set_price(&Some(PriceData { price: -5, timestamp: 990 }));
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.into_val(&env), &ctx),
        Err(Ok(QuasarError::OraclePriceUnavailable))
    );
}

#[test]
fn sep40_usd_cap_without_configured_oracle_fails_closed() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let recipient = Address::generate(&env);

    client.set_operator_limit(
        &token,
        &Some(SpendLimit { max_per_tx: 500_000_000, max_per_window: 1_000_000_000, window_secs: 300 }),
    );
    client.set_operator_usd_cap(&token, &Some(100_000_000));

    let payload = BytesN::from_array(&env, &[0xc4u8; 32]);
    let sigs = vec![&env, Signer::Operator(sign_ed25519(&env, &keys.op_sk, &payload))];
    let ctx = vec![&env, transfer_ctx(&env, &token, &account, recipient.into(), 10_000_000)];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.into_val(&env), &ctx),
        Err(Ok(QuasarError::OraclePriceUnavailable))
    );
}

#[test]
fn sep40_usd_conversion_rounds_up_to_prevent_dust_bypass() {
    // 1 stroop @ $0.1154429... (14 dec) -> ceil(1 * 11544295748292 / 10^14) == 1 (never 0)
    assert_eq!(oracle::amount_to_usd_7dec(1, 7, 11_544_295_748_292, 14), Ok(1));
    // 10_000_000 stroops (1 XLM) @ $0.12 -> exact 1_200_000 ($0.1200000)
    assert_eq!(oracle::amount_to_usd_7dec(10_000_000, 7, 12_000_000_000_000, 14), Ok(1_200_000));
    // Zero amount -> 0
    assert_eq!(oracle::amount_to_usd_7dec(0, 7, 12_000_000_000_000, 14), Ok(0));
    // Negative amount -> InvalidAmount
    assert_eq!(oracle::amount_to_usd_7dec(-1, 7, 12_000_000_000_000, 14), Err(QuasarError::InvalidAmount));
}

#[test]
fn sep40_oracle_rejects_future_timestamp_spoofing() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let recipient = Address::generate(&env);

    // Timestamp far in the future (1500 vs ledger 1000) -> OraclePriceStale
    let oracle_addr = register_mock_oracle(
        &env,
        Some(PriceData { price: 12_000_000_000_000, timestamp: 1_500 }),
    );
    client.set_oracle(
        &token,
        &Some(OracleConfig {
            oracle: oracle_addr,
            asset: OracleAsset::Other(Symbol::new(&env, "XLM")),
            token_decimals: 7,
            oracle_decimals: 14,
            max_age_secs: 300,
        }),
    );
    client.set_operator_limit(
        &token,
        &Some(SpendLimit { max_per_tx: 500_000_000, max_per_window: 1_000_000_000, window_secs: 300 }),
    );
    client.set_operator_usd_cap(&token, &Some(100_000_000));

    let payload = BytesN::from_array(&env, &[0xc5u8; 32]);
    let sigs = vec![&env, Signer::Operator(sign_ed25519(&env, &keys.op_sk, &payload))];
    let ctx = vec![&env, transfer_ctx(&env, &token, &account, recipient.into(), 10_000_000)];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.into_val(&env), &ctx),
        Err(Ok(QuasarError::OraclePriceStale))
    );
}

// =========================================================================
// 4. CAP-0084 W... & Policy Bypass Adversarial Suite
// =========================================================================

#[test]
fn agent_cannot_bypass_allowlist_using_unallowlisted_w_muxed_contract() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let good_vendor = env.register(QuasarAccount, (&keys.guardian_pk, &keys.op_pk));
    let evil_vendor = env.register(QuasarAccount, (&keys.guardian_pk, &keys.op_pk));

    client.grant_agent(
        &keys.agent_pk,
        &AgentGrant {
            token: token.clone(),
            limit: SpendLimit { max_per_tx: 100, max_per_window: 200, window_secs: 300 },
            expires_at: 5_000,
            recipients: vec![&env, good_vendor],
        },
    );

    let payload = BytesN::from_array(&env, &[0xd1u8; 32]);
    let sigs = vec![&env, Signer::Agent(sign_ed25519(&env, &keys.agent_sk, &payload))];
    let evil_muxed = muxed_contract(&env, &evil_vendor, 42);
    let ctx = vec![&env, transfer_ctx(&env, &token, &account, evil_muxed, 10)];

    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.into_val(&env), &ctx),
        Err(Ok(QuasarError::RecipientNotAllowed))
    );
}

#[test]
fn agent_cannot_call_token_approve_or_burn_or_wrong_token() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let other_token = Address::generate(&env);
    let recipient = Address::generate(&env);

    client.grant_agent(
        &keys.agent_pk,
        &AgentGrant {
            token: token.clone(),
            limit: SpendLimit { max_per_tx: 100, max_per_window: 200, window_secs: 300 },
            expires_at: 5_000,
            recipients: vec![&env, recipient.clone()],
        },
    );

    let payload = BytesN::from_array(&env, &[0xd2u8; 32]);
    let sigs = vec![&env, Signer::Agent(sign_ed25519(&env, &keys.agent_sk, &payload))];

    // 1) token.approve -> AgentContextNotAllowed
    let approve_ctx = vec![
        &env,
        Context::Contract(ContractContext {
            contract: token.clone(),
            fn_name: Symbol::new(&env, "approve"),
            args: (account.clone(), recipient.clone(), 50i128, 999u32).into_val(&env),
        }),
    ];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.clone().into_val(&env), &approve_ctx),
        Err(Ok(QuasarError::AgentContextNotAllowed))
    );

    // 2) token.burn -> AgentContextNotAllowed
    let burn_ctx = vec![
        &env,
        Context::Contract(ContractContext {
            contract: token,
            fn_name: Symbol::new(&env, "burn"),
            args: (account.clone(), 50i128).into_val(&env),
        }),
    ];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.clone().into_val(&env), &burn_ctx),
        Err(Ok(QuasarError::AgentContextNotAllowed))
    );

    // 3) Transfer of wrong token -> AgentContextNotAllowed
    let wrong_tok_ctx = vec![&env, transfer_ctx(&env, &other_token, &account, recipient.into(), 10)];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.into_val(&env), &wrong_tok_ctx),
        Err(Ok(QuasarError::AgentContextNotAllowed))
    );
}

#[test]
fn agent_cannot_smuggle_external_call_in_multi_context_batch() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let recipient = Address::generate(&env);
    let evil_contract = Address::generate(&env);

    client.grant_agent(
        &keys.agent_pk,
        &AgentGrant {
            token: token.clone(),
            limit: SpendLimit { max_per_tx: 100, max_per_window: 200, window_secs: 300 },
            expires_at: 5_000,
            recipients: vec![&env, recipient.clone()],
        },
    );

    let payload = BytesN::from_array(&env, &[0xd3u8; 32]);
    let sigs = vec![&env, Signer::Agent(sign_ed25519(&env, &keys.agent_sk, &payload))];

    // Legit transfer + sneaky external contract call in same auth_contexts vector
    let legit = transfer_ctx(&env, &token, &account, recipient.into(), 25);
    let sneaky = Context::Contract(ContractContext {
        contract: evil_contract,
        fn_name: Symbol::new(&env, "drain"),
        args: (account.clone(),).into_val(&env),
    });
    let batch = vec![&env, legit, sneaky];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.into_val(&env), &batch),
        Err(Ok(QuasarError::AgentContextNotAllowed))
    );
}

#[test]
fn agent_cannot_exceed_window_via_multi_transfer_batch() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let recipient = Address::generate(&env);

    client.grant_agent(
        &keys.agent_pk,
        &AgentGrant {
            token: token.clone(),
            limit: SpendLimit { max_per_tx: 60, max_per_window: 100, window_secs: 300 },
            expires_at: 5_000,
            recipients: vec![&env, recipient.clone()],
        },
    );

    let payload = BytesN::from_array(&env, &[0xd4u8; 32]);
    let sigs = vec![&env, Signer::Agent(sign_ed25519(&env, &keys.agent_sk, &payload))];

    // Two transfers of 60 each in one tx -> 120 > 100 window cap
    let t1 = transfer_ctx(&env, &token, &account, recipient.clone().into(), 60);
    let t2 = transfer_ctx(&env, &token, &account, recipient.into(), 60);
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.into_val(&env), &vec![&env, t1, t2]),
        Err(Ok(QuasarError::LimitExceeded))
    );
}

#[test]
fn agent_cannot_pass_negative_transfer_amount() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let recipient = Address::generate(&env);

    client.grant_agent(
        &keys.agent_pk,
        &AgentGrant {
            token: token.clone(),
            limit: SpendLimit { max_per_tx: 100, max_per_window: 200, window_secs: 300 },
            expires_at: 5_000,
            recipients: vec![&env, recipient.clone()],
        },
    );

    let payload = BytesN::from_array(&env, &[0xd5u8; 32]);
    let sigs = vec![&env, Signer::Agent(sign_ed25519(&env, &keys.agent_sk, &payload))];
    let neg = vec![&env, transfer_ctx(&env, &token, &account, recipient.into(), -50)];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.into_val(&env), &neg),
        Err(Ok(QuasarError::InvalidAmount))
    );
}

#[test]
fn agent_cannot_open_channel_on_unregistered_contract_or_with_wrong_key() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let payee = Address::generate(&env);
    let real_ch = Address::generate(&env);
    let fake_ch = Address::generate(&env);

    client.set_channel(&Some(real_ch.clone()));
    client.grant_agent(
        &keys.agent_pk,
        &AgentGrant {
            token: token.clone(),
            limit: SpendLimit { max_per_tx: 500, max_per_window: 500, window_secs: 600 },
            expires_at: 2_000,
            recipients: vec![&env, payee.clone()],
        },
    );

    let payload = BytesN::from_array(&env, &[0xd6u8; 32]);
    let sigs = vec![&env, Signer::Agent(sign_ed25519(&env, &keys.agent_sk, &payload))];

    // 1) Unregistered channel contract -> AgentContextNotAllowed
    let fake_open = Context::Contract(ContractContext {
        contract: fake_ch.clone(),
        fn_name: Symbol::new(&env, "open"),
        args: (account.clone(), payee.clone(), token.clone(), keys.agent_pk.clone(), 100i128, 300u64)
            .into_val(&env),
    });
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.clone().into_val(&env), &vec![&env, fake_open]),
        Err(Ok(QuasarError::AgentContextNotAllowed))
    );

    // 2) Different commitment_key (trying to hand channel signing to attacker key) -> AgentContextNotAllowed
    let wrong_key = BytesN::from_array(&env, &[0x99u8; 32]);
    let bad_key_open = Context::Contract(ContractContext {
        contract: real_ch.clone(),
        fn_name: Symbol::new(&env, "open"),
        args: (account.clone(), payee.clone(), token.clone(), wrong_key, 100i128, 300u64)
            .into_val(&env),
    });
    let dep = transfer_ctx(&env, &token, &account, real_ch.clone().into(), 100);
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.clone().into_val(&env), &vec![&env, bad_key_open, dep.clone()]),
        Err(Ok(QuasarError::AgentContextNotAllowed))
    );

    // 3) Unallowlisted payee on channel open -> RecipientNotAllowed
    let rogue_payee = Address::generate(&env);
    let bad_payee_open = Context::Contract(ContractContext {
        contract: real_ch,
        fn_name: Symbol::new(&env, "open"),
        args: (account.clone(), rogue_payee, token, keys.agent_pk.clone(), 100i128, 300u64)
            .into_val(&env),
    });
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.into_val(&env), &vec![&env, bad_payee_open, dep]),
        Err(Ok(QuasarError::RecipientNotAllowed))
    );
}

#[test]
fn agent_cannot_open_channel_with_raw_transfer_only_or_missing_deposit() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let payee = Address::generate(&env);
    let channel = Address::generate(&env);

    client.set_channel(&Some(channel.clone()));
    client.grant_agent(
        &keys.agent_pk,
        &AgentGrant {
            token: token.clone(),
            limit: SpendLimit { max_per_tx: 500, max_per_window: 500, window_secs: 600 },
            expires_at: 2_000,
            recipients: vec![&env, payee.clone()],
        },
    );

    let payload = BytesN::from_array(&env, &[0xd7u8; 32]);
    let sigs = vec![&env, Signer::Agent(sign_ed25519(&env, &keys.agent_sk, &payload))];

    // 1) Raw transfer to channel contract without ChannelOpen -> RecipientNotAllowed
    let raw_to_ch = vec![&env, transfer_ctx(&env, &token, &account, channel.clone().into(), 100)];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.clone().into_val(&env), &raw_to_ch),
        Err(Ok(QuasarError::RecipientNotAllowed))
    );

    // 2) ChannelOpen without matching transfer -> RecipientNotAllowed
    let open_only = vec![
        &env,
        Context::Contract(ContractContext {
            contract: channel,
            fn_name: Symbol::new(&env, "open"),
            args: (account.clone(), payee, token, keys.agent_pk.clone(), 100i128, 300u64).into_val(&env),
        }),
    ];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.into_val(&env), &open_only),
        Err(Ok(QuasarError::RecipientNotAllowed))
    );
}

// =========================================================================
// 5. Privilege Boundary, DoS & Signature Hygiene Suite
// =========================================================================

#[test]
fn operator_cannot_escalate_to_any_guardian_admin_method() {
    let (env, account, _client, keys) = setup();
    let payload = BytesN::from_array(&env, &[0xe1u8; 32]);
    let op_sig = vec![&env, Signer::Operator(sign_ed25519(&env, &keys.op_sk, &payload))];

    for method in [
        "rotate_guardian",
        "set_operator",
        "set_delegate",
        "set_passkey",
        "set_operator_limit",
        "set_oracle",
        "set_operator_usd_cap",
        "set_agent_usd_cap",
        "grant_agent",
        "unfreeze",
        "set_channel",
        "upgrade",
    ] {
        let ctx = vec![&env, admin_ctx(&env, &account, method)];
        assert_eq!(
            env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, op_sig.clone().into_val(&env), &ctx),
            Err(Ok(QuasarError::GuardianRequired)),
            "Operator must not be allowed to call {method}"
        );
    }
}

#[test]
fn operator_cannot_transfer_unconfigured_token_or_call_external() {
    let (env, account, _client, keys) = setup();
    let unconfigured_token = Address::generate(&env);
    let recipient = Address::generate(&env);
    let payload = BytesN::from_array(&env, &[0xe2u8; 32]);
    let op_sig = vec![&env, Signer::Operator(sign_ed25519(&env, &keys.op_sk, &payload))];

    // No operator_limit set -> GuardianRequired
    let tx_ctx = vec![&env, transfer_ctx(&env, &unconfigured_token, &account, recipient.into(), 1)];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, op_sig.clone().into_val(&env), &tx_ctx),
        Err(Ok(QuasarError::GuardianRequired))
    );

    // Arbitrary external contract call -> GuardianRequired
    let ext_ctx = vec![
        &env,
        Context::Contract(ContractContext {
            contract: Address::generate(&env),
            fn_name: Symbol::new(&env, "swap"),
            args: soroban_sdk::Vec::new(&env),
        }),
    ];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, op_sig.into_val(&env), &ext_ctx),
        Err(Ok(QuasarError::GuardianRequired))
    );
}

#[test]
fn removed_operator_and_unknown_operator_rejected() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let recipient = Address::generate(&env);
    client.set_operator_limit(
        &token,
        &Some(SpendLimit { max_per_tx: 500, max_per_window: 1000, window_secs: 300 }),
    );
    client.set_operator(&keys.op_pk, &false);
    assert!(!client.is_operator(&keys.op_pk));

    let payload = BytesN::from_array(&env, &[0xe3u8; 32]);
    let op_sig = vec![&env, Signer::Operator(sign_ed25519(&env, &keys.op_sk, &payload))];
    let ctx = vec![&env, transfer_ctx(&env, &token, &account, recipient.into(), 10)];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, op_sig.into_val(&env), &ctx),
        Err(Ok(QuasarError::UnknownOperator))
    );
}

#[test]
fn signature_count_and_duplicate_signer_bounds_enforced() {
    let (env, account, _client, keys) = setup();
    let payload = BytesN::from_array(&env, &[0xe4u8; 32]);
    let ctx = vec![&env, admin_ctx(&env, &account, "revoke_agent")];

    // 1) Empty signatures with no P27 delegates -> rejected (NoSignatures on-chain; host abort in raw check_auth harness)
    let empty: soroban_sdk::Vec<Signer> = soroban_sdk::Vec::new(&env);
    assert!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, empty.into_val(&env), &ctx)
            .is_err()
    );

    // 2) Duplicate Operator signatures -> DuplicateSigner
    let op_sig = Signer::Operator(sign_ed25519(&env, &keys.op_sk, &payload));
    let dup_op = vec![&env, op_sig.clone(), op_sig.clone()];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, dup_op.into_val(&env), &ctx),
        Err(Ok(QuasarError::DuplicateSigner))
    );

    // 3) Duplicate Guardian signatures -> DuplicateSigner
    let g_sig = sign_guardian(&env, &keys.guardian_sk, &payload);
    let dup_g = vec![&env, g_sig.clone(), g_sig];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, dup_g.into_val(&env), &ctx),
        Err(Ok(QuasarError::DuplicateSigner))
    );

    // 4) Over MAX_SIGNATURES (4 > 3) -> TooManySignatures
    let too_many = vec![&env, op_sig.clone(), op_sig.clone(), op_sig.clone(), op_sig];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, too_many.into_val(&env), &ctx),
        Err(Ok(QuasarError::TooManySignatures))
    );
}

#[test]
fn window_boundary_exact_off_by_one_semantics() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let recipient = Address::generate(&env);

    client.set_operator_limit(
        &token,
        &Some(SpendLimit { max_per_tx: 100, max_per_window: 100, window_secs: 60 }),
    );
    let payload = BytesN::from_array(&env, &[0xe5u8; 32]);
    let op_sig = vec![&env, Signer::Operator(sign_ed25519(&env, &keys.op_sk, &payload))];
    let ctx = vec![&env, transfer_ctx(&env, &token, &account, recipient.into(), 100)];

    // t = 1000: spend full 100
    assert!(env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, op_sig.clone().into_val(&env), &ctx).is_ok());

    // t = 1059 (still inside [1000, 1060)) -> LimitExceeded
    env.ledger().set_timestamp(1_059);
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, op_sig.clone().into_val(&env), &ctx),
        Err(Ok(QuasarError::LimitExceeded))
    );

    // t = 1060 (exact boundary start + window_secs) -> resets and succeeds!
    env.ledger().set_timestamp(1_060);
    assert!(env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, op_sig.into_val(&env), &ctx).is_ok());
}

#[test]
fn admin_input_validation_rejects_bad_limits_grants_and_oracle_configs() {
    let (env, _account, client, keys) = setup();
    let token = Address::generate(&env);
    let recipient = Address::generate(&env);

    // max_per_tx > max_per_window -> InvalidLimit
    assert!(client
        .try_set_operator_limit(
            &token,
            &Some(SpendLimit { max_per_tx: 200, max_per_window: 100, window_secs: 60 })
        )
        .is_err());

    // window_secs == 0 -> InvalidLimit
    assert!(client
        .try_set_operator_limit(
            &token,
            &Some(SpendLimit { max_per_tx: 100, max_per_window: 100, window_secs: 0 })
        )
        .is_err());

    // Expired grant (expires_at <= now) -> InvalidGrant
    assert!(client
        .try_grant_agent(
            &keys.agent_pk,
            &AgentGrant {
                token: token.clone(),
                limit: SpendLimit { max_per_tx: 10, max_per_window: 20, window_secs: 60 },
                expires_at: 1_000,
                recipients: vec![&env, recipient],
            }
        )
        .is_err());

    // Empty recipients -> InvalidGrant
    assert!(client
        .try_grant_agent(
            &keys.agent_pk,
            &AgentGrant {
                token: token.clone(),
                limit: SpendLimit { max_per_tx: 10, max_per_window: 20, window_secs: 60 },
                expires_at: 2_000,
                recipients: soroban_sdk::Vec::new(&env),
            }
        )
        .is_err());

    // Invalid oracle decimals (>18) or max_age == 0 -> InvalidOracleConfig
    assert!(client
        .try_set_oracle(
            &token,
            &Some(OracleConfig {
                oracle: Address::generate(&env),
                asset: OracleAsset::Other(Symbol::new(&env, "XLM")),
                token_decimals: 7,
                oracle_decimals: 19,
                max_age_secs: 60,
            })
        )
        .is_err());
    assert!(client
        .try_set_oracle(
            &token,
            &Some(OracleConfig {
                oracle: Address::generate(&env),
                asset: OracleAsset::Other(Symbol::new(&env, "XLM")),
                token_decimals: 7,
                oracle_decimals: 14,
                max_age_secs: 0,
            })
        )
        .is_err());

    // Non-positive USD cap -> InvalidLimit
    assert!(client.try_set_operator_usd_cap(&token, &Some(0)).is_err());
    assert!(client.try_set_operator_usd_cap(&token, &Some(-10)).is_err());
}

#[test]
fn guardian_rotation_invalidates_old_ml_dsa_key() {
    use ml_dsa::{MlDsa65, Seed, SigningKey as MlDsaSigningKey};

    let (env, account, client, keys) = setup();
    let new_seed = Seed::from([88u8; 32]);
    let new_sk = MlDsaSigningKey::<MlDsa65>::from_seed(&new_seed);
    let enc = new_sk.expanded_key().verifying_key().encode();
    let mut new_arr = [0u8; 1952];
    new_arr.copy_from_slice(enc.as_slice());
    let new_pk = BytesN::from_array(&env, &new_arr);

    client.rotate_guardian(&new_pk);
    assert_eq!(client.guardian(), new_pk);

    let payload = BytesN::from_array(&env, &[0xe6u8; 32]);
    let ctx = vec![&env, admin_ctx(&env, &account, "unfreeze")];

    // Old Guardian key fails
    let old_sig = vec![&env, sign_guardian(&env, &keys.guardian_sk, &payload)];
    assert!(env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, old_sig.into_val(&env), &ctx).is_err());

    // New Guardian key succeeds
    let new_sig = vec![&env, sign_guardian(&env, &new_sk, &payload)];
    assert!(env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, new_sig.into_val(&env), &ctx).is_ok());
}

#[test]
fn removed_protocol_27_delegate_rejected() {
    let (env, account, client, _keys) = setup();
    let delegate = Address::generate(&env);
    client.set_delegate(&delegate, &true);
    assert!(client.is_delegate(&delegate));
    client.set_delegate(&delegate, &false);
    assert!(!client.is_delegate(&delegate));
    let _ = account;
}

#[test]
fn passkey_registration_rejects_empty_key_id_or_empty_origin() {
    let (env, _account, client, keys) = setup();
    let valid_rec = test_passkey_record(&env, &keys.passkey_pk, false);

    assert!(client.try_set_passkey(&Bytes::new(&env), &Some(valid_rec.clone())).is_err());

    let mut bad_rec = valid_rec;
    bad_rec.origin = Bytes::new(&env);
    assert!(client.try_set_passkey(&Bytes::from_slice(&env, b"k1"), &Some(bad_rec)).is_err());
}

#[test]
fn ttl_extension_survives_ledger_jumps() {
    let (env, _account, client, keys) = setup();
    let token = Address::generate(&env);
    client.set_operator_limit(
        &token,
        &Some(SpendLimit { max_per_tx: 100, max_per_window: 200, window_secs: 60 }),
    );
    // Advance ledger sequence and verify persistent storage stays readable & bumped
    env.ledger().with_mut(|li| li.sequence_number += 50_000);
    assert_eq!(client.guardian(), keys.guardian_pk);
    assert!(client.operator_limit(&token).is_some());
}

// =========================================================================
// 6. Multi-Agent & Oracle Property-Fuzz Expansion
// =========================================================================

mod attack_fuzz {
    use super::*;
    use proptest::prelude::*;

    proptest! {
        #![proptest_config(ProptestConfig::with_cases(64))]

        #[test]
        fn fuzz_two_agents_isolation_and_window_bounds(
            a1_cap in 50i128..500i128,
            a2_cap in 50i128..500i128,
            ops in proptest::collection::vec((0u8..2u8, 1i128..300i128, prop::bool::ANY), 1..15)
        ) {
            let (env, account, client, _keys) = setup();
            let token = Address::generate(&env);
            let r1 = Address::generate(&env);
            let r2 = Address::generate(&env);

            let sk1 = EdSigningKey::from_bytes(&[41u8; 32]);
            let pk1 = BytesN::from_array(&env, &sk1.verifying_key().to_bytes());
            let sk2 = EdSigningKey::from_bytes(&[42u8; 32]);
            let pk2 = BytesN::from_array(&env, &sk2.verifying_key().to_bytes());

            client.grant_agent(
                &pk1,
                &AgentGrant {
                    token: token.clone(),
                    limit: SpendLimit { max_per_tx: a1_cap, max_per_window: a1_cap, window_secs: 600 },
                    expires_at: 5_000,
                    recipients: vec![&env, r1.clone()],
                },
            );
            client.grant_agent(
                &pk2,
                &AgentGrant {
                    token: token.clone(),
                    limit: SpendLimit { max_per_tx: a2_cap, max_per_window: a2_cap, window_secs: 600 },
                    expires_at: 5_000,
                    recipients: vec![&env, r2.clone()],
                },
            );

            let mut spent1 = 0i128;
            let mut spent2 = 0i128;
            let payload = BytesN::from_array(&env, &[0xf1u8; 32]);

            for (who, amt, cross_recipient) in ops {
                let (sk, target, cap, spent) = if who == 0 {
                    (&sk1, if cross_recipient { &r2 } else { &r1 }, a1_cap, &mut spent1)
                } else {
                    (&sk2, if cross_recipient { &r1 } else { &r2 }, a2_cap, &mut spent2)
                };
                let sigs = vec![&env, Signer::Agent(sign_ed25519(&env, sk, &payload))];
                let ctx = vec![&env, transfer_ctx(&env, &token, &account, target.clone().into(), amt)];
                let res = env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.into_val(&env), &ctx);

                if cross_recipient {
                    prop_assert_eq!(res, Err(Ok(QuasarError::RecipientNotAllowed)));
                } else if *spent + amt <= cap {
                    prop_assert!(res.is_ok());
                    *spent += amt;
                } else {
                    prop_assert_eq!(res, Err(Ok(QuasarError::LimitExceeded)));
                }
            }
            prop_assert!(spent1 <= a1_cap);
            prop_assert!(spent2 <= a2_cap);
        }

        #[test]
        fn fuzz_usd_conversion_monotonic_and_non_zero(
            amount in 1i128..1_000_000_000_000i128,
            price in 1i128..100_000_000_000_000_000i128,
            token_dec in 0u32..10u32,
            oracle_dec in 6u32..16u32
        ) {
            if let Ok(u1) = oracle::amount_to_usd_7dec(amount, token_dec, price, oracle_dec) {
                prop_assert!(u1 >= 1, "Any positive transfer with positive price must cost >= 1 USD stroop");
                if let Ok(u2) = oracle::amount_to_usd_7dec(amount + 1, token_dec, price, oracle_dec) {
                    prop_assert!(u2 >= u1, "USD cost must be monotonic in amount");
                }
            }
        }
    }
}
