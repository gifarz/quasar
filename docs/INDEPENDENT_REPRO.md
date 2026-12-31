# Independent reproduction log

Goal: make it easy for someone who is **not** the author to confirm Quasar runs, in about five minutes, and record what they saw. Nothing here needs keys, funds or a wallet.

## For reviewers (copy-paste)

```bash
git clone https://github.com/gifarz/quasar && cd quasar
npm install
npm run verify:proofs          # read-only: 22 checks against live Stellar Testnet RPC + Horizon

# optional, ~2 min: contract tests (needs Rust + wasm32v1-none)
cargo test --workspace         # expect 65/65

# browser check:
# open https://usequasar.pages.dev -> Judge Tour -> run the 4 live __check_auth attacks + 1 compliant control
```

Paste the last lines of `npm run verify:proofs` (should end with `Summary: 22 passed, 0 failed` and `PASS: All submitted Quasar Testnet proofs verified on-chain.`) and optionally a screenshot of the attack lab verdicts.

## Log

| # | Name / handle | Date (UTC) | Network / machine | `verify:proofs` result | Browser attacks result | Notes / link |
|---:|---|---|---|---|---|---|
| 1 |  |  |  |  |  |  |
| 2 |  |  |  |  |  |  |
| 3 |  |  |  |  |  |  |
| 4 |  |  |  |  |  |  |
| 5 |  |  |  |  |  |  |

## Vaults created through the live app (not by the author)

Every vault deployed from https://usequasar.pages.dev gets its own `QuasarAccount` (`C…`) on Testnet. Add rows for real third-party deployments:

| # | Who / handle | Vault contract ID | Date (UTC) | Explorer link |
|---:|---|---|---|---|
| 1 |  |  |  |  |
| 2 |  |  |  |  |
| 3 |  |  |  |  |

## How to record a row

1. Run the commands above and copy the `Summary:` line.
2. On the live app, open **Judge Tour**, run the 5 probes (4 attacks + 1 compliant control), and note the verdicts.
3. Open a PR or send a message with your name/handle, date, result lines and (optionally) a screenshot or gist. Entries are only added with the reviewer's permission.

_Do not buy stars, forks, upvotes or reviews; this log is for voluntary, verifiable reproduction only._
