/**
 * Quasar 2–3 minute Judge Cut (v3) — narrative beats, narration & right-hand live badge.
 * Visual style modeled after crisp motion-graphics hackathon demos:
 * alternating light-gradient / pure-black slides, single mint accent (#4ADE80),
 * bold phrase-synced captions in a persistent bottom bar.
 */
export interface Beat {
  id: string;
  theme: "light" | "dark";
  badge: string; // empty string hides the right-hand status badge
  narration: string;
}

export const beats: Beat[] = [
  {
    id: "01-hook",
    theme: "light",
    badge: "RISK · ALL-OR-NOTHING KEY",
    narration:
      "AI agents need to spend money on chain. Hand one a raw Stellar key, and a single prompt injection drains the entire treasury.",
  },
  {
    id: "02-reveal",
    theme: "dark",
    badge: "STELLAR PROTOCOL 30",
    narration:
      "Meet Quasar. Give AI agents a budget, not your treasury. One smart account on Stellar Protocol 30, built with a spending firewall enforced directly on chain.",
  },
  {
    id: "03-hero",
    theme: "dark",
    badge: "VERIFIED ON TESTNET",
    narration:
      "Instead of a wrapper vault or a system prompt, Quasar enforces every rule inside check auth. It ships live today with sixty-five passing Rust tests, seventeen verified Testnet transactions, and green CI.",
  },
  {
    id: "04-tiers",
    theme: "light",
    badge: "HONEST THREAT MODEL",
    narration:
      "Three clear tiers of authority. The Guardian root uses post-quantum ML-DSA-65. Operators use origin-bound passkeys or Protocol 27 delegated wallets with hard caps and emergency freeze. Agents get scoped classical keys guarded by live Reflector USD limits.",
  },
  {
    id: "05-guardian",
    theme: "dark",
    badge: "CHECK 1 / 5 · GUARDIAN",
    narration:
      "Governance anchors straight into Stellar's native CAP-0087 host function: ML-DSA-65 verify with a domain context. Every Operator and Agent transfer also checks live Reflector SEP-40 USD caps and fails closed if prices go stale.",
  },
  {
    id: "06-muxed",
    theme: "dark",
    badge: "CHECK 2 / 5 · W… INVOICES",
    narration:
      "CAP-0084 muxed contract addresses route unlimited invoices through one vendor contract. Quasar de-muxes the base address on chain, reconciles invoice forty-two automatically from the transfer event, and exports CSV or JSON ledgers.",
  },
  {
    id: "07-attacks",
    theme: "dark",
    badge: "CHECK 3 / 5 · FIREWALL",
    narration:
      "What if an agent gets prompt-injected? Unallowlisted W phishing address: rejected. Over-cap drain or token approve escape: rejected. Spoofed WebAuthn origin: rejected. Operator emergency freeze halts the vault instantly, and only the post-quantum Guardian can unfreeze.",
  },
  {
    id: "08-code-smuggle",
    theme: "dark",
    badge: "CHECK 3 / 5 · ANTI-SMUGGLE",
    narration:
      "Inside policy dot rs, Quasar de-muxes every transfer, verifies Reflector USD spend limits, and matches channel transfers against the exact declared deposit. Every stroop and every cent is accounted for.",
  },
  {
    id: "09-mpp",
    theme: "dark",
    badge: "CHECK 4 / 5 · HTTP 402 MPP",
    narration:
      "For paid APIs, agents open one five XLM payment channel, then stream sub-second HTTP 402 vouchers. Our edge server verifies live Soroban persistent storage and persists monotonic replay bounds in Cloudflare KV before settling in one transaction.",
  },
  {
    id: "10-proofs",
    theme: "light",
    badge: "CHECK 5 / 5 · VERIFIED",
    narration:
      "Judges don't have to take our word for it. One read-only command, npm run verify proofs, confirms all three v3 contracts, exact WASM hashes, live Reflector oracle state, the muxed invoice, and all seventeen Testnet transactions with zero secrets.",
  },
  {
    id: "11-recap",
    theme: "light",
    badge: "",
    narration:
      "Firewall inside check auth. Post-quantum Guardian root. Live Reflector USD caps. Origin-bound Passkeys. Emergency freeze. Cloudflare KV HTTP 402 escrow.",
  },
  {
    id: "12-outro",
    theme: "dark",
    badge: "",
    narration:
      "Quasar. Live on Stellar Testnet at usequasar dot pages dot dev, built for Stellar Hacks Full Orbit. Deploy a live vault or verify every proof in seconds.",
  },
];
