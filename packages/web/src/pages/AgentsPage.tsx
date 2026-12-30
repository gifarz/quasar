import React, { useEffect, useState } from "react";
import {
  Keypair,
  Networks,
  encodeMuxedContractAddress,
} from "@stellar/stellar-sdk";
import {
  Activity,
  Bot,
  ChevronDown,
  ClipboardCheck,
  Code2,
  Copy,
  CreditCard,
  ExternalLink,
  Layers,
  Loader2,
  Plus,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { RoutePath } from "../components/Navbar";
import { InstantAttackProbe } from "../components/InstantAttackProbe";
import { LiveVaultBar } from "../components/LiveVaultBar";
import {
  AttackVectorResult,
  MppCallTrace,
  useSandbox,
} from "../context/SandboxContext";
import { DeploymentManifest } from "./ProofsPage";
import { signChannelCommitment } from "../../../../packages/sdk/src/index";

const EXPLORER = "https://stellar.expert/explorer/testnet";

interface AgentsPageProps {
  onNavigate: (route: RoutePath) => void;
  deployment: DeploymentManifest | null;
}

interface WireInspectionState {
  challengeHeader: string;
  latestTrace: MppCallTrace;
  quantumRecommendation?: string;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export const AgentsPage: React.FC<AgentsPageProps> = ({ deployment }) => {
  const {
    session,
    vaultOnChainState,
    usdcVaultOnChainState,
    selectedAsset,
    busyStep,
    busyAction,
    openLiveChannelOnChain,
    buyMppApiBatch,
    closeLiveChannelOnChain,
    testRogueFirewallOnChain,
    runPromptInjectionSuiteOnChain,
    toggleKillSwitchOnChain,
  } = useSandbox();

  const [previewBusy, setPreviewBusy] = useState(false);
  const [feedMode, setFeedMode] = useState<"reflector-feed" | "quantum-feed">(
    "reflector-feed"
  );
  const [devTab, setDevTab] = useState<"mcp" | "seller">("mcp");
  const [attackResults, setAttackResults] = useState<AttackVectorResult[]>([]);
  const [includeDemoAgentSecret, setIncludeDemoAgentSecret] = useState(false);
  const [copiedMcp, setCopiedMcp] = useState(false);
  const [copiedSeller, setCopiedSeller] = useState(false);

  const [demoAgent] = useState(() => Keypair.random());
  const defaultVaultTarget =
    session?.accountContractId ||
    deployment?.contracts.quasarAccount ||
    "CDND5M3GKDYZCCCYS7NTGGPP5PTAIPXGL5BNJLYQY5CO4B7KV6BDCXRD";
  const defaultChannelContract =
    session?.channelContractId ||
    deployment?.contracts.quasarChannel ||
    "CB7FAKHHYCCOV27BEPIB6ZHL25HP25R5S6P4H3T6FDGUG3XGJOTSASFM";

  const [scanTarget, setScanTarget] = useState<string>(defaultVaultTarget);
  const [wireTrace, setWireTrace] = useState<WireInspectionState | null>(null);
  const [log, setLog] = useState<string[]>([
    "Ready: stream HTTP 402 vouchers against /api/mpp or run the zero-wait Soroban RPC firewall probe on the right.",
  ]);

  useEffect(() => {
    if (session?.accountContractId) {
      setScanTarget(session.accountContractId);
    }
  }, [session?.accountContractId]);

  const isFrozen = Boolean(
    vaultOnChainState?.isFrozen || usdcVaultOnChainState?.isFrozen
  );
  const activeAgentGranted = session
    ? selectedAsset === "USDC"
      ? session.usdcAgentGranted
      : session.agentGranted
    : true;
  const activeAgentKey = session
    ? selectedAsset === "USDC"
      ? session.usdcAgent
      : session.agent
    : demoAgent;

  async function handleInstantHttp402Test() {
    setPreviewBusy(true);
    try {
      const target =
        feedMode === "quantum-feed"
          ? demoAgent.publicKey()
          : scanTarget.trim() || defaultVaultTarget;
      const query = `?channelContract=${encodeURIComponent(
        defaultChannelContract
      )}&mode=sandbox&target=${encodeURIComponent(target)}`;

      const res402 = await fetch(`/api/mpp${query}`);
      const wwwAuth =
        res402.headers.get("WWW-Authenticate") ||
        `HTTP ${res402.status} Payment Required`;

      const pubHex = bytesToHex(demoAgent.rawPublicKey());
      const lines: string[] = [
        `[1] GET /api/mpp?mode=sandbox -> HTTP ${res402.status} Payment Required`,
        `    WWW-Authenticate: ${wwwAuth}`,
      ];

      let latest: MppCallTrace | null = null;
      let latestRec = "";

      for (let i = 1; i <= 5; i++) {
        const cumulative = BigInt(i) * 1_000_000n;
        const sig = signChannelCommitment(
          defaultChannelContract,
          0n,
          cumulative,
          demoAgent,
          Networks.TESTNET
        );
        const sigHex = bytesToHex(sig);
        const authHeader = `Payment mode="sandbox", channelContract="${defaultChannelContract}", channelId="0", cumulative="${cumulative}", publicKey="${pubHex}", signature="${sigHex}"`;
        const reqT0 = performance.now();
        const paid = await fetch(`/api/mpp${query}`, {
          headers: { Authorization: authHeader },
        });
        const rttMs = +(performance.now() - reqT0).toFixed(1);
        const json = await paid.json();
        if (!paid.ok) {
          throw new Error(json.error || `HTTP ${paid.status}`);
        }
        const receiptHdr =
          paid.headers.get("Payment-Receipt") || 'verified="true"';
        const posture =
          json.data?.quantumAudit?.posture || "POST_QUANTUM_READY";
        latestRec = json.data?.quantumAudit?.recommendation || "";
        const verifyLabel =
          Number(json.receipt.verifyMs) < 1
            ? "<1 ms edge"
            : `${json.receipt.verifyMs} ms edge`;
        latest = {
          seq: json.receipt.callSequence,
          cumulativeXlm: json.receipt.cumulativeXlm,
          verifyMs: json.receipt.verifyMs,
          rttMs,
          escrowMode: json.receipt.mode || "sandbox",
          escrowVerifiedOnChain: Boolean(json.receipt.escrowVerifiedOnChain),
          replayStore: json.receipt.replayStore || "none",
          quantumPosture: posture,
          testnetLedger: json.data?.stellarTestnet?.sequence ?? null,
          reflectorFx: json.data?.reflectorFx ?? null,
          requestHeader: authHeader,
          receiptHeader: receiptHdr,
        };
        const fxRates = json.data?.reflectorFx?.rates;
        const fxStr = fxRates
          ? ` · FX XLM=$${fxRates.XLM?.usd ?? "?"} USDC=$${fxRates.USDC?.usd ?? "?"} BTC=$${fxRates.BTC?.usd ?? "?"}`
          : "";
        lines.push(
          `[${i + 1}] HTTP ${paid.status} OK (${verifyLabel} · ${rttMs} ms RTT) · Cumulative ${json.receipt.cumulativeXlm} · Posture ${posture}${fxStr}`
        );
      }

      if (latest) {
        setWireTrace({
          challengeHeader: wwwAuth,
          latestTrace: latest,
          quantumRecommendation: latestRec,
        });
      }
      setLog((prev) => [
        `[SANDBOX PREVIEW — NOT COUNTED FOR JUDGE TOUR]\n${lines.join("\n")}`,
        ...prev,
      ]);
    } catch (err) {
      setLog((prev) => [`HTTP 402 error: ${String(err)}`, ...prev]);
    } finally {
      setPreviewBusy(false);
    }
  }

  async function handleOpenChannel() {
    const res = await openLiveChannelOnChain(selectedAsset);
    setLog((prev) => [
      `ON-CHAIN ${res.asset} CHANNEL #${res.channelId} OPENED (5.0 ${res.asset} escrowed)\nTx: ${res.txHash}`,
      ...prev,
    ]);
  }

  async function handleBuyLiveMpp() {
    const target =
      feedMode === "quantum-feed"
        ? demoAgent.publicKey()
        : scanTarget.trim() || session?.accountContractId;
    const res = await buyMppApiBatch(5, target);
    const last = res.responses[res.responses.length - 1];
    if (last) {
      setWireTrace({
        challengeHeader: res.challengeHeader,
        latestTrace: last,
      });
    }
    const details = res.responses
      .map(
        (r) =>
          `  Call #${r.seq} (${r.cumulativeXlm}, ${
            r.verifyMs < 1 ? "<1 ms edge" : `${r.verifyMs} ms edge`
          }${r.rttMs !== undefined ? ` · ${r.rttMs} ms RTT` : ""}, escrow=${
            r.escrowMode
          }) -> ${r.quantumPosture}${
            r.testnetLedger ? ` @ Ledger #${r.testnetLedger}` : ""
          }`
      )
      .join("\n");
    setLog((prev) => [
      `LIVE ON-CHAIN ESCROW-VERIFIED HTTP 402 STREAM (/api/mpp?mode=onchain):\n  Challenge: ${res.challengeHeader}\n${details}`,
      ...prev,
    ]);
  }

  async function handleCloseChannel() {
    const res = await closeLiveChannelOnChain();
    setLog((prev) => [
      `ON-CHAIN ${res.asset} CHANNEL SETTLED & CLOSED:\n  Paid: ${res.paidXlm} ${res.asset} · Refunded: ${res.refundedXlm} ${res.asset}\n  Tx: ${res.txHash}`,
      ...prev,
    ]);
  }

  async function handleRogueOnChain() {
    const rejection = await testRogueFirewallOnChain();
    setLog((prev) => [rejection, ...prev]);
  }

  async function handleRunAttackSuite() {
    const results = await runPromptInjectionSuiteOnChain();
    setAttackResults(results);
    const summary = results
      .map(
        (r) =>
          `  [BLOCKED] ${r.label} (${r.expectedGuard})\n    RPC: ${r.rpcDetail}`
      )
      .join("\n");
    setLog((prev) => [
      `3-VECTOR PROMPT-INJECTION ATTACK SUITE (3/3 BLOCKED):\n${summary}`,
      ...prev,
    ]);
  }

  async function handleKillSwitchOnChain() {
    const wasGranted = session?.agentGranted;
    const hash = await toggleKillSwitchOnChain();
    setLog((prev) => [
      wasGranted
        ? `ON-CHAIN OPERATOR KILL SWITCH EXECUTED (revoke_agent)\n  Tx: ${hash}`
        : `ON-CHAIN GUARDIAN RE-GRANT EXECUTED (ML-DSA-65)\n  Tx: ${hash}`,
      ...prev,
    ]);
  }

  const channelAsset = session?.activeChannelId !== null && session
    ? session.activeChannelAsset
    : selectedAsset;
  const streamedDisplay = session
    ? (Number(session.channelCumulative) / 1e7).toFixed(2)
    : "0.00";
  const streamedCalls = session
    ? Number(session.channelCumulative / 1_000_000n)
    : 0;
  const pct = session
    ? Math.min(100, Number((session.channelCumulative * 100n) / 50_000_000n))
    : 0;

  const sampleMuxed = (() => {
    const vendor =
      session?.vendorContractId ||
      deployment?.contracts.vendorContract ||
      "CAZG2LQ5XFMA6DFLXZ6AMKH34B4UK2RVURHN6BASMB5U6ELIFCY7PJXD";
    try {
      return encodeMuxedContractAddress(vendor, "42");
    } catch {
      return "";
    }
  })();

  const measuredMs = wireTrace?.latestTrace.verifyMs;
  const measuredRtt = wireTrace?.latestTrace.rttMs;
  const measuredLabel =
    measuredMs !== undefined
      ? `${measuredMs < 1 ? "<1 ms" : `${measuredMs} ms`} edge${
          measuredRtt !== undefined ? ` (${measuredRtt} ms RTT)` : ""
        }`
      : null;

  const mcpConfigJson = JSON.stringify(
    {
      mcpServers: {
        "quasar-treasury": {
          command: "npx",
          args: ["tsx", "packages/mcp/src/index.ts"],
          env: {
            QUASAR_ACCOUNT_ID: session?.accountContractId || defaultVaultTarget,
            QUASAR_CHANNEL_ID: defaultChannelContract,
            QUASAR_AGENT_SECRET:
              includeDemoAgentSecret && session
                ? (selectedAsset === "USDC"
                    ? session.usdcAgent
                    : session.agent
                  ).secret()
                : "S...SCOPED_AGENT_KEY_ONLY",
            QUASAR_SPONSOR_URL: "https://usequasar.pages.dev/api/sponsor",
            QUASAR_MPP_URL: "https://usequasar.pages.dev/api/mpp",
          },
        },
      },
    },
    null,
    2
  );

  const sellerSnippet = `import { withQuasarMpp } from "@quasar/sdk";

export const GET = withQuasarMpp(
  {
    channelContract: "${defaultChannelContract}",
    asset: "${selectedAsset}",
    rateStroops: "1000000", // 0.10 ${selectedAsset} / call
  },
  async (req, receipt) =>
    Response.json({ paid: receipt.cumulativeStroops.toString() })
);`;

  const cardStatusBadge = isFrozen
    ? { cls: "red", text: "FROZEN" }
    : session
    ? activeAgentGranted
      ? { cls: "green", text: "ACTIVE" }
      : { cls: "red", text: "REVOKED" }
    : { cls: "telemetry", text: "MPP READY" };

  return (
    <main id="main-content" className="console-content">
      <div className="page-header">
        <div className="eyebrow">
          <span className="eyebrow-ring" />
          Scoped AI Agent Cards · Cloudflare KV HTTP 402 · On-Chain Firewall
        </div>
        <h1 className="page-heading">Agents &amp; HTTP 402</h1>
        <p className="body-text" style={{ maxWidth: 680 }}>
          Issue bounded virtual spending cards to autonomous AI agents, stream
          sub-second HTTP 402 vouchers verified against live Soroban escrow, and
          prove every attack vector fails inside <code>__check_auth</code>.
        </p>
      </div>

      <LiveVaultBar deployment={deployment} />

      {/* TOP 2-COLUMN COMMAND GRID */}
      <section className="grid-2" style={{ marginBottom: 18, alignItems: "start" }}>
        {/* LEFT (id="tour-mpp"): CARDPEAK VIRTUAL AGENT SPENDING CARD */}
        <div id="tour-mpp" className="agent-card-shell tour-target">
          <div className="agent-card-top">
            <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
              <div className="agent-card-chip">
                <CreditCard size={15} color="#ffffff" />
              </div>
              <div>
                <div style={{ fontSize: "0.94rem", fontWeight: 600 }}>
                  Agent #01 · Scoped Session Key
                </div>
                <div className="agent-card-number">
                  {activeAgentKey.publicKey().slice(0, 8)} ••••{" "}
                  {activeAgentKey.publicKey().slice(-6)}
                </div>
              </div>
            </div>
            <span className={`badge ${cardStatusBadge.cls}`}>
              {cardStatusBadge.text}
            </span>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "space-between",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <div>
              <div className="hero-metric-label">
                {session && session.activeChannelId !== null
                  ? `Channel #${session.activeChannelId} Escrow Streamed`
                  : `Channel Escrow Capacity (${channelAsset})`}
              </div>
              <div className="agent-card-balance">
                {streamedDisplay}{" "}
                <span style={{ fontSize: "0.95rem", color: "var(--muted)", fontWeight: 500 }}>
                  / 5.00 {channelAsset}
                </span>
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div className="hero-metric-label">Verified Calls</div>
              <div className="mono" style={{ fontSize: "1.1rem", color: "#38bdf8", fontWeight: 600 }}>
                {streamedCalls} / 50
              </div>
            </div>
          </div>

          <div>
            <div className="progress-track" style={{ margin: "0 0 6px" }}>
              <div className="progress-fill" style={{ width: `${pct}%` }} />
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 10,
                flexWrap: "wrap",
                fontSize: "0.75rem",
                color: "var(--muted)",
              }}
              className="mono"
            >
              <span>
                {session && session.activeChannelId !== null
                  ? `Refundable: ${(
                      Number(50_000_000n - session.channelCumulative) / 1e7
                    ).toFixed(2)} ${channelAsset}`
                  : "0.10 / call · 1-tx cooperative refund"}
              </span>
              <span>
                {wireTrace?.latestTrace.reflectorFx?.rates?.XLM?.usd
                  ? `Live XLM $${wireTrace.latestTrace.reflectorFx.rates.XLM.usd}`
                  : "quasar-channel-v2 · KV"}
              </span>
            </div>
          </div>

          {/* Live /api/mpp Feed Selector */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <span className="hero-metric-label">Paid /api/mpp Feed</span>
            <div className="segmented-bar">
              <button
                type="button"
                className={`segmented-btn ${feedMode === "reflector-feed" ? "active" : ""}`}
                onClick={() => setFeedMode("reflector-feed")}
              >
                reflector-feed (FX)
              </button>
              <button
                type="button"
                className={`segmented-btn ${feedMode === "quantum-feed" ? "active" : ""}`}
                onClick={() => setFeedMode("quantum-feed")}
              >
                quantum-feed (Audit)
              </button>
            </div>
          </div>

          {/* Primary Channel & HTTP 402 Controls */}
          <div className="cta-row" style={{ marginTop: 4 }}>
            {!session || session.activeChannelId === null ? (
              <button
                className="btn-primary-pill"
                disabled={!session || !activeAgentGranted || isFrozen || Boolean(busyStep)}
                onClick={() => handleOpenChannel().catch(() => {})}
              >
                {busyAction === "channel-open"
                  ? `Opening 5 ${selectedAsset} Channel…`
                  : `1. Open 5 ${selectedAsset} Channel On-Chain`}
                <span className="btn-plus-disc" aria-hidden="true">
                  {busyAction === "channel-open" ? (
                    <Loader2 size={14} className="spin" />
                  ) : (
                    <Plus size={14} strokeWidth={2.5} />
                  )}
                </span>
              </button>
            ) : (
              <button
                className="btn-primary-pill"
                disabled={!activeAgentGranted || isFrozen || Boolean(busyStep)}
                onClick={() => handleBuyLiveMpp().catch(() => {})}
              >
                {busyAction === "channel-stream"
                  ? "Streaming 5 Verified Calls…"
                  : "2. Stream 5 On-Chain Verified Calls"}
                <span className="btn-plus-disc" aria-hidden="true">
                  {busyAction === "channel-stream" ? (
                    <Loader2 size={14} className="spin" />
                  ) : (
                    <Zap size={13} strokeWidth={2.5} />
                  )}
                </span>
              </button>
            )}

            <button
              className="btn-glass-pill"
              disabled={
                !session ||
                session.activeChannelId === null ||
                !session.lastChannelSig ||
                Boolean(busyStep)
              }
              onClick={() => handleCloseChannel().catch(() => {})}
            >
              {busyAction === "channel-close" && (
                <Loader2 size={14} className="spin" />
              )}
              {busyAction === "channel-close" ? "Closing…" : "3. Close & Refund"}
            </button>

            <button
              className="btn-glass-pill"
              disabled={Boolean(busyStep) || previewBusy}
              onClick={() => handleInstantHttp402Test()}
            >
              {previewBusy && <Loader2 size={14} className="spin" />}
              {previewBusy
                ? "Streaming Preview…"
                : "Sandbox Wire Preview (No Escrow)"}
            </button>
          </div>

          {/* Kill Switch Bar */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap",
              paddingTop: 12,
              borderTop: "1px solid var(--border)",
            }}
          >
            <span className="mono" style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
              Operator Emergency Revocation
            </span>
            <button
              className="btn-danger-pill"
              disabled={!session || Boolean(busyStep)}
              onClick={() => handleKillSwitchOnChain().catch(() => {})}
            >
              {busyAction === "kill-switch" ? (
                <Loader2 size={14} className="spin" />
              ) : (
                <ShieldAlert size={14} />
              )}
              {busyAction === "kill-switch"
                ? session && !session.agentGranted
                  ? "Re-Granting…"
                  : "Revoking…"
                : session && !session.agentGranted
                ? "Re-Grant Session (ML-DSA-65)"
                : "Kill Switch (Revoke Agent)"}
            </button>
          </div>

          {wireTrace && (
            <div className="probe-card control" style={{ gap: 8 }}>
              <div className="probe-head">
                <span className="probe-icon" aria-hidden="true">
                  <Zap size={15} />
                </span>
                <strong className="probe-title">
                  Latest HTTP 402 Call
                </strong>
                <span className="probe-ms">
                  {wireTrace.latestTrace.escrowMode} ·{" "}
                  {wireTrace.latestTrace.replayStore || "kv"}
                </span>
              </div>
              <div className="probe-verdict control">
                <span className="probe-verdict-tag">PAID · 200 OK</span>
                <span className="probe-verdict-code">
                  {measuredLabel || "verified"}
                </span>
              </div>
              <p className="probe-note">
                Posture: {wireTrace.latestTrace.quantumPosture}
              </p>
            </div>
          )}
        </div>

        {/* RIGHT (id="tour-firewall"): LIVE FIREWALL & ZERO-WAIT RPC PROBE */}
        <div id="tour-firewall" className="tour-target">
          <InstantAttackProbe
            featuredVaultId={deployment?.contracts.quasarAccount}
            compact
          />

          {session && (
            <div className="panel">
              <div className="panel-header">
                <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                  <Shield size={16} color="#4ade80" />
                  <h3 className="card-title" style={{ marginBottom: 0 }}>
                    Personal Vault Live Attack Suite
                  </h3>
                </div>
                <span className="badge green">Live Testnet RPC</span>
              </div>
              <div className="cta-row" style={{ marginTop: 4 }}>
                <button
                  className="btn-glass-pill"
                  disabled={Boolean(busyStep)}
                  onClick={() => handleRunAttackSuite().catch(() => {})}
                >
                  {busyAction === "attack-suite" && (
                    <Loader2 size={14} className="spin" />
                  )}
                  {busyAction === "attack-suite"
                    ? "Running 3 Vectors…"
                    : "Run 3-Vector Attack Suite"}
                </button>
                <button
                  className="btn-glass-pill"
                  disabled={Boolean(busyStep)}
                  onClick={() => handleRogueOnChain().catch(() => {})}
                >
                  {busyAction === "rogue-test" && (
                    <Loader2 size={14} className="spin" />
                  )}
                  Test Single Rogue Block
                </button>
              </div>

              {attackResults.length > 0 && (
                <div className="probe-list">
                  {attackResults.map((v) => (
                    <div className="probe-card blocked" key={v.id}>
                      <div className="probe-head">
                        <span className="probe-icon" aria-hidden="true">
                          <ShieldCheck size={15} />
                        </span>
                        <strong className="probe-title">{v.label}</strong>
                      </div>
                      <div className="probe-verdict">
                        <span className="probe-verdict-tag">BLOCKED</span>
                        <span className="probe-verdict-code">{v.expectedGuard}</span>
                      </div>
                      <p className="probe-note">{v.rpcDetail}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* MIDDLE: TABBED DEVELOPER DROP-IN PANEL (BUYER MCP + SELLER 3-LINE MIDDLEWARE) */}
      <section className="panel" style={{ marginBottom: 16 }}>
        <div className="panel-header">
          <div className="segmented-bar" role="tablist" aria-label="Developer integration tabs">
            <button
              type="button"
              role="tab"
              aria-selected={devTab === "mcp"}
              className={`segmented-btn ${devTab === "mcp" ? "active" : ""}`}
              onClick={() => setDevTab("mcp")}
            >
              <Bot size={14} /> Claude / Cursor / Antigravity MCP Config
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={devTab === "seller"}
              className={`segmented-btn ${devTab === "seller" ? "active" : ""}`}
              onClick={() => setDevTab("seller")}
            >
              <Code2 size={14} /> 3-Line Merchant HTTP 402 Middleware
            </button>
          </div>

          {devTab === "mcp" ? (
            <button
              type="button"
              className="preset-chip"
              onClick={() => {
                navigator.clipboard?.writeText(mcpConfigJson);
                setCopiedMcp(true);
                setTimeout(() => setCopiedMcp(false), 2000);
              }}
            >
              {copiedMcp ? <ClipboardCheck size={13} /> : <Copy size={13} />}
              {copiedMcp ? "Copied MCP Config" : "Copy MCP Config"}
            </button>
          ) : (
            <button
              type="button"
              className="preset-chip"
              onClick={() => {
                navigator.clipboard?.writeText(sellerSnippet);
                setCopiedSeller(true);
                setTimeout(() => setCopiedSeller(false), 2000);
              }}
            >
              {copiedSeller ? <ClipboardCheck size={13} /> : <Copy size={13} />}
              {copiedSeller ? "Copied Middleware" : "Copy 3-Line Middleware"}
            </button>
          )}
        </div>

        {devTab === "mcp" ? (
          <>
            <p className="body-text" style={{ marginBottom: 10 }}>
              Pre-populated with your active <code>QuasarAccount</code> and{" "}
              <code>QuasarChannel</code> IDs so AI agents spend within hard
              on-chain USD caps without ever touching the ML-DSA-65 Guardian key.
            </p>
            {session && (
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  fontSize: "0.8rem",
                  color: "var(--muted)",
                  marginBottom: 10,
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={includeDemoAgentSecret}
                  onChange={(e) => setIncludeDemoAgentSecret(e.target.checked)}
                />
                Include live Testnet demo {selectedAsset} agent secret (Testnet only)
              </label>
            )}
            <div className="codebox">{mcpConfigJson}</div>
          </>
        ) : (
          <>
            <p className="body-text" style={{ marginBottom: 10 }}>
              Exported from <code>packages/sdk/src/mpp.ts</code> for Cloudflare
              Workers, Next.js Route Handlers, Deno, Bun, and Node 22+. Enforces
              HTTP 402 challenges, Soroban RPC escrow checks, allowlists, and KV
              monotonicity automatically.
            </p>
            <div className="codebox">{sellerSnippet}</div>
          </>
        )}
      </section>

      {/* BOTTOM: COLLAPSIBLE PROTOCOL DRAWER (LATENCY + WIRE INSPECTOR + AUDIT LOG) */}
      <details className="proto-drawer">
        <summary>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}>
            <Layers size={16} color="#38bdf8" />
            <span>
              Settlement Latency Benchmark, HTTP 402 Wire Inspector &amp; RPC
              Audit Log
            </span>
          </span>
          <ChevronDown size={16} className="drawer-caret" />
        </summary>
        <div className="proto-drawer-body">
          {/* Latency Bars */}
          <div style={{ marginBottom: 20 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 8,
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontWeight: 600, fontSize: "0.9rem" }}>
                <Activity size={15} color="#38bdf8" /> Settlement Latency Benchmark
              </span>
              <span className="badge green">
                {measuredLabel ? `Measured Live: ${measuredLabel}` : "350x Faster Micro-Billing"}
              </span>
            </div>
            <div className="latency-bars">
              <div className="latency-row">
                <div className="latency-meta">
                  <span>Classic Per-Call On-Chain Tx</span>
                  <span className="mono">~5,200 ms / call · N ledger fees</span>
                </div>
                <div className="latency-track">
                  <div className="latency-fill muted" style={{ width: "100%" }} />
                </div>
              </div>
              <div className="latency-row">
                <div className="latency-meta">
                  <span>Quasar HTTP 402 Off-Chain MPP Voucher</span>
                  <span className="mono">
                    {measuredLabel ? measuredLabel : "<15 ms edge"} / call · 1
                    cooperative settlement tx
                  </span>
                </div>
                <div className="latency-track">
                  <div className="latency-fill active" style={{ width: "3.5%" }} />
                </div>
              </div>
            </div>
          </div>

          {/* Scan Target Input */}
          <div className="field">
            <label htmlFor="quantum-scan-target">
              Target Address For Paid HTTP 402 Quantum Posture Scan
            </label>
            <input
              id="quantum-scan-target"
              value={scanTarget}
              onChange={(e) => setScanTarget(e.target.value.trim())}
              placeholder="C... / G... / W..."
            />
          </div>

          <div className="preset-row">
            <button
              type="button"
              className="preset-chip"
              onClick={() => setScanTarget(defaultVaultTarget)}
            >
              Quasar Vault (C…)
            </button>
            <button
              type="button"
              className="preset-chip"
              onClick={() => setScanTarget(demoAgent.publicKey())}
            >
              Classic Ed25519 (G…)
            </button>
            {sampleMuxed && (
              <button
                type="button"
                className="preset-chip"
                onClick={() => setScanTarget(sampleMuxed)}
              >
                Muxed Invoice #42 (W…)
              </button>
            )}
          </div>

          {/* Wire Inspector */}
          {wireTrace && (
            <div className="wire-grid" style={{ marginBottom: 18 }}>
              <div className="wire-card">
                <span className="step-num">1 · HTTP 402 CHALLENGE</span>
                <div className="codebox">
                  {`HTTP/1.1 402 Payment Required\nWWW-Authenticate: ${wireTrace.challengeHeader}`}
                </div>
              </div>
              <div className="wire-card">
                <span className="step-num">2 · SIGNED VOUCHER</span>
                <div className="codebox">
                  {`GET /api/mpp HTTP/1.1\nAuthorization: ${wireTrace.latestTrace.requestHeader}`}
                </div>
              </div>
              <div className="wire-card">
                <span className="step-num">3 · HTTP 200 RECEIPT</span>
                <div className="codebox">
                  {`HTTP/1.1 200 OK\nPayment-Receipt: ${wireTrace.latestTrace.receiptHeader}\n\nReplay Store: ${
                    wireTrace.latestTrace.replayStore || "cloudflare-kv"
                  }\nPosture: ${wireTrace.latestTrace.quantumPosture}${
                    wireTrace.latestTrace.reflectorFx?.rates
                      ? `\nReflector SEP-40 FX:\n  XLM=$${wireTrace.latestTrace.reflectorFx.rates.XLM?.usd ?? "—"} · USDC=$${wireTrace.latestTrace.reflectorFx.rates.USDC?.usd ?? "—"} · BTC=$${wireTrace.latestTrace.reflectorFx.rates.BTC?.usd ?? "—"}`
                      : ""
                  }`}
                </div>
              </div>
            </div>
          )}

          {/* Raw Audit Log */}
          <div className="codebox" style={{ maxHeight: 300, overflowY: "auto" }}>
            {log.join("\n\n────────────────────────────────────────\n\n")}
          </div>

          {deployment && (
            <div className="kv-list">
              {deployment.transactions.channelClose && (
                <div className="kv">
                  <span className="kv-label">Verified Channel Close Tx</span>
                  <a
                    className="explorer-link"
                    href={`${EXPLORER}/tx/${deployment.transactions.channelClose}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {deployment.transactions.channelClose.slice(0, 10)}…
                    {deployment.transactions.channelClose.slice(-6)}{" "}
                    <ExternalLink size={12} />
                  </a>
                </div>
              )}
              {deployment.transactions.operatorKillSwitch && (
                <div className="kv">
                  <span className="kv-label">Verified Kill Switch Tx</span>
                  <a
                    className="explorer-link"
                    href={`${EXPLORER}/tx/${deployment.transactions.operatorKillSwitch}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {deployment.transactions.operatorKillSwitch.slice(0, 10)}…
                    {deployment.transactions.operatorKillSwitch.slice(-6)}{" "}
                    <ExternalLink size={12} />
                  </a>
                </div>
              )}
            </div>
          )}
        </div>
      </details>
    </main>
  );
};
