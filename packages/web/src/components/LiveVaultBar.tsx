import React from "react";
import { ExternalLink, Plus, RefreshCw, Sparkles } from "lucide-react";
import { useSandbox } from "../context/SandboxContext";
import { DeploymentManifest } from "../pages/ProofsPage";

const EXPLORER = "https://stellar.expert/explorer/testnet";

export const LiveVaultBar: React.FC<{
  deployment: DeploymentManifest | null;
}> = ({ deployment }) => {
  const {
    session,
    busyStep,
    lastError,
    txHistory,
    provisionLiveVault,
    refreshBalance,
  } = useSandbox();

  return (
    <div className="panel" style={{ marginBottom: 24 }}>
      <div className="panel-header" style={{ marginBottom: session || busyStep || lastError ? 12 : 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <Sparkles size={17} color="#ffffff" />
          <span className="card-title" style={{ marginBottom: 0 }}>
            {session ? "Your Personal Live Testnet Vault" : "Live Stellar Testnet Sandbox"}
          </span>
          {session && (
            <>
              <span className="badge green">{session.balanceXlm} XLM On-Chain</span>
              <span className={`badge ${session.agentGranted ? "green" : "red"}`}>
                Agent {session.agentGranted ? "ACTIVE" : "REVOKED"}
              </span>
              {session.passkey && (
                <span className="badge">
                  Passkey ({session.passkey.mode})
                </span>
              )}
            </>
          )}
        </div>

        {!session ? (
          <button
            className="btn-primary-pill"
            disabled={Boolean(busyStep)}
            onClick={() => provisionLiveVault(deployment).catch(() => {})}
          >
            {busyStep ? "Deploying Live Vault..." : "Deploy My Live Testnet Vault"}
            <span className="btn-plus-disc" aria-hidden="true">
              <Plus size={15} strokeWidth={2.5} />
            </span>
          </button>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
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
              disabled={Boolean(busyStep)}
              onClick={() => refreshBalance()}
              title="Refresh live balance from Soroban RPC"
            >
              <RefreshCw size={12} style={{ verticalAlign: "middle", marginRight: 5 }} />
              Refresh RPC
            </button>
          </div>
        )}
      </div>

      {!session && !busyStep && (
        <p className="body-text" style={{ marginTop: 8 }}>
          Deploy a real 50 XLM post-quantum <code>QuasarAccount</code> on Stellar
          Testnet right from your browser in ~15 seconds (auto-funded via
          Friendbot, zero wallet extension required) to execute live ML-DSA-65,
          WebAuthn Passkey, <code>W...</code> invoice, and HTTP 402 MPP transactions.
        </p>
      )}

      {busyStep && (
        <div className="kv" style={{ borderColor: "rgba(255,255,255,0.28)" }}>
          <span className="kv-label">Live Soroban RPC</span>
          <span className="mono">{busyStep}</span>
        </div>
      )}

      {lastError && (
        <div className="kv" style={{ marginTop: 10, borderColor: "rgba(248,113,113,0.45)" }}>
          <span className="badge red">RPC Notice</span>
          <span className="mono" style={{ color: "#fca5a5" }}>{lastError}</span>
        </div>
      )}

      {txHistory.length > 0 && (
        <div className="kv-list" style={{ marginTop: 12 }}>
          {txHistory.slice(0, 3).map((t) => (
            <div className="kv" key={t.hash}>
              <span className="kv-label">
                {t.label} · {t.timestamp}
              </span>
              <a
                className="explorer-link"
                href={`${EXPLORER}/tx/${t.hash}`}
                target="_blank"
                rel="noreferrer"
              >
                {t.hash.slice(0, 10)}...{t.hash.slice(-6)} <ExternalLink size={12} />
              </a>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
