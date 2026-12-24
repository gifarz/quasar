<div align="center">

<p align="center">
  <img width="72" height="72" alt="Quasar" src="./quasar-logo.png" />
  &nbsp;&nbsp;&times;&nbsp;&nbsp;
  <img width="72" height="72" alt="Stellar" src="./stellar-logo.png" />
</p>

# QUASAR

**Post-Quantum Smart Treasury, WebAuthn Passkey Vault & HTTP 402 MPP Agent Firewall on Stellar**

[![Live App](https://img.shields.io/badge/Live_App-usequasar.pages.dev-000000?style=for-the-badge&logo=cloudflare&logoColor=white)](https://usequasar.pages.dev)
[![Protocol 30 + 27](https://img.shields.io/badge/Stellar-Protocol_30_Bell_%2B_P27_Zipper-111111?style=for-the-badge)](https://stellar.org/protocol-upgrades)
[![Soroban SDK](https://img.shields.io/badge/Soroban_SDK-30.0.0-111111?style=for-the-badge&logo=rust&logoColor=white)](https://developers.stellar.org/)
[![CAP-0087](https://img.shields.io/badge/CAP--0087-ML--DSA--65-111111?style=for-the-badge)](https://stellar.org/blog/developers/bell-protocol-30-upgrade-guide)
[![CAP-0084](https://img.shields.io/badge/CAP--0084-W..._Muxed-111111?style=for-the-badge)](https://stellar.org/blog/developers/bell-protocol-30-upgrade-guide)
[![MCP Server](https://img.shields.io/badge/AI_Agent_MCP-@quasar%2Fmcp-111111?style=for-the-badge)](./packages/mcp)
[![Tests](https://img.shields.io/badge/Tests-15%2F15_%2B_Proptest_Fuzz-111111?style=for-the-badge)](./contracts)
[![CI](https://img.shields.io/github/actions/workflow/status/gifarz/quasar/ci.yml?branch=main&style=for-the-badge&label=CI&color=111111)](https://github.com/gifarz/quasar/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/License-Apache_2.0-111111?style=for-the-badge)](./LICENSE)

<br/>

**[Live Web App](https://usequasar.pages.dev)** · **[Watch 2:46 Judge Cut](https://www.youtube.com/watch?v=AVn-yBk2abI)** · **[Full 6-min Walkthrough](https://youtu.be/K1bbzO5wkUA)** · **[Guardian & Passkey Vault](https://usequasar.pages.dev/guardian)** · **[W-Muxed Invoice Ledger](https://usequasar.pages.dev/routing)** · **[HTTP 402 MPP Agent Stream](https://usequasar.pages.dev/agents)** · **[Live Vault Inspector & Proofs](https://usequasar.pages.dev/proofs)**

</div>

---

## Why Quasar Stands Out

**The agent spend firewall is enforced inside the Stellar smart account (`QuasarAccount::__check_auth`) — not in a prompt or wrapper vault — with HTTP 402 payments verified against live Soroban escrow.**

- **Unbypassable on-chain policy:** `QuasarAccount::__check_auth` gates every transfer and channel open directly inside the account contract; agents cannot route around it.
- **CAP-0084 `W...` de-muxing on-chain:** Virtual invoice destinations (`C... + u64`) are de-muxed inside the firewall against allowlisted base addresses and reconciled via SAC `to_muxed_id` events.
- **Anti-smuggling channel matching:** Exact channel-deposit matching blocks agents from sneaking extra raw transfers into the channel contract.
- **Real RPC escrow verification:** `/api/mpp` queries live `Channel(id)` persistent storage via Soroban `getLedgerEntries` (deposit, expiry, closed state, `commitment_key`, monotonicity) — never trusting client headers or allowing `onchain -> sandbox` downgrades.
- **Gasless Fee-Bump UX:** `/api/sponsor` wraps Passkey, Protocol 27 delegated, and Agent transactions with dynamic fee sizing (capped at `10 XLM` on Testnet).
- **Independently verifiable today:** Run `npm run verify:proofs` (read-only, zero secrets, zero new txs) to confirm all 3 contracts, WASM hashes, `W...` invoice #42, and all 12 Testnet transactions on-chain.

## Who It Is For & Why Now

- **Who it is for:** Stellar-native startups, DAOs, and AI-agent platforms managing a shared treasury.
- **The problem:** Classic `G...` accounts rely on one all-or-nothing quantum-vulnerable Ed25519 key; handing raw keys to staff or AI agents risks draining funds; settling every paid API call on-chain is too slow (~5s/tx).
- **What Quasar delivers:** One `C...` smart treasury governed by a post-quantum `ML-DSA-65` Guardian, bounded operator/agent spending cards with an instant kill switch, zero-deploy `W...` invoice reconciliation, and sub-second HTTP `402` payment channels.
- **Why Stellar, why now:** Protocol 30 ("Bell") and Protocol 27 ("Zipper") natively ship `ML-DSA-65` (`CAP-0087`), muxed contract addresses (`CAP-0084`), and delegated account auth (`delegate_auth`).

## What Is Quasar?

**Quasar** works like a **quantum-safe corporate bank account with programmable spending cards** for teams and autonomous AI agents on Stellar.

Classic Stellar `G...` accounts still rely on Ed25519 and give a single key all-or-nothing control. With **Protocol 30 ("Bell")** and **Protocol 27 ("Zipper")**, Stellar introduced native post-quantum lattice signature verification (**CAP-0087 `ML-DSA`**) for Soroban smart accounts (`C...`), muxed contract addresses (**CAP-0084 `W...`**), and native delegated account auth (`delegate_auth`). Quasar unites all of these with an **on-chain RPC escrow-verified HTTP `402 Payment Required` (MPP) edge server**, a **gasless Fee-Bump relayer (`/api/sponsor`)**, and a **repo-local AI Agent MCP server (`packages/mcp`)**:

| Pillar | Stellar Primitives | What It Delivers |
|---|---|---|
| **Guardian Root** | **CAP-0087 `ML-DSA-65`** (`env.crypto().ml_dsa_65_verify`) | NIST FIPS 204 post-quantum root key (`1,952B` pubkey, `3,309B` sig, `quasar:guardian:v1` domain context) controlling policy, rotation, and upgrades. |
| **Operator Tier** | **WebAuthn `secp256r1` Passkeys** + **Protocol 27 `delegate_auth`** + **Ed25519** | Daily operations via TouchID / FaceID / Windows Hello Passkeys or delegated Varial / Freighter `G...` wallets, bounded by rolling token limits + an instant **`revoke_agent` kill switch**. |
| **Agent Spend Firewall** | **Custom `__check_auth`** + **CAP-0084 `W...`** + **Deposit Matching** | Scoped session keys locked to one token, rolling window cap, expiry, exact channel-deposit matching, and base-address allowlists (automatically de-muxing `W...` invoices and reconciling `to_muxed_id` SAC events). |
| **HTTP 402 MPP & RPC Escrow** | **`QuasarChannel` v2** + **`/api/mpp`** (`getLedgerEntries`) | Agents negotiate real HTTP `402 Payment Required`, stream network-bound Ed25519 vouchers verified against live Soroban persistent storage (`Channel(id)` deposit, expiry, commitment key & monotonicity), and settle in 1 close tx. |
| **Gasless Sponsor & MCP** | **`FeeBumpTransaction` (`/api/sponsor`)** + **repo-local MCP (`packages/mcp`)** | Edge relayer parses the inner `TransactionV1Envelope` fee and dynamically wraps transactions in `ENVELOPE_TYPE_TX_FEE_BUMP` (up to a `10 XLM` safety ceiling so high-rent `QuasarChannel.open` txs settle gaslessly), while the repo-local MCP server (`packages/mcp`, `private: true`) lets Claude, Cursor, or Antigravity spend safely from a scoped Agent key. |

---

## Architecture

```mermaid
flowchart LR
    G["Guardian<br/>ML-DSA-65 (CAP-0087)<br/>Root Policy & Upgrades"] -->|Full Control| QA
    O["Operator<br/>WebAuthn Passkey / P27 Delegate / Ed25519<br/>Rolling Caps + Kill Switch"] -->|Bounded Spend & Revoke| QA
    A["AI Agent / @quasar/mcp<br/>Scoped Session Key<br/>Token + Window + Allowlist"] -->|Firewall + /api/sponsor Fee-Bump| QA

    QA["QuasarAccount (C...)<br/>Custom __check_auth"] -->|Pay + Reconcile to_muxed_id| W["Vendor Contract (W...)<br/>CAP-0084 Virtual Invoices"]
    QA -->|Exact-Matched Escrow| QC["QuasarChannel v2 (C...)<br/>Network-Bound Vouchers"]
    A -.->|HTTP 402 Payment Header| MPP["/api/mpp Edge Server<br/>Ed25519 + Soroban getLedgerEntries"]
    QC -.->|Live Escrow Verification| MPP
    QC -->|1-Tx Close & Pay + Refund| QA
```

---

## Live Interactive Browser Experience (Zero Extension Required, Gasless Enabled)

Visit **[https://usequasar.pages.dev](https://usequasar.pages.dev)**, open the **Judge Tour (0/5)** checklist in the bottom-right corner, and click **"Deploy My Live Testnet Vault"** on any feature page:
1. Auto-funds fresh Testnet accounts, deploys **your personal `QuasarAccount` (`C...`)** on Stellar Testnet funded with **50 XLM**, persists it across refreshes, and routes transactions through **`/api/sponsor` Gasless Fee-Bumps**.
2. **Guardian, Passkeys & P27 Delegation (`/guardian`):** View live 3-tier rolling spend meters, register a **device WebAuthn Passkey** (TouchID / FaceID / Windows Hello) or connect **Varial / Freighter (or 1-click browser `G...` delegate)** via **Protocol 27 `AddressWithDelegates`**, and execute live bounded XLM transfers.
3. **CFO W-Muxed Invoice Ledger (`/routing`):** Settle multiple virtual invoices (`#42`, `#108`, `#9001`, `#7777`) sharing one base `C...` vendor contract and watch each row flip from `UNPAID` to `PAID · to_muxed_id=<id>` via live Soroban SAC event reconciliation.
4. **HTTP 402 MPP & Wire Inspector (`/agents`):** Benchmark `<15 ms` off-chain vouchers against `~5,200 ms` on-chain calls, inspect live `402 WWW-Authenticate` / `Authorization: Payment` / `Payment-Receipt` wire headers + Quantum-Risk Posture scans, verify live Soroban RPC rogue-transfer blocks, and trigger the Operator kill switch.
5. **Live Any-Vault Inspector & MCP (`/proofs`):** Query any `C...` vault on Stellar Testnet (or share `/proofs?vault=C...`) to inspect its live XLM balance, 1,952-byte ML-DSA-65 Guardian SHA-256 fingerprint, spend windows, and contract events, or copy the `@quasar/mcp` config for Claude / Cursor.

---

## Live Verified Stellar Testnet Deployment (`deployments/testnet.json`)

### Deployed v2 Contracts
| Contract | Testnet Contract ID | WASM SHA-256 / Explorer |
|---|---|---|
| **QuasarAccount v2** | `CA6M4IF6LNT3JRR2OX3LMWUPLCRESGX53VRMBAG5DU4OM2LGGHKBSZMY` | [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CA6M4IF6LNT3JRR2OX3LMWUPLCRESGX53VRMBAG5DU4OM2LGGHKBSZMY) (`78e3aa78...348a`) |
| **QuasarChannel v2** | `CAMQJFFBJRS7D2DM3SOT7R7DJLSKPWWU7CSS6MX4F4WNGOQYXG6OHK6R` | [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CAMQJFFBJRS7D2DM3SOT7R7DJLSKPWWU7CSS6MX4F4WNGOQYXG6OHK6R) (`0b15c9f4...fc69`) |
| **VendorContract** (`W...` target) | `CDMJ2E4SZ4YFQXJ7JS6PG5PLOY2T35M6HEG5TXZU4URHDSFIVRXRYM7B` | [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CDMJ2E4SZ4YFQXJ7JS6PG5PLOY2T35M6HEG5TXZU4URHDSFIVRXRYM7B) |

### 12 Verified On-Chain Transactions (`npm run demo`)
| # | Action | Protocol Feature Proven | Testnet Tx |
|---:|---|---|---|
| 1 | **Fund Treasury** | 50 XLM native SAC deposit into `QuasarAccount` | [`0f293db1...5237f3d7`](https://stellar.expert/explorer/testnet/tx/0f293db18c09846187694cef3e430fac2e994ed01b9214d1a80957b35237f3d7) |
| 2 | **`set_channel`** | **CAP-0087 ML-DSA-65** Guardian auth | [`5f828816...d8c240f6`](https://stellar.expert/explorer/testnet/tx/5f82881613a9366c5eaec093ff989a6a140d5bc6eeed095c8907d49ed8c240f6) |
| 3 | **`set_operator_limit`** | **CAP-0087 ML-DSA-65** Guardian auth | [`1fd97f33...239ad59e`](https://stellar.expert/explorer/testnet/tx/1fd97f330889dc6fcea8cca0e93e4b08b442ee75f11702da39f70062239ad59e) |
| 4 | **`set_passkey`** | **CAP-0087 ML-DSA-65** registers `secp256r1` Passkey | [`4648ff4a...de093ff5`](https://stellar.expert/explorer/testnet/tx/4648ff4a14c7e2c46a32a1ca15ad46c39139f765d00385d077595f87de093ff5) |
| 5 | **`set_delegate`** | **CAP-0087 ML-DSA-65** registers **Protocol 27** delegate | [`4cdd0c43...3a658191`](https://stellar.expert/explorer/testnet/tx/4cdd0c435839e8247aacccfc61794fed7e88ed0fe52d82ffde0ac5a13a658191) |
| 6 | **`grant_agent`** | **CAP-0087 ML-DSA-65** delegates scoped agent policy | [`e3cb4010...161e8dc7`](https://stellar.expert/explorer/testnet/tx/e3cb4010edb5272654350aae78a8b0fa5ad2b26cb1fce5dcd7c357f3161e8dc7) |
| 7 | **Passkey Transfer** | **WebAuthn `secp256r1` (ES256)** on-chain payment (0.25 XLM) | [`f7fa988a...40365368`](https://stellar.expert/explorer/testnet/tx/f7fa988ab663a2720d037399f15d7d041547762220609ccd5a46015940365368) |
| 8 | **Delegated Transfer** | **Protocol 27 `AddressWithDelegates`** payment (0.25 XLM) | [`b43b95c2...f3ba8a73`](https://stellar.expert/explorer/testnet/tx/b43b95c21c8de5a10ddda9d98f54d1d35a38e73d0ad7cbd1bf4231cff3ba8a73) |
| 9 | **Muxed `W...` Payment** | **CAP-0084** `WDMJ2E...FJRKM` + **`to_muxed_id=42` SAC reconciled** | [`0058788e...a7f4f55c`](https://stellar.expert/explorer/testnet/tx/0058788ecb23ea523de0b43443fdeb8d1627488ca7475ac89e609642a7f4f55c) |
| 10 | **`channel.open`** | Exact-matched Agent escrow (5.0 XLM into `QuasarChannel` v2) | [`0e9d19fe...863d9d29`](https://stellar.expert/explorer/testnet/tx/0e9d19fe99678c43401b44c7181f5f80d08188ceab784a59eb2aecf6863d9d29) |
| 11 | **`channel.close`** | 25 network-bound vouchers settled (2.5 XLM paid, 2.5 XLM refunded) | [`abf8e605...f5b27417`](https://stellar.expert/explorer/testnet/tx/abf8e605668c295aba37c26330162a37f472ffd7c510c6aa94f9623df5b27417) |
| 12 | **`revoke_agent`** | Operator-tier emergency kill switch (final balance: `46.50 XLM`) | [`addb7622...d5535`](https://stellar.expert/explorer/testnet/tx/addb762204bd78b02674494024a12200cb5a2f2a518f0c45b0b909cd595d5535) |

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
Confirms all 3 deployed contract instances & WASM hashes via Soroban RPC, validates the CAP-0084 `W...` StrKey round-trip, and checks all 12 submitted transactions on Horizon Testnet without sending any new transaction.

### 1. Run Unit, Security Regression & `proptest` Fuzz Suite (`15 / 15` passing)
```bash
cargo test --workspace
```
Includes **304 randomized `proptest` property-fuzz cases** proving spend-window boundaries and strict payment-channel conservation of funds (`funder + payee + channel == total_supply`), plus regression tests for untracked channel transfer smuggling, Protocol 27 `AddressWithDelegates`, hybrid co-signing, and cross-network voucher replay protection.

### 2. Build Optimized Protocol 30 WASM Contracts
```bash
stellar contract build --optimize
```
Outputs `target/wasm32v1-none/release/quasar_account.wasm` (`22.9 KiB` / `23,473 B`) and `quasar_channel.wasm` (`7.6 KiB` / `7,748 B`).

### 3. Verify Edge Services (`/api/mpp` + `/api/sponsor`) & AI Agent MCP Server
```bash
npm install
npm run typecheck         # sdk, mcp & web workspaces
npm run test:mpp:offline  # offline crypto, allowlist & mode-downgrade regression checks
npm run test:mpp          # full suite including live Testnet RPC escrow & sponsor cap checks
npm run test:mcp
```

### 4. Run the 9-Step / 12-Tx Live Stellar Testnet Proof (One Command)
```bash
npm run demo
```

### 5. Launch Web App + Local HTTP 402 MPP & Gasless Sponsor Server
```bash
npm run web
```
Opens on `http://localhost:5173` (production build check: `npm run build:web`).

### 6. Record the End-to-End Live Testnet Demo Video (Playwright + Voiceover)
```bash
npx playwright install chromium   # one-time browser install on a fresh clone
npm run video:tts                 # generate neural voiceover clips (cached by hash)
npm run video:record              # drive scenes live against Stellar Testnet
npm run video:compose             # assemble MP4, SRT captions & chapters.txt
# or run the full pipeline:
npm run video
```
Outputs `scripts/demo-video/out/quasar-demo.mp4`, `quasar-demo.srt`, and `chapters.txt` (gitignored). Requires `ffmpeg` (and `edge-tts` for neural voiceover; falls back to Windows SAPI if absent).

---

## Repository Structure

```text
quasar/
├── contracts/
│   ├── quasar-account/   # Custom account (__check_auth): ML-DSA-65, Passkeys, P27 Delegates, Firewall
│   └── quasar-channel/   # Network-bound payment channel: cumulative Ed25519 commitments & refund
├── packages/
│   ├── sdk/              # Universal TS SDK: ML-DSA-65, Passkeys, P27 Delegates, Fee-Bump, Vault Inspector
│   ├── mcp/              # Stdio JSON-RPC 2.0 MCP Server (@quasar/mcp) for Claude, Cursor & Antigravity
│   └── web/              # Vite + React live Testnet app + Edge Worker (/api/mpp & /api/sponsor)
├── scripts/
│   ├── demo-e2e.ts       # One-command 9-step (12-tx) live Stellar Testnet verification harness
│   ├── verify-mpp.ts     # Automated verification of HTTP 402 RPC escrow checks & Fee-Bump relayer
│   └── demo-video/       # Automated Playwright + neural TTS + FFmpeg demo video pipeline
├── deployments/
│   └── testnet.json      # Public verified Testnet contract IDs, WASM hashes & 12 tx hashes
├── quasar-logo.png       # Quasar brand mark
├── stellar-logo.png      # Stellar brand mark (monochrome)
└── AGENTS.md             # Concise verification guide for judges and automated runners
```

## Quantum Posture, Security & Known Limitations

### What Is Post-Quantum vs. Classical Today
| Tier | Key / Auth Mechanism | Quantum Posture | Blast-Radius Containment |
|---|---|---|---|
| **Guardian Root** | **CAP-0087 `ML-DSA-65`** (FIPS 204) | **Post-quantum** | Full policy & upgrade control (`1,952B` pubkey, `3,309B` sig) |
| **Operator Tier** | WebAuthn `secp256r1` Passkey, **P27 `delegate_auth`**, Ed25519 | **Classical** | Rolling per-tx & per-window caps + `revoke_agent` only |
| **AI Agent Tier** | Scoped Ed25519 session key (`@quasar/mcp`) | **Classical** | Single token, rolling cap, expiry, exact channel-deposit match, base-address allowlist |
| **Channel Vouchers** | Off-chain Ed25519 commitments (`quasar-channel-v2`) | **Classical** | Bounded by channel escrow deposit & expiry; network-bound against replay |

*Roadmap:* Migrate Operator and Agent authentication to post-quantum primitives as native hardware/WebAuthn PQ support and classic account PQ signers roll out on Stellar.

### Known Limitations (Hackathon Scope)
- **Demo vault keys in `localStorage`:** The browser sandbox generates fresh Testnet guardian, operator, agent, delegate, and fee-payer keys locally and persists them in `localStorage` so your vault survives reloads. **Never use this demo key storage for real funds.**
- **WebAuthn `rpIdHash` / `origin` binding:** `contracts/quasar-account/src/webauthn.rs` verifies `"type":"webauthn.get"`, exact Soroban auth `challenge`, the user-present (`UP`) flag, and the `secp256r1` ES256 signature, but does **not** yet bind `rpIdHash` or `origin` to a registered relying party. Full RP-ID/origin binding is required before mainnet.
- **Repo-local MCP server:** `packages/mcp` (`@quasar/mcp`) is marked `private: true` and is not published on npm; run it locally via `npm run mcp` or `npx tsx packages/mcp/src/index.ts`.
- **Voucher replay cache:** `/api/mpp` tracks `highestCumulativeSeen` in a per-isolate in-memory `Map`. Multi-isolate or cold-start durability before mainnet requires a Cloudflare Durable Object, KV, or D1 binding.
- **Testnet-only gasless relayer:** `/api/sponsor` auto-funds an ephemeral Friendbot sponsor keypair and enforces a strict `10 XLM` outer fee cap (`MAX_SPONSOR_CAP = 100_000_000` stroops). Production mainnet deployment requires a secret-managed sponsor key, contract/method allowlists, authentication, and rate limiting.
- **Sandbox preview mode:** `/api/mpp?mode=sandbox` exists for instant zero-wallet wire previews (set `ALLOW_SANDBOX_MPP=false` in production) and does **not** complete Judge Tour step 4. Server mode always governs — `Authorization` headers cannot downgrade `onchain` to `sandbox`, and channel contracts are strictly allowlisted.
- **No external audit:** Quasar is an open-source reference implementation deployed and tested on **Stellar Testnet**. It has not undergone an external security audit and must not hold Mainnet value prior to audit.

## License
Apache-2.0 — see [LICENSE](./LICENSE).
