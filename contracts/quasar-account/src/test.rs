#![cfg(test)]
extern crate std;

use ed25519_dalek::{Signer as _, SigningKey as EdSigningKey};
use ml_dsa::{MlDsa65, Seed, SigningKey as MlDsaSigningKey};
use p256::ecdsa::{signature::hazmat::PrehashSigner, Signature as P256Sig, SigningKey as P256SigningKey};
use sha2::{Digest, Sha256};
use soroban_sdk::{
    auth::{Context, ContractContext},
    testutils::{Address as _, Ledger},
    vec,
    xdr::{ContractId, Hash as XdrHash, MuxedContract, ScAddress, ScVal},
    Address, Bytes, BytesN, Env, IntoVal, MuxedAddress, Symbol, TryFromVal, Vec,
};

use crate::{
    webauthn, AgentGrant, Ed25519Signature, QuasarAccount, QuasarAccountClient, QuasarError,
    Signer, SpendLimit, WebAuthnSignature, GUARDIAN_CONTEXT,
};

struct Keys {
    guardian_sk: MlDsaSigningKey<MlDsa65>,
    guardian_pk: BytesN<1952>,
    op_sk: EdSigningKey,
    op_pk: BytesN<32>,
    agent_sk: EdSigningKey,
    agent_pk: BytesN<32>,
    passkey_sk: P256SigningKey,
    passkey_pk: BytesN<65>,
}

fn gen_keys(env: &Env) -> Keys {
    let seed = Seed::from([7u8; 32]);
    let guardian_sk = MlDsaSigningKey::<MlDsa65>::from_seed(&seed);
    let g_enc = guardian_sk.expanded_key().verifying_key().encode();
    let mut g_arr = [0u8; 1952];
    g_arr.copy_from_slice(g_enc.as_slice());

    let op_sk = EdSigningKey::from_bytes(&[11u8; 32]);
    let op_pk = BytesN::from_array(env, &op_sk.verifying_key().to_bytes());

    let agent_sk = EdSigningKey::from_bytes(&[22u8; 32]);
    let agent_pk = BytesN::from_array(env, &agent_sk.verifying_key().to_bytes());

    let passkey_sk = P256SigningKey::from_slice(&[33u8; 32]).unwrap();
    let pk_point = passkey_sk.verifying_key().to_encoded_point(false);
    let mut p_arr = [0u8; 65];
    p_arr.copy_from_slice(pk_point.as_bytes());

    Keys {
        guardian_sk,
        guardian_pk: BytesN::from_array(env, &g_arr),
        op_sk,
        op_pk,
        agent_sk,
        agent_pk,
        passkey_sk,
        passkey_pk: BytesN::from_array(env, &p_arr),
    }
}

fn sign_guardian(env: &Env, sk: &MlDsaSigningKey<MlDsa65>, payload: &BytesN<32>) -> Signer {
    let sig = sk
        .expanded_key()
        .sign_deterministic(&payload.to_array(), GUARDIAN_CONTEXT)
        .unwrap();
    let enc = sig.encode();
    let mut arr = [0u8; 3309];
    arr.copy_from_slice(enc.as_slice());
    Signer::Guardian(BytesN::from_array(env, &arr))
}

fn sign_ed25519(env: &Env, sk: &EdSigningKey, payload: &BytesN<32>) -> Ed25519Signature {
    let sig = sk.sign(&payload.to_array());
    Ed25519Signature {
        public_key: BytesN::from_array(env, &sk.verifying_key().to_bytes()),
        signature: BytesN::from_array(env, &sig.to_bytes()),
    }
}

fn sign_passkey(
    env: &Env,
    sk: &P256SigningKey,
    key_id: &[u8],
    payload: &BytesN<32>,
    flags: u8,
) -> Signer {
    let challenge = webauthn::base64url_32(&payload.to_array());
    let mut cd = std::vec::Vec::new();
    cd.extend_from_slice(b"{\"type\":\"webauthn.get\",\"challenge\":\"");
    cd.extend_from_slice(&challenge);
    cd.extend_from_slice(b"\",\"origin\":\"https://quasar.stellar.test\"}");

    let mut auth_data = [0u8; 37];
    auth_data[32] = flags;

    let cd_hash = Sha256::digest(&cd);
    let mut msg = std::vec::Vec::with_capacity(37 + 32);
    msg.extend_from_slice(&auth_data);
    msg.extend_from_slice(&cd_hash);
    let digest = Sha256::digest(&msg);

    let sig: P256Sig = sk.sign_prehash(&digest).unwrap();
    let normalized = sig.normalize_s().unwrap_or(sig);
    let mut sig_arr = [0u8; 64];
    sig_arr.copy_from_slice(&normalized.to_bytes());

    Signer::Passkey(WebAuthnSignature {
        key_id: Bytes::from_slice(env, key_id),
        authenticator_data: Bytes::from_slice(env, &auth_data),
        client_data_json: Bytes::from_slice(env, &cd),
        signature: BytesN::from_array(env, &sig_arr),
    })
}

fn transfer_ctx(
    env: &Env,
    token: &Address,
    from: &Address,
    to: MuxedAddress,
    amount: i128,
) -> Context {
    Context::Contract(ContractContext {
        contract: token.clone(),
        fn_name: Symbol::new(env, "transfer"),
        args: (from.clone(), to, amount).into_val(env),
    })
}

fn admin_ctx(env: &Env, account: &Address, fn_name: &str) -> Context {
    Context::Contract(ContractContext {
        contract: account.clone(),
        fn_name: Symbol::new(env, fn_name),
        args: Vec::new(env),
    })
}

fn muxed_contract(env: &Env, contract: &Address, id: u64) -> MuxedAddress {
    let sc_addr: ScAddress = contract.clone().try_into().unwrap();
    let cid = match sc_addr {
        ScAddress::Contract(c) => c,
        _ => panic!("expected contract address"),
    };
    let sc_val = ScVal::Address(ScAddress::MuxedContract(MuxedContract {
        id,
        contract_id: ContractId(XdrHash(cid.0 .0)),
    }));
    MuxedAddress::try_from_val(env, &soroban_sdk::Val::try_from_val(env, &sc_val).unwrap()).unwrap()
}

fn setup() -> (Env, Address, QuasarAccountClient<'static>, Keys) {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_000);
    let keys = gen_keys(&env);
    let addr = env.register(QuasarAccount, (&keys.guardian_pk, &keys.op_pk));
    let client = QuasarAccountClient::new(&env, &addr);
    (env, addr, client, keys)
}

#[test]
fn guardian_ml_dsa_65_authorizes_everything() {
    let (env, account, _client, keys) = setup();
    let payload = BytesN::from_array(&env, &[0x42u8; 32]);
    let sigs = vec![&env, sign_guardian(&env, &keys.guardian_sk, &payload)];
    let contexts = vec![&env, admin_ctx(&env, &account, "rotate_guardian")];

    let res = env.try_invoke_contract_check_auth::<QuasarError>(
        &account,
        &payload,
        sigs.into_val(&env),
        &contexts,
    );
    assert!(res.is_ok(), "ML-DSA-65 Guardian must authorize admin actions");
}

#[test]
fn guardian_ml_dsa_65_rejects_tampered_signature() {
    let (env, account, _client, _keys) = setup();
    let payload = BytesN::from_array(&env, &[0x42u8; 32]);
    let mut bad = [0u8; 3309];
    bad[0] = 0xff;
    let sigs = vec![&env, Signer::Guardian(BytesN::from_array(&env, &bad))];
    let contexts = vec![&env, admin_ctx(&env, &account, "rotate_guardian")];

    let res = env.try_invoke_contract_check_auth::<QuasarError>(
        &account,
        &payload,
        sigs.into_val(&env),
        &contexts,
    );
    assert!(res.is_err(), "Tampered ML-DSA-65 signature must be rejected");
}

#[test]
fn operator_respects_spend_limits_and_window_reset() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let recipient = Address::generate(&env);

    client.set_operator_limit(
        &token,
        &Some(SpendLimit { max_per_tx: 100, max_per_window: 150, window_secs: 60 }),
    );

    let payload = BytesN::from_array(&env, &[0x11u8; 32]);
    let sigs = vec![&env, Signer::Operator(sign_ed25519(&env, &keys.op_sk, &payload))];

    // 1) Over per-tx limit -> LimitExceeded
    let over_tx = vec![&env, transfer_ctx(&env, &token, &account, recipient.clone().into(), 101)];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.clone().into_val(&env), &over_tx),
        Err(Ok(QuasarError::LimitExceeded))
    );

    // 2) Within per-tx and window (100) -> Ok
    let tx1 = vec![&env, transfer_ctx(&env, &token, &account, recipient.clone().into(), 100)];
    assert!(env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.clone().into_val(&env), &tx1).is_ok());

    // 3) Second tx of 60 exceeds window (160 > 150) -> LimitExceeded
    let tx2 = vec![&env, transfer_ctx(&env, &token, &account, recipient.clone().into(), 60)];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.clone().into_val(&env), &tx2),
        Err(Ok(QuasarError::LimitExceeded))
    );

    // 4) Advance past window -> resets and succeeds!
    env.ledger().set_timestamp(1_061);
    assert!(env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.clone().into_val(&env), &tx2).is_ok());

    // 5) Operator may call revoke_agent (kill switch) but NOT rotate_guardian
    let kill = vec![&env, admin_ctx(&env, &account, "revoke_agent")];
    assert!(env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.clone().into_val(&env), &kill).is_ok());

    let escalate = vec![&env, admin_ctx(&env, &account, "rotate_guardian")];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.into_val(&env), &escalate),
        Err(Ok(QuasarError::GuardianRequired))
    );
}

#[test]
fn passkey_webauthn_verifies_and_enforces_flags() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let recipient = Address::generate(&env);

    client.set_passkey(&Bytes::from_slice(&env, b"yubikey-1"), &Some(keys.passkey_pk.clone()));
    client.set_operator_limit(
        &token,
        &Some(SpendLimit { max_per_tx: 500, max_per_window: 1000, window_secs: 300 }),
    );

    let payload = BytesN::from_array(&env, &[0x22u8; 32]);
    let ctx = vec![&env, transfer_ctx(&env, &token, &account, recipient.into(), 250)];

    // Valid WebAuthn assertion (UP flag = 0x01)
    let ok_sig = vec![&env, sign_passkey(&env, &keys.passkey_sk, b"yubikey-1", &payload, 0x01)];
    assert!(env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, ok_sig.into_val(&env), &ctx).is_ok());

    // Missing User Present flag -> InvalidWebAuthn
    let bad_flag = vec![&env, sign_passkey(&env, &keys.passkey_sk, b"yubikey-1", &payload, 0x00)];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, bad_flag.into_val(&env), &ctx),
        Err(Ok(QuasarError::InvalidWebAuthn))
    );
}

#[test]
fn agent_firewall_supports_cap0084_muxed_contract_and_blocks_escapes() {
    let (env, account, client, keys) = setup();
    let token = Address::generate(&env);
    let vendor_contract = env.register(QuasarAccount, (&keys.guardian_pk, &keys.op_pk));
    let rogue = Address::generate(&env);

    client.grant_agent(
        &keys.agent_pk,
        &AgentGrant {
            token: token.clone(),
            limit: SpendLimit { max_per_tx: 50, max_per_window: 100, window_secs: 60 },
            expires_at: 2_000,
            recipients: vec![&env, vendor_contract.clone()],
        },
    );

    let payload = BytesN::from_array(&env, &[0x33u8; 32]);
    let sigs = vec![&env, Signer::Agent(sign_ed25519(&env, &keys.agent_sk, &payload))];

    // 1) Pay allowlisted vendor via CAP-0084 W... muxed contract address (invoice #42) -> Ok!
    let muxed_invoice = muxed_contract(&env, &vendor_contract, 42);
    assert_eq!(muxed_invoice.id(), Some(42));
    let ctx_muxed = vec![&env, transfer_ctx(&env, &token, &account, muxed_invoice, 40)];
    assert!(env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.clone().into_val(&env), &ctx_muxed).is_ok());

    // 2) Pay non-allowlisted address -> RecipientNotAllowed
    let ctx_rogue = vec![&env, transfer_ctx(&env, &token, &account, rogue.into(), 10)];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.clone().into_val(&env), &ctx_rogue),
        Err(Ok(QuasarError::RecipientNotAllowed))
    );

    // 3) Expired grant -> AgentExpired
    env.ledger().set_timestamp(2_000);
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.clone().into_val(&env), &ctx_muxed),
        Err(Ok(QuasarError::AgentExpired))
    );

    // 4) Revoke agent -> UnknownAgent
    env.ledger().set_timestamp(1_500);
    client.revoke_agent(&keys.agent_pk);
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.into_val(&env), &ctx_muxed),
        Err(Ok(QuasarError::UnknownAgent))
    );
}

#[test]
fn agent_can_open_channel_only_within_grant() {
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

    let payload = BytesN::from_array(&env, &[0x55u8; 32]);
    let sigs = vec![&env, Signer::Agent(sign_ed25519(&env, &keys.agent_sk, &payload))];

    let open_ctx = Context::Contract(ContractContext {
        contract: channel.clone(),
        fn_name: Symbol::new(&env, "open"),
        args: (account.clone(), payee.clone(), token.clone(), keys.agent_pk.clone(), 400i128, 500u64)
            .into_val(&env),
    });
    let deposit_ctx = transfer_ctx(&env, &token, &account, channel.clone().into(), 400);

    // Valid channel open + deposit
    let ok_ctxs = vec![&env, open_ctx, deposit_ctx.clone()];
    assert!(env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.clone().into_val(&env), &ok_ctxs).is_ok());

    // Channel TTL outlives grant (1000 + 1500 > 2000) -> AgentContextNotAllowed
    let bad_ttl_ctx = Context::Contract(ContractContext {
        contract: channel.clone(),
        fn_name: Symbol::new(&env, "open"),
        args: (account.clone(), payee, token, keys.agent_pk.clone(), 100i128, 1_500u64)
            .into_val(&env),
    });
    let bad_ctxs = vec![&env, bad_ttl_ctx, deposit_ctx];
    assert_eq!(
        env.try_invoke_contract_check_auth::<QuasarError>(&account, &payload, sigs.into_val(&env), &bad_ctxs),
        Err(Ok(QuasarError::AgentContextNotAllowed))
    );
}
