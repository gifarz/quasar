import React, { useState } from "react";
import { Keypair, Networks } from "@stellar/stellar-sdk";
import {
  ArrowLeft,
  ExternalLink,
  Plus,
  Shield,
  ShieldAlert,
  Zap,
} from "lucide-react";
import { RoutePath } from "../components/Navbar";
import { LiveVaultBar } from "../components/LiveVaultBar";
import { useSandbox } from "../context/SandboxContext";
import { DeploymentManifest } from "./ProofsPage";
import { signChannelCommitment } from "../../../../packages/sdk/src/index";

const EXPLORER = "https://stellar.expert/explorer/testnet";

interface AgentsPageProps {
  onNavigate: (route: RoutePath) => void;
  deployment: DeploymentManifest | null;
}

export const AgentsPage: React.FC<AgentsPageProps> = ({
  onNavigate,
  deployment,
}) => {
  const {
    session,
    busyStep,
    openLiveChannelOnChain,
    buyMppApiBatch,
    closeLiveChannelOnChain,
    testRogueFirewallOnChain,
    toggleKillSwitchOnChain,
  } = useSandbox();

  const [demoAgent] = useState(() => Keypair.random());
  const [log, setLog] = useState<string[]>([
    "Ready: test the live /api/mpp HTTP 402 Payment Required server immediately, or deploy a live Testnet vault above to run full on-chain escrow, streaming, settlement, rogue rejection, and kill switch transactions.",
  ]);

  // Direct HTTP 402 MPP test against our serverless `/api/mpp` endpoint (works even without deploying a vault!)
  async function handleInstantHttp402Test() {
    try {
      const chContract =
        session?.channelContractId ||
        deployment?.contracts.quasarChannel ||
        "CAMQJFFBJRS7D2DM3SOT7R7DJLSKPWWU7CSS6MX4F4WNGOQYXG6OHK6R";

      // 1. Unauthenticated call -> real HTTP 402 Payment Required
      const res402 = await fetch(
        `/api/mpp?channelContract=${encodeURIComponent(chContract)}`
      );
      const wwwAuth = res402.headers.get("WWW-Authenticate") || "";

      // 2. Stream 5 real network-bound quasar-channel-v2 vouchers to `/api/mpp`
      const pubHex = Buffer.from(demoAgent.rawPublicKey()).toString("hex");
      const lines: string[] = [
        `[1] GET /api/mpp -> HTTP ${res402.status} Payment Required`,
        `    WWW-Authenticate: ${wwwAuth}`,
      ];

      for (let i = 1; i <= 5; i++) {
        const cumulative = BigInt(i) * 1_000_000n;
        const sig = signChannelCommitment(
          chContract,
          0n,
          cumulative,
          demoAgent,
          Networks.TESTNET
        );
        const sigHex = Buffer.from(sig).toString("hex");
        const paid = await fetch("/api/mpp", {
          headers: {
            Authorization: `Payment channelContract="${chContract}", channelId="0", cumulative="${cumulative}", publicKey="${pubHex}", signature="${sigHex}"`,
          },
        });
        const json = await paid.json();
        lines.push(
          `[${i + 1}] HTTP ${paid.status} OK (${json.receipt.verifyMs} ms) · Cumulative ${json.receipt.cumulativeXlm} XLM · Entropy ${json.data.quantumEntropy256}`
        );
      }
      setLog((prev) => [lines.join("\n"), ...prev]);
    } catch (err) {
      setLog((prev) => [`HTTP 402 error: ${String(err)}`, ...prev]);
    }
  }

  async function handleOpenChannel() {
    const res = await openLiveChannelOnChain();
    setLog((prev) => [
      `ON-CHAIN CHANNEL #${res.channelId} OPENED (5.0 XLM escrowed)\nTx: ${res.txHash}`,
      ...prev,
    ]);
  }

  async function handleBuyLiveMpp() {
    const res = await buyMppApiBatch(5);
    const details = res.responses
      .map(
        (r) =>
          `  Call #${r.seq} (${r.cumulativeXlm} XLM, verified in ${r.verifyMs} ms) -> entropy ${r.entropy}`
      )
      .join("\n");
    setLog((prev) => [
      `LIVE HTTP 402 MPP STREAM (/api/mpp):\n  Challenge: ${res.challengeHeader}\n${details}`,
      ...prev,
    ]);
  }

  async function handleCloseChannel() {
    const res = await closeLiveChannelOnChain();
    setLog((prev) => [
      `ON-CHAIN CHANNEL SETTLED & CLOSED:\n  Paid to API Provider: ${res.paidXlm} XLM · Refunded to Vault: ${res.refundedXlm} XLM\n  Tx: ${res.txHash}`,
      ...prev,
    ]);
  }

  async function handleRogueOnChain() {
    const rejection = await testRogueFirewallOnChain();
    setLog((prev) => [rejection, ...prev]);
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

  const pct = session
    ? Math.min(100, Number((session.channelCumulative * 100n) / 50_000_000n))
    : 0;

  return (
    <main id="main-content" className="page-wrap">
      <div className="container">
        <button className="back-btn" onClick={() => onNavigate("/")}>
          <ArrowLeft size={16} /> Back to Overview
        </button>

        <div className="page-header">
          <div className="eyebrow">
            <span className="eyebrow-ring" />
            HTTP 402 MPP Server · Spend Firewall · Payment Channels
          </div>
          <h1 className="page-heading">AI Agents & HTTP 402 Streaming</h1>
          <p className="lead">
            Autonomous agents negotiate real HTTP <code>402 Payment Required</code>{" "}
            challenges against <code>/api/mpp</code>, stream network-bound
            Ed25519 vouchers off-chain in milliseconds, and settle on Stellar
            Testnet in one transaction.
          </p>
        </div>

        <LiveVaultBar deployment={deployment} />

        <div className="grid-2">
          <div className="panel">
            <div className="panel-header">
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Zap size={18} color="#ffffff" />
                <h2 className="card-title" style={{ marginBottom: 0 }}>
                  HTTP 402 MPP & On-Chain Channel Controls
                </h2>
              </div>
              <span
                className={`badge ${
                  session ? (session.agentGranted ? "green" : "red") : ""
                }`}
              >
                {session
                  ? session.activeChannelId !== null
                    ? `CHANNEL #${session.activeChannelId}`
                    : session.agentGranted
                    ? "GRANT ACTIVE"
                    : "REVOKED"
                  : "SERVER LIVE"}
              </span>
            </div>

            <p className="body-text">
              Test the live serverless <code>/api/mpp</code> HTTP 402 endpoint
              instantly, or run the complete 3-step on-chain channel lifecycle
              with your deployed Testnet vault.
            </p>

            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${pct}%` }} />
            </div>

            <p className="mono" style={{ color: "var(--muted)" }}>
              {session && session.activeChannelId !== null
                ? `Channel #${session.activeChannelId} · Streamed ${(
                    Number(session.channelCumulative) / 1e7
                  ).toFixed(2)} / 5.00 XLM · Refundable ${(
                    Number(50_000_000n - session.channelCumulative) / 1e7
                  ).toFixed(2)} XLM`
                : "No active open channel yet (escrow is 5.00 XLM when opened)."}
            </p>

            <div className="cta-row" style={{ marginTop: 18 }}>
              <button
                className="btn-primary-pill"
                disabled={Boolean(busyStep)}
                onClick={() => handleInstantHttp402Test()}
              >
                Test Live /api/mpp (HTTP 402)
                <span className="btn-plus-disc" aria-hidden="true">
                  <Plus size={15} strokeWidth={2.5} />
                </span>
              </button>

              <button
                className="btn-glass-pill"
                disabled={
                  !session ||
                  !session.agentGranted ||
                  session.activeChannelId !== null ||
                  Boolean(busyStep)
                }
                onClick={() => handleOpenChannel().catch(() => {})}
              >
                1. Open 5 XLM Channel On-Chain
              </button>

              <button
                className="btn-glass-pill"
                disabled={
                  !session ||
                  session.activeChannelId === null ||
                  !session.agentGranted ||
                  Boolean(busyStep)
                }
                onClick={() => handleBuyLiveMpp().catch(() => {})}
              >
                2. Stream 5 Paid API Calls
              </button>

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
                3. Settle & Close On-Chain
              </button>

              <button
                className="btn-glass-pill"
                disabled={!session || Boolean(busyStep)}
                onClick={() => handleRogueOnChain().catch(() => {})}
              >
                Test Live On-Chain Rogue Block
              </button>

              <button
                className="btn-danger-pill"
                disabled={!session || Boolean(busyStep)}
                onClick={() => handleKillSwitchOnChain().catch(() => {})}
              >
                <ShieldAlert size={15} />
                {session && !session.agentGranted
                  ? "Re-Grant Session On-Chain"
                  : "Execute On-Chain Kill Switch"}
              </button>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Shield size={18} color="#ffffff" />
                <h2 className="card-title" style={{ marginBottom: 0 }}>
                  Live MPP & Soroban RPC Audit Log
                </h2>
              </div>
              <span className="badge">quasar-channel-v2</span>
            </div>

            <div className="codebox" style={{ maxHeight: 380, overflowY: "auto" }}>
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
                      {deployment.transactions.channelClose.slice(0, 10)}...
                      {deployment.transactions.channelClose.slice(-6)}{" "}
                      <ExternalLink size={13} />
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
                      {deployment.transactions.operatorKillSwitch.slice(0, 10)}
                      ...{deployment.transactions.operatorKillSwitch.slice(-6)}{" "}
                      <ExternalLink size={13} />
                    </a>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
};
