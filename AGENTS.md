# AGENTS.md — Quasar verification & run guide

Quasar is a Stellar Protocol 30 smart account (`QuasarAccount::__check_auth`) that enforces an agent spend firewall: a post-quantum **ML-DSA-65 Guardian** root over **passkey / Protocol 27 delegate / Ed25519 operators** and **scoped AI-agent keys**, with live **Reflector SEP-40 USD caps** inside authentication, **CAP-0084 `W…` invoice de-muxing**, an escrow payment channel (`QuasarChannel` v2), an HTTP 402 edge server with Cloudflare KV replay protection, a Testnet gasless fee-bump sponsor, and a local MCP server. Built for **Stellar Hacks: Full Orbit**.

Start with [README.md](README.md); deep detail lives in [docs/EVIDENCE.md](docs/EVIDENCE.md), [docs/DESIGN.md](docs/DESIGN.md), [docs/LIMITS.md](docs/LIMITS.md), and the machine-readable [docs/PROOF.json](docs/PROOF.json).

## Toolchain
- Rust + `wasm32v1-none` target (`rustup target add wasm32v1-none`)
- Stellar CLI `30.0.1`
- Node.js `>= 22.12` + npm

## Verify (no keys, no new transactions)
```bash
npm install
npm run verify:proofs           # 22 checks: 3 contracts + WASM hashes, vault state, W… #42, 17 txs → expect "22 passed, 0 failed"
npm run verify:proofs:export    # same, and regenerates docs/PROOF.json
cargo test --workspace          # 65/65: 46 quasar-account + 19 quasar-channel (35 adversarial, proptest fuzzers)
stellar contract build --optimize   # Rust 1.95.0 + Stellar CLI 30.0.1: quasar_account.wasm 34,792 B (e0db7eb2…), quasar_channel.wasm 7,748 B (0b15c9f4…); matched the deployed hashes on the Windows build machine
```
CI (`.github/workflows/ci.yml`) runs the 65 tests, rebuilds the contracts and reports their sizes/hashes. Builds are not bit-identical across platforms (the Ubuntu runner hashes differently), so bit-equality is not enforced there; `testnet-verify.yml` instead runs `verify:proofs` (which checks on-chain WASM hashes against `deployments/testnet.json`), `test:mpp` and `test:mcp` against live Testnet RPC on push and every 12 hours.

## Edge services & typecheck
```bash
npm run typecheck          # sdk, mcp and web workspaces
npm run test:mpp:offline   # offline crypto, allowlist, mode-downgrade and MPP_KV binding checks (3/3)
npm run test:mpp           # full suite incl. live Testnet RPC escrow and sponsor cap checks
npm run test:mcp           # repo-local MCP server against Testnet RPC
```

## Live end-to-end proof (creates fresh Testnet contracts via friendbot)
```bash
npm run demo               # 10-step / 17-tx proof; writes deployments/testnet.json and packages/web/public/testnet.json
npm run web                # local app + /api/mpp + /api/sponsor on http://localhost:5173
```

## Repository layout
- `contracts/quasar-account/` — custom account: ML-DSA-65 Guardian, passkey + P27 delegate + Ed25519 operators, SEP-40 USD guard, freeze/unfreeze, agent firewall, `W…` de-mux.
- `contracts/quasar-channel/` — escrow channel: network-bound cumulative Ed25519 vouchers, partial claims, close/refund, expiry reclaim.
- `packages/sdk/` — TypeScript SDK (`@quasar/sdk`, private): ML-DSA-65, passkeys, P27, SEP-40, fee-bump sponsor, vault inspector, `withQuasarMpp`.
- `packages/mcp/` — local stdio MCP server (`@quasar/mcp`, private) for Claude/Cursor/Antigravity.
- `packages/web/` — Vite + React app and Cloudflare edge worker (`public/_worker.js`: `/api/mpp`, `/api/sponsor`).
- `scripts/` — `verify-proofs.ts`, `demo-e2e.ts`, `verify-mpp.ts`, `judge-cut/` video pipeline.
- `deployments/testnet.json` — public Testnet contract IDs, WASM hashes and 17 tx hashes.
- `docs/` — EVIDENCE.md, DESIGN.md, LIMITS.md, PROOF.json, INDEPENDENT_REPRO.md, DORAHACKS_SUBMISSION.md.

## Honest scope
Testnet only; no external audit; single-key Guardian without timelock/threshold; operator/agent tiers are classical keys under a post-quantum root; browser demo keys live in `localStorage`; `/api/sponsor` and KV replay are Testnet-grade; packages are not on npm; no external users or pilots yet. Details in [docs/LIMITS.md](docs/LIMITS.md).
