<div align="center">

<p align="center">
  <img width="72" height="72" alt="Quasar" src="./quasar-logo.png" />
  &nbsp;&nbsp;&times;&nbsp;&nbsp;
  <img width="72" height="72" alt="Stellar" src="./stellar-logo.png" />
</p>

# QUASAR

**Most agent-wallet builds guard an API endpoint or wrap a single token cap. Quasar enforces all 5 enterprise invariants inside one Protocol 30 `__check_auth` contract: post-quantum ML-DSA-65 Guardian root, live Reflector SEP-40 USD caps (ceiling-rounded against dust attacks), CAP-0084 `W...` de-muxing against allowlist bypass, multi-context channel anti-smuggling, and RP/origin-bound Passkeys — proven by 65 Rust tests (35 adversarial + 4 `proptest` fuzzers), 17 live Testnet txs, and a 1-second zero-wait live RPC firewall replay.**

[![Live App](https://img.shields.io/badge/Live_App-usequasar.pages.dev-000000?style=for-the-badge&logo=cloudflare&logoColor=white)](https://usequasar.pages.dev)
[![Protocol 30 + 27](https://img.shields.io/badge/Stellar-Protocol_30_Bell_%2B_P27_Zipper-111111?style=for-the-badge)](https://stellar.org/protocol-upgrades)
[![Soroban SDK](https://img.shields.io/badge/Soroban_SDK-30.0.0-111111?style=for-the-badge&logo=rust&logoColor=white)](https://developers.stellar.org/)
[![CAP-0087](https://img.shields.io/badge/CAP--0087-ML--DSA--65-111111?style=for-the-badge)](https://stellar.org/blog/developers/bell-protocol-30-upgrade-guide)
[![CAP-0084](https://img.shields.io/badge/CAP--0084-W..._Muxed-111111?style=for-the-badge)](https://stellar.org/blog/developers/bell-protocol-30-upgrade-guide)
[![SEP-40](https://img.shields.io/badge/SEP--40-Reflector_USD_Guard-111111?style=for-the-badge)](https://reflector.network/)
[![Tests](https://img.shields.io/badge/Tests-65%2F65_%2B_Proptest_Fuzz-111111?style=for-the-badge)](./contracts)
[![CI](https://img.shields.io/github/actions/workflow/status/gifarz/quasar/ci.yml?branch=main&style=for-the-badge&label=CI&color=111111)](https://github.com/gifarz/quasar/actions/workflows/ci.yml)
[![Testnet Verify](https://img.shields.io/github/actions/workflow/status/gifarz/quasar/testnet-verify.yml?branch=main&style=for-the-badge&label=Testnet_Verify&color=111111)](https://github.com/gifarz/quasar/actions/workflows/testnet-verify.yml)
[![License](https://img.shields.io/badge/License-Apache_2.0-111111?style=for-the-badge)](./LICENSE)

<br/>

**[Live Web App](https://usequasar.pages.dev)** · **[Watch 2:46 Judge Cut](https://www.youtube.com/watch?v=AVn-yBk2abI)** · **[Guardian & Passkey Vault](https://usequasar.pages.dev/guardian)** · **[W-Muxed Invoice Ledger](https://usequasar.pages.dev/routing)** · **[HTTP 402 MPP Agent Stream](https://usequasar.pages.dev/agents)** · **[Live Vault Inspector & Proofs](https://usequasar.pages.dev/proofs)**

</div>

---

## Judge Rubric Proof Matrix

| Criterion | Weight | Verifiable Proof You Can Confirm in <60 Seconds |
|---|---:|---|
| **Working Product** | 30% | Live Cloudflare Pages app ([usequasar.pages.dev](https://usequasar.pages.dev)) lets judges execute **4 live Soroban RPC `__check_auth` attacks + 1 compliant control in ~1 second with zero wallet and zero deploy wait**, OR deploy a personal **50 XLM + 25 real Circle Testnet USDC** `QuasarAccount` (`C...`) gaslessly; featured vault `CDND5M3G...` holds **50.00 real Circle USDC + 46.50 XLM** live; read-only `npm run verify:proofs` confirms all **3 v3 contracts**, WASM hashes, Reflector SEP-40 state, `W...` invoice #42, and **17 live Testnet txs** (`22/22 PASS`). |
| **Innovation** | 25% | **CAP-0087 ML-DSA-65** post-quantum root + **RP-ID/origin-bound WebAuthn `secp256r1`** Passkeys + **Protocol 27 `delegate_auth`** (Varial/Freighter) + **unified XLM + Circle USDC live Reflector SEP-40 USD caps** evaluated inside `__check_auth` + **CAP-0084 `W...`** de-muxing + **Emergency `freeze()` / Guardian `unfreeze()`** + **Cloudflare KV-backed HTTP 402 MPP** (live Reflector FX feed + 3-line `withQuasarMpp` seller SDK) + **Fee-Bump relayer** + repo-local **MCP server**. |
| **Market Fit** | 25% | Built for Stellar startups, DAOs, and AI-agent platforms to adopt next week: real **Circle Testnet USDC + XLM** multi-asset budgets, shareable B2B `W...` QR checkout (`/pay`), read-only CFO/Auditor deep links (`/proofs?vault=C...`), 3 one-click institutional policy presets, CSV/JSON invoice export, 1-click Claude/Cursor MCP config, 3-line API monetization SDK (`withQuasarMpp`), and a 3-vector prompt-injection attack suite. |
| **Code Quality** | 20% | **65 / 65** Rust unit, adversarial attack, and `proptest` fuzz tests (`46` in `quasar-account` + `19` in `quasar-channel`), strict split CI (`ci.yml` + scheduled `testnet-verify.yml`), Cloudflare KV (`MPP_KV`) durable replay protection, fail-closed oracle & WebAuthn JSON duplicate-key hardening, Apache-2.0 `LICENSE`, and honest threat-model disclosures. |

---

## Why a Stellar Team Switches Tomorrow

| Workload / Failure Mode | Raw Stellar `G...` / Naive x402 | Quasar (Protocol 30 + Circle USDC + SEP-40) |
|---|---|---|
| **1,000 paid AI API calls** | 1,000 on-chain txs & ~5,000s cumulative finality | **2 txs (`open` + `close`) & `<15 ms` / call** on `QuasarChannel` + Cloudflare KV |
| **10,000 customer invoice addresses** | 10,000 contract deploys or fragile off-chain memos | **1 contract + zero-deploy CAP-0084 `W...` QR checkout (`/pay`) + CSV/JSON export** |
| **Multi-asset corporate budgeting** | Volatile XLM-only scripts & manual FX tracking | **Real Circle USDC (`CBIELTK6...DAMA`) + XLM** unified under live Reflector SEP-40 USD caps |
| **Compromised agent or server key** | Instant 100% treasury drain | **On-chain `__check_auth` USD cap + 1-tap `freeze()` + ML-DSA-65-only `unfreeze()`** |

---

## Two-Sided HTTP 402 Marketplace (3-Line Seller SDK + Bounded AI Buyer)

Quasar powers **both sides** of Stellar HTTP 402 Machine Payments:
- **Buyers (AI Agents / `packages/mcp`):** Hold only a scoped Agent session key (`USDC` or `XLM`) with hard on-chain Reflector USD caps; copy the pre-filled Claude / Cursor / Antigravity MCP config directly from `/agents`.
- **Sellers (Any API Builder):** Monetize any Fetch / Cloudflare Workers / Next.js endpoint via Stellar `QuasarChannel` escrow in 3 lines using `withQuasarMpp` from [`packages/sdk/src/mpp.ts`](./packages/sdk/src/mpp.ts):

```ts
import { withQuasarMpp } from "@quasar/sdk";

export const GET = withQuasarMpp(
  { channelContract: "CB7FAKHHYCCOV27BEPIB6ZHL25HP25R5S6P4H3T6FDGUG3XGJOTSASFM", asset: "USDC", rateStroops: "1000000" },
  async (req, receipt) => Response.json({ fx: "live-reflector-sep40", paid: receipt.cumulativeStroops.toString() })
);
```

---

## Why Quasar Stands Out

**The agent spend firewall is enforced inside the Stellar smart account (`QuasarAccount::__check_auth`) — not in a prompt or wrapper vault — with HTTP 402 payments verified against live Soroban escrow.**

- **Unbypassable on-chain policy:** `QuasarAccount::__check_auth` gates every transfer and channel open directly inside the account contract; agents cannot route around it or call `approve()`/`burn()`.
- **Real-time SEP-40 USD guard (fail-closed):** Binds the live **Reflector Testnet SEP-40 oracle** (`CCYO...RN63`) inside `__check_auth` with ceiling-rounded USD conversion; automatically fails closed on stale, missing, negative, or future-dated prices.
- **Hardened WebAuthn Passkeys (`rpIdHash` + `origin` + `UV`):** `webauthn.rs` enforces exact `SHA-256(rp_id)` against `authenticatorData[0..32]`, exact `"origin"` matching (blocking `.evil.com` suffix spoofing), single-occurrence JSON key checks (blocking duplicate-key injection), and optional `UV` verification.
- **Emergency circuit breaker (`freeze()` / `unfreeze()`):** Any Operator can freeze the vault in 1 transaction — halting all Operator, Passkey, P27 Delegate, and Agent transfers — while only the **post-quantum ML-DSA-65 Guardian** can `unfreeze()`.
- **CAP-0084 `W...` de-muxing & anti-smuggling:** Virtual invoice destinations (`C... + u64`) are de-muxed on-chain against allowlisted base addresses, reconciled via SAC `to_muxed_id` events, and exact channel-deposit matching blocks untracked transfer smuggling.
- **Durable RPC-verified HTTP 402 MPP:** `/api/mpp` queries live `Channel(id)` persistent storage via Soroban `getLedgerEntries`, enforces server-side contract allowlists + anti-downgrade rules, and persists monotonic voucher high-water marks in **Cloudflare KV (`MPP_KV`)**.
- **Independently verifiable today:** Run `npm run verify:proofs` (read-only, zero secrets, zero new txs) to confirm all 3 v3 contracts, WASM hashes, live vault state, `W...` invoice #42, and all **17 Testnet transactions** on-chain.

## Who It Is For & Why Now

- **Who it is for:** Stellar-native startups, DAOs, and AI-agent platforms managing a shared treasury.
- **The problem:** Classic `G...` accounts rely on one all-or-nothing quantum-vulnerable Ed25519 key; handing raw keys to staff or AI agents risks draining funds; settling every paid API call on-chain is too slow (~5s/tx).
- **What Quasar delivers:** One `C...` smart treasury governed by a post-quantum `ML-DSA-65` Guardian, bounded operator/agent spending cards with live USD limits and an emergency circuit breaker, zero-deploy `W...` invoice reconciliation, and sub-second HTTP `402` payment channels.
- **Why Stellar, why now:** Protocol 30 ("Bell") and Protocol 27 ("Zipper") natively ship `ML-DSA-65` (`CAP-0087`), muxed contract addresses (`CAP-0084`), and delegated account auth (`delegate_auth`), paired with live SEP-40 Reflector price feeds.

## What Is Quasar?

| Pillar | Stellar Primitives | What It Delivers |
|---|---|---|
| **Guardian Root** | **CAP-0087 `ML-DSA-65`** (`env.crypto().ml_dsa_65_verify`) | NIST FIPS 204 post-quantum root key (`1,952B` pubkey, `3,309B` sig, `quasar:guardian:v1` domain context) controlling policy, oracle binding, `unfreeze()`, rotation, and upgrades. |
| **Operator Tier** | **RP-Bound WebAuthn `secp256r1` Passkeys** + **Protocol 27 `delegate_auth`** + **Ed25519** | Daily operations via TouchID / FaceID / Windows Hello Passkeys (`rpIdHash` + `origin` + `UV`) or delegated Varial / Freighter `G...` wallets, bounded by rolling token + SEP-40 USD caps, **`revoke_agent`**, and **`freeze()`**. |
| **Agent Spend Firewall** | **Custom `__check_auth`** + **SEP-40 Oracle** + **CAP-0084 `W...`** | Scoped session keys locked to one token, rolling token & USD caps, expiry, exact channel-deposit matching, and base-address allowlists (automatically de-muxing `W...` invoices and reconciling `to_muxed_id` SAC events). |
| **HTTP 402 MPP & KV Replay** | **`QuasarChannel` v2** + **`/api/mpp`** (`getLedgerEntries` + **`MPP_KV`**) | Agents negotiate real HTTP `402 Payment Required`, stream network-bound Ed25519 vouchers verified against live Soroban persistent storage with Cloudflare KV monotonic replay persistence, and settle in 1 close tx. |
| **Gasless Sponsor & MCP** | **`FeeBumpTransaction` (`/api/sponsor`)** + **repo-local MCP (`packages/mcp`)** | Edge relayer dynamically wraps signed Soroban txs in `ENVELOPE_TYPE_TX_FEE_BUMP` (strict `10 XLM` Testnet cap), while the repo-local MCP server (`packages/mcp`, `private: true`) gives Claude, Cursor, or Antigravity bounded spending tools. |

---

## Architecture

```mermaid
flowchart LR
    G["Guardian<br/>ML-DSA-65 (CAP-0087)<br/>Root Policy, Oracle & Unfreeze"] -->|Full Control| QA
    O["Operator<br/>RP-Bound Passkey / P27 Delegate / Ed25519<br/>Token + USD Caps, Freeze & Kill Switch"] -->|Bounded Spend & Freeze| QA
    A["AI Agent / packages/mcp<br/>Scoped Session Key<br/>Token + USD Cap + Allowlist"] -->|Firewall + Fee-Bump Relayer| QA

    QA["QuasarAccount v3 (C...)<br/>Custom __check_auth"] -.->|Live SEP-40 USD Guard| OR["Reflector SEP-40 Oracle<br/>Fail-Closed Stale Protection"]
    QA -->|Pay + Reconcile to_muxed_id| W["Vendor Contract (W...)<br/>CAP-0084 Virtual Invoices"]
    QA -->|Exact-Matched Escrow| QC["QuasarChannel v2 (C...)<br/>Network-Bound Vouchers"]
    A -.->|HTTP 402 Payment Header| MPP["/api/mpp Edge Server<br/>Ed25519 + getLedgerEntries + Cloudflare KV"]
    QC -.->|Live Escrow Verification| MPP
    QC -->|1-Tx Close & Pay + Refund| QA
```

---

## Live Interactive Browser Experience (Zero Extension Required, Gasless Enabled)

Visit **[https://usequasar.pages.dev](https://usequasar.pages.dev)**, open the **Judge Tour (0/5)** checklist in the bottom-right corner, and click **"Deploy My Live Testnet Vault"** on any feature page:
1. Auto-funds fresh Testnet accounts, acquires **25 real Circle Testnet USDC** (`CBIELTK6...DAMA`) directly via native Stellar SDEX liquidity, deploys **your personal v3 `QuasarAccount` (`C...`)** funded with **50 XLM + 25 USDC**, persists it across refreshes, and routes transactions through **`/api/sponsor` Gasless Fee-Bumps**.
2. **Guardian, Multi-Asset Presets, Passkeys, P27 & Circuit Breaker (`/guardian`):** Toggle live **USDC / XLM** telemetry, apply 1-click institutional **Treasury Policy Presets** (binding live Reflector SEP-40 XLM & USDC feeds), register an **RP-ID + origin-bound device Passkey** or connect **Varial / Freighter**, share a **Read-Only Auditor Link** (`/proofs?vault=C...`), and test **Emergency Freeze → ML-DSA-65 Unfreeze**.
3. **CFO W-Muxed Invoice Ledger & Shareable B2B Checkout (`/routing` & `/pay`):** Settle virtual invoices (`#42`, `#108`, `#9001`, `#7777`) in **Circle Testnet USDC or XLM**, click **`Share / QR`** on any row to generate a shareable **`/pay?w=...&asset=USDC`** checkout page with scannable QR code where external customers pay via **Varial / Freighter** or a 1-click external wallet while Soroban `to_muxed_id` events flip the invoice to **`PAID`** live, and **Export CSV / JSON** ledgers.
4. **HTTP 402 Live FX Feed, 3-Vector Attack Suite & Developer Rails (`/agents`):** Open a 5 USDC or 5 XLM channel, stream live `mode=onchain` RPC-verified HTTP 402 calls backed by **Cloudflare KV (`MPP_KV`)** returning **live Reflector SEP-40 FX rates (`XLM`, `USDC`, `BTC`, `ETH`) & Stellar account risk analytics**, fire the **3-Vector Prompt-Injection Attack Suite**, and copy either the pre-populated **Claude/Cursor MCP config** or the **3-line `withQuasarMpp` seller middleware**.
5. **Live Any-Vault Inspector & MCP (`/proofs`):** Query any `C...` vault on Stellar Testnet (or share `/proofs?vault=C...`) to inspect its live Circle USDC & XLM balances, ML-DSA-65 Guardian fingerprint, freeze state, Reflector SEP-40 USD spend, and recent contract events, or copy the local `packages/mcp` config.

---

## Live Verified Stellar Testnet Deployment (`deployments/testnet.json`)

### Deployed v3 Contracts
| Contract | Testnet Contract ID | WASM SHA-256 / Explorer |
|---|---|---|
| **QuasarAccount v3** (featured proof vault: `50.00 USDC` + `46.50 XLM`) | `CDND5M3GKDYZCCCYS7NTGGPP5PTAIPXGL5BNJLYQY5CO4B7KV6BDCXRD` | [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CDND5M3GKDYZCCCYS7NTGGPP5PTAIPXGL5BNJLYQY5CO4B7KV6BDCXRD) (`e0db7eb2...3f9e`) |
| **QuasarAccount v3** (0-balance public RPC attack-probe vault) | `CDZWY5OO7DZ723V3CYRRSHBZG7HCENKEYC2PSC74TBIBLRSRG2XGCFWE` | [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CDZWY5OO7DZ723V3CYRRSHBZG7HCENKEYC2PSC74TBIBLRSRG2XGCFWE) (`e0db7eb2...3f9e`) |
| **QuasarChannel v2** | `CB7FAKHHYCCOV27BEPIB6ZHL25HP25R5S6P4H3T6FDGUG3XGJOTSASFM` | [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CB7FAKHHYCCOV27BEPIB6ZHL25HP25R5S6P4H3T6FDGUG3XGJOTSASFM) (`0b15c9f4...fc69`) |
| **VendorContract** (`W...` target) | `CAZG2LQ5XFMA6DFLXZ6AMKH34B4UK2RVURHN6BASMB5U6ELIFCY7PJXD` | [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CAZG2LQ5XFMA6DFLXZ6AMKH34B4UK2RVURHN6BASMB5U6ELIFCY7PJXD) |
| **Reflector SEP-40 Oracle** (live) | `CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63` | [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63) |

### 10-Step / 17-Tx Verified On-Chain Proof (`npm run demo`)
| # | Action | Protocol Feature Proven | Testnet Tx |
|---:|---|---|---|
| 1 | **Fund Treasury** | 50 XLM native SAC deposit into `QuasarAccount` v3 | [`216aacb6...7babc242`](https://stellar.expert/explorer/testnet/tx/216aacb692b50a89fcb74f497f0d1866ef54c08d112e9add4e861ef07babc242) |
| 2 | **`set_channel`** | **CAP-0087 ML-DSA-65** Guardian auth | [`3d3c57bd...60303b3`](https://stellar.expert/explorer/testnet/tx/3d3c57bd67d2de2d4ef24b1253bbe3d3cf868f0c66f6bf77cc642aed960303b3) |
| 3 | **`set_operator_limit`** | **CAP-0087 ML-DSA-65** Guardian auth | [`c2dd8b5b...8e5b660a`](https://stellar.expert/explorer/testnet/tx/c2dd8b5b43337c0dcc6682cb94f91cd3dd28f849b9fdea809c964f5f8e5b660a) |
| 4 | **`set_oracle` (SEP-40)** | **CAP-0087 ML-DSA-65** binds live **Reflector SEP-40** XLM/USD feed | [`a7b54a13...15ba1004`](https://stellar.expert/explorer/testnet/tx/a7b54a13082ee36f950e82725fefd95b36aa6453c09566abbe7dcdc615ba1004) |
| 5 | **`set_operator_usd_cap`** | **CAP-0087 ML-DSA-65** sets `$50.00/hr` USD policy guard | [`9a8b317d...2ebe89cb`](https://stellar.expert/explorer/testnet/tx/9a8b317dd8cbcd1da84ef6f955b1f168870b2bef7fcf5803442b2c772ebe89cb) |
| 6 | **`set_passkey` (RP-bound)** | **CAP-0087 ML-DSA-65** registers `rpIdHash` + `origin` + `UV` Passkey | [`184cda43...d92fc2b3`](https://stellar.expert/explorer/testnet/tx/184cda4316e3791994b4a618514880246adfb7cbd76b868a92a1454ed92fc2b3) |
| 7 | **`set_delegate`** | **CAP-0087 ML-DSA-65** registers **Protocol 27** delegate | [`37931e3c...750e8fd9`](https://stellar.expert/explorer/testnet/tx/37931e3c2f6989c4cb14f6ce3000412af3df3ae751ed5b8075f8ae0d750e8fd9) |
| 8 | **`grant_agent`** | **CAP-0087 ML-DSA-65** delegates scoped agent policy | [`bc6df2b6...be7644bb`](https://stellar.expert/explorer/testnet/tx/bc6df2b646ab7761fc9ff95996160965ad94d127a442e0d4b5be44fbbe7644bb) |
| 9 | **`set_agent_usd_cap`** | **CAP-0087 ML-DSA-65** sets `$5.00/hr` agent USD policy guard | [`02eb7856...1a456334`](https://stellar.expert/explorer/testnet/tx/02eb785681d2431f6429a1cfa432c2103fd89a8ca658ec6a00c3c9ff1a456334) |
| 10 | **Passkey Transfer** | **RP-bound WebAuthn `secp256r1`** + live Reflector SEP-40 USD guard (spoofed origin rejected) | [`5ec92dd1...479788d4`](https://stellar.expert/explorer/testnet/tx/5ec92dd143884c59075ac96cb7ac4760ea313990b27c05400030255a479788d4) |
| 11 | **Delegated Transfer** | **Protocol 27 `AddressWithDelegates`** + live SEP-40 USD guard (`$0.0577` metered) | [`2c5d3eb0...f40beb18`](https://stellar.expert/explorer/testnet/tx/2c5d3eb0e21fc331c87c126f243ab4410b8928b4c73a2567ad4d0ef3f40beb18) |
| 12 | **Muxed `W...` Payment** | **CAP-0084** `WAZG2L...FLQ4Y` + **`to_muxed_id=42` SAC reconciled** (ledger `#6447695`) | [`9e1d1126...ea970cac`](https://stellar.expert/explorer/testnet/tx/9e1d11265467a4b9ee2e17ff0b87e5582228dade620c1ea2c65a2472ea970cac) |
| 13 | **`channel.open`** | Exact-matched Agent escrow (5.0 XLM into `QuasarChannel` v2) | [`f545bdb6...31f404b6`](https://stellar.expert/explorer/testnet/tx/f545bdb6e9f55809698e9f22c3c1f1819be703d69b3eeffe213e81f231f404b6) |
| 14 | **`channel.close`** | 25 network-bound vouchers settled (2.5 XLM paid, 2.5 XLM refunded) | [`c81216db...d94ac435`](https://stellar.expert/explorer/testnet/tx/c81216db628027393d190230b0869770bdad5b1cf67ea19b33f8237de94ac435) |
| 15 | **`freeze` (Circuit Breaker)** | Operator emergency vault freeze (blocks live Agent transfer; blocks Operator `unfreeze`) | [`0fc72ea1...29599e4a`](https://stellar.expert/explorer/testnet/tx/0fc72ea1733d62357541e6098a6ae7af0a16d26d3b65968c1f7377ee29599e4a) |
| 16 | **`unfreeze` (ML-DSA-65)** | Post-quantum **ML-DSA-65 Guardian** restores vault operations | [`4004022b...c6f8b82d`](https://stellar.expert/explorer/testnet/tx/4004022b2013c6d00d3ba8e83a1499bfc4fe181ea57c18c90a1baca7c6f8b82d) |
| 17 | **`revoke_agent`** | Operator-tier emergency kill switch (final balance: `46.50 XLM`) | [`e411eaee...7a38a4f9`](https://stellar.expert/explorer/testnet/tx/e411eaee0521438efdf1a872d3d623a51cc2203dcc65df8a74f414297a38a4f9) |

---

## How to Run

### Prerequisites
- **Rust** + `wasm32v1-none` target (`rustup target add wasm32v1-none`)
- **Stellar CLI `30.0.1`**
- **Node.js `>= 22.12`**

### 0. Verify Submitted Testnet Proofs (Read-Only, Zero Secrets)
```bash
npm install
npm run verify:proofs
```
Confirms all 3 deployed contract instances & WASM hashes via Soroban RPC, verifies live on-chain vault state (`1952B` ML-DSA-65 Guardian, Reflector SEP-40 oracle binding, unfrozen status), validates the CAP-0084 `W...` StrKey round-trip, and checks all **17 submitted transactions** on Horizon Testnet without sending any new transaction.

### 1. Run Unit, Adversarial Security & `proptest` Fuzz Suite (`65 / 65` passing)
```bash
cargo test --workspace
```
Runs **46 tests in `quasar-account`** + **19 tests in `quasar-channel`**, including randomized `proptest` fuzz invariants for spend windows, two-agent isolation, ceiling-rounded USD conversion, and payment-channel fund conservation, plus adversarial suites covering WebAuthn `rpIdHash`/origin/JSON-key-injection spoofing, SEP-40 fail-closed staleness/negative/future prices, `freeze`/`unfreeze` isolation, multi-context batch smuggling, and cross-network/cross-contract replay protection.

### 2. Build Optimized Protocol 30 WASM Contracts
```bash
stellar contract build --optimize
```
Outputs `target/wasm32v1-none/release/quasar_account.wasm` (`34,792 B`, 30 exported functions) and `quasar_channel.wasm` (`7,748 B`, 6 exported functions).

### 3. Verify Edge Services (`/api/mpp` + `/api/sponsor`) & Repo-Local MCP Server
```bash
npm install
npm run typecheck         # sdk, mcp & web workspaces
npm run test:mpp:offline  # offline crypto, allowlist, mode-downgrade & MPP_KV binding checks
npm run test:mpp          # full suite including live Testnet RPC escrow & sponsor cap checks
npm run test:mcp
```

### 4. Run the 10-Step / 17-Tx Live Stellar Testnet Proof (One Command)
```bash
npm run demo
```

### 5. Launch Web App + Local HTTP 402 MPP & Gasless Sponsor Server
```bash
npm run web
```
Opens on `http://localhost:5173` (production build check: `npm run build:web`).

### 6. Regenerate the 2:46 Judge Cut Video (Playwright + Neural TTS + FFmpeg)
```bash
npx playwright install chromium   # one-time browser install on a fresh clone
npm run video:cut                 # neural TTS + 1080p60 motion-graphics Judge Cut
```
Outputs `scripts/judge-cut/out/quasar-judge-cut.mp4`, `quasar-judge-cut.srt`, and `chapters.txt` (gitignored). Requires `ffmpeg` (and `edge-tts` for neural voiceover; falls back to Windows SAPI if absent).

---

## Repository Structure

```text
quasar/
├── contracts/
│   ├── quasar-account/   # Custom account (__check_auth): ML-DSA-65, RP Passkeys, P27, SEP-40 USD, Freeze, Firewall
│   └── quasar-channel/   # Network-bound payment channel: cumulative Ed25519 commitments & refund
├── packages/
│   ├── sdk/              # Universal TS SDK: ML-DSA-65, RP Passkeys, P27 Delegates, SEP-40, Fee-Bump, Vault Inspector
│   ├── mcp/              # Repo-local stdio JSON-RPC 2.0 MCP Server (packages/mcp) for Claude, Cursor & Antigravity
│   └── web/              # Vite + React live Testnet app + Edge Worker (/api/mpp with Cloudflare KV & /api/sponsor)
├── scripts/
│   ├── demo-e2e.ts       # One-command 10-step (17-tx) live Stellar Testnet verification harness
│   ├── verify-proofs.ts  # Read-only Testnet proof verifier (zero secrets, zero new txs)
│   ├── verify-mpp.ts     # Automated verification of HTTP 402 RPC escrow, KV binding & Fee-Bump relayer
│   └── judge-cut/        # Automated 2:46 Judge Cut motion-graphics + neural TTS video pipeline
├── deployments/
│   └── testnet.json      # Public verified Testnet v3 contract IDs, WASM hashes & 17 tx hashes
├── .github/workflows/
│   ├── ci.yml            # Strict Rust (65 tests + WASM build), TS typecheck, offline MPP & web build
│   └── testnet-verify.yml# Live Testnet verify:proofs, test:mpp & test:mcp (push + 12h schedule)
├── quasar-logo.png       # Quasar brand mark
├── stellar-logo.png      # Stellar brand mark (monochrome)
└── AGENTS.md             # Concise verification guide for judges and automated runners
```

## Quantum Posture, Security & Known Limitations

### What Is Post-Quantum vs. Classical Today
| Tier | Key / Auth Mechanism | Quantum Posture | Blast-Radius Containment |
|---|---|---|---|
| **Guardian Root** | **CAP-0087 `ML-DSA-65`** (FIPS 204) | **Post-quantum** | Full policy, oracle binding, `unfreeze()`, rotation & upgrade control (`1,952B` pubkey, `3,309B` sig) |
| **Operator Tier** | RP-bound WebAuthn `secp256r1` Passkey, **P27 `delegate_auth`**, Ed25519 | **Classical** | Rolling token + SEP-40 USD caps, `revoke_agent`, and `freeze()` only (cannot `unfreeze()`) |
| **AI Agent Tier** | Scoped Ed25519 session key (`packages/mcp`) | **Classical** | Single token, rolling token + SEP-40 USD caps, expiry, exact channel-deposit match, base-address allowlist |
| **Channel Vouchers** | Off-chain Ed25519 commitments (`quasar-channel-v2`) | **Classical** | Bounded by channel escrow deposit & expiry; network-bound against cross-network/cross-contract replay |

*Roadmap:* Migrate Operator and Agent authentication to post-quantum primitives as native hardware/WebAuthn PQ support and classic account PQ signers roll out on Stellar.

### Known Limitations (Hackathon Scope)
- **Demo vault keys in `localStorage`:** The browser sandbox generates fresh Testnet guardian, operator, agent, delegate, and fee-payer keys locally and persists them in `localStorage` so your vault survives reloads. **Never use this demo key storage for real funds.**
- **Repo-local MCP server:** `packages/mcp` (`@quasar/mcp`) is marked `private: true` and is not published on npm; run it locally via `npm run mcp` or `npx tsx packages/mcp/src/index.ts`.
- **Cloudflare KV eventual consistency:** `/api/mpp` persists monotonic voucher high-water marks in Cloudflare KV (`MPP_KV`, 30-day TTL) across restarts and cold isolates; KV is eventually consistent globally, so mainnet high-frequency multi-region deployments should upgrade the replay counter to a strongly consistent Cloudflare Durable Object per channel.
- **Testnet-only gasless relayer:** `/api/sponsor` auto-funds an ephemeral Friendbot sponsor keypair and enforces a strict `10 XLM` outer fee cap (`MAX_SPONSOR_CAP = 100_000_000` stroops). Production mainnet deployment requires a secret-managed sponsor key, contract/method allowlists, authentication, and rate limiting.
- **Sandbox preview mode:** `/api/mpp?mode=sandbox` exists for instant zero-wallet wire previews (set `ALLOW_SANDBOX_MPP=false` in production) and does **not** complete Judge Tour step 4. Server mode always governs — `Authorization` headers cannot downgrade `onchain` to `sandbox`, and channel contracts are strictly allowlisted.
- **Single-key Guardian governance (no timelock):** `rotate_guardian()` and `upgrade()` currently authorize immediately with one ML-DSA-65 Guardian signature; mainnet treasuries should enforce an M-of-N ML-DSA-65 threshold and upgrade timelock.
- **Compact WebAuthn `clientDataJSON` matching:** `webauthn.rs` matches standard browser-serialized `"type":`, `"challenge":`, and `"origin":` keys with no whitespace after `:` (blocks duplicate-key injection for standard WebAuthn authenticators).
- **No external audit:** Quasar is an open-source reference implementation deployed and tested on **Stellar Testnet**. It has not undergone an external security audit and must not hold Mainnet value prior to audit.

## License
Apache-2.0 — see [LICENSE](./LICENSE).
