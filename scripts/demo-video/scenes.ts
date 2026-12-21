/**
 * Quasar hackathon demo video: scene list.
 *
 * Each scene has:
 *  - chapter / tags: shown in the on-screen chapter pill
 *  - narration:      spoken by the TTS voiceover AND burned in as captions
 *  - run(d):         the live Playwright actions performed while it is narrated
 *
 * Everything runs against the real Vite app + Stellar Testnet. Long ledger
 * waits that outlast the narration are marked and fast-forwarded in post.
 */
import type { Director } from "./director.ts";

export interface Scene {
  id: string;
  chapter: string;
  tags?: string;
  narration: string;
  run: (d: Director) => Promise<void>;
}

export const scenes: Scene[] = [
  {
    id: "01-intro",
    chapter: "Quasar",
    tags: "Stellar Hacks: Full Orbit · Protocol 30",
    narration:
      "This is Quasar: a post-quantum smart treasury and AI agent spend firewall, built on Stellar Protocol 30. Everything in this video runs live against Stellar Testnet. Real contracts, real transactions, no mocks.",
    run: async (d) => {
      await d.titleCard({
        kicker: "Stellar Hacks: Full Orbit · Protocol 30 “Bell”",
        title: "Quasar",
        subtitle: "Post-Quantum Smart Treasury & AI Agent Spend Firewall",
        chips: [
          "CAP-0087 ML-DSA-65",
          "WebAuthn Passkeys",
          "Protocol 27 Delegation",
          "CAP-0084 W… Muxed",
          "HTTP 402 MPP",
          "Gasless Fee-Bump",
          "MCP Server",
        ],
      });
      await d.untilNarrationEnd(0.4);
      await d.hideCard();
    },
  },
  {
    id: "02-problem",
    chapter: "The Problem",
    tags: "Quantum-safe custody · Bounded autonomy",
    narration:
      "Treasuries and AI agents today hold keys protected by elliptic curve signatures, which a large quantum computer could break. Quasar anchors governance in NIST's ML-DSA-65 lattice signatures, verified on chain through CAP-0087, while everyday spending runs through passkeys, Protocol 27 delegated wallets, and tightly scoped agent keys.",
    run: async (d) => {
      await d.page.mouse.move(800, 450);
      await d.at(3);
      await d.smoothScrollBy(700, 2200);
      await d.at(11);
      await d.smoothScrollBy(800, 2400);
      await d.at(18);
      await d.smoothScrollBy(800, 2400);
    },
  },
  {
    id: "03-tests",
    chapter: "Verified Contracts",
    tags: "cargo test --workspace · 15 / 15 passing",
    narration:
      "First, the Soroban contracts. Fifteen unit, regression and property fuzz tests pass, covering ML-DSA-65 guardian verification and tamper rejection, WebAuthn passkeys, Protocol 27 delegated auth, the muxed address firewall, channel smuggling, and cross-network replay protection.",
    run: async (d) => {
      await d.terminal("cargo test --workspace", d.capture("cargo-test.txt"));
      await d.untilNarrationEnd(0.6);
    },
  },
  {
    id: "04-edge-tests",
    chapter: "Edge Services & MCP",
    tags: "npm run test:mpp · npm run test:mcp",
    narration:
      "The edge services pass too: a real HTTP 402 challenge, voucher verification, on-chain escrow checks, and the gasless fee-bump relayer. And our Model Context Protocol server self-test talks to live Testnet RPC.",
    run: async (d) => {
      await d.terminal(
        "npm run test:mpp && npm run test:mcp",
        d.capture("test-mpp.txt") + "\n" + d.capture("test-mcp.txt")
      );
      await d.untilNarrationEnd(0.6);
      await d.hideCard();
    },
  },
  {
    id: "05-deploy",
    chapter: "Guardian Vault · Live Deploy",
    tags: "CAP-0087 ML-DSA-65 · Friendbot · Gasless Fee-Bump",
    narration:
      "Now the live app. On the Guardian page, one click deploys a personal Quasar account to Testnet. The browser generates a 1,952 byte ML-DSA-65 guardian key, funds accounts through Friendbot, deploys the contract from its on-chain WASM hash, and funds it with fifty XLM. Then the guardian signs three admin transactions: setting the payment channel, the operator's spending limit, and a scoped AI agent grant. Each one is wrapped in a gasless fee-bump by our relayer, so the user never needs XLM for fees.",
    run: async (d) => {
      await d.clickNav("Guardian");
      await d.at(4);
      await d.click(d.page.getByRole("button", { name: /Deploy My Live Testnet Vault/ }));
      await d.waitIdle({ timeoutMs: 240_000, retryButton: /Deploy My Live Testnet Vault/ });
    },
  },
  {
    id: "06-tiers",
    chapter: "3-Tier On-Chain Authority",
    tags: "Guardian · Operator · AI Agent",
    narration:
      "The vault is live, with fifty XLM and every admin transaction marked gasless. It shows three tiers of authority, read straight from Soroban persistent storage: the ML-DSA-65 guardian root, the operator's rolling spend cap, and the AI agent's firewall window with its recipient allowlist.",
    run: async (d) => {
      await d.scrollTo(d.page.getByText("Your Persistent Live Testnet Vault"), "start");
      await d.at(7);
      await d.scrollTo(d.page.getByText("Live On-Chain 3-Tier Authority"), "start");
      await d.hover(d.page.getByText("ML-DSA-65 Lattice Root"));
      await d.at(13);
      await d.hover(d.page.getByText("Passkey / P27 Rolling Cap"));
      await d.at(17);
      await d.hover(d.page.getByText("Scoped Firewall Window"));
    },
  },
  {
    id: "07-passkey",
    chapter: "WebAuthn Passkey",
    tags: "secp256r1 ES256 · __check_auth",
    narration:
      "Next, the guardian registers a secp256r1 WebAuthn passkey on chain. That passkey then signs a quarter XLM transfer, which the contract verifies natively inside check auth, and counts against the operator's rolling window.",
    run: async (d) => {
      await d.scrollTo(d.page.getByText("WebAuthn Passkeys & ML-DSA-65"), "center");
      await d.at(2);
      const ok = await d.clickAndWait(
        d.page.getByRole("button", { name: "Register Device Passkey" }),
        { timeoutMs: 120_000, tolerateError: true }
      );
      if (!ok) {
        await d.clickAndWait(d.page.getByRole("button", { name: "Register P-256 Passkey" }), {
          timeoutMs: 120_000,
        });
      }
      await d.clickAndWait(d.page.getByRole("button", { name: "Pay 0.25 XLM With Passkey" }), {
        timeoutMs: 120_000,
      });
      await d.scrollTo(d.page.locator(".panel .kv-label").filter({ hasText: /Paid 0\.25 XLM/ }), "center");
    },
  },
  {
    id: "08-delegate",
    chapter: "Protocol 27 Delegation",
    tags: "AddressWithDelegates · delegate_auth()",
    narration:
      "Protocol 27 lets an existing classic G address wallet act as a delegate of the contract account. We attach one as a bounded operator, then pay a quarter XLM through Address With Delegates, verified on chain by delegate auth.",
    run: async (d) => {
      await d.scrollTo(d.page.getByText("Protocol 27 Wallet Delegation"), "center");
      await d.at(2);
      await d.clickAndWait(d.page.getByRole("button", { name: /Register Instant G\.\.\. Delegate/ }), {
        timeoutMs: 120_000,
      });
      await d.clickAndWait(d.page.getByRole("button", { name: "Pay 0.25 XLM With P27 Delegate" }), {
        timeoutMs: 120_000,
      });
      await d.scrollTo(d.page.locator(".panel .kv-label").filter({ hasText: /AddressWithDelegates/ }), "center");
      await d.pause(1500);
      await d.scrollTo(d.page.getByText("Your Persistent Live Testnet Vault"), "start");
    },
  },
  {
    id: "09-fips",
    chapter: "FIPS 204 Byte Inspector",
    tags: "1,952 B public key · 3,309 B signature",
    narration:
      "The FIPS 204 inspector exposes the raw lattice primitives: a 1,952 byte public key, a 3,309 byte domain separated signature. Flip a single bit, and verification fails.",
    run: async (d) => {
      await d.scrollTo(d.page.getByText("Instant FIPS 204 ML-DSA-65 Byte Inspector"), "start");
      await d.at(1.5);
      await d.click(d.page.getByRole("button", { name: /Generate ML-DSA-65 Keypair/ }));
      await d.at(5);
      await d.click(d.page.getByRole("button", { name: "Sign Payload" }));
      await d.at(9);
      await d.click(d.page.getByRole("button", { name: /Flip 1 Bit/ }));
      await d.pause(500);
      await d.smoothScrollBy(300, 900);
    },
  },
  {
    id: "10-routing",
    chapter: "CAP-0084 W… Invoice Routing",
    tags: "Muxed contract addresses · to_muxed_id reconciliation",
    narration:
      "CAP-0084 brings muxed contract addresses. These four invoices share one vendor contract, each with its own 64-bit virtual ID encoded into a W address. Paying invoice forty two sends XLM through the agent's firewall, which de-muxes the base contract against its allowlist. The row flips to paid once we read the to muxed ID field from the transfer event on chain.",
    run: async (d) => {
      await d.clickNav("Routing");
      await d.at(3);
      await d.scrollTo(d.page.getByText("CFO Virtual Invoice Reconciliation Ledger"), "start");
      await d.at(10);
      await d.clickAndWait(
        d.page.locator(".invoice-row", { hasText: "INVOICE #42" }).getByRole("button", { name: "Pay Live" }),
        { timeoutMs: 150_000 }
      );
      await d.page
        .locator(".invoice-row", { hasText: "INVOICE #42" })
        .getByText(/PAID/)
        .waitFor({ timeout: 30_000 })
        .catch(() => {});
      await d.hover(d.page.locator(".invoice-row", { hasText: "INVOICE #42" }).getByText(/PAID/));
    },
  },
  {
    id: "11-routing-2",
    chapter: "CAP-0084 W… Invoice Routing",
    tags: "Zero extra contract deployments",
    narration:
      "Invoice one-oh-eight settles the same way, to the same contract, and reconciles to a different virtual ID. Unlimited invoices, zero extra contract deployments.",
    run: async (d) => {
      await d.clickAndWait(
        d.page.locator(".invoice-row", { hasText: "INVOICE #108" }).getByRole("button", { name: "Pay Live" }),
        { timeoutMs: 150_000 }
      );
      await d.page
        .locator(".invoice-row", { hasText: "INVOICE #108" })
        .getByText(/PAID/)
        .waitFor({ timeout: 30_000 })
        .catch(() => {});
      await d.hover(d.page.locator(".invoice-row", { hasText: "INVOICE #108" }).getByText(/PAID/));
      await d.pause(1200);
      await d.scrollTo(d.page.getByText("Custom CAP-0084 W... Encoder, Decoder & Payer"), "start");
    },
  },
  {
    id: "12-http402",
    chapter: "AI Agents · HTTP 402 MPP",
    tags: "402 Payment Required · Signed vouchers · /api/mpp",
    narration:
      "For AI agents, Quasar runs an HTTP 402 machine payments server. The agent calls a paid endpoint, receives a 402 Payment Required challenge, and answers with a signed, network bound voucher. Each paid call returns a payment receipt and a quantum risk posture scan, in milliseconds instead of a five second on-chain transaction.",
    run: async (d) => {
      await d.clickNav("Agents");
      await d.at(3);
      await d.click(d.page.getByRole("button", { name: /Test Live \/api\/mpp/ }));
      await d.page.getByText("1 · HTTP 402 CHALLENGE").waitFor({ timeout: 60_000 }).catch(() => {});
      await d.at(8);
      await d.scrollTo(d.page.getByText("HTTP 402 Wire Protocol & Quantum Posture Inspector"), "start");
      await d.at(17);
      await d.scrollTo(d.page.getByText("Settlement Latency & Throughput Benchmark"), "start");
    },
  },
  {
    id: "13-channel",
    chapter: "On-Chain Payment Channel",
    tags: "Open · Stream · Settle & Close",
    narration:
      "Now the full on-chain flow. The agent opens a five XLM payment channel, then streams five paid calls, where the server checks the escrow against live Soroban storage before answering. Finally, one cooperative transaction settles what was used and refunds the rest to the vault.",
    run: async (d) => {
      await d.scrollTo(d.page.getByText("HTTP 402 MPP & On-Chain Channel Controls"), "start");
      await d.clickAndWait(d.page.getByRole("button", { name: /Open 5 XLM Channel On-Chain/ }), {
        timeoutMs: 150_000,
      });
      await d.clickAndWait(d.page.getByRole("button", { name: /Stream 5 On-Chain Verified Calls/ }), {
        timeoutMs: 180_000,
      });
      await d.clickAndWait(d.page.getByRole("button", { name: /Settle & Close On-Chain/ }), {
        timeoutMs: 150_000,
      });
      await d.hover(d.page.getByText("Live MPP & Soroban RPC Audit Log"));
    },
  },
  {
    id: "14-firewall",
    chapter: "Spend Firewall & Kill Switch",
    tags: "Allowlist enforcement · revoke_agent",
    narration:
      "What if an agent goes rogue? A transfer to an address outside its allowlist is rejected on chain by the firewall. And the operator holds a kill switch that revokes the agent's session instantly.",
    run: async (d) => {
      await d.clickAndWait(d.page.getByRole("button", { name: "Test Live On-Chain Rogue Block" }), {
        timeoutMs: 150_000,
      });
      await d.clickAndWait(d.page.getByRole("button", { name: /Execute On-Chain Kill Switch/ }), {
        timeoutMs: 150_000,
      });
      await d.scrollTo(d.page.getByText("Your Persistent Live Testnet Vault"), "start");
      await d.hover(d.page.getByText(/Agent REVOKED/).first());
    },
  },
  {
    id: "15-proofs",
    chapter: "Live Vault Inspector",
    tags: "Soroban RPC · Shareable /proofs?vault=C…",
    narration:
      "The proofs page inspects any Quasar vault, live from Testnet: its balance, guardian key fingerprint, spend windows and contract events. Here's the vault we just deployed.",
    run: async (d) => {
      await d.clickNav("Proofs");
      await d.at(2.5);
      await d.click(d.page.getByRole("button", { name: "My Personal Live Vault" }));
      await d.pause(800);
      await d.page
        .getByRole("button", { name: /Inspecting On-Chain/ })
        .waitFor({ state: "detached", timeout: 60_000 })
        .catch(() => {});
      await d.pause(1200);
      await d.smoothScrollBy(520, 1600);
    },
  },
  {
    id: "16-mcp",
    chapter: "MCP Server for AI Agents",
    tags: "@quasar/mcp · Claude · Cursor · Antigravity",
    narration:
      "And agents plug in through our MCP server, which exposes bounded treasury tools to Claude, Cursor, or Antigravity. The judge checklist confirms every live mission completed.",
    run: async (d) => {
      await d.scrollTo(d.page.getByText("Connect Claude, Cursor, or Antigravity via @quasar/mcp"), "start");
      await d.at(6);
      await d.click(d.page.locator(".judge-pill"));
    },
  },
  {
    id: "17-explorer",
    chapter: "Independently Verifiable",
    tags: "stellar.expert · Testnet",
    narration:
      "Every transaction is independently verifiable on Stellar Expert. This is the contract we deployed a few minutes ago, with its full on-chain history.",
    run: async (d) => {
      await d.openExplorerForVault();
    },
  },
  {
    id: "18-outro",
    chapter: "Quasar",
    tags: "Built for Stellar Hacks: Full Orbit",
    narration:
      "Quasar. Quantum safe custody, bounded autonomy for AI agents, and payments that scale, all live on Stellar Protocol 30. Thanks for watching.",
    run: async (d) => {
      await d.titleCard({
        kicker: "Live on Stellar Testnet",
        title: "Quasar",
        subtitle: "Quantum-safe custody · Bounded AI autonomy · Scalable payments",
        chips: ["quasar-stellar.pages.dev", "npm run demo", "cargo test --workspace"],
      });
      await d.untilNarrationEnd(1.5);
    },
  },
];
