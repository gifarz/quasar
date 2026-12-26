//! Comprehensive security, replay, boundary & conservation tests for QuasarChannel.
#![cfg(test)]
extern crate std;

use ed25519_dalek::{Signer as _, SigningKey};
use soroban_sdk::{
    testutils::Ledger,
    token::TokenClient,
    BytesN, Error,
};

use crate::{
    test::{setup, sign_commitment},
    ChannelError, QuasarChannel, QuasarChannelClient,
};

fn cerr(e: ChannelError) -> Error {
    Error::from_contract_error(e as u32)
}

#[test]
fn open_rejects_zero_and_negative_deposit() {
    let (_env, client, token_addr, funder, payee, _sk, pk) = setup();
    assert_eq!(
        client.try_open(&funder, &payee, &token_addr, &pk, &0, &300),
        Err(Ok(cerr(ChannelError::InvalidAmount)))
    );
    assert_eq!(
        client.try_open(&funder, &payee, &token_addr, &pk, &-50, &300),
        Err(Ok(cerr(ChannelError::InvalidAmount)))
    );
}

#[test]
fn open_rejects_zero_and_excessive_ttl() {
    let (_env, client, token_addr, funder, payee, _sk, pk) = setup();
    assert_eq!(
        client.try_open(&funder, &payee, &token_addr, &pk, &100, &0),
        Err(Ok(cerr(ChannelError::InvalidTtl)))
    );
    let too_long = 30 * 24 * 3600 + 1;
    assert_eq!(
        client.try_open(&funder, &payee, &token_addr, &pk, &100, &too_long),
        Err(Ok(cerr(ChannelError::InvalidTtl)))
    );
}

#[test]
fn claim_rejects_exceeding_deposit() {
    let (env, client, token_addr, funder, payee, sk, pk) = setup();
    let id = client.open(&funder, &payee, &token_addr, &pk, &500, &300);
    let sig = sign_commitment(&env, &client, &sk, id, 501);
    assert_eq!(
        client.try_claim(&id, &501, &sig),
        Err(Ok(cerr(ChannelError::ExceedsDeposit)))
    );
}

#[test]
fn claim_rejects_negative_cumulative_as_stale() {
    let (env, client, token_addr, funder, payee, sk, pk) = setup();
    let id = client.open(&funder, &payee, &token_addr, &pk, &500, &300);
    let sig = sign_commitment(&env, &client, &sk, id, -10);
    assert_eq!(
        client.try_claim(&id, &-10, &sig),
        Err(Ok(cerr(ChannelError::StaleCommitment)))
    );
}

#[test]
fn claim_rejects_wrong_channel_id_replay() {
    let (env, client, token_addr, funder, payee, sk, pk) = setup();
    let id0 = client.open(&funder, &payee, &token_addr, &pk, &500, &300);
    let id1 = client.open(&funder, &payee, &token_addr, &pk, &500, &300);
    assert_ne!(id0, id1);

    let sig_id0 = sign_commitment(&env, &client, &sk, id0, 200);
    // Replaying channel 0's signature against channel 1 must fail!
    assert!(client.try_claim(&id1, &200, &sig_id0).is_err());
}

#[test]
fn claim_rejects_cross_contract_replay() {
    let (env, client_a, token_addr, funder, payee, sk, pk) = setup();
    let ch_b_addr = env.register(QuasarChannel, ());
    let client_b = QuasarChannelClient::new(&env, &ch_b_addr);

    let id_a = client_a.open(&funder, &payee, &token_addr, &pk, &500, &300);
    let id_b = client_b.open(&funder, &payee, &token_addr, &pk, &500, &300);
    assert_eq!(id_a, id_b);

    let sig_a = sign_commitment(&env, &client_a, &sk, id_a, 250);
    // Signature for contract A must not verify on contract B!
    assert!(client_b.try_claim(&id_b, &250, &sig_a).is_err());
}

#[test]
fn claim_rejects_forged_signature_and_wrong_signer() {
    let (env, client, token_addr, funder, payee, _sk, pk) = setup();
    let id = client.open(&funder, &payee, &token_addr, &pk, &500, &300);

    let attacker = SigningKey::from_bytes(&[77u8; 32]);
    let forged = sign_commitment(&env, &client, &attacker, id, 100);
    assert!(client.try_claim(&id, &100, &forged).is_err());

    let zero_sig = BytesN::from_array(&env, &[0u8; 64]);
    assert!(client.try_claim(&id, &100, &zero_sig).is_err());
}

#[test]
fn double_close_and_post_close_claim_and_reclaim_rejected() {
    let (env, client, token_addr, funder, payee, sk, pk) = setup();
    let id = client.open(&funder, &payee, &token_addr, &pk, &500, &300);
    let sig = sign_commitment(&env, &client, &sk, id, 200);
    assert_eq!(client.close(&id, &200, &sig), 300);

    // Double close -> Closed
    assert_eq!(
        client.try_close(&id, &200, &sig),
        Err(Ok(cerr(ChannelError::Closed)))
    );

    // Claim after close -> Closed
    let sig_more = sign_commitment(&env, &client, &sk, id, 300);
    assert_eq!(
        client.try_claim(&id, &300, &sig_more),
        Err(Ok(cerr(ChannelError::Closed)))
    );

    // Reclaim after close (even after expiry) -> Closed
    env.ledger().set_timestamp(20_000);
    assert_eq!(
        client.try_reclaim(&id),
        Err(Ok(cerr(ChannelError::Closed)))
    );
}

#[test]
fn close_with_zero_cumulative_refunds_full_deposit() {
    let (env, client, token_addr, funder, payee, sk, pk) = setup();
    let token = TokenClient::new(&env, &token_addr);
    let id = client.open(&funder, &payee, &token_addr, &pk, &750, &300);
    assert_eq!(token.balance(&funder), 9_250);

    let sig0 = sign_commitment(&env, &client, &sk, id, 0);
    let refund = client.close(&id, &0, &sig0);
    assert_eq!(refund, 750);
    assert_eq!(token.balance(&funder), 10_000);
    assert_eq!(token.balance(&payee), 0);
    assert_eq!(token.balance(&client.address), 0);
}

#[test]
fn close_with_full_deposit_pays_all_and_refunds_zero() {
    let (env, client, token_addr, funder, payee, sk, pk) = setup();
    let token = TokenClient::new(&env, &token_addr);
    let id = client.open(&funder, &payee, &token_addr, &pk, &600, &300);

    let sig_full = sign_commitment(&env, &client, &sk, id, 600);
    let refund = client.close(&id, &600, &sig_full);
    assert_eq!(refund, 0);
    assert_eq!(token.balance(&payee), 600);
    assert_eq!(token.balance(&funder), 9_400);
    assert_eq!(token.balance(&client.address), 0);
}

#[test]
fn close_after_expiry_fails_while_reclaim_succeeds() {
    let (env, client, token_addr, funder, payee, sk, pk) = setup();
    let id = client.open(&funder, &payee, &token_addr, &pk, &500, &100);

    // Exact expiry boundary (10_000 + 100 = 10_100)
    env.ledger().set_timestamp(10_100);
    let sig = sign_commitment(&env, &client, &sk, id, 100);
    assert_eq!(
        client.try_close(&id, &100, &sig),
        Err(Ok(cerr(ChannelError::Expired)))
    );
    assert_eq!(client.reclaim(&id), 500);
    // Double reclaim -> Closed
    assert_eq!(
        client.try_reclaim(&id),
        Err(Ok(cerr(ChannelError::Closed)))
    );
}

#[test]
fn reclaim_one_second_before_expiry_fails() {
    let (env, client, token_addr, funder, payee, _sk, pk) = setup();
    let id = client.open(&funder, &payee, &token_addr, &pk, &500, &100);

    env.ledger().set_timestamp(10_099);
    assert_eq!(
        client.try_reclaim(&id),
        Err(Ok(cerr(ChannelError::NotExpired)))
    );
}

#[test]
fn non_existent_channel_returns_not_found() {
    let (env, client, _token_addr, _funder, _payee, sk, _pk) = setup();
    let dummy_sig = BytesN::from_array(&env, &sk.sign(b"x").to_bytes());
    assert_eq!(
        client.try_channel(&999),
        Err(Ok(cerr(ChannelError::NotFound)))
    );
    assert_eq!(
        client.try_claim(&999, &10, &dummy_sig),
        Err(Ok(cerr(ChannelError::NotFound)))
    );
    assert_eq!(
        client.try_reclaim(&999),
        Err(Ok(cerr(ChannelError::NotFound)))
    );
}

#[test]
fn idempotent_same_cumulative_claim_pays_zero_without_error() {
    let (env, client, token_addr, funder, payee, sk, pk) = setup();
    let token = TokenClient::new(&env, &token_addr);
    let id = client.open(&funder, &payee, &token_addr, &pk, &500, &300);

    let sig = sign_commitment(&env, &client, &sk, id, 250);
    assert_eq!(client.claim(&id, &250, &sig), 250);
    assert_eq!(client.claim(&id, &250, &sig), 0);
    assert_eq!(token.balance(&payee), 250);
}

#[test]
fn multiple_concurrent_channels_stay_isolated() {
    let (env, client, token_addr, funder, payee, sk, pk) = setup();
    let token = TokenClient::new(&env, &token_addr);
    let id0 = client.open(&funder, &payee, &token_addr, &pk, &400, &300);
    let id1 = client.open(&funder, &payee, &token_addr, &pk, &600, &300);

    let s0 = sign_commitment(&env, &client, &sk, id0, 150);
    let s1 = sign_commitment(&env, &client, &sk, id1, 450);
    assert_eq!(client.close(&id0, &150, &s0), 250);
    assert!(!client.channel(&id1).closed);
    assert_eq!(client.close(&id1, &450, &s1), 150);
    assert_eq!(token.balance(&payee), 600);
    assert_eq!(token.balance(&funder), 9_400);
    assert_eq!(token.balance(&client.address), 0);
}
