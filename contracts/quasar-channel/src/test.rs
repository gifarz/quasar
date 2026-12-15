#![cfg(test)]
extern crate std;

use ed25519_dalek::{Signer as _, SigningKey};
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    Address, BytesN, Env,
};

use crate::{ChannelError, QuasarChannel, QuasarChannelClient};

fn sign_commitment(
    env: &Env,
    client: &QuasarChannelClient,
    sk: &SigningKey,
    id: u64,
    cumulative: i128,
) -> BytesN<64> {
    let msg = client.message(&id, &cumulative);
    let mut buf = std::vec![0u8; msg.len() as usize];
    msg.copy_into_slice(&mut buf);
    let sig = sk.sign(&buf);
    BytesN::from_array(env, &sig.to_bytes())
}

fn setup() -> (
    Env,
    QuasarChannelClient<'static>,
    Address,
    Address,
    Address,
    SigningKey,
    BytesN<32>,
) {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(10_000);

    let admin = Address::generate(&env);
    let token_addr = env.register_stellar_asset_contract_v2(admin).address();
    let funder = Address::generate(&env);
    let payee = Address::generate(&env);

    StellarAssetClient::new(&env, &token_addr).mint(&funder, &10_000);

    let ch_addr = env.register(QuasarChannel, ());
    let client = QuasarChannelClient::new(&env, &ch_addr);

    let sk = SigningKey::from_bytes(&[99u8; 32]);
    let pk = BytesN::from_array(&env, &sk.verifying_key().to_bytes());
    (env, client, token_addr, funder, payee, sk, pk)
}

#[test]
fn streaming_claim_and_close_with_refund() {
    let (env, client, token_addr, funder, payee, sk, pk) = setup();
    let token = TokenClient::new(&env, &token_addr);

    let id = client.open(&funder, &payee, &token_addr, &pk, &1_000, &300);
    assert_eq!(token.balance(&funder), 9_000);

    // Off-chain vouchers 1..10; payee settles at voucher #4 (cumulative 400)
    let sig1 = sign_commitment(&env, &client, &sk, id, 400);
    assert_eq!(client.claim(&id, &400, &sig1), 400);
    assert_eq!(token.balance(&payee), 400);

    // Stale commitment (300 < 400) is rejected
    let sig_stale = sign_commitment(&env, &client, &sk, id, 300);
    assert_eq!(
        client.try_claim(&id, &300, &sig_stale),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            ChannelError::StaleCommitment as u32
        )))
    );

    // Payee closes with final voucher #7 (cumulative 750) -> gets 350 more, funder gets 250 back
    let sig_final = sign_commitment(&env, &client, &sk, id, 750);
    let refund = client.close(&id, &750, &sig_final);
    assert_eq!(refund, 250);
    assert_eq!(token.balance(&payee), 750);
    assert_eq!(token.balance(&funder), 9_250);
    assert!(client.channel(&id).closed);
}

#[test]
fn funder_reclaims_after_expiry() {
    let (env, client, token_addr, funder, payee, sk, pk) = setup();
    let token = TokenClient::new(&env, &token_addr);

    let id = client.open(&funder, &payee, &token_addr, &pk, &500, &100);

    // Partial claim of 120
    let sig = sign_commitment(&env, &client, &sk, id, 120);
    client.claim(&id, &120, &sig);

    // Too early to reclaim
    assert_eq!(
        client.try_reclaim(&id),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            ChannelError::NotExpired as u32
        )))
    );

    // After expiry, claim fails and reclaim returns 380
    env.ledger().set_timestamp(10_100);
    let sig_late = sign_commitment(&env, &client, &sk, id, 200);
    assert_eq!(
        client.try_claim(&id, &200, &sig_late),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            ChannelError::Expired as u32
        )))
    );

    let refund = client.reclaim(&id);
    assert_eq!(refund, 380);
    assert_eq!(token.balance(&funder), 9_880);
    assert_eq!(token.balance(&payee), 120);
}
