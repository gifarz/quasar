# AGENTS.md — Quasar Verification & Run Guide

This repository contains **Quasar**, a post-quantum (`ML-DSA-65`) smart treasury, RP-bound WebAuthn Passkey + Protocol 27 delegated account vault, live Reflector SEP-40 USD policy guard, Emergency Freeze circuit breaker, CAP-0084 `W...` invoice reconciler, Cloudflare KV-backed HTTP 402 MPP channel server, gasless Fee-Bump sponsor, and repo-local AI Agent MCP server built for **Stellar Hacks: Full Orbit (Protocol 30 "Bell")**.

## Required Toolchain
- Rust + `wasm32v1-none` target (`rustup target add wasm32v1-none`)
- Stellar CLI `30.0.1` (`stellar --version`)
- Node.js `>= 22.12` + npm

## Quick Verification Commands

0. **Read-only verification of submitted v3 Testnet proofs** (zero secrets, zero new transactions — confirms all 3 contracts, exact WASM hashes, live Reflector SEP-40 state, `W...` invoice #42, and all 17 Testnet transactions):
   ```bash
   npm install
   npm run verify:proofs
   ```

1. **Run all Soroban contract unit, adversarial security & `proptest` fuzz tests** (`65 / 65` passing — `46` in `quasar-account` + `19` in `quasar-channel`):
   ```bash
   cargo test --workspace
   ```

2. **Build optimized Protocol 30 WASM binaries**:
   ```bash
   stellar contract build --optimize
   ```
   Outputs:
   - `target/wasm32v1-none/release/quasar_account.wasm` (`34,792 B`)
   - `target/wasm32v1-none/release/quasar_channel.wasm` (`7,748 B`)

3. **Typecheck all workspaces & verify HTTP 402 / KV / Fee-Bump / MCP services**:
   ```bash
   npm run typecheck
   npm run test:mpp:offline
   npm run test:mpp
   npm run test:mcp
   ```

4. **Run the live Stellar Testnet end-to-end proof** (deploys fresh v3 contracts, binds live Reflector SEP-40 oracle, executes all 10 steps / 17 live transactions including RP-bound Passkey, P27 Delegate, CAP-0084 `W...` reconciliation, channel stream + close, emergency `freeze`/`unfreeze`, and kill switch):
   ```bash
   npm run demo
   ```
   Writes public contract IDs and verified transaction hashes (zero secrets) to `deployments/testnet.json` and `packages/web/public/testnet.json`.

5. **Run the Live Web App + HTTP 402 MPP (`/api/mpp`) + Gasless Relayer (`/api/sponsor`)**:
   ```bash
   npm run web
   ```
   Opens on `http://localhost:5173`. Production build check: `npm run build:web`.

## Repository Layout
- `contracts/quasar-account/` — Soroban custom account (`__check_auth`) with ML-DSA-65 Guardian, RP-bound Passkey/P27/Ed25519 Operator, SEP-40 USD guard, Emergency Freeze, and scoped Agent firewall (`W...` muxed-aware).
- `contracts/quasar-channel/` — Unidirectional payment channel with network-bound cumulative Ed25519 commitments, partial claims, cooperative close + refund, and expiry reclaim.
- `packages/sdk/` — TypeScript SDK (`@stellar/stellar-sdk@17.4.0`, `@noble/post-quantum@0.8.0`), Fee-Bump sponsor client, SEP-40 oracle config, and live on-chain vault inspector.
- `packages/mcp/` — Repo-local stdio JSON-RPC 2.0 Model Context Protocol server (`private: true`) exposing bounded agent treasury tools to Claude, Cursor, and Antigravity.
- `packages/web/` — Interactive Vite + React dashboard + Cloudflare Edge Worker (`/api/mpp` on-chain RPC escrow + Cloudflare KV `MPP_KV`, `/api/sponsor` gasless Fee-Bump relayer).
- `scripts/demo-e2e.ts`, `scripts/verify-proofs.ts` & `scripts/verify-mpp.ts` — Automated Stellar Testnet & edge service verification harnesses.
- `deployments/testnet.json` — Latest verified v3 Testnet contract IDs & 17 transaction hashes.
