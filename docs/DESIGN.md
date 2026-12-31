# Design

Quasar is two Soroban contracts plus a thin TypeScript/edge layer. Everything security-critical happens on-chain inside `QuasarAccount::__check_auth`; the web app, edge worker and MCP server are clients.

## Architecture

```mermaid
flowchart LR
    G["Guardian<br/>ML-DSA-65 (CAP-0087)<br/>policy, oracle, keys, unfreeze, upgrade"] -->|full control| QA
    O["Operator<br/>RP-bound passkey / P27 delegate / Ed25519<br/>token + USD caps, freeze, revoke_agent"] -->|bounded spend + freeze| QA
    A["AI agent / packages/mcp<br/>scoped Ed25519 session key<br/>token + USD cap, expiry, allowlist"] -->|firewall + fee-bump relayer| QA

    QA["QuasarAccount v3 (C…)<br/>custom __check_auth"] -.->|live price| OR["Reflector SEP-40 oracle<br/>fail-closed on stale/missing/future"]
    QA -->|pay + reconcile to_muxed_id| W["VendorContract (C…) + W… invoices<br/>CAP-0084 muxed contract addresses"]
    QA -->|exact-matched escrow| QC["QuasarChannel v2 (C…)<br/>network-bound vouchers, close/refund, reclaim"]
    A -.->|HTTP 402 Payment header| MPP["/api/mpp edge worker<br/>getLedgerEntries + Cloudflare KV replay"]
    MPP -.->|verifies live escrow| QC
    QC -->|one close tx pays seller + refunds funder| QA
```

## Tiers and authorization

| Tier | Signer | Capabilities | Bounded by |
|---|---|---|---|
| Guardian | ML-DSA-65 (1,952-byte public key, 3,309-byte signature, domain context `quasar:guardian:v1`) | all admin methods, `unfreeze`, `rotate_guardian`, `upgrade`, any transfer | none — the root of trust |
| Operator | RP-bound WebAuthn `secp256r1` passkey, Protocol 27 delegated address, or raw Ed25519 key | transfers, `freeze`, `revoke_agent`, channel management within limits | per-token rolling window (`SpendLimit`), optional rolling USD cap priced by SEP-40, frozen flag |
| Agent | scoped Ed25519 session key | transfers to allowlisted contract destinations (`C…` or de-muxed `W…`) within token + USD caps and expiry; exact-matched `channel.open` | grant (token, allowlist, window, expiry, USD cap), exact channel deposit match, global freeze |

Any Guardian-authenticated invocation can call every admin method because the Guardian is an explicit signer on the contract (`QuasarAccount::__check_auth` requires an ML-DSA-65 signature over the invocation payload). All other methods require the contract's own address (`env.current_contract_address().require_auth()`), so they are reachable only by an auth tree that `__check_auth` accepted.

## `QuasarAccount` (contracts/quasar-account)

Public interface (`contracts/quasar-account/src/lib.rs`):

- Constructor: `__constructor(guardian, operator)`.
- Guardian-only admin: `rotate_guardian`, `set_operator`, `set_delegate`, `set_passkey`, `set_operator_limit`, `set_oracle`, `set_operator_usd_cap`, `set_agent_usd_cap`, `grant_agent`, `revoke_agent`, `set_channel`, `upgrade`; `unfreeze` is Guardian-only too.
- Operator-callable: `freeze`.
- Views: `guardian`, `is_frozen`, `is_operator`, `is_delegate`, `passkey`, `operator_limit`, `operator_window`, `operator_usd_cap`, `operator_usd_window`, `agent`, `agent_usd_cap`, `agent_usd_window`, `oracle`, `channel`.

### `__check_auth` — the enforcement point

`policy::authorize` parses every `Context` in the auth tree (not just the first) and classifies each one into an `Action` (`policy::classify`):

1. **Admin / Guardian actions** → require a valid ML-DSA-65 Guardian signature.
2. **Operator transfers** → require an Operator signer (passkey, P27 delegate, Ed25519), the token must have an operator limit configured, the amount must respect the rolling token window and, if set, the USD window.
3. **Agent transfers / channel opens** → require a registered, unexpired, unrevoked agent key whose grant covers the token, the destination (or channel), the rolling windows, USD caps, and the exact channel deposit.
4. **Channel operations** → `channel.open` must match the agent grant and the registered channel contract; token contract methods like `approve`/`burn` and any external call are rejected.

Safety properties implemented in `policy.rs`, `oracle.rs`, `webauthn.rs`:

- **USD caps:** `oracle::price_to_usd` reads the configured Reflector SEP-40 feed, converts token amounts with 7-decimal USD math and **rounds up** (so tiny amounts cannot slip under a cap). Missing config, stale timestamps, non-positive prices or future-dated prices error the whole auth (fail closed). Windows reset by ledger sequence.
- **WebAuthn hardening:** exact `SHA-256(rp_id)` match against `authenticatorData[0..32]`, exact origin match (no suffix match, blocking `evil.com` for `example.com`), UV flag, strict JSON parsing that rejects duplicate `type`/`challenge`/`origin` keys, bounded payload sizes.
- **CAP-0084 `W…` handling:** `encodeMuxedContract` / de-mux helpers resolve `W…` (`C… + u64`) into the base contract + virtual id; the base contract must be on the agent allowlist. The account reconciles `to_muxed_id` from SAC events. Multi-context calls are checked as a whole so an agent cannot hide a second transfer or external call inside one auth batch.
- **Freeze asymmetry:** `freeze()` is callable by any operator and blocks every lower-tier transfer and passkey; `unfreeze()` requires the ML-DSA-65 Guardian. `guardian_rotation_invalidates_old_ml_dsa_key` covers rotation.
- **Channel deposit matching:** for an agent `channel.open(beneficiary, token, deposit, ttl, …)`, the authorization checks the deposit equals the token transfer inside the same auth tree to the registered channel contract and that the channel beneficiary is the account.

## `QuasarChannel` v2 (contracts/quasar-channel)

A funder deposits token X into a channel with a beneficiary, TTL and channel id. The funder streams off-chain **cumulative Ed25519 commitments** over `commitment_message(network, channel_contract, channel_id, cumulative, expiry/ttl)`; the beneficiary can call `claim` for the difference to the previous high-water mark. `close` pays the cumulative total and refunds the remainder to the funder; after expiry the funder can `reclaim`. Commitments are bound to the Stellar network passphrase, the channel contract and channel id, which defeats cross-network and cross-contract replay (`test_security.rs` covers all of these). The contract has 6 exported functions: `open`, `claim`, `close`, `reclaim`, `channel`, `message`/`commitment_message`.

## Edge services (packages/web/public/_worker.js, packages/sdk)

- **`/api/mpp` (HTTP 402):** unauthenticated request → `402` with a `WWW-Authenticate: Payment …` challenge naming the channel contract, network, rate and currency. An agent returns `Authorization` with a signed cumulative voucher. The worker checks the channel contract is allowlisted, reads live `Channel(id)` state through Soroban `getLedgerEntries` to confirm the escrow covers the cumulative amount, requires the voucher to advance the stored monotonic high-water mark, and persists the new mark in Cloudflare KV (`MPP_KV`, 30-day TTL). Responses include a `Payment-Receipt` header and a data payload (live SEP-40 FX rates; a strict query allowlist applies). `mode=sandbox` exists only for zero-wallet previews; server mode wins and header tricks cannot downgrade.
- **`withQuasarMpp()` (packages/sdk/src/mpp.ts):** 3-line SDK wrapper around the same flow for Fetch/Workers/Next handlers.
- **`/api/sponsor`:** wraps signed Soroban transactions in `FeeBumpTransaction` (`ENVELOPE_TYPE_TX_FEE_BUMP`) using an ephemeral friendbot-funded Testnet sponsor key with a strict 10 XLM outer cap (`MAX_SPONSOR_CAP`). Testnet-only; the README and LIMITS say so.
- **MCP server (`packages/mcp`):** stdio JSON-RPC server exposing bounded treasury tools (inspect vault, propose/execute within agent grants, channel ops) to Claude/Cursor/Antigravity; it calls the SDK and never holds the Guardian key.

## Web app (packages/web)

Vite + React app on Cloudflare Pages with a zero-wallet sandbox (fresh testnet keys in `localStorage`; never for real funds). Pages: **Guardian** (multi-asset limits, SEP-40 USD caps, passkey/P27 registration, presets, freeze/unfreeze), **Routing/Pay** (`W…` invoice ledger, shareable `/pay` QR checkout, CSV/JSON export), **Agents** (HTTP 402 live FX stream, 5-probe RPC attack lab, 3-vector prompt-injection suite, MCP/seller snippets), **Proofs** (any-vault inspector and `/proofs?vault=C…` auditor link) and the **Judge Tour** checklist.

## Repo map

- `contracts/quasar-account/src/{lib.rs,policy.rs,oracle.rs,webauthn.rs,storage.rs,types.rs}` — account, auth policy, SEP-40 checks, WebAuthn parsing.
- `contracts/quasar-channel/src/lib.rs` — escrow channel.
- `packages/sdk/src/{client.ts,passkey.ts,crypto.ts,mpp.ts,auth.ts,assets.ts}` — TypeScript SDK.
- `scripts/verify-proofs.ts`, `scripts/demo-e2e.ts`, `scripts/verify-mpp.ts` — verifier, end-to-end proof, edge-service tests.
- `deployments/testnet.json`, `docs/EVIDENCE.md`, `docs/LIMITS.md` — manifest and evidence.
