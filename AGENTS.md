# AGENTS.md — Quasar Verification & Run Guide

This repository contains **Quasar**, a post-quantum (ML-DSA-65) smart treasury, WebAuthn Passkey + Protocol 27 delegated account vault, CAP-0084 `W...` invoice reconciler, HTTP 402 MPP channel server, gasless Fee-Bump sponsor, and AI Agent MCP server built for **Stellar Hacks: Full Orbit (Protocol 30 "Bell")**.

## Required Toolchain
- Rust + `wasm32v1-none` target (`rustup target add wasm32v1-none`)
- Stellar CLI `30.0.1` (`stellar --version`)
- Node.js `>= 22.12` + npm

## Quick Verification Commands

1. **Run all Soroban contract unit, regression & `proptest` fuzz tests** (`15 / 15` passing — verifies CAP-0087 ML-DSA-65, WebAuthn secp256r1 passkeys, Protocol 27 `delegate_auth`, Operator limits, CAP-0084 `W...` muxed contracts, channel smuggling prevention, cross-network replay protection, and 304 randomized property-fuzz cases):
   ```bash
   cargo test --workspace
   ```

2. **Build optimized Protocol 30 WASM binaries**:
   ```bash
   stellar contract build --optimize
   ```
   Outputs:
   - `target/wasm32v1-none/release/quasar_account.wasm`
   - `target/wasm32v1-none/release/quasar_channel.wasm`

3. **Install TypeScript workspace, typecheck & verify HTTP 402 / Fee-Bump / MCP services**:
   ```bash
   npm install
   npm run typecheck
   npm run test:mpp
   npm run test:mcp
   ```

4. **Run the live Stellar Testnet end-to-end proof** (deploys fresh v2 contracts, funds via Friendbot, executes ML-DSA-65 Guardian admin txs, WebAuthn Passkey payment, Protocol 27 Delegated Auth payment, CAP-0084 `W...` muxed payment + on-chain `to_muxed_id` SAC event reconciliation, firewall rejection, 25-voucher network-bound channel stream + close, and Operator kill switch):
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
- `contracts/quasar-account/` — Soroban custom account (`__check_auth`) with ML-DSA-65 Guardian, Ed25519/Passkey/P27-Delegate Operator, and scoped Agent firewall (`W...` muxed-aware).
- `contracts/quasar-channel/` — Unidirectional payment channel with network-bound cumulative Ed25519 commitments, partial claims, cooperative close + refund, and expiry reclaim.
- `packages/sdk/` — TypeScript SDK (`@stellar/stellar-sdk@17.4.0`, `@noble/post-quantum@0.8.0`), Fee-Bump sponsor client, and live on-chain vault inspector.
- `packages/mcp/` — Repo-local stdio JSON-RPC 2.0 Model Context Protocol server (`private: true`) exposing bounded agent treasury tools to Claude, Cursor, and Antigravity.
- `packages/web/` — Interactive Vite + React dashboard + Cloudflare Edge Worker (`/api/mpp` on-chain RPC escrow check & `/api/sponsor` gasless Fee-Bump relayer).
- `scripts/demo-e2e.ts` & `scripts/verify-mpp.ts` — Automated Stellar Testnet & edge service verification harnesses.
- `deployments/testnet.json` — Latest verified Testnet contract IDs & transaction hashes.
