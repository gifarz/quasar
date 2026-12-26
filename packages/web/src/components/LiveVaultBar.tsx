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
    <div id="tour-deploy" className="panel tour-target" style={{ marginBottom: 24 }}>
      <div
        className="panel-header"
        style={{ marginBottom: session || busyStep || lastError ? 12 : 0 }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <Sparkles size={17} color="#ffffff" />
          <span className="card-title" style={{ marginBottom: 0 }}>
            {session
              ? "Your Persistent Live Testnet Vault"
              : "Live Stellar Testnet Sandbox"}
          </span>
          {session && (
            <>
              <span className="badge green">{session.balanceUsdc} USDC</span>
              <span className="badge green">{session.balanceXlm} XLM</span>
              <span
                className={`badge ${session.agentGranted ? "green" : "red"}`}
              >
                Agent {session.agentGranted ? "ACTIVE" : "REVOKED"}
              </span>
              {session.passkey && (
                <span className="badge">Passkey ({session.passkey.mode})</span>
              )}
              {session.delegate && (
                <span className="badge">P27 Delegate ({session.delegate.mode})</span>
              )}
            </>
          )}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "inline-flex", gap: 4 }}>
            {(["USDC", "XLM"] as const).map((code) => (
              <button
                key={code}
                type="button"
                className="preset-chip"
                onClick={() => setSelectedAsset(code)}
                title={`Set active treasury asset to ${code}`}
                style={
                  selectedAsset === code
                    ? {
                        background: "#ffffff",
                        color: "#000000",
                        borderColor: "#ffffff",
                        fontWeight: 600,
                      }
                    : undefined
                }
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
            <Fuel
              size={12}
              style={{ verticalAlign: "middle", marginRight: 5 }}
            />
            Gasless Relayer: {gaslessEnabled ? "ON" : "OFF"}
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
                  <Plus size={15} strokeWidth={2.5} />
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
                {session.accountContractId.slice(0, 8)}...
                {session.accountContractId.slice(-6)} <ExternalLink size={12} />
              </a>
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
                {copiedAuditor ? (
                  <ClipboardCheck
                    size={12}
                    style={{ verticalAlign: "middle", marginRight: 5 }}
                  />
                ) : (
                  <Share2
                    size={12}
                    style={{ verticalAlign: "middle", marginRight: 5 }}
                  />
                )}
                {copiedAuditor ? "Copied Auditor Link" : "Auditor Link"}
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
                  <Loader2
                    size={12}
                    className="spin"
                    style={{ verticalAlign: "middle", marginRight: 5 }}
                  />
                ) : (
                  <RefreshCw
                    size={12}
                    style={{ verticalAlign: "middle", marginRight: 5 }}
                  />
                )}
                {syncing ? "Syncing…" : "Sync RPC"}
              </button>
              <button
                className="preset-chip"
                disabled={Boolean(busyStep)}
                onClick={() => resetLiveVault()}
                title="Clear persisted vault and start fresh"
              >
                <RotateCcw
                  size={12}
                  style={{ verticalAlign: "middle", marginRight: 5 }}
                />
                New Vault
              </button>
            </>
          )}
        </div>
      </div>

      {!session && !busyStep && (
        <p className="body-text" style={{ marginTop: 8 }}>
          Deploy a real <strong>50 XLM + 25 real Circle Testnet USDC</strong>{" "}
          post-quantum <code>QuasarAccount</code> on Stellar Testnet right from
          your browser. Your vault persists across reloads and uses our gasless{" "}
          <code>/api/sponsor</code> Fee-Bump relayer so Passkey, Protocol 27
          Delegate, <code>W...</code> USDC/XLM invoices, and HTTP 402 MPP
          channels run live with zero wallet setup.
        </p>
      )}

      {busyStep && (
        <div
          className="kv"
          style={{
            borderColor: "rgba(255,255,255,0.28)",
            flexDirection: "column",
            alignItems: "stretch",
            gap: 8,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <span className="kv-label" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <Loader2 size={14} className="spin" />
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

      {txHistory.length > 0 && (
        <div className="kv-list" style={{ marginTop: 12 }}>
          {txHistory.slice(0, 3).map((t) => (
            <div className="kv" key={t.hash}>
              <span className="kv-label" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span>
                  {t.label} · {t.timestamp}
                </span>
                {t.sponsoredBy && (
                  <span className="badge green" style={{ padding: "2px 8px", fontSize: "0.68rem" }}>
                    GASLESS FEE-BUMP
                  </span>
                )}
              </span>
              <a
                className="explorer-link"
                href={`${EXPLORER}/tx/${t.hash}`}
                target="_blank"
                rel="noreferrer"
              >
                {t.hash.slice(0, 10)}...{t.hash.slice(-6)}{" "}
                <ExternalLink size={12} />
              </a>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
