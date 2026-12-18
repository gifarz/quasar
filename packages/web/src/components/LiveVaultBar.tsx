import React from "react";
import {
  ExternalLink,
  Fuel,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { useSandbox } from "../context/SandboxContext";
import { DeploymentManifest } from "../pages/ProofsPage";

const EXPLORER = "https://stellar.expert/explorer/testnet";

export const LiveVaultBar: React.FC<{
  deployment: DeploymentManifest | null;
}> = ({ deployment }) => {
  const {
    session,
    gaslessEnabled,
    setGaslessEnabled,
    busyStep,
    lastError,
    txHistory,
    provisionLiveVault,
    resetLiveVault,
    refreshBalance,
  } = useSandbox();

  return (
    <div className="panel" style={{ marginBottom: 24 }}>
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
              {busyStep
                ? "Deploying Live Vault..."
                : "Deploy My Live Testnet Vault"}
              <span className="btn-plus-disc" aria-hidden="true">
                <Plus size={15} strokeWidth={2.5} />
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
                disabled={Boolean(busyStep)}
                onClick={() => refreshBalance()}
                title="Refresh live balance & spend windows from Soroban RPC"
              >
                <RefreshCw
                  size={12}
                  style={{ verticalAlign: "middle", marginRight: 5 }}
                />
                Sync RPC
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
          Deploy a real 50 XLM post-quantum <code>QuasarAccount</code> on Stellar
          Testnet right from your browser in ~15 seconds. Your vault persists
          across reloads and uses our gasless <code>/api/sponsor</code> Fee-Bump
          relayer so Passkey, Protocol 27 Delegate, <code>W...</code> invoice,
          and HTTP 402 MPP transactions run live with zero wallet setup.
        </p>
      )}

      {busyStep && (
        <div className="kv" style={{ borderColor: "rgba(255,255,255,0.28)" }}>
          <span className="kv-label">Live Soroban RPC</span>
          <span className="mono">{busyStep}</span>
        </div>
      )}

      {lastError && (
        <div
          className="kv"
          style={{ marginTop: 10, borderColor: "rgba(248,113,113,0.45)" }}
        >
          <span className="badge red">RPC Notice</span>
          <span className="mono" style={{ color: "#fca5a5" }}>
            {lastError}
          </span>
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
