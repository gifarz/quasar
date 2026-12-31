# DoraHacks submission text (paste into the Full Orbit submission form)

> Replace the "Project description" field with the text below (markdown renders on DoraHacks).
> Keep: GitHub = https://github.com/gifarz/quasar · Video = https://www.youtube.com/watch?v=AVn-yBk2abI · Live app = https://usequasar.pages.dev

---

**Quasar — an agent spend firewall enforced inside a Stellar smart account.**

Quasar is a custom Soroban account (`C…`) whose `__check_auth` enforces a three-tier spending policy on-chain. A post-quantum **ML-DSA-65 Guardian** (CAP-0087, Protocol 30 "Bell") holds the root of trust. **Operators** use an RP-bound WebAuthn passkey, a Protocol 27 delegated wallet, or an Ed25519 key, bounded by rolling token limits and a live **Reflector SEP-40 USD cap** evaluated inside authentication. **AI agents** get scoped session keys that can only pay allowlisted contracts and CAP-0084 `W…` virtual invoices, with expiry and exact channel-deposit matching. Any operator can `freeze()` the whole vault in one transaction; only the ML-DSA-65 Guardian can `unfreeze()`.

**Live app (Testnet, no wallet needed):** https://usequasar.pages.dev — the Judge Tour runs **4 live Soroban-RPC `__check_auth` attacks + 1 compliant control in ~1 second**, or you can deploy a personal gasless Testnet vault.

**2:46 video:** https://www.youtube.com/watch?v=AVn-yBk2abI

**GitHub (Apache-2.0):** https://github.com/gifarz/quasar

### What is new

- **Policy inside `__check_auth`, not in a wrapper vault or a prompt.** Every transfer and channel open is classified in the account contract itself; agents cannot call `approve()`/`burn()`, smuggle a second transfer into a multi-context auth batch, or pay an unallowlisted `W…` contract.
- **Live SEP-40 USD ceilings inside authentication.** Caps are priced from the live Reflector oracle, rounded up to block dust bypasses, and fail closed on stale, missing, negative or future-dated prices — for XLM and Circle USDC.
- **Post-quantum root over classical daily keys, with asymmetric emergency control.** Passkeys and delegated wallets stay fast; `freeze()` is operator-callable, `unfreeze()` is ML-DSA-65 Guardian-only, and `rotate_guardian()` invalidates the old key.
- **CAP-0084 `W…` invoice de-muxing + anti-smuggling:** `C… + u64` virtual invoices resolved against an allowlist, with SAC `to_muxed_id` event reconciliation.
- **HTTP 402 payments backed by on-chain escrow:** `QuasarChannel` v2 carries network-bound cumulative Ed25519 vouchers (open → claim → close/refund or expiry reclaim); the `/api/mpp` edge server verifies live `Channel(id)` storage via `getLedgerEntries`, persists monotonic replay marks in Cloudflare KV, and ships a 3-line `withQuasarMpp()` seller middleware. Add a Testnet gasless fee-bump sponsor and a local MCP server for Claude/Cursor.

### Verify in 60 seconds

- `npm install && npm run verify:proofs` — read-only, no keys, no new transactions: **22/22 PASS** (3 deployed contracts + on-chain WASM hashes, live vault state, `W…` invoice #42, **17 Testnet transactions** on Horizon). Manifest: `deployments/testnet.json`.
- `cargo test --workspace` — **65/65** (46 `quasar-account` + 19 `quasar-channel`), including 35 adversarial tests and `proptest` fuzzers.
- `stellar contract build --optimize` — builds `quasar_account.wasm` (34,792 B) and `quasar_channel.wasm` (7,748 B); with Rust 1.95.0 + Stellar CLI 30.0.1 this matched the deployed WASM hashes `e0db7eb2…` / `0b15c9f4…` on the build machine (on-chain hashes are checked by `verify:proofs` on every push).
- `npm run demo` — re-runs the 10-step / 17-transaction Testnet proof from fresh contracts.
- CI: https://github.com/gifarz/quasar/actions (`ci.yml` + live `testnet-verify.yml` on push and every 12h). Evidence and the full 17-tx table: `docs/EVIDENCE.md`; design: `docs/DESIGN.md`.

### What is not done yet

Testnet only; no external audit (do not hold mainnet funds). Single-key Guardian governance without timelock/threshold. Operator and agent tiers are classical keys under the post-quantum root. Browser demo keys live in `localStorage`; `/api/sponsor` and replay KV are Testnet-grade; packages are not published on npm; no external users or pilots yet. Full disclosure: `docs/LIMITS.md`.

### Prior art, honestly

Agent-policy vaults are a busy category at Full Orbit. Closest neighbours: Penny (passkey smart account + OpenZeppelin limits/seller allowlist for x402), AegisPQ (hybrid Ed25519 + ML-DSA-65 vault), Stellar Agent Treasury (shared agent budget), Leash Orbit (channel-guard policy). Quasar's differences: policy inside a custom account's `__check_auth` rooted in a PQ Guardian, passkey/Protocol 27 operator tiers, live SEP-40 USD caps inside auth, CAP-0084 `W…` de-muxing, and its own escrow channel + HTTP 402 edge server.

Built during Stellar Hacks: Full Orbit (Dec 14, 2026 – Jan 1, 2027). License: Apache-2.0.
