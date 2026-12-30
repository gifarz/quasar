import React, { useState } from "react";
import {
  Bot,
  FileSpreadsheet,
  Fuel,
  Loader2,
  RefreshCw,
  Shield,
  ShieldCheck,
  Snowflake,
  Unlock,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useSandbox } from "../context/SandboxContext";
import type { DeploymentManifest } from "../pages/ProofsPage";
import { QuasarLogo } from "./QuasarLogo";
import { StellarLogo } from "./StellarLogo";
import type { RoutePath } from "./Navbar";

const REFERENCE_VAULT =
  "CDND5M3GKDYZCCCYS7NTGGPP5PTAIPXGL5BNJLYQY5CO4B7KV6BDCXRD";

interface AppSidebarProps {
  currentRoute: RoutePath;
  onNavigate: (route: RoutePath, anchorId?: string) => void;
  ledger: number | null;
  deployment: DeploymentManifest | null;
  onToggleJudgeTour: () => void;
}

const APP_LINKS: {
  route: RoutePath;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
}[] = [
  { route: "/guardian", label: "Treasury & Policy", shortLabel: "Treasury", icon: Shield },
  { route: "/agents", label: "Agents & HTTP 402", shortLabel: "Agents & 402", icon: Bot },
  { route: "/routing", label: "Invoices (W…)", shortLabel: "Invoices", icon: FileSpreadsheet },
  { route: "/proofs", label: "Security & Proofs", shortLabel: "Proofs", icon: ShieldCheck },
];

export const AppSidebar: React.FC<AppSidebarProps> = ({
  currentRoute,
  onNavigate,
  ledger,
  deployment,
  onToggleJudgeTour,
}) => {
  const {
    session,
    vaultOnChainState,
    usdcVaultOnChainState,
    gaslessEnabled,
    setGaslessEnabled,
    missions,
    busyStep,
    busyAction,
    provisionLiveVault,
    refreshBalance,
    freezeVaultOnChain,
    unfreezeVaultOnChain,
  } = useSandbox();
  const [syncing, setSyncing] = useState(false);

  const isFrozen = Boolean(
    vaultOnChainState?.isFrozen || usdcVaultOnChainState?.isFrozen
  );
  const completedCount = Object.values(missions).filter(Boolean).length;
  const activeVaultId =
    session?.accountContractId ||
    deployment?.contracts.quasarAccount ||
    REFERENCE_VAULT;
  const displayUsdc = Number(session ? session.balanceUsdc : "50.00").toLocaleString(
    "en-US",
    { minimumFractionDigits: 2, maximumFractionDigits: 2 }
  );
  const displayXlm = Number(session ? session.balanceXlm : "46.50").toLocaleString(
    "en-US",
    { minimumFractionDigits: 2, maximumFractionDigits: 2 }
  );

  async function handleQuickSync() {
    if (!session) {
      provisionLiveVault(deployment).catch(() => {});
      return;
    }
    setSyncing(true);
    try {
      await refreshBalance();
    } finally {
      setSyncing(false);
    }
  }

  return (
    <>
      {/* Desktop Sticky Left Sidebar (>= 1024px) */}
      <aside className="app-sidebar" aria-label="Quasar Treasury Console navigation">
        <div className="sidebar-brand">
          <button
            className="brand-btn"
            onClick={() => onNavigate("/")}
            title="Back to Quasar Overview"
          >
            <QuasarLogo size={26} />
            <span className="brand-wordmark" style={{ fontSize: "0.88rem" }}>
              Quasar
            </span>
          </button>
          <span className="sidebar-ledger">
            <StellarLogo size={12} />
            <span className="telemetry-dot" />
            {ledger ? `#${ledger.toLocaleString()}` : "P30"}
          </span>
        </div>

        {/* Active Vault Status Card */}
        <div className="sidebar-vault-card">
          <div className="sidebar-vault-head">
            <span>{session ? "Live Vault" : "Reference v3 Vault"}</span>
            <span
              className={`badge ${isFrozen ? "red" : "green"}`}
              style={{ padding: "2px 7px", fontSize: "0.66rem" }}
            >
              {isFrozen ? "FROZEN" : "ARMED"}
            </span>
          </div>
          <div className="sidebar-vault-id" title={activeVaultId}>
            {activeVaultId.slice(0, 10)}…{activeVaultId.slice(-8)}
          </div>
          <div className="sidebar-balances">
            <div className="sidebar-bal-chip">
              <span>USDC</span>
              <strong>{displayUsdc}</strong>
            </div>
            <div className="sidebar-bal-chip">
              <span>XLM</span>
              <strong>{displayXlm}</strong>
            </div>
          </div>
          <button
            type="button"
            className="sidebar-rail-btn"
            style={{ justifyContent: "center" }}
            disabled={Boolean(busyStep) || syncing}
            onClick={() => handleQuickSync()}
          >
            {busyAction === "deploy" || syncing ? (
              <Loader2 size={13} className="spin" />
            ) : session ? (
              <RefreshCw size={13} />
            ) : (
              <Zap size={13} />
            )}
            <span>
              {busyAction === "deploy"
                ? "Deploying…"
                : session
                ? syncing
                  ? "Syncing RPC…"
                  : "Sync RPC State"
                : "Deploy Live Vault"}
            </span>
          </button>
        </div>

        {/* Primary Product Navigation */}
        <nav className="sidebar-nav" aria-label="Main navigation">
          <span className="sidebar-section-label">Workspace</span>
          {APP_LINKS.map((item) => {
            const Icon = item.icon;
            const active = currentRoute === item.route;
            return (
              <button
                key={item.route}
                className={`sidebar-link ${active ? "active" : ""}`}
                onClick={() => onNavigate(item.route)}
                aria-current={active ? "page" : undefined}
              >
                <Icon size={16} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Bottom Quick Rail */}
        <div className="sidebar-rail">
          <button
            type="button"
            className="sidebar-rail-btn"
            onClick={() => setGaslessEnabled(!gaslessEnabled)}
            title="Toggle Gasless Fee-Bump Sponsorship via /api/sponsor"
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
              <Fuel size={14} color={gaslessEnabled ? "#4ade80" : undefined} />
              Gasless Fee-Bump
            </span>
            <span
              className="mono"
              style={{
                fontSize: "0.72rem",
                color: gaslessEnabled ? "#86efac" : "var(--subtle)",
              }}
            >
              {gaslessEnabled ? "ON" : "OFF"}
            </span>
          </button>

          {isFrozen ? (
            <button
              type="button"
              className="sidebar-rail-btn"
              style={{
                borderColor: "rgba(74,222,128,0.45)",
                color: "#86efac",
                background: "rgba(74,222,128,0.1)",
              }}
              disabled={!session || Boolean(busyStep)}
              onClick={() => unfreezeVaultOnChain().catch(() => {})}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                {busyAction === "vault-unfreeze" ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <Unlock size={14} />
                )}
                Unfreeze (ML-DSA-65)
              </span>
            </button>
          ) : (
            <button
              type="button"
              className="sidebar-rail-btn danger"
              disabled={!session || Boolean(busyStep)}
              onClick={() => freezeVaultOnChain().catch(() => {})}
              title={
                session
                  ? "Immediately halt all Operator & Agent operations on-chain"
                  : "Deploy a live vault first to test Emergency Freeze"
              }
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                {busyAction === "vault-freeze" ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <Snowflake size={14} />
                )}
                Emergency Freeze
              </span>
            </button>
          )}

          <button
            type="button"
            className="sidebar-rail-btn"
            onClick={onToggleJudgeTour}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
              <ShieldCheck size={14} color="#38bdf8" />
              Judge Tour
            </span>
            <span className="judge-count">{completedCount}/5</span>
          </button>
        </div>
      </aside>

      {/* Tablet / Mobile Compact Top Pill Bar (< 1024px) */}
      <div className="console-mobile-bar">
        <button className="brand-btn" onClick={() => onNavigate("/")}>
          <QuasarLogo size={24} />
          <span className="brand-wordmark" style={{ fontSize: "0.84rem" }}>
            Quasar
          </span>
        </button>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <span className="sidebar-ledger">
            <span className="telemetry-dot" />
            {ledger ? `#${ledger.toLocaleString()}` : "P30"}
          </span>
          <button
            type="button"
            className="preset-chip"
            onClick={onToggleJudgeTour}
          >
            Tour {completedCount}/5
          </button>
        </div>
      </div>

      <nav className="console-mobile-tabs" aria-label="Console routes">
        {APP_LINKS.map((item) => (
          <button
            key={item.route}
            className={`preset-chip ${currentRoute === item.route ? "active" : ""}`}
            onClick={() => onNavigate(item.route)}
            aria-current={currentRoute === item.route ? "page" : undefined}
          >
            {item.shortLabel}
          </button>
        ))}
      </nav>
    </>
  );
};
