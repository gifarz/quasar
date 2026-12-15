<div align="center">

<img width="64" height="64" alt="Quasar" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 36' fill='none'%3E%3Crect width='36' height='36' rx='9' fill='%23000000'/%3E%3Ccircle cx='18' cy='18' r='13' stroke='%23ffffff' stroke-opacity='0.25' stroke-width='1' stroke-dasharray='2.5 3.5'/%3E%3Cellipse cx='18' cy='18' rx='14.5' ry='5.2' transform='rotate(-32 18 18)' stroke='%23ffffff' stroke-width='1.5'/%3E%3Cpath d='M18 5.5L19.6 16.4L30.5 18L19.6 19.6L18 30.5L16.4 19.6L5.5 18L16.4 16.4L18 5.5Z' fill='%23ffffff'/%3E%3C/svg%3E" />

# QUASAR

**Post-Quantum Smart Treasury, WebAuthn Passkey Vault & HTTP 402 MPP Agent Firewall on Stellar**

[![Live App](https://img.shields.io/badge/Live_App-quasar--stellar.pages.dev-000000?style=for-the-badge&logo=cloudflare&logoColor=white)](https://quasar-stellar.pages.dev)
[![Protocol 30 + 27](https://img.shields.io/badge/Stellar-Protocol_30_Bell_%2B_P27_Zipper-111111?style=for-the-badge)](https://stellar.org/protocol-upgrades)
[![Soroban SDK](https://img.shields.io/badge/Soroban_SDK-30.0.0-111111?style=for-the-badge&logo=rust&logoColor=white)](https://developers.stellar.org/)
[![CAP-0087](https://img.shields.io/badge/CAP--0087-ML--DSA--65-111111?style=for-the-badge)](https://stellar.org/blog/developers/bell-protocol-30-upgrade-guide)
[![CAP-0084](https://img.shields.io/badge/CAP--0084-W..._Muxed-111111?style=for-the-badge)](https://stellar.org/blog/developers/bell-protocol-30-upgrade-guide)
[![Tests](https://img.shields.io/badge/Tests-15%2F15_%2B_Proptest_Fuzz-111111?style=for-the-badge)](./contracts)

<br/>

**[Live Web App](https://quasar-stellar.pages.dev)** · **[Guardian & Passkey Vault](https://quasar-stellar.pages.dev/guardian)** · **[W-Muxed Invoice Payer](https://quasar-stellar.pages.dev/routing)** · **[HTTP 402 MPP Agent Stream](https://quasar-stellar.pages.dev/agents)** · **[Live Testnet Proofs](https://quasar-stellar.pages.dev/proofs)**

</div>

---

## What Is Quasar?

**Quasar** works like a **quantum-safe corporate bank account with programmable spending cards** for teams and autonomous AI agents on Stellar.

Classic Stellar `G...` accounts still rely on Ed25519 and give a single key all-or-nothing control. With **Protocol 30 ("Bell")** and **Protocol 27 ("Zipper")**, Stellar introduced native post-quantum lattice signature verification (**CAP-0087 `ML-DSA`**) for Soroban smart accounts (`C...`), muxed contract addresses (**CAP-0084 `W...`**), and native delegated account auth (`delegate_auth`). Quasar unites all of these with a **live serverless HTTP `402 Payment Required` (MPP) streaming channel**:

| Pillar | Stellar Primitives | What It Delivers |
|---|---|---|
| **Guardian Root** | **CAP-0087 `ML-DSA-65`** (`env.crypto().ml_dsa_65_verify`) | NIST FIPS 204 post-quantum root key (`1,952B` pubkey, `3,309B` sig, `quasar:guardian:v1` domain context) controlling policy, rotation, and upgrades. |
| **Operator Tier** | **WebAuthn `secp256r1` Passkeys** + **Protocol 27 `delegate_auth`** + **Ed25519** | Daily operations via TouchID / FaceID / Windows Hello Passkeys or delegated external accounts, bounded by rolling token limits + an instant **`revoke_agent` kill switch**. |
| **Agent Spend Firewall** | **Custom `__check_auth`** + **CAP-0084 `W...`** + **Deposit Matching** | Scoped session keys locked to one token, rolling window cap, expiry, exact channel-deposit matching, and base-address allowlists (automatically de-muxing `W...` invoices and reconciling `to_muxed_id` SAC events). |
| **HTTP 402 MPP Channels** | **`QuasarChannel` v2** (`network_id`-bound commitments) + **`/api/mpp`** | Agents negotiate real HTTP `402 Payment Required` (`WWW-Authenticate: Payment`), stream off-chain Ed25519 vouchers in `<1 ms` per call, and settle on-chain in 1 close tx with automatic refund. |

---

## Architecture

```mermaid
flowchart LR
    G["Guardian<br/>ML-DSA-65 (CAP-0087)<br/>Root Policy & Upgrades"] -->|Full Control| QA
    O["Operator<br/>WebAuthn Passkey / P27 Delegate / Ed25519<br/>Rolling Caps + Kill Switch"] -->|Bounded Spend & Revoke| QA
    A["AI Agent<br/>Scoped Session Key<br/>Token + Window + Allowlist"] -->|Firewall Checked| QA

    QA["QuasarAccount (C...)<br/>Custom __check_auth"] -->|Pay + Reconcile to_muxed_id| W["Vendor Contract (W...)<br/>CAP-0084 Virtual Invoice #42"]
    QA -->|Exact-Matched Escrow| QC["QuasarChannel v2 (C...)<br/>Network-Bound Vouchers"]
    A -.->|HTTP 402 Payment Header| MPP["/api/mpp Edge Server<br/>Sub-ms Ed25519 Verify"]
    QC -->|1-Tx Close & Pay| MPP
    QC -.->|Automatic Remainder Refund| QA
```

---

## Live Interactive Browser Experience (Zero Wallet Extension Required)

Visit **[https://quasar-stellar.pages.dev](https://quasar-stellar.pages.dev)** and click **"Deploy My Live Testnet Vault"** on any feature page:
1. Auto-funds fresh Testnet accounts via Friendbot and deploys **your own personal `QuasarAccount` (`C...`)** on Stellar Testnet in ~15 seconds via `Operation.createCustomContract`, funded with **50 XLM**.
2. **Guardian & Passkeys (`/guardian`):** Register your **real device WebAuthn Passkey** (TouchID / FaceID / Windows Hello) on Stellar Testnet via an ML-DSA-65 Guardian tx, then execute a live Passkey-signed XLM transfer on-chain.
3. **W-Muxed Invoicing (`/routing`):** Pay any CAP-0084 `W...` virtual invoice live on Testnet and watch Soroban RPC reconcile the real `to_muxed_id` Stellar Asset Contract event automatically.
4. **HTTP 402 MPP Streaming (`/agents`):** Negotiate a real `HTTP 402 Payment Required` challenge against `https://quasar-stellar.pages.dev/api/mpp`, stream 5 paid API calls with signed `quasar-channel-v2` vouchers, settle & close the channel on-chain, test live Soroban RPC rogue-transfer rejection, and trigger the on-chain Operator kill switch.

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

### 1. Run Unit, Security Regression & `proptest` Fuzz Suite (`15 / 15` passing)
```bash
cargo test --workspace
```
Includes **304 randomized `proptest` property-fuzz cases** proving spend-window boundaries and strict payment-channel conservation of funds (`funder + payee + channel == total_supply`), plus regression tests for untracked channel transfer smuggling, Protocol 27 `AddressWithDelegates`, hybrid co-signing, and cross-network voucher replay protection.

### 2. Build Optimized Protocol 30 WASM Contracts
```bash
stellar contract build --optimize
```
Outputs `target/wasm32v1-none/release/quasar_account.wasm` (`23.4 KB`) and `quasar_channel.wasm` (`7.7 KB`).

### 3. Run the 9-Step Live Stellar Testnet Proof (One Command)
```bash
npm install
npm run demo
```

### 4. Launch Web App + Local HTTP 402 MPP Server (`/api/mpp`)
```bash
npm run web
```
Opens on `http://localhost:5173` (production build check: `npm run build:web`).

---

## Repository Structure

```text
quasar/
├── contracts/
│   ├── quasar-account/   # Custom account (__check_auth): ML-DSA-65, Passkeys, P27 Delegates, Firewall
│   └── quasar-channel/   # Network-bound payment channel: cumulative Ed25519 commitments & refund
├── packages/
│   ├── sdk/              # Universal TS SDK: ML-DSA-65, WebAuthn Passkeys, P27 Delegates, SAC Reconciler
│   └── web/              # Vite + React live Testnet web app + Cloudflare Worker HTTP 402 (/api/mpp)
├── scripts/
│   └── demo-e2e.ts       # One-command 9-step (12-tx) live Stellar Testnet verification harness
├── deployments/
│   └── testnet.json      # Public verified Testnet contract IDs, WASM hashes & 12 tx hashes
└── AGENTS.md             # Concise verification guide for judges and automated runners
```

## Security & Audit Disclosure
Quasar is an open-source hackathon reference implementation deployed and tested on **Stellar Testnet**. It has not undergone an external security audit and should not be used with Mainnet value prior to audit.

## License
Apache-2.0
