import React, { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  ClipboardCheck,
  Copy,
  ShieldCheck,
} from "lucide-react";
import { useSandbox } from "../context/SandboxContext";
import type { DeploymentManifest } from "../pages/ProofsPage";
import { RoutePath } from "./Navbar";

const DEFAULT_V3_VAULT =
  "CDND5M3GKDYZCCCYS7NTGGPP5PTAIPXGL5BNJLYQY5CO4B7KV6BDCXRD";

export const JudgeChecklist: React.FC<{
  onNavigate: (route: RoutePath, anchorId?: string) => void;
  deployment?: DeploymentManifest | null;
  open?: boolean;
  onOpenChange?: (next: boolean) => void;
}> = ({ onNavigate, deployment, open: controlledOpen, onOpenChange }) => {
  const { missions, session, txHistory } = useSandbox();
  const [internalOpen, setInternalOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpen = (v: boolean) => {
    setInternalOpen(v);
    onOpenChange?.(v);
  };

  const items: {
    key: keyof typeof missions;
    title: string;
    sub: string;
    route: RoutePath;
    anchorId: string;
  }[] = [
    {
      key: "vaultDeployed",
      title: "1. Deploy Live USDC + XLM Vault",
      sub: "CAP-0087 ML-DSA-65 QuasarAccount on Testnet",
      route: "/guardian",
      anchorId: "tour-deploy",
    },
    {
      key: "passkeyOrDelegatePaid",
      title: "2. Sign via Passkey or P27 Delegate",
      sub: "RP-bound WebAuthn secp256r1 or Protocol 27 Delegate",
      route: "/guardian",
      anchorId: "tour-passkey",
    },
    {
      key: "muxedInvoiceReconciled",
      title: "3. Pay & Reconcile W... Invoice",
      sub: "CAP-0084 muxed payment + SAC to_muxed_id event",
      route: "/routing",
      anchorId: "tour-routing",
    },
    {
      key: "http402ChannelStreamed",
      title: "4. Stream On-Chain HTTP 402 MPP",
      sub: "mode=onchain Channel(id) escrow + Cloudflare KV",
      route: "/agents",
      anchorId: "tour-mpp",
    },
    {
      key: "firewallOrKillSwitchTested",
      title: "5. Verify Firewall Block / Kill Switch",
      sub: "Live Soroban RPC attack rejection or revoke_agent",
      route: "/agents",
      anchorId: "tour-firewall",
    },
  ];

  const completed = items.filter((i) => missions[i.key]).length;
  const referenceVault =
    deployment?.contracts.quasarAccount || DEFAULT_V3_VAULT;

  function handleCopyReceipt() {
    const lines = [
      `# Quasar v3 Live Testnet Verification Receipt (${completed}/5 Completed)`,
      `Generated: ${new Date().toISOString()}`,
      session
        ? `Personal Vault: https://stellar.expert/explorer/testnet/contract/${session.accountContractId}`
        : `Reference Vault (v3): https://stellar.expert/explorer/testnet/contract/${referenceVault}`,
      "",
      "## Verified Transactions",
      ...(txHistory.length > 0
        ? txHistory.map(
            (t) =>
              `- ${t.label}${t.sponsoredBy ? " [GASLESS FEE-BUMP]" : ""}: https://stellar.expert/explorer/testnet/tx/${t.hash}`
          )
        : ["- Run actions in the live sandbox to populate personal tx hashes."]),
    ];
    navigator.clipboard?.writeText(lines.join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <aside className="judge-dock" aria-label="Interactive verification checklist">
      {!open ? (
        <button className="judge-pill" onClick={() => setOpen(true)}>
          <ShieldCheck size={16} color="#38bdf8" />
          <span>Judge Tour</span>
          <span className="judge-count">
            {completed}/{items.length}
          </span>
          <ChevronUp size={15} />
        </button>
      ) : (
        <div className="judge-panel">
          <div className="judge-panel-head">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <ShieldCheck size={16} color="#38bdf8" />
              <strong>60s Live Verification ({completed}/5)</strong>
            </div>
            <button
              className="judge-close"
              onClick={() => setOpen(false)}
              aria-label="Collapse checklist"
            >
              <ChevronDown size={16} />
            </button>
          </div>

          <div className="judge-list">
            {items.map((item) => {
              const done = missions[item.key];
              return (
                <button
                  key={item.key}
                  className={`judge-item ${done ? "done" : ""}`}
                  onClick={() => {
                    setOpen(false);
                    onNavigate(item.route, item.anchorId);
                  }}
                >
                  <span className="judge-check">
                    {done ? (
                      <CheckCircle2 size={16} color="#86efac" />
                    ) : (
                      <Circle size={16} color="rgba(255,255,255,0.35)" />
                    )}
                  </span>
                  <span className="judge-item-body">
                    <span className="judge-item-title">{item.title}</span>
                    <span className="judge-item-sub">{item.sub}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <button className="judge-copy-btn" onClick={handleCopyReceipt}>
            {copied ? <ClipboardCheck size={14} /> : <Copy size={14} />}
            {copied ? "Copied Markdown Receipt" : "Copy Verification Receipt"}
          </button>
        </div>
      )}
    </aside>
  );
};
