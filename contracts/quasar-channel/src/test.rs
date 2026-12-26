#![cfg(test)]
extern crate std;

use ed25519_dalek::{Signer as _, SigningKey};
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    Address, BytesN, Env,
};

use crate::{ChannelError, QuasarChannel, QuasarChannelClient};

pub(crate) fn sign_commitment(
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

pub(crate) fn setup() -> (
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

#[test]
fn channel_rejects_cross_network_replayed_commitment() {
    let (env, client, token_addr, funder, payee, sk, pk) = setup();
    env.ledger().with_mut(|li| li.network_id = [1u8; 32]);

    let id = client.open(&funder, &payee, &token_addr, &pk, &500, &300);
    let sig_net_a = sign_commitment(&env, &client, &sk, id, 250);

    // Switch network_id -> replayed commitment from Network A must fail!
    env.ledger().with_mut(|li| li.network_id = [2u8; 32]);
    assert!(client.try_claim(&id, &250, &sig_net_a).is_err());
}

mod fuzz {
    use super::*;
    use proptest::prelude::*;

    proptest! {
        #![proptest_config(ProptestConfig::with_cases(48))]

        #[test]
        fn fuzz_channel_conservation_of_funds(
            deposit in 10i128..1_000_000i128,
            vouchers in proptest::collection::vec(0i128..1_200_000i128, 1..12),
            expire_instead_of_close in proptest::bool::ANY
        ) {
            let (env, client, token_addr, funder, payee, sk, pk) = setup();
            let token = TokenClient::new(&env, &token_addr);
            StellarAssetClient::new(&env, &token_addr).mint(&funder, &deposit);
            let total_supply = token.balance(&funder);

            let id = client.open(&funder, &payee, &token_addr, &pk, &deposit, &300);
            let mut highest_claimed = 0i128;

            for v in vouchers {
                let sig = sign_commitment(&env, &client, &sk, id, v);
                let res = client.try_claim(&id, &v, &sig);
                if v >= highest_claimed && v <= deposit {
                    prop_assert!(res.is_ok());
                    highest_claimed = v;
                } else {
                    prop_assert!(res.is_err());
                }
                // Conservation invariant holds at every intermediate step
                prop_assert_eq!(
                    token.balance(&funder) + token.balance(&payee) + token.balance(&client.address),
                    total_supply
                );
            }

            if expire_instead_of_close {
                env.ledger().set_timestamp(10_500);
                let refund = client.reclaim(&id);
                prop_assert_eq!(refund, deposit - highest_claimed);
            } else {
                let sig_close = sign_commitment(&env, &client, &sk, id, highest_claimed);
                let refund = client.close(&id, &highest_claimed, &sig_close);
                prop_assert_eq!(refund, deposit - highest_claimed);
            }

            // Final conservation: zero dust stranded in channel contract!
            prop_assert_eq!(token.balance(&client.address), 0);
            prop_assert_eq!(token.balance(&funder) + token.balance(&payee), total_supply);
        }
    }
}
