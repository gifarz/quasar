# Limits, quantum posture and what is not built yet

Quasar is a hackathon-stage reference implementation deployed on **Stellar Testnet**. It has not been audited and must not hold Mainnet value.

## Quantum posture

| Tier | Key / auth mechanism | Quantum posture | Blast-radius containment |
|---|---|---|---|
| **Guardian root** | CAP-0087 `ML-DSA-65` (FIPS 204) | **Post-quantum** | Full policy, oracle binding, `unfreeze()`, rotation, upgrade (`1,952 B` pubkey, `3,309 B` signature) |
| **Operator tier** | RP-bound WebAuthn `secp256r1` passkey, Protocol 27 `delegate_auth`, Ed25519 | Classical | Rolling token + SEP-40 USD caps, `revoke_agent`, `freeze()` only (cannot `unfreeze`, cannot reach Guardian admin or upgrade) |
| **AI agent tier** | Scoped Ed25519 session key (`packages/mcp`) | Classical | One token, rolling token + USD caps, expiry, exact channel-deposit match, base-address allowlist |
| **Channel vouchers** | Off-chain Ed25519 cumulative commitments (`quasar-channel-v2`) | Classical | Bounded by channel escrow deposit and expiry; bound to network, contract and channel id |

So "post-quantum" applies to the root of trust, not to every signature. The classical tiers are deliberate (hardware passkeys and delegated wallets are classical today) and are contained by on-chain limits, freeze and revocation. Roadmap: move operators/agents to PQ primitives as native PQ WebAuthn and classic-account PQ signers roll out on Stellar.

## Known limitations (hackathon scope)

- **Testnet only, no audit.** The contract is unaudited; production use needs an external security review.
- **Single-key Guardian governance, no timelock or threshold.** `rotate_guardian()` and `upgrade()` authorize immediately with one ML-DSA-65 signature. A production treasury should use an M-of-N ML-DSA-65 threshold and an upgrade timelock.
- **Demo keys live in `localStorage`.** The browser sandbox generates fresh Testnet keys locally and persists them so a vault survives reloads. Never use the browser sandbox for real funds.
- **Cloudflare KV is eventually consistent.** `/api/mpp` stores monotonic voucher high-water marks in `MPP_KV` (30-day TTL); a production multi-region deployment should move the replay counter to a strongly consistent Durable Object per channel.
- **Gasless relayer is Testnet-only.** `/api/sponsor` uses an ephemeral friendbot-funded sponsor key with a strict 10 XLM outer fee cap (`MAX_SPONSOR_CAP = 100_000_000` stroops). Mainnet needs a secret-managed sponsor key, contract/method allowlists, auth and rate limits.
- **Sandbox preview mode.** `/api/mpp?mode=sandbox` is for zero-wallet wire previews (set `ALLOW_SANDBOX_MPP=false` in production). Server mode always governs: `Authorization` headers cannot downgrade `onchain` to `sandbox`, and channel contracts are allowlisted.
- **Compact WebAuthn `clientDataJSON` matching.** `webauthn.rs` matches the standard compact browser serialization (`"type":`, `"challenge":`, `"origin":` with no whitespace after `:`) and rejects duplicate keys; non-standard JSON formatting is not accepted.
- **Packages are not on npm.** `@quasar/sdk` and `@quasar/mcp` are `private: true`; run the MCP server from the repo (`npm run mcp`).
- **Scope of the build.** No mobile app, no hardware-wallet integration, no mainnet deployment, no external audit and no external users or pilots yet.
- **Single-asset channel vouchers.** A channel is one token and one beneficiary; multi-asset budgets are handled by the account's per-token limits, not by a single channel.

## Threat model covered by the tests

Covered adversarially in `contracts/quasar-account/src/test_attacks.rs` (35 tests) and `contracts/quasar-channel/src/test_security.rs` (15 tests):

- Spoofed WebAuthn `rpIdHash`, origin suffix spoofing (`evil.com` vs `example.com`), missing UV, duplicate JSON keys, truncated/oversized client data, removed/unknown passkeys.
- SEP-40 oracle staleness, missing/negative prices, missing oracle config, future-dated prices, dust rounding bypass, window off-by-one, window reset.
- Frozen vault: passkey, operator and agent spend attempts; operator attempting `unfreeze`; operator attempting Guardian admin methods, upgrades, unconfigured token transfers or external calls.
- Agent escapes: allowlist bypass through an unallowlisted `W…`, `approve()`/`burn()`/wrong token, multi-context smuggling, window bypass via batch transfers, negative amount, channel open on unregistered contract / wrong key / raw transfer only / missing deposit.
- Guardian rotation invalidating the old ML-DSA key; removed operators/delegates; duplicate signer / signature-count bounds; input validation on limits/grants/oracle config; storage TTL extension across ledger jumps.
- Channel: zero/negative deposit, excessive TTL, claim over deposit, stale/negative cumulative, wrong channel id, cross-contract replay, forged signer, double close, post-close claim/reclaim, refunds at zero/full cumulative, reclaim before/after expiry, non-existent channel, idempotent duplicate claims, channel isolation.

## Not covered / known gaps

- Side-channel or fault attacks on the host; KVM/host compromise is out of scope.
- Upgrade safety of the contract itself (`upgrade` is authorized by the Guardian; there is no timelock or code-hash allowlist).
- Front-end supply-chain compromise of the hosted demo (usequasar.pages.dev); the contracts and `verify:proofs` do not depend on the front end.
- The browser "live RPC attack lab" exercises the probe vault; the full 35-test adversarial matrix runs in `cargo test`, not all in the browser.
- No formal verification (Kani, Coq, Lean) was performed on the Rust contracts; property coverage is `proptest` fuzzing plus the adversarial suite above.
- WASM builds are not bit-identical across platforms: Rust 1.95.0 + Stellar CLI 30.0.1 on the build machine reproduced the deployed hashes, while GitHub's Ubuntu runner produced the same sizes but different digests. CI therefore checks on-chain WASM hashes against the manifest (`verify:proofs`) rather than enforcing a bit-exact rebuild gate.
- Latency/throughput numbers in the video are illustrative, not benchmarks; the verifier makes no performance claims.

## Roadmap after the hackathon

1. External audit; M-of-N ML-DSA-65 Guardian threshold and upgrade timelock; Durable Object replay store; mainnet pilot with capped value; publish `@quasar/sdk` / `@quasar/mcp` to npm; mobile/PQ signer support; Drips/Instawards engagement with the Stellar ecosystem teams.
