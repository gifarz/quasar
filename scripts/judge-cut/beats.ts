/**
 * Quasar 2–3 minute Judge Cut — narrative beats, narration & right-hand live badge.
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
      "Instead of a wrapper vault or a system prompt, Quasar enforces every rule inside check auth. It ships live today with fifteen passing Rust tests, twelve verified Testnet transactions, and green CI.",
  },
  {
    id: "04-tiers",
    theme: "light",
    badge: "HONEST THREAT MODEL",
    narration:
      "Three clear tiers of authority. The Guardian root uses post-quantum ML-DSA-65. Operators use passkeys or Protocol 27 delegated wallets with hard caps. Agents get scoped classical keys with strict limits, expiry, and an instant kill switch.",
  },
  {
    id: "05-guardian",
    theme: "dark",
    badge: "CHECK 1 / 5 · GUARDIAN",
    narration:
      "Governance anchors straight into Stellar's native CAP-0087 host function: ML-DSA-65 verify with a domain context. No oracle, no trusted backend, no wrapper contract to bypass.",
  },
  {
    id: "06-muxed",
    theme: "dark",
    badge: "CHECK 2 / 5 · W… INVOICES",
    narration:
      "CAP-0084 muxed contract addresses route unlimited invoices through one vendor contract. Quasar de-muxes the base address on chain and reconciles invoice forty-two automatically from the transfer event.",
  },
  {
    id: "07-attacks",
    theme: "dark",
    badge: "CHECK 3 / 5 · FIREWALL",
    narration:
      "What if the agent goes rogue? Unallowlisted recipient: rejected. Smuggled channel transfer: rejected. Mode downgrade or fake contract on HTTP 402: rejected. Operator kill switch: session revoked instantly.",
  },
  {
    id: "08-code-smuggle",
    theme: "dark",
    badge: "CHECK 3 / 5 · ANTI-SMUGGLE",
    narration:
      "Inside policy dot rs, Quasar de-muxes every transfer and matches actual channel transfers against the exact declared deposit. Every stroop is accounted for.",
  },
  {
    id: "09-mpp",
    theme: "dark",
    badge: "CHECK 4 / 5 · HTTP 402 MPP",
    narration:
      "For paid APIs, agents open one five XLM payment channel, then stream sub-second HTTP 402 vouchers. Our edge server checks live Soroban persistent storage before serving data, and one cooperative transaction settles the bill and refunds the rest.",
  },
  {
    id: "10-proofs",
    theme: "light",
    badge: "CHECK 5 / 5 · VERIFIED",
    narration:
      "Judges don't have to take our word for it. One read-only command, npm run verify proofs, confirms all three contracts, exact WASM hashes, the muxed invoice, and all twelve Testnet transactions with zero secrets.",
  },
  {
    id: "11-recap",
    theme: "light",
    badge: "",
    narration:
      "Firewall inside check auth. Post-quantum Guardian root. Zero-deploy invoices. Real Soroban escrow verification. Gasless Fee-Bump UX.",
  },
  {
    id: "12-outro",
    theme: "dark",
    badge: "",
    narration:
      "Quasar. Live on Stellar Testnet, built for Stellar Hacks Full Orbit. Try the live sandbox or verify every proof in seconds.",
  },
];
