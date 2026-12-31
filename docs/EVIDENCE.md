# Evidence

Everything below is reproducible from a clean clone without keys or new transactions, except where marked **live demo** (which needs a Testnet RPC and creates fresh friendbot-funded contracts).

## Re-check in one minute

```bash
npm install
npm run verify:proofs     # 22 checks: contracts, WASM hashes, vault state, W… invoice, 17 txs
cargo test --workspace    # 65 tests: 46 quasar-account + 19 quasar-channel
stellar contract build --optimize   # builds the contracts (34,792 B and 7,748 B)
```

| Check | Result (2026-12-31, local run; CI green) |
|---|---|
| `npm run verify:proofs` | **22 passed, 0 failed** (read-only, 0 txs sent) |
| `cargo test --workspace` | **46 passed** (`quasar-account`) + **19 passed** (`quasar-channel`) = **65/65** |
| `npm run test:mpp:offline` | 3/3 MPP + edge-security checks pass (HTTP 402, sandbox voucher, allowlist/kill-flag/KV binding) |
| `stellar contract build --optimize` | `quasar_account.wasm` 34,792 B `e0db7eb2…3f9e`; `quasar_channel.wasm` 7,748 B `0b15c9f4…fc69` — matched the deployed on-chain hashes on the build machine (see note below) |
| Live app | [usequasar.pages.dev](https://usequasar.pages.dev) (HTTP 200); 4 live Soroban-RPC `__check_auth` attacks + 1 compliant control in ~1 s, no wallet |
| Demo video | [2:46 on YouTube](https://www.youtube.com/watch?v=AVn-yBk2abI) |

## Deployed contracts (Stellar Testnet)

Manifest: [`deployments/testnet.json`](../deployments/testnet.json) · deployed 2026-12-26.

| Contract | Testnet ID | WASM SHA-256 |
|---|---|---|
| **QuasarAccount v3** — featured proof vault (`50.00 USDC + 46.50 XLM`) | `CDND5M3GKDYZCCCYS7NTGGPP5PTAIPXGL5BNJLYQY5CO4B7KV6BDCXRD` | `e0db7eb29c53b21fdc2fec66d470156a29b49eeda77de1fe40f7e3691a7d3f9e` |
| **QuasarAccount v3** — zero-balance public RPC attack-probe vault | `CDZWY5OO7DZ723V3CYRRSHBZG7HCENKEYC2PSC74TBIBLRSRG2XGCFWE` | `e0db7eb29c53b21fdc2fec66d470156a29b49eeda77de1fe40f7e3691a7d3f9e` |
| **QuasarChannel v2** | `CB7FAKHHYCCOV27BEPIB6ZHL25HP25R5S6P4H3T6FDGUG3XGJOTSASFM` | `0b15c9f45602ce6af6aa43f6d103a150e6e8bb8cedc53d077f9e6bb291a4fc69` |
| **VendorContract** (`W…` target) | `CAZG2LQ5XFMA6DFLXZ6AMKH34B4UK2RVURHN6BASMB5U6ELIFCY7PJXD` | — |
| **Reflector SEP-40 Oracle** (live) | `CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63` | — |
| XLM SAC | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` | — |

CAP-0084 muxed invoice example: `WAZG2LQ5XFMA6DFLXZ6AMKH34B4UK2RVURHN6BASMB5U6ELIFCY7OAAAAAAAAAAAFLQ4Y` → `CAZG2LQ5XFMA…7PJXD` + virtual id `#42`, reconciled at ledger `6447695`.

## The 17-transaction proof

Produced by `npm run demo` (`scripts/demo-e2e.ts`) on 2026-12-26; every hash is checked by `npm run verify:proofs` against Horizon Testnet. Links use Stellar Expert (`/testnet/tx/<hash>`).

| # | Action | What it proves | Transaction |
|---:|---|---|---|
| 1 | Fund treasury | 50 XLM native SAC deposit into `QuasarAccount` v3 | [`216aacb6…abc242`](https://stellar.expert/explorer/testnet/tx/216aacb692b50a89fcb74f497f0d1866ef54c08d112e9add4e861ef07babc242) · ledger 6447682 |
| 2 | `set_channel` | CAP-0087 **ML-DSA-65** Guardian auth | [`3d3c57bd…0303b3`](https://stellar.expert/explorer/testnet/tx/3d3c57bd67d2de2d4ef24b1253bbe3d3cf868f0c66f6bf77cc642aed960303b3) · 6447683 |
| 3 | `set_operator_limit` | ML-DSA-65 Guardian auth | [`c2dd8b5b…5b660a`](https://stellar.expert/explorer/testnet/tx/c2dd8b5b43337c0dcc6682cb94f91cd3dd28f849b9fdea809c964f5f8e5b660a) · 6447685 |
| 4 | `set_oracle` (SEP-40) | ML-DSA-65 Guardian binds the live Reflector XLM/USD feed | [`a7b54a13…ba1004`](https://stellar.expert/explorer/testnet/tx/a7b54a13082ee36f950e82725fefd95b36aa6453c09566abbe7dcdc615ba1004) · 6447686 |
| 5 | `set_operator_usd_cap` | ML-DSA-65 Guardian sets a $50.00/h USD policy guard | [`9a8b317d…be89cb`](https://stellar.expert/explorer/testnet/tx/9a8b317dd8cbcd1da84ef6f955b1f168870b2bef7fcf5803442b2c772ebe89cb) · 6447688 |
| 6 | `set_passkey` (RP-bound) | ML-DSA-65 Guardian registers a `rpIdHash` + `origin` + `UV` passkey | [`184cda43…2fc2b3`](https://stellar.expert/explorer/testnet/tx/184cda4316e3791994b4a618514880246adfb7cbd76b868a92a1454ed92fc2b3) · 6447689 |
| 7 | `set_delegate` | ML-DSA-65 Guardian registers a Protocol 27 delegate | [`37931e3c…0e8fd9`](https://stellar.expert/explorer/testnet/tx/37931e3c2f6989c4cb14f6ce3000412af3df3ae751ed5b8075f8ae0d750e8fd9) · 6447690 |
| 8 | `grant_agent` | ML-DSA-65 Guardian delegates a scoped agent policy | [`bc6df2b6…7644bb`](https://stellar.expert/explorer/testnet/tx/bc6df2b646ab7761fc9ff95996160965ad94d127a442e0d4b5be44fbbe7644bb) · 6447691 |
| 9 | `set_agent_usd_cap` | ML-DSA-65 Guardian sets a $5.00/h agent USD cap | [`02eb7856…456334`](https://stellar.expert/explorer/testnet/tx/02eb785681d2431f6429a1cfa432c2103fd89a8ca658ec6a00c3c9ff1a456334) · 6447692 |
| 10 | Passkey transfer | RP-bound WebAuthn `secp256r1` operator payment + live SEP-40 USD guard (spoofed origin rejected in demo) | [`5ec92dd1…9788d4`](https://stellar.expert/explorer/testnet/tx/5ec92dd143884c59075ac96cb7ac4760ea313990b27c05400030255a479788d4) · 6447693 |
| 11 | Delegated transfer | Protocol 27 `AddressWithDelegates` + live SEP-40 USD guard ($0.0577 metered) | [`2c5d3eb0…0beb18`](https://stellar.expert/explorer/testnet/tx/2c5d3eb0e21fc331c87c126f243ab4410b8928b4c73a2567ad4d0ef3f40beb18) · 6447694 |
| 12 | Muxed `W…` payment | CAP-0084 `WAZG2L…FLQ4Y` + `to_muxed_id=42` SAC event reconciled | [`9e1d1126…970cac`](https://stellar.expert/explorer/testnet/tx/9e1d11265467a4b9ee2e17ff0b87e5582228dade620c1ea2c65a2472ea970cac) · 6447695 |
| 13 | `channel.open` | Exact-matched agent escrow: 5.0 XLM into `QuasarChannel` v2 | [`f545bdb6…f404b6`](https://stellar.expert/explorer/testnet/tx/f545bdb6e9f55809698e9f22c3c1f1819be703d69b3eeffe213e81f231f404b6) · 6447696 |
| 14 | `channel.close` | 25 network-bound vouchers settled (2.5 XLM paid, 2.5 XLM refunded) | [`c81216db…4ac435`](https://stellar.expert/explorer/testnet/tx/c81216db628027393d190230b0869770bdad5b1cf67ea19b33f8237de94ac435) · 6447697 |
| 15 | `freeze` | Operator emergency freeze (blocks agent transfer; operator cannot `unfreeze`) | [`0fc72ea1…599e4a`](https://stellar.expert/explorer/testnet/tx/0fc72ea1733d62357541e6098a6ae7af0a16d26d3b65968c1f7377ee29599e4a) · 6447698 |
| 16 | `unfreeze` (ML-DSA-65) | Post-quantum Guardian restores vault operations | [`4004022b…f8b82d`](https://stellar.expert/explorer/testnet/tx/4004022b2013c6d00d3ba8e83a1499bfc4fe181ea57c18c90a1baca7c6f8b82d) · 6447700 |
| 17 | `revoke_agent` | Operator kill switch (final balance 46.50 XLM) | [`e411eaee…38a4f9`](https://stellar.expert/explorer/testnet/tx/e411eaee0521438efdf1a872d3d623a51cc2203dcc65df8a74f414297a38a4f9) · 6447701 |

Each transaction was verified with `tx.successful === true` on `horizon-testnet.stellar.org`. The `deployments/testnet.json` file also records the deploy timestamp and WASM hashes used by the verifier.

## Test suite (65 tests)

| File | Tests | Focus |
|---|---:|---|
| `contracts/quasar-account/src/test.rs` | 10 | Happy paths: Guardian ML-DSA-65, operator windows, passkey, agent firewall + CAP-0084, channel grant, P27 delegates, hybrid signatures, `fuzz_spend_window_invariants` |
| `contracts/quasar-account/src/test_attacks.rs` | 35 | Adversarial suite: WebAuthn spoofing/JSON injection, SEP-40 fail-closed, freeze asymmetry, allowlist/multi-context smuggling, privilege escalation, rotation, TTL jumps, 2 `proptest` fuzzers |
| `contracts/quasar-account/src/webauthn.rs` | 1 | WebAuthn client-data unit test |
| `contracts/quasar-channel/src/test.rs` | 4 | Streaming claim + close + refund, expiry reclaim, cross-network replay, `fuzz_channel_conservation_of_funds` |
| `contracts/quasar-channel/src/test_security.rs` | 15 | Deposit/ttl bounds, stale/negative cumulative, wrong channel id, cross-contract replay, forged signer, double close, post-close claim/reclaim, idempotent claims, channel isolation |

### Invariant → test map (selection of the 35 adversarial tests)

| Invariant | Tests (`test_attacks.rs`) |
|---|---|
| WebAuthn material is RP-ID, origin and UV bound; duplicate JSON keys rejected | `webauthn_rejects_wrong_rp_id_hash`, `webauthn_rejects_spoofed_origin_and_subdomain_suffix`, `webauthn_enforces_user_verified_flag_when_required`, `webauthn_rejects_duplicate_challenge_json_key_injection`, `webauthn_rejects_duplicate_type_and_origin_json_keys`, `webauthn_rejects_truncated_authenticator_data`, `webauthn_rejects_oversized_client_data_json`, `webauthn_rejects_unknown_or_removed_passkey` |
| SEP-40 USD cap is fail-closed, ceiling-rounded, window-bounded | `sep40_usd_cap_enforces_real_dollar_limit_and_window_reset`, `sep40_oracle_fails_closed_when_stale`, `sep40_oracle_fails_closed_when_price_missing_or_negative`, `sep40_usd_cap_without_configured_oracle_fails_closed`, `sep40_usd_conversion_rounds_up_to_prevent_dust_bypass`, `sep40_oracle_rejects_future_timestamp_spoofing`, `window_boundary_exact_off_by_one_semantics`, `fuzz_usd_conversion_monotonic_and_non_zero` |
| Freeze stops every lower tier; only Guardian can unfreeze | `operator_can_freeze_and_blocks_all_operator_and_agent_spends`, `passkey_operator_blocked_while_frozen` |
| Agent cannot escape its grant (allowlist, token, batch, channel) | `agent_cannot_bypass_allowlist_using_unallowlisted_w_muxed_contract`, `agent_cannot_call_token_approve_or_burn_or_wrong_token`, `agent_cannot_smuggle_external_call_in_multi_context_batch`, `agent_cannot_exceed_window_via_multi_transfer_batch`, `agent_cannot_pass_negative_transfer_amount`, `agent_cannot_open_channel_on_unregistered_contract_or_with_wrong_key`, `agent_cannot_open_channel_with_raw_transfer_only_or_missing_deposit` |
| Tier separation, rotation and input bounds | `operator_cannot_escalate_to_any_guardian_admin_method`, `operator_cannot_transfer_unconfigured_token_or_call_external`, `removed_operator_and_unknown_operator_rejected`, `signature_count_and_duplicate_signer_bounds_enforced`, `admin_input_validation_rejects_bad_limits_grants_and_oracle_configs`, `guardian_rotation_invalidates_old_ml_dsa_key`, `removed_protocol_27_delegate_rejected`, `passkey_registration_rejects_empty_key_id_or_empty_origin`, `ttl_extension_survives_ledger_jumps`, `fuzz_two_agents_isolation_and_window_bounds` |

## Rebuilding the WASM (and a caveat)

`cargo test --workspace` and `stellar contract build --optimize` were run locally with Rust 1.95.0 and Stellar CLI 30.0.1 on 2026-12-31. The optimized outputs matched the deployed hashes exactly:

```text
e0db7eb29c53b21fdc2fec66d470156a29b49eeda77de1fe40f7e3691a7d3f9e  34792  target/wasm32v1-none/release/quasar_account.wasm
0b15c9f45602ce6af6aa43f6d103a150e6e8bb8cedc53d077f9e6bb291a4fc69   7748  target/wasm32v1-none/release/quasar_channel.wasm
```

**Caveat — builds are not bit-identical across platforms.** GitHub's Ubuntu runner with Rust 1.95.0 produces the same optimized sizes (34,792 B / 7,748 B) but different SHA-256 digests (`8b66fc81…` / `77856eaf…`), even without embedded build paths; only the original Windows toolchain reproduced the deployed hashes. CI therefore builds the contracts from source but does not enforce bit-equality. What is enforced on every push and every 12 hours is `verify:proofs` in `testnet-verify.yml`, which checks that the **on-chain** WASM hash of each deployed contract equals the hash in `deployments/testnet.json` — i.e. the deployed bytecode is the code recorded in the manifest. To reproduce the exact deployed bytes yourself, use Rust 1.95.0 + Stellar CLI 30.0.1 and compare against the manifest.

## CI and live verification

- [`ci.yml`](../.github/workflows/ci.yml): Rust tests (65/65) → optimized WASM build → hash equality with `deployments/testnet.json`; TypeScript typecheck; offline edge-security checks; web build.
- [`testnet-verify.yml`](../.github/workflows/testnet-verify.yml): `verify:proofs`, `test:mpp`, `test:mcp` against live Testnet RPC on every push to `main` and every 12 hours.
- Run history: [github.com/gifarz/quasar/actions](https://github.com/gifarz/quasar/actions).

## What this evidence does not show

- No external audit, no mainnet deployment, no third-party users or pilots yet (see [LIMITS.md](LIMITS.md)).
- The in-browser attack lab uses the testnet RPC and the deployed probe vault; “4 attacks + 1 control” are the browser flows, while the full adversarial matrix lives in `cargo test` (not all 35 are replayed in the browser).
- Timings in the video were recorded on the author's machine; the verifier and tests do not claim latency numbers.
