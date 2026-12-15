# Quasar — Post-Quantum Smart Treasury & Agent Spend Firewall on Stellar

> Built for **Stellar Hacks: Full Orbit (2026 Year in Review)** on **Protocol 30 "Bell"** (`soroban-sdk 30.0.0`, `stellar-cli 30.0.1`, `@stellar/stellar-sdk 17.4.0`).
>
> **Live Web App:** https://quasar-stellar.pages.dev

**Quasar** upgrades organizations, RWA treasuries, and autonomous AI fleets from classic Ed25519 `G...` accounts to a **NIST FIPS 204 ML-DSA-65 post-quantum Soroban Smart Account (`C...`)**, complete with:

1. **CAP-0087 Post-Quantum Root of Trust (`ML-DSA-65`)** — Native Stellar Core host-function verification (`env.crypto().ml_dsa_65_verify`) with domain-separated context (`quasar:guardian:v1`).
2. **Three-Tier Authorization & WebAuthn Passkeys (`__check_auth`)**:
   - **Guardian (`ML-DSA-65`):** Post-quantum root key for policy changes, key rotation, upgrades, and high-value moves.
   - **Operator (`Ed25519` or `WebAuthn secp256r1 Passkey`):** Daily operations bounded by per-tx and rolling-window token limits, plus an instant **agent kill switch** (`revoke_agent`).
   - **Agent (`Ed25519` session key):** Sandboxed spend firewall enforcing token scope, per-tx/window caps, recipient allowlist, expiration timestamp, and bounded payment-channel funding.
3. **CAP-0084 `W...` Muxed Contract Routing** — The on-chain spend firewall de-muxes `W...` destinations (`MuxedAddress::address()`) and matches against the allowlisted base contract, letting agents pay unlimited virtual invoices/departments (e.g., Invoice `#42`) under a single contract.
4. **Off-Chain Streaming Payment Channels (`QuasarChannel`)** — Unidirectional MPP-style payment channels with cumulative Ed25519 commitments so agents stream dozens of sub-second micropayments off-chain and settle in a single on-chain close transaction with automatic refund.

---

## Live Verified Stellar Testnet Deployment (Protocol 30)

All contracts and transactions below were executed live on Stellar Testnet via `npm run demo` (see [`deployments/testnet.json`](./deployments/testnet.json)):

### Contracts
| Contract | Testnet ID | Explorer |
|---|---|---|
| **QuasarAccount** | `CAXTRTLW5M7SZTW6G5HS7F6BMRGOVQFQAXNEQIJWHNZCMJ5UCDNDCAOE` | [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CAXTRTLW5M7SZTW6G5HS7F6BMRGOVQFQAXNEQIJWHNZCMJ5UCDNDCAOE) |
| **QuasarChannel** | `CB2KERSL6ZG67ISGQ3KTQXJXH2HFZJ3NSC6FXUZ3MWQ57EJ2IFG3PRW4` | [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CB2KERSL6ZG67ISGQ3KTQXJXH2HFZJ3NSC6FXUZ3MWQ57EJ2IFG3PRW4) |
| **VendorContract** (`W...` target) | `CAZK5BSEZ6LRZCWQUGUE6BQFERK2APZNXBVKCBDGWSJHTYVEGVVTYESJ` | [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CAZK5BSEZ6LRZCWQUGUE6BQFERK2APZNXBVKCBDGWSJHTYVEGVVTYESJ) |

### Verified Transactions
| Step | Feature Proven | Testnet Tx Hash |
|---|---|---|
| Fund Treasury (50 XLM) | Native XLM SAC deposit into `C...` | [`a8dc4ff5...35052b1`](https://stellar.expert/explorer/testnet/tx/a8dc4ff5acd25c1395b9b14103dc12d37eaafe452683cb8906bce128a35052b1) |
| `set_channel` | **CAP-0087 ML-DSA-65** Guardian auth | [`e23dc940...1afaad25`](https://stellar.expert/explorer/testnet/tx/e23dc94020f9a54f8a407e7b5aabd8e5ee6939945bccfdbae2e0b8cf1afaad25) |
| `set_operator_limit` | **CAP-0087 ML-DSA-65** Guardian auth | [`f2542a2d...4200e7e`](https://stellar.expert/explorer/testnet/tx/f2542a2d2fcebc8f2b1f2974de2aba3d84fdbf4a57f61e7df20d244ea4200e7e) |
| `grant_agent` | **CAP-0087 ML-DSA-65** Guardian auth | [`629c01c9...213c32a9`](https://stellar.expert/explorer/testnet/tx/629c01c99409dc45dc4fa08e2640405455584f21ebfe60937b9ae628213c32a9) |
| Agent `W...` Payment | **CAP-0084** Muxed Contract (`WAZK5B...FLDOQ`, Invoice `#42`) | [`0ada9a75...85254081`](https://stellar.expert/explorer/testnet/tx/0ada9a751642c0368dc91ce3a3ab942bb12b6d89165e57e35cb332bb85254081) |
| `channel.open` | Multi-context Agent escrow (5 XLM) | [`9376d7cc...cc13ad8a`](https://stellar.expert/explorer/testnet/tx/9376d7cce8df0347fbd28ffaac99bdd057b68f5f943acc6c67bf9b85cc13ad8a) |
| `channel.close` | 25 off-chain vouchers settled (2.5 XLM paid, 2.5 XLM refunded) | [`4e7e8446...8e518dab`](https://stellar.expert/explorer/testnet/tx/4e7e84467977d36228a7d8ae210c1a9d3c999b7ec7d6f58c181c6aba8e518dab) |
| `revoke_agent` | Operator-tier emergency kill switch | [`92042907...173d9f41c`](https://stellar.expert/explorer/testnet/tx/920429078e257a7e54844ebea8397f1743d2020cd6a48438a8077f1173d9f41c) |

---

## How to Run

### Prerequisites
- Rust + `wasm32v1-none` target (`rustup target add wasm32v1-none`)
- Stellar CLI `30.0.1`
- Node.js `>= 22.12`

### 1. Run Soroban Contract Unit Tests (9 tests)
```bash
cargo test --workspace
```
Verifies ML-DSA-65 acceptance & tampered rejection, WebAuthn secp256r1 passkeys + UP flag, Operator spend windows + kill switch, CAP-0084 `W...` muxed routing, Agent firewall & channel TTL bounds, and `QuasarChannel` partial claim / cooperative close / expiry reclaim.

### 2. Build Optimized WASM Contracts
```bash
stellar contract build --optimize
```

### 3. Install JS Dependencies & Run Live Testnet End-to-End Proof
```bash
npm install
npm run demo
```
This single command funds fresh Testnet keys via Friendbot, deploys both contracts, executes every Protocol 30 proof on-chain, and updates `deployments/testnet.json`.

### 4. Launch Interactive Web Dashboard
```bash
npm run web
```
Opens on `http://localhost:5173` with:
- Live Testnet RPC ledger status & verified contract/transaction links
- Browser-side FIPS 204 **ML-DSA-65** keygen, signing, and 1-bit tamper verification (`@noble/post-quantum`)
- Interactive **CAP-0084 `W...`** muxed contract address encoder/decoder
- Interactive Agent Firewall & 25-voucher off-chain Ed25519 channel simulator

---

## Scope & Transparency
- **Fully on-chain & verified on Testnet:** Both Soroban contracts (`quasar-account`, `quasar-channel`), TypeScript SDK (`@quasar/sdk`), and the 7-step live Testnet harness (`npm run demo`).
- **Browser dashboard:** Loads real live Testnet RPC state and verified `deployments/testnet.json` proofs; its ML-DSA-65 Lab, `W...` Muxed Router, and Channel Voucher Stream execute real cryptography client-side without requiring users to install a wallet extension.
- **Not audited:** Smart-account contracts are a hackathon build for Testnet demonstration.

## License
Apache-2.0
