<div align="center">

<img width="64" height="64" alt="Quasar" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 36' fill='none'%3E%3Crect width='36' height='36' rx='9' fill='%23000000'/%3E%3Ccircle cx='18' cy='18' r='13' stroke='%23ffffff' stroke-opacity='0.25' stroke-width='1' stroke-dasharray='2.5 3.5'/%3E%3Cellipse cx='18' cy='18' rx='14.5' ry='5.2' transform='rotate(-32 18 18)' stroke='%23ffffff' stroke-width='1.5'/%3E%3Cpath d='M18 5.5L19.6 16.4L30.5 18L19.6 19.6L18 30.5L16.4 19.6L5.5 18L16.4 16.4L18 5.5Z' fill='%23ffffff'/%3E%3C/svg%3E" />

# QUASAR

**Post-Quantum Smart Treasury & Agent Spend Firewall on Stellar (Protocol 30 "Bell")**

[![Live App](https://img.shields.io/badge/Live_Demo-quasar--stellar.pages.dev-000000?style=for-the-badge&logo=cloudflare&logoColor=white)](https://quasar-stellar.pages.dev)
[![Stellar Protocol 30](https://img.shields.io/badge/Stellar-Protocol_30_Bell-111111?style=for-the-badge)](https://stellar.org/protocol-upgrades)
[![Soroban SDK](https://img.shields.io/badge/Soroban_SDK-30.0.0-111111?style=for-the-badge&logo=rust&logoColor=white)](https://developers.stellar.org/)
[![CAP-0087](https://img.shields.io/badge/CAP--0087-ML--DSA--65-111111?style=for-the-badge)](https://stellar.org/blog/developers/bell-protocol-30-upgrade-guide)
[![CAP-0084](https://img.shields.io/badge/CAP--0084-W..._Muxed-111111?style=for-the-badge)](https://stellar.org/blog/developers/bell-protocol-30-upgrade-guide)
[![License](https://img.shields.io/badge/License-Apache_2.0-111111?style=for-the-badge)](./Cargo.toml)

<br/>

**[Live Web App](https://quasar-stellar.pages.dev)** · **[Guardian Lab](https://quasar-stellar.pages.dev/guardian)** · **[W-Muxed Router](https://quasar-stellar.pages.dev/routing)** · **[Agent Channels](https://quasar-stellar.pages.dev/agents)** · **[Live Testnet Proofs](https://quasar-stellar.pages.dev/proofs)**

</div>

---

## What Is Quasar?

**Quasar** works like a **quantum-safe corporate bank account with programmable spending cards** for teams and autonomous AI agents on Stellar.

Classic Stellar `G...` accounts still rely on Ed25519 and give a single key all-or-nothing control. With **Protocol 30 ("Bell")**, Stellar introduced native post-quantum signature verification (**CAP-0087 `ML-DSA`**) exclusively for Soroban smart accounts (`C...`) and muxed contract addresses (**CAP-0084 `W...`**). Quasar combines these primitives with an off-chain streaming payment channel (`QuasarChannel`) into one ready-to-use treasury stack:

| Pillar | Protocol Primitive | What It Gives You |
|---|---|---|
| **Guardian Vault** | **CAP-0087 `ML-DSA-65`** (`env.crypto().ml_dsa_65_verify`) | NIST FIPS 204 post-quantum root key with domain-separated context (`quasar:guardian:v1`) for policy changes, rotation, and upgrades. |
| **Operator Tier** | **Ed25519** + **WebAuthn `secp256r1` Passkeys** | Daily treasury operations bounded by per-tx and rolling-window token limits, plus an instant **`revoke_agent` kill switch**. |
| **Agent Spend Firewall** | **Custom `__check_auth`** + **CAP-0084 `W...`** | Scoped session keys locked to one token, rolling spend cap, expiry, and allowlisted base recipients — automatically de-muxing `W...` invoice addresses. |
| **Streaming Channels** | **`QuasarChannel`** (MPP-style cumulative commitments) | Escrow once, stream dozens of off-chain Ed25519 vouchers in milliseconds (zero ledger wait per API call), and settle in 1 close tx with automatic refund. |

---

## Architecture

```mermaid
flowchart LR
    G["Guardian<br/>ML-DSA-65 (CAP-0087)<br/>Root Policy & Upgrades"] -->|Full Control| QA
    O["Operator<br/>Ed25519 / WebAuthn Passkey<br/>Daily Caps + Kill Switch"] -->|Bounded Spend & Revoke| QA
    A["AI Agent<br/>Scoped Session Key<br/>Token + Window + Allowlist"] -->|Firewall Checked| QA

    QA["QuasarAccount (C...)<br/>Custom __check_auth"] -->|Direct Pay| W["Vendor Contract (W...)<br/>CAP-0084 Virtual Invoice #42"]
    QA -->|Escrow Deposit| QC["QuasarChannel (C...)<br/>Off-Chain Voucher Stream"]
    QC -->|1-Tx Settlement| P["API / Compute Provider"]
    QC -.->|Unused Balance Refund| QA
```

---

## Live Verified Stellar Testnet Deployment

Every contract and transaction below was deployed and executed live on **Stellar Testnet (Protocol 30)** via `npm run demo` — recorded in [`deployments/testnet.json`](./deployments/testnet.json) and displayed live at **[quasar-stellar.pages.dev/proofs](https://quasar-stellar.pages.dev/proofs)**.

### Deployed Contracts
| Contract | Testnet Contract ID | Explorer |
|---|---|---|
| **QuasarAccount** | `CAXTRTLW5M7SZTW6G5HS7F6BMRGOVQFQAXNEQIJWHNZCMJ5UCDNDCAOE` | [Inspect on Stellar Expert](https://stellar.expert/explorer/testnet/contract/CAXTRTLW5M7SZTW6G5HS7F6BMRGOVQFQAXNEQIJWHNZCMJ5UCDNDCAOE) |
| **QuasarChannel** | `CB2KERSL6ZG67ISGQ3KTQXJXH2HFZJ3NSC6FXUZ3MWQ57EJ2IFG3PRW4` | [Inspect on Stellar Expert](https://stellar.expert/explorer/testnet/contract/CB2KERSL6ZG67ISGQ3KTQXJXH2HFZJ3NSC6FXUZ3MWQ57EJ2IFG3PRW4) |
| **VendorContract** (`W...` target) | `CAZK5BSEZ6LRZCWQUGUE6BQFERK2APZNXBVKCBDGWSJHTYVEGVVTYESJ` | [Inspect on Stellar Expert](https://stellar.expert/explorer/testnet/contract/CAZK5BSEZ6LRZCWQUGUE6BQFERK2APZNXBVKCBDGWSJHTYVEGVVTYESJ) |

### Verified On-Chain Transactions
| # | Action | Protocol 30 Feature Proven | Testnet Tx |
|---:|---|---|---|
| 1 | **Fund Treasury** | 50 XLM native SAC transfer into `QuasarAccount` | [`a8dc4ff5...35052b1`](https://stellar.expert/explorer/testnet/tx/a8dc4ff5acd25c1395b9b14103dc12d37eaafe452683cb8906bce128a35052b1) |
| 2 | **`set_channel`** | **CAP-0087 ML-DSA-65** Guardian auth on-chain | [`e23dc940...1afaad25`](https://stellar.expert/explorer/testnet/tx/e23dc94020f9a54f8a407e7b5aabd8e5ee6939945bccfdbae2e0b8cf1afaad25) |
| 3 | **`set_operator_limit`** | **CAP-0087 ML-DSA-65** Guardian auth on-chain | [`f2542a2d...4200e7e`](https://stellar.expert/explorer/testnet/tx/f2542a2d2fcebc8f2b1f2974de2aba3d84fdbf4a57f61e7df20d244ea4200e7e) |
| 4 | **`grant_agent`** | **CAP-0087 ML-DSA-65** delegates scoped agent policy | [`629c01c9...213c32a9`](https://stellar.expert/explorer/testnet/tx/629c01c99409dc45dc4fa08e2640405455584f21ebfe60937b9ae628213c32a9) |
| 5 | **Muxed `W...` Payment** | **CAP-0084** Agent pays `WAZK5B...FLDOQ` (Invoice `#42`) | [`0ada9a75...85254081`](https://stellar.expert/explorer/testnet/tx/0ada9a751642c0368dc91ce3a3ab942bb12b6d89165e57e35cb332bb85254081) |
| 6 | **`channel.open`** | Multi-context Agent escrow (5.0 XLM into `QuasarChannel`) | [`9376d7cc...cc13ad8a`](https://stellar.expert/explorer/testnet/tx/9376d7cce8df0347fbd28ffaac99bdd057b68f5f943acc6c67bf9b85cc13ad8a) |
| 7 | **`channel.close`** | 25 off-chain vouchers settled (2.5 XLM paid, 2.5 XLM refunded) | [`4e7e8446...8e518dab`](https://stellar.expert/explorer/testnet/tx/4e7e84467977d36228a7d8ae210c1a9d3c999b7ec7d6f58c181c6aba8e518dab) |
| 8 | **`revoke_agent`** | Operator-tier emergency kill switch | [`92042907...73d9f41c`](https://stellar.expert/explorer/testnet/tx/920429078e257a7e54844ebea8397f1743d2020cd6a48438a8077f1173d9f41c) |

---

## How to Run

### Prerequisites
- **Rust** + `wasm32v1-none` target (`rustup target add wasm32v1-none`)
- **Stellar CLI `30.0.1`**
- **Node.js `>= 22.12`**

### 1. Run Soroban Contract Unit Tests (`9 / 9` passing)
```bash
cargo test --workspace
```
Verifies ML-DSA-65 valid & tampered rejection, WebAuthn `secp256r1` passkeys + UP flag, Operator rolling limits + kill switch, CAP-0084 `W...` muxed routing, Agent firewall + channel TTL bounds, and `QuasarChannel` partial claims, cooperative close + refund, and expiry reclaim.

### 2. Build Optimized Protocol 30 WASM Contracts
```bash
stellar contract build --optimize
```
Produces:
- `target/wasm32v1-none/release/quasar_account.wasm` (`22.4 KB`)
- `target/wasm32v1-none/release/quasar_channel.wasm` (`7.4 KB`)

### 3. Run the Live Testnet End-to-End Proof (One Command)
```bash
npm install
npm run demo
```
Funds fresh Testnet keys via Friendbot, deploys both contracts, executes all 8 on-chain proofs (including an on-chain rogue-recipient firewall rejection), and writes public IDs & tx hashes to `deployments/testnet.json`.

### 4. Launch the Web App Locally
```bash
npm run web
```
Opens on `http://localhost:5173` (production build check: `npm run build:web`).

---

## Repository Structure

```text
quasar/
├── contracts/
│   ├── quasar-account/   # Soroban custom account (__check_auth): ML-DSA-65, Passkeys, Agent Firewall
│   └── quasar-channel/   # Unidirectional payment channel: cumulative Ed25519 commitments & refund
├── packages/
│   ├── sdk/              # TypeScript SDK (@stellar/stellar-sdk@17.4.0, @noble/post-quantum@0.8.0)
│   └── web/              # Multi-page Vite + React web app (/, /guardian, /routing, /agents, /proofs)
├── scripts/
│   └── demo-e2e.ts       # One-command live Stellar Testnet deployment & verification harness
├── deployments/
│   └── testnet.json      # Public verified Testnet contract IDs & tx hashes (zero secrets)
└── AGENTS.md             # Concise verification guide for judges and automated runners
```

---

## Scope & Transparency
- **Fully on-chain & verified on Testnet:** Both Soroban contracts (`quasar-account`, `quasar-channel`), TypeScript SDK (`@quasar/sdk`), and the 7-step live Testnet verification harness (`npm run demo`).
- **Web application:** Loads live Stellar Testnet RPC ledger status and verified `deployments/testnet.json` proofs; its interactive `/guardian`, `/routing`, and `/agents` workspaces execute real FIPS 204 ML-DSA-65, CAP-0084 `W...`, and Ed25519 cryptography directly in the browser without requiring a wallet extension.
- **Audit status:** Built for Stellar Hacks: Full Orbit on Testnet; not audited for Mainnet value.

## License
Apache-2.0
