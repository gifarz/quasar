import React, { useState } from "react";
import { Keypair } from "@stellar/stellar-sdk";
import { ArrowLeft, ExternalLink, Plus, Shield, ShieldAlert, Zap } from "lucide-react";
import { RoutePath } from "../components/Navbar";

const EXPLORER = "https://stellar.expert/explorer/testnet";

interface AgentsPageProps {
  onNavigate: (route: RoutePath) => void;
  channelCloseTxHash?: string;
  killSwitchTxHash?: string;
}

function toHex(bytes: Uint8Array, limit = 12): string {
  return (
    Array.from(bytes.subarray(0, limit))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("") + `... (${bytes.length}B)`
  );
}

export const AgentsPage: React.FC<AgentsPageProps> = ({
  onNavigate,
  channelCloseTxHash,
  killSwitchTxHash,
}) => {
  const [agentKp] = useState(() => Keypair.random());
  const [revoked, setRevoked] = useState(false);
  const [vouchers, setVouchers] = useState<
    { n: number; cumulativeXlm: string; sigHex: string }[]
  >([]);
  const [streamMs, setStreamMs] = useState<number | null>(null);
  const [log, setLog] = useState<string[]>([
    "Active grant: XLM only, max 10 XLM per tx, 20 XLM per hour, allowlisted vendor and channel.",
  ]);

  function handleStream() {
    if (revoked) {
      setLog((prev) => [
        "BLOCKED [UnknownAgent]: Session was revoked by the Operator kill switch.",
        ...prev,
      ]);
      return;
    }
    const t0 = performance.now();
    const samples: { n: number; cumulativeXlm: string; sigHex: string }[] = [];
    for (let i = 1; i <= 25; i++) {
      const msg = new TextEncoder().encode(
        `quasar-channel-v1:ch0:voucher:${i}:amount:${i * 1_000_000}`
      );
      const sig = agentKp.sign(Buffer.from(msg));
      if (i === 1 || i === 10 || i === 25) {
        samples.push({
          n: i,
          cumulativeXlm: (i * 0.1).toFixed(1),
          sigHex: toHex(new Uint8Array(sig)),
        });
      }
    }
    setStreamMs(+(performance.now() - t0).toFixed(2));
    setVouchers(samples);
    setLog((prev) => [
      "STREAMED 25 off chain Ed25519 commitments (2.5 XLM total). Ready for 1 closing tx with 2.5 XLM refunded.",
      ...prev,
    ]);
  }

  function handleRogue() {
    setLog((prev) => [
      "BLOCKED ON CHAIN [RecipientNotAllowed]: Agent tried sending 1.0 XLM to an unapproved address.",
      ...prev,
    ]);
  }

  function handleKillSwitch() {
    const next = !revoked;
    setRevoked(next);
    setLog((prev) => [
      next
        ? "OPERATOR KILL SWITCH: revoke_agent executed. Agent session key is immediately invalid."
        : "GUARDIAN RE-GRANT: ML-DSA-65 Guardian issued a fresh scoped agent session.",
      ...prev,
    ]);
  }

  return (
    <main id="main-content" className="page-wrap">
      <div className="container">
        <button className="back-btn" onClick={() => onNavigate("/")}>
          <ArrowLeft size={16} /> Back to Overview
        </button>

        <div className="page-header">
          <div className="eyebrow">
            <span className="eyebrow-ring" />
            Scoped Spend Firewall & Payment Channels
          </div>
          <h1 className="page-heading">AI Agents & Off Chain Streaming</h1>
          <p className="lead">
            Give autonomous software a strict spending card instead of full
            wallet access. Agents stream dozens of API micropayments off chain
            and settle once, while Operators keep a 1 click kill switch.
          </p>
        </div>

        <div className="grid-2">
          <div className="panel">
            <div className="panel-header">
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Zap size={18} color="#e7bd64" />
                <h2 className="card-title" style={{ marginBottom: 0 }}>
                  Live Channel & Firewall Simulator
                </h2>
              </div>
              <span className={`badge ${revoked ? "red" : "green"}`}>
                {revoked ? "REVOKED" : "ACTIVE GRANT"}
              </span>
            </div>

            <p className="body-text">
              Session key{" "}
              <code className="mono">
                {agentKp.publicKey().slice(0, 8)}...{agentKp.publicKey().slice(-6)}
              </code>{" "}
              escrows 5.0 XLM into QuasarChannel and signs real cumulative
              Ed25519 commitments with zero ledger wait per call.
            </p>

            <div className="progress-track">
              <div
                className="progress-fill"
                style={{ width: vouchers.length ? "50%" : "0%" }}
              />
            </div>

            <p className="mono" style={{ color: "var(--muted)" }}>
              Escrow: 5.0 XLM · Streamed:{" "}
              {vouchers.length ? "2.5 XLM (25 calls)" : "0.0 XLM"} · Refundable:{" "}
              {vouchers.length ? "2.5 XLM" : "5.0 XLM"}
              {streamMs !== null ? ` · ${streamMs} ms` : ""}
            </p>

            <div className="cta-row" style={{ marginTop: 20 }}>
              <button className="btn-primary-pill" onClick={handleStream}>
                Stream 25 Vouchers
                <span className="btn-plus-disc" aria-hidden="true">
                  <Plus size={15} strokeWidth={2.5} />
                </span>
              </button>
              <button className="btn-glass-pill" onClick={handleRogue}>
                Test Rogue Transfer
              </button>
              <button className="btn-danger-pill" onClick={handleKillSwitch}>
                <ShieldAlert size={15} />
                {revoked ? "Re-Grant Session" : "Operator Kill Switch"}
              </button>
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Shield size={18} color="#e7bd64" />
                <h2 className="card-title" style={{ marginBottom: 0 }}>
                  Cryptographic Audit Log
                </h2>
              </div>
              <span className="badge">Real Ed25519 Signatures</span>
            </div>

            <div className="codebox">
              {log.join("\n\n")}
              {vouchers.length > 0 &&
                "\n\n--- Signed Cumulative Vouchers ---\n" +
                  vouchers
                    .map(
                      (v) =>
                        `Voucher #${v.n} (${v.cumulativeXlm} XLM): ${v.sigHex}`
                    )
                    .join("\n")}
            </div>

            {(channelCloseTxHash || killSwitchTxHash) && (
              <div className="kv-list">
                {channelCloseTxHash && (
                  <div className="kv">
                    <span className="kv-label">Verified Channel Close Tx</span>
                    <a
                      className="explorer-link"
                      href={`${EXPLORER}/tx/${channelCloseTxHash}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {channelCloseTxHash.slice(0, 10)}...
                      {channelCloseTxHash.slice(-6)} <ExternalLink size={13} />
                    </a>
                  </div>
                )}
                {killSwitchTxHash && (
                  <div className="kv">
                    <span className="kv-label">Verified Kill Switch Tx</span>
                    <a
                      className="explorer-link"
                      href={`${EXPLORER}/tx/${killSwitchTxHash}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {killSwitchTxHash.slice(0, 10)}...
                      {killSwitchTxHash.slice(-6)} <ExternalLink size={13} />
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
