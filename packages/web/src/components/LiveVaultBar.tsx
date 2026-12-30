import React, { useEffect, useState } from "react";
import {
  ClipboardCheck,
  ExternalLink,
  Fuel,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Share2,
  Sparkles,
  X,
} from "lucide-react";
import { useSandbox } from "../context/SandboxContext";
import { DeploymentManifest } from "../pages/ProofsPage";

const EXPLORER = "https://stellar.expert/explorer/testnet";

/**
 * Compact single-row workspace utility bar mounted across console routes
 * (keeps `id="tour-deploy"` intact for Judge Tour spotlighting).
 */
export const LiveVaultBar: React.FC<{
  deployment: DeploymentManifest | null;
}> = ({ deployment }) => {
  const {
    session,
    selectedAsset,
    setSelectedAsset,
    gaslessEnabled,
    setGaslessEnabled,
    busyStep,
    busyAction,
    busySince,
    lastError,
    clearError,
    txHistory,
    provisionLiveVault,
    topUpLiveVault,
    resetLiveVault,
    refreshBalance,
  } = useSandbox();
  const [syncing, setSyncing] = useState(false);
  const [copiedAuditor, setCopiedAuditor] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!busyStep || !busySince) {
      setElapsedSec(0);
      return;
    }
    const tick = () => setElapsedSec((Date.now() - busySince) / 1000);
    tick();
    const id = window.setInterval(tick, 200);
    return () => window.clearInterval(id);
  }, [busyStep, busySince]);

  return (
    <div id="tour-deploy" className="vault-bar tour-target">
      <div className="vault-bar-row">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <Sparkles size={15} color="#38bdf8" />
          <strong style={{ fontSize: "0.86rem" }}>
            {session ? "Personal Testnet Vault" : "Live Testnet Sandbox"}
          </strong>
          {session ? (
            <>
              <span className="badge green">
                {Number(session.balanceUsdc).toLocaleString("en-US", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}{" "}
                USDC
              </span>
              <span className="badge green">
                {Number(session.balanceXlm).toLocaleString("en-US", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}{" "}
                XLM
              </span>
              <span
                className={`badge ${session.agentGranted ? "green" : "red"}`}
              >
                Agent {session.agentGranted ? "ACTIVE" : "REVOKED"}
              </span>
              {session.passkey && (
                <span className="badge telemetry">
                  Passkey ({session.passkey.mode})
                </span>
              )}
              {session.delegate && (
                <span className="badge telemetry">
                  P27 ({session.delegate.mode})
                </span>
              )}
            </>
          ) : (
            <span className="mono" style={{ color: "var(--subtle)", fontSize: "0.75rem" }}>
              500 XLM + 1,000 Circle USDC (~$1,055) · Gasless Fee-Bump
            </span>
          )}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "inline-flex", gap: 4 }}>
            {(["USDC", "XLM"] as const).map((code) => (
              <button
                key={code}
                type="button"
                className={`preset-chip ${selectedAsset === code ? "active" : ""}`}
                onClick={() => setSelectedAsset(code)}
                title={`Set active treasury asset to ${code}`}
              >
                {code}
              </button>
            ))}
          </div>

          <button
            className="preset-chip"
            onClick={() => setGaslessEnabled(!gaslessEnabled)}
            title="Toggle Gasless Fee-Bump Sponsorship via /api/sponsor"
            style={
              gaslessEnabled
                ? {
                    borderColor: "rgba(74,222,128,0.45)",
                    color: "#86efac",
                    background: "rgba(74,222,128,0.08)",
                  }
                : undefined
            }
          >
            <Fuel size={12} />
            Gasless: {gaslessEnabled ? "ON" : "OFF"}
          </button>

          {!session ? (
            <button
              className="btn-primary-pill"
              disabled={Boolean(busyStep)}
              onClick={() => provisionLiveVault(deployment).catch(() => {})}
            >
              {busyAction === "deploy"
                ? `Deploying Vault… ${elapsedSec.toFixed(1)}s`
                : "Deploy My Live Testnet Vault"}
              <span className="btn-plus-disc" aria-hidden="true">
                {busyAction === "deploy" ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <Plus size={14} strokeWidth={2.5} />
                )}
              </span>
            </button>
          ) : (
            <>
              <a
                className="explorer-link"
                href={`${EXPLORER}/contract/${session.accountContractId}`}
                target="_blank"
                rel="noreferrer"
              >
                {session.accountContractId.slice(0, 6)}…
                {session.accountContractId.slice(-5)} <ExternalLink size={12} />
              </a>
              <button
                className="preset-chip"
                disabled={Boolean(busyStep)}
                onClick={() => topUpLiveVault("1000", "500").catch(() => {})}
                title="Add +1,000.00 real Circle Testnet USDC and +500 XLM (~$1,055) via Friendbot + SDEX"
                style={{
                  borderColor: "rgba(56,189,248,0.45)",
                  color: "#7dd3fc",
                  background: "rgba(56,189,248,0.1)",
                }}
              >
                {busyAction === "topup" ? (
                  <Loader2 size={12} className="spin" />
                ) : (
                  <Plus size={12} />
                )}
                {busyAction === "topup"
                  ? `Topping Up… ${elapsedSec.toFixed(1)}s`
                  : "$1k Top Up"}
              </button>
              <button
                className="preset-chip"
                onClick={() => {
                  const url = `${window.location.origin}/proofs?vault=${encodeURIComponent(
                    session.accountContractId
                  )}`;
                  navigator.clipboard?.writeText(url);
                  setCopiedAuditor(true);
                  setTimeout(() => setCopiedAuditor(false), 2000);
                }}
                title="Copy read-only CFO / Auditor live inspection link (zero keys)"
              >
                {copiedAuditor ? <ClipboardCheck size={12} /> : <Share2 size={12} />}
                {copiedAuditor ? "Copied Link" : "Auditor Link"}
              </button>
              <button
                className="preset-chip"
                disabled={Boolean(busyStep) || syncing}
                onClick={async () => {
                  setSyncing(true);
                  try {
                    await refreshBalance();
                  } finally {
                    setSyncing(false);
                  }
                }}
                title="Refresh live balance & spend windows from Soroban RPC"
              >
                {syncing ? (
                  <Loader2 size={12} className="spin" />
                ) : (
                  <RefreshCw size={12} />
                )}
                {syncing ? "Syncing…" : "Sync"}
              </button>
              <button
                className="preset-chip"
                disabled={Boolean(busyStep)}
                onClick={() => resetLiveVault()}
                title="Clear persisted vault and start fresh"
              >
                <RotateCcw size={12} />
                Reset
              </button>
            </>
          )}
        </div>
      </div>

      {busyStep && (
        <div
          className="kv"
          style={{
            marginTop: 10,
            borderColor: "rgba(56,189,248,0.34)",
            flexDirection: "column",
            alignItems: "stretch",
            gap: 7,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <span className="kv-label" style={{ display: "inline-flex", alignItems: "center", gap: 7, color: "#38bdf8" }}>
              <Loader2 size={13} className="spin" />
              Live Soroban RPC · {elapsedSec.toFixed(1)}s
            </span>
            <span className="mono" style={{ textAlign: "right" }}>{busyStep}</span>
          </div>
          <div className="busy-bar-track" aria-hidden="true">
            <div className="busy-bar-fill" />
          </div>
        </div>
      )}

      {lastError && (
        <div
          className="kv"
          style={{ marginTop: 10, borderColor: "rgba(248,113,113,0.45)" }}
        >
          <span className="badge red">RPC Notice</span>
          <span className="mono" style={{ color: "#fca5a5", flex: 1 }}>
            {lastError}
          </span>
          <button
            className="activity-close"
            onClick={clearError}
            aria-label="Dismiss RPC notice"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {txHistory.length > 0 && !busyStep && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
            marginTop: 8,
            paddingTop: 8,
            borderTop: "1px solid var(--border)",
            fontSize: "0.76rem",
          }}
        >
          <span style={{ color: "var(--muted)", display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span>Latest: {txHistory[0].label}</span>
            <span className="mono" style={{ color: "var(--subtle)" }}>
              {txHistory[0].timestamp}
            </span>
            {txHistory[0].sponsoredBy && (
              <span className="badge green" style={{ padding: "1px 7px", fontSize: "0.66rem" }}>
                GASLESS
              </span>
            )}
          </span>
          <a
            className="explorer-link"
            href={`${EXPLORER}/tx/${txHistory[0].hash}`}
            target="_blank"
            rel="noreferrer"
          >
            {txHistory[0].hash.slice(0, 10)}…{txHistory[0].hash.slice(-6)}{" "}
            <ExternalLink size={12} />
          </a>
        </div>
      )}
    </div>
  );
};
