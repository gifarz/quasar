import React, { useState } from "react";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import {
  ChevronDown,
  ExternalLink,
  Fingerprint,
  KeyRound,
  Link2,
  Loader2,
  Plus,
  Shield,
  ShieldAlert,
  Sliders,
  Snowflake,
  Unlock,
} from "lucide-react";
import { RoutePath } from "../components/Navbar";
import { InstantAttackProbe } from "../components/InstantAttackProbe";
import { LiveVaultBar } from "../components/LiveVaultBar";
import { TreasuryPresetId, useSandbox } from "../context/SandboxContext";
import { DeploymentManifest } from "./ProofsPage";

const GUARDIAN_CONTEXT = new TextEncoder().encode("quasar:guardian:v1");
const EXPLORER = "https://stellar.expert/explorer/testnet";

interface GuardianPageProps {
  onNavigate: (route: RoutePath) => void;
  deployment: DeploymentManifest | null;
}

function toHex(bytes: Uint8Array, limit = 24): string {
  const hex = Array.from(bytes.subarray(0, limit))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return bytes.length > limit ? `${hex}... (${bytes.length} bytes)` : hex;
}

export const GuardianPage: React.FC<GuardianPageProps> = ({ deployment }) => {
  const {
    session,
    vaultOnChainState,
    usdcVaultOnChainState,
    selectedAsset,
    busyStep,
    busyAction,
    registerPasskeyOnChain,
    payWithPasskeyOnChain,
    registerDelegateOnChain,
    payWithDelegateOnChain,
    rotateLimitWithGuardianOnChain,
    applyTreasuryPresetOnChain,
    freezeVaultOnChain,
    unfreezeVaultOnChain,
  } = useSandbox();

  const [activePreset, setActivePreset] =
    useState<TreasuryPresetId>("startup-ai");
  const [liveTxHash, setLiveTxHash] = useState<string | null>(null);
  const [liveTxLabel, setLiveTxLabel] = useState<string>("");

  const [pqKeys, setPqKeys] = useState<{
    publicKey: Uint8Array;
    secretKey: Uint8Array;
    keygenMs: number;
  } | null>(null);
  const [payloadHex, setPayloadHex] = useState(
    "4242424242424242424242424242424242424242424242424242424242424242"
  );
  const [pqSig, setPqSig] = useState<{
    signature: Uint8Array;
    signMs: number;
    valid: boolean;
  } | null>(null);

  const activeState =
    selectedAsset === "USDC" && usdcVaultOnChainState
      ? usdcVaultOnChainState
      : vaultOnChainState;
  const isFrozen = Boolean(
    vaultOnChainState?.isFrozen || usdcVaultOnChainState?.isFrozen
  );
  const payAmtLabel = selectedAsset === "USDC" ? "0.50 USDC" : "0.25 XLM";

  // Unified KPI calculations
  const usdcNum = session ? Number(session.balanceUsdc) : 50.0;
  const xlmNum = session ? Number(session.balanceXlm) : 46.5;
  const fmtMoney = (n: number) =>
    n.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  const estUsdTotal = fmtMoney(usdcNum + xlmNum * 0.115);

  const usdSpent = activeState
    ? Number(activeState.operatorUsdWindow.spent) / 1e7
    : 0.0577;
  const usdCap =
    activeState?.operatorUsdCap !== undefined &&
    activeState?.operatorUsdCap !== null
      ? Number(activeState.operatorUsdCap) / 1e7
      : 50.0;
  const usdPct = usdCap > 0 ? Math.min(100, (usdSpent / usdCap) * 100) : 0;
  const usdBarTone = usdPct >= 100 ? "red" : usdPct >= 75 ? "amber" : "";

  const opSpent = activeState
    ? Number(activeState.operatorWindow.spent) / 1e7
    : 0;
  const opCap = activeState?.operatorLimit
    ? Number(activeState.operatorLimit.maxPerWindow) / 1e7
    : 15;
  const opPct = opCap > 0 ? Math.min(100, (opSpent / opCap) * 100) : 0;

  const agSpent = activeState?.agentSession
    ? Number(activeState.agentSession.window.spent) / 1e7
    : 0;
  const agCap = activeState?.agentSession
    ? Number(activeState.agentSession.limit.maxPerWindow) / 1e7
    : 20;
  const agPct = agCap > 0 ? Math.min(100, (agSpent / agCap) * 100) : 0;

  const activeSignersCount =
    1 + (session?.passkey ? 1 : 0) + (session?.delegate ? 1 : 0);

  function parsePayload(): Uint8Array {
    const clean = payloadHex
      .replace(/[^0-9a-fA-F]/g, "")
      .padEnd(64, "0")
      .slice(0, 64);
    const bytes = new Uint8Array(32);
    for (let i = 0; i < 32; i++) {
      bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    }
    return bytes;
  }

  function handleKeygen() {
    const t0 = performance.now();
    const kp = ml_dsa65.keygen();
    const keygenMs = +(performance.now() - t0).toFixed(2);
    setPqKeys({ publicKey: kp.publicKey, secretKey: kp.secretKey, keygenMs });
    setPqSig(null);
  }

  function handleSign() {
    if (!pqKeys) return;
    const bytes = parsePayload();
    const t0 = performance.now();
    const signature = ml_dsa65.sign(bytes, pqKeys.secretKey, {
      context: GUARDIAN_CONTEXT,
    });
    const signMs = +(performance.now() - t0).toFixed(2);
    const valid = ml_dsa65.verify(signature, bytes, pqKeys.publicKey, {
      context: GUARDIAN_CONTEXT,
    });
    setPqSig({ signature, signMs, valid });
  }

  function handleTamper() {
    if (!pqKeys || !pqSig) return;
    const bytes = parsePayload();
    const corrupted = new Uint8Array(pqSig.signature);
    corrupted[0] ^= 0x01;
    const valid = ml_dsa65.verify(corrupted, bytes, pqKeys.publicKey, {
      context: GUARDIAN_CONTEXT,
    });
    setPqSig({ ...pqSig, signature: corrupted, valid });
  }

  const PRESETS: { id: TreasuryPresetId; label: string; spec: string }[] = [
    { id: "startup-ai", label: "Startup AI Team", spec: "$50 Op · $5 Agent" },
    { id: "b2b-clearing", label: "SaaS Clearinghouse", spec: "$100 Op · $20 Agent" },
    { id: "dao-cold-hot", label: "DAO Cold-Hot", spec: "$10 Op · $2 Agent" },
  ];

  return (
    <main id="main-content" className="console-content">
      <div className="page-header">
        <div className="eyebrow">
          <span className="eyebrow-ring" />
          CAP-0087 ML-DSA-65 · Reflector SEP-40 · RP-Bound Passkeys &amp; P27
        </div>
        <h1 className="page-heading">Treasury &amp; Policy</h1>
        <p className="body-text" style={{ maxWidth: 680 }}>
          Institutional multi-asset treasury (Circle USDC + XLM) governed by a
          post-quantum ML-DSA-65 root key with real-time Reflector USD limits
          and 1-tap emergency freeze.
        </p>
      </div>

      <LiveVaultBar deployment={deployment} />

      {/* ZONE 1: WALLETWISE 4-KPI BENTO STRIP */}
      <section className="kpi-bento" aria-label="Treasury KPIs">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Treasury Balance</span>
            <span className="badge telemetry" style={{ padding: "2px 7px", fontSize: "0.66rem" }}>
              {session ? "LIVE" : "REF v3"}
            </span>
          </div>
          <div className="kpi-value">${estUsdTotal}</div>
          <div className="kpi-sub">
            {fmtMoney(usdcNum)} USDC · {fmtMoney(xlmNum)} XLM
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>24h SEP-40 USD Cap</span>
            <span className="mono" style={{ color: "#38bdf8", fontSize: "0.7rem" }}>
              Reflector
            </span>
          </div>
          <div className="kpi-value">
            ${usdSpent.toFixed(2)}{" "}
            <span style={{ fontSize: "0.85rem", color: "var(--subtle)", fontWeight: 500 }}>
              / ${usdCap.toFixed(0)}
            </span>
          </div>
          <div className="progress-track" style={{ margin: "2px 0" }}>
            <div
              className={`progress-fill ${usdBarTone}`}
              style={{ width: `${Math.max(usdSpent > 0 ? 4 : 0, usdPct)}%` }}
            />
          </div>
          <div className="kpi-sub">
            {activeState?.oracle
              ? `Fail-closed ${selectedAsset} oracle bound`
              : "Apply preset below to bind oracle"}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Guardian Root</span>
            <span className="badge" style={{ padding: "2px 7px", fontSize: "0.66rem" }}>
              FIPS 204
            </span>
          </div>
          <div className="kpi-value" style={{ fontSize: "1.25rem" }}>
            ML-DSA-65
          </div>
          <div className="kpi-sub">
            {activeState
              ? `1,952B · ${activeState.guardianSha256Hex.slice(0, 12)}…`
              : "1,952B key · Guardian-only unfreeze"}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Firewall Posture</span>
            <span
              className={`badge ${isFrozen ? "red" : "green"}`}
              style={{ padding: "2px 7px", fontSize: "0.66rem" }}
            >
              {isFrozen ? "FROZEN" : "ARMED"}
            </span>
          </div>
          <div className="kpi-value" style={{ fontSize: "1.25rem" }}>
            {isFrozen ? "Halted" : "Unfrozen"}
          </div>
          <div className="kpi-sub">
            {activeSignersCount} operator signer{activeSignersCount > 1 ? "s" : ""} ·{" "}
            {session ? (session.agentGranted ? "2 agents active" : "agent revoked") : "v3 ready"}
          </div>
        </div>
      </section>

      {/* ZONE 2: POLICY PRESETS & 3-TIER AUTHORITY ROW */}
      <section className="panel" style={{ marginBottom: 18 }}>
        <div className="panel-header">
          <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
            <Sliders size={17} color="#38bdf8" />
            <h2 className="card-title" style={{ marginBottom: 0 }}>
              Policy Presets &amp; 3-Tier Authority ({selectedAsset} SAC)
            </h2>
          </div>

          <div className="segmented-bar" role="group" aria-label="Treasury policy presets">
            {PRESETS.map((p) => {
              const isBusy = busyAction === `preset-${p.id}`;
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`segmented-btn ${activePreset === p.id ? "active" : ""}`}
                  disabled={!session || Boolean(busyStep)}
                  onClick={() => {
                    setActivePreset(p.id);
                    applyTreasuryPresetOnChain(p.id)
                      .then((h) => {
                        setLiveTxLabel(`Applied Policy Preset: ${p.label} (${p.spec})`);
                        setLiveTxHash(h);
                      })
                      .catch(() => {});
                  }}
                  title={
                    session
                      ? `Bind Reflector SEP-40 XLM+USDC oracles & apply ${p.spec}`
                      : "Deploy a live vault above to apply presets on-chain"
                  }
                >
                  {isBusy && <Loader2 size={13} className="spin" />}
                  <span>{isBusy ? "Applying…" : p.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid-3">
          <div className="card" style={{ padding: 16 }}>
            <span className="step-num">TIER 1 · POST-QUANTUM</span>
            <h3 className="card-title">ML-DSA-65 Guardian</h3>
            <p className="body-text" style={{ fontSize: "0.84rem" }}>
              Root authority for policy limits, SEP-40 oracle binding, contract
              upgrades, and <code>unfreeze()</code>.
            </p>
            <p className="mono" style={{ color: "var(--subtle)", marginTop: 10 }}>
              {activeState
                ? `SHA-256: ${activeState.guardianSha256Hex.slice(0, 14)}…`
                : "CAP-0087 · 3,309B signature"}
            </p>
          </div>

          <div className="card" style={{ padding: 16 }}>
            <span className="step-num">TIER 2 · DAILY OPS</span>
            <h3 className="card-title">RP Passkey + P27 Delegate</h3>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${opPct}%` }} />
            </div>
            <p className="mono" style={{ color: "var(--muted)" }}>
              {opSpent.toFixed(2)} / {opCap.toFixed(2)} {selectedAsset} window
            </p>
            <p className="mono" style={{ color: "var(--subtle)", marginTop: 4 }}>
              Can transfer within caps, <code>revoke_agent</code> &amp;{" "}
              <code>freeze()</code>
            </p>
          </div>

          <div className="card" style={{ padding: 16 }}>
            <span className="step-num">TIER 3 · AI AGENTS</span>
            <h3 className="card-title">Scoped Spend Firewall</h3>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${agPct}%` }} />
            </div>
            <p className="mono" style={{ color: "var(--muted)" }}>
              {activeState?.agentSession
                ? `${agSpent.toFixed(2)} / ${agCap.toFixed(2)} ${selectedAsset} · ${activeState.agentSession.recipients.length} allowlisted`
                : session && !session.agentGranted
                ? "REVOKED BY KILL SWITCH"
                : `0.00 / 20.00 ${selectedAsset} · Allowlist + USD cap`}
            </p>
            <p className="mono" style={{ color: "var(--subtle)", marginTop: 4 }}>
              Single token · W… de-mux · Anti-smuggling
            </p>
          </div>
        </div>
      </section>

      {/* ZONE 3: INTERACTIVE SIGNING & EMERGENCY CONTROLS (id="tour-passkey") */}
      <section
        id="tour-passkey"
        className="grid-2 tour-target"
        style={{ marginBottom: 18 }}
      >
        {/* Left: RP-Bound Passkey & Protocol 27 Delegate Signer Tester */}
        <div className="panel">
          <div className="panel-header">
            <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
              <Fingerprint size={17} color="#38bdf8" />
              <h2 className="card-title" style={{ marginBottom: 0 }}>
                Passkey &amp; Protocol 27 Signer Lab
              </h2>
            </div>
            <span className="badge telemetry">secp256r1 + CAP-71-01</span>
          </div>

          <p className="body-text" style={{ marginBottom: 12 }}>
            Register a device or P-256 Passkey (bound on-chain to{" "}
            <code>rpIdHash</code> + exact <code>origin</code> + <code>UV</code>)
            or attach a Protocol 27 delegated <code>G…</code> wallet, then
            execute a live gasless <strong>{payAmtLabel}</strong> transfer.
          </p>

          <div className="cta-row" style={{ marginTop: 10 }}>
            <button
              className="btn-primary-pill"
              disabled={!session || Boolean(busyStep)}
              onClick={() =>
                registerPasskeyOnChain(true)
                  .then((h) => {
                    setLiveTxLabel("Registered Hardware WebAuthn Passkey");
                    setLiveTxHash(h);
                  })
                  .catch(() => {})
              }
            >
              {busyAction === "passkey-hw"
                ? "Registering Passkey…"
                : "Register Device Passkey"}
              <span className="btn-plus-disc" aria-hidden="true">
                {busyAction === "passkey-hw" ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <Plus size={14} strokeWidth={2.5} />
                )}
              </span>
            </button>

            <button
              className="btn-glass-pill"
              disabled={!session || Boolean(busyStep)}
              onClick={() =>
                registerPasskeyOnChain(false)
                  .then((h) => {
                    setLiveTxLabel("Registered Web Crypto P-256 Passkey");
                    setLiveTxHash(h);
                  })
                  .catch(() => {})
              }
            >
              {busyAction === "passkey-sw" && (
                <Loader2 size={14} className="spin" />
              )}
              {busyAction === "passkey-sw"
                ? "Registering P-256…"
                : "Register P-256 Passkey"}
            </button>

            <button
              className="btn-glass-pill"
              disabled={!session?.passkey || Boolean(busyStep)}
              onClick={() =>
                payWithPasskeyOnChain(selectedAsset)
                  .then((h) => {
                    setLiveTxLabel(`Paid ${payAmtLabel} via WebAuthn Passkey`);
                    setLiveTxHash(h);
                  })
                  .catch(() => {})
              }
            >
              {busyAction === "passkey-pay" && (
                <Loader2 size={14} className="spin" />
              )}
              {busyAction === "passkey-pay"
                ? `Signing ${payAmtLabel}…`
                : `Pay ${payAmtLabel} With Passkey`}
            </button>
          </div>

          <div
            style={{
              marginTop: 14,
              paddingTop: 14,
              borderTop: "1px solid var(--border)",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                marginBottom: 8,
              }}
            >
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 7,
                  fontSize: "0.84rem",
                  fontWeight: 600,
                }}
              >
                <Link2 size={15} color="#38bdf8" /> Protocol 27 Wallet Delegation
              </span>
              {session?.delegate && (
                <span className="mono" style={{ color: "#86efac", fontSize: "0.75rem" }}>
                  {session.delegate.address.slice(0, 6)}…
                  {session.delegate.address.slice(-5)} ({session.delegate.mode})
                </span>
              )}
            </div>

            <div className="cta-row" style={{ marginTop: 8 }}>
              <button
                className="btn-glass-pill"
                disabled={!session || Boolean(busyStep)}
                onClick={() =>
                  registerDelegateOnChain(false)
                    .then((h) => {
                      setLiveTxLabel("Registered Instant G... Protocol 27 Delegate");
                      setLiveTxHash(h);
                    })
                    .catch(() => {})
                }
              >
                {busyAction === "delegate-instant" && (
                  <Loader2 size={14} className="spin" />
                )}
                Register Instant G… Delegate
              </button>

              <button
                className="btn-glass-pill"
                disabled={!session || Boolean(busyStep)}
                onClick={() =>
                  registerDelegateOnChain(true)
                    .then((h) => {
                      setLiveTxLabel("Connected Varial / Freighter as P27 Delegate");
                      setLiveTxHash(h);
                    })
                    .catch(() => {})
                }
              >
                {busyAction === "delegate-ext" && (
                  <Loader2 size={14} className="spin" />
                )}
                Connect Varial / Freighter
              </button>

              <button
                className="btn-glass-pill"
                disabled={!session?.delegate || Boolean(busyStep)}
                onClick={() =>
                  payWithDelegateOnChain(selectedAsset)
                    .then((h) => {
                      setLiveTxLabel(
                        `Paid ${payAmtLabel} via Protocol 27 AddressWithDelegates`
                      );
                      setLiveTxHash(h);
                    })
                    .catch(() => {})
                }
              >
                {busyAction === "delegate-pay" && (
                  <Loader2 size={14} className="spin" />
                )}
                Pay {payAmtLabel} With P27 Delegate
              </button>
            </div>
          </div>

          {!session && (
            <div className="inline-hint">
              <span>Deploy a live vault in the top bar to sign live Passkey &amp; P27 txs.</span>
              <button
                type="button"
                className="preset-chip"
                onClick={() =>
                  document
                    .getElementById("tour-deploy")
                    ?.scrollIntoView({ behavior: "smooth", block: "center" })
                }
              >
                Jump to Deploy
              </button>
            </div>
          )}
        </div>

        {/* Right: Emergency Freeze / Unfreeze & ML-DSA-65 Policy Governance */}
        <div className="panel">
          <div className="panel-header">
            <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
              <Snowflake size={17} color={isFrozen ? "#f87171" : "#38bdf8"} />
              <h2 className="card-title" style={{ marginBottom: 0 }}>
                Emergency Circuit Breaker &amp; Governance
              </h2>
            </div>
            <span className={`badge ${isFrozen ? "red" : "green"}`}>
              {isFrozen ? "FROZEN" : "ARMED (UNFROZEN)"}
            </span>
          </div>

          <p className="body-text">
            Any Operator can trigger <code>freeze()</code> in 1 click to halt
            all Operator, Passkey, P27 Delegate, and AI Agent transfers
            on-chain. Only the post-quantum <strong>ML-DSA-65 Guardian</strong>{" "}
            can execute <code>unfreeze()</code> or raise rolling spend caps.
          </p>

          <div className="cta-row" style={{ marginTop: 18 }}>
            <button
              className="btn-danger-pill"
              disabled={!session || isFrozen || Boolean(busyStep)}
              onClick={() =>
                freezeVaultOnChain()
                  .then((h) => {
                    setLiveTxLabel("Triggered Emergency Vault Freeze (Operator)");
                    setLiveTxHash(h);
                  })
                  .catch(() => {})
              }
            >
              {busyAction === "vault-freeze" ? (
                <Loader2 size={14} className="spin" />
              ) : (
                <Snowflake size={14} />
              )}
              {busyAction === "vault-freeze"
                ? "Freezing Vault…"
                : "Emergency Freeze Vault"}
            </button>

            <button
              className="btn-primary-pill"
              disabled={!session || !isFrozen || Boolean(busyStep)}
              onClick={() =>
                unfreezeVaultOnChain()
                  .then((h) => {
                    setLiveTxLabel("Restored Vault via ML-DSA-65 Guardian Unfreeze");
                    setLiveTxHash(h);
                  })
                  .catch(() => {})
              }
            >
              {busyAction === "vault-unfreeze"
                ? "Unfreezing (ML-DSA-65)…"
                : "Unfreeze Vault (ML-DSA-65)"}
              <span className="btn-plus-disc" aria-hidden="true">
                {busyAction === "vault-unfreeze" ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <Unlock size={13} strokeWidth={2.5} />
                )}
              </span>
            </button>

            <button
              className="btn-glass-pill"
              disabled={!session || Boolean(busyStep)}
              onClick={() =>
                rotateLimitWithGuardianOnChain()
                  .then((h) => {
                    setLiveTxLabel("Raised Operator Cap to 20 XLM (ML-DSA-65)");
                    setLiveTxHash(h);
                  })
                  .catch(() => {})
              }
            >
              {busyAction === "raise-cap" && (
                <Loader2 size={14} className="spin" />
              )}
              {busyAction === "raise-cap"
                ? "Signing ML-DSA-65…"
                : "Raise Cap (ML-DSA-65)"}
            </button>
          </div>

          {liveTxHash && (
            <div className="kv" style={{ marginTop: 16 }}>
              <span className="kv-label">{liveTxLabel}</span>
              <a
                className="explorer-link"
                href={`${EXPLORER}/tx/${liveTxHash}`}
                target="_blank"
                rel="noreferrer"
              >
                {liveTxHash.slice(0, 12)}…{liveTxHash.slice(-8)}{" "}
                <ExternalLink size={12} />
              </a>
            </div>
          )}
        </div>
      </section>

      {/* ZONE 4: COLLAPSIBLE PROTOCOL DRAWERS (CLOSED BY DEFAULT) */}
      <details className="proto-drawer">
        <summary>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}>
            <KeyRound size={16} color="#38bdf8" />
            <span>FIPS 204 ML-DSA-65 Byte Inspector (1,952B PK · 3,309B Sig)</span>
          </span>
          <ChevronDown size={16} className="drawer-caret" />
        </summary>
        <div className="proto-drawer-body">
          <p className="body-text" style={{ marginBottom: 14 }}>
            Inspect raw lattice key generation, domain-separated signing (
            <code>quasar:guardian:v1</code>), and 1-bit tamper rejection locally
            in milliseconds.
          </p>

          <div className="field">
            <label htmlFor="payload-input">
              32-byte Soroban authorization hash (hex)
            </label>
            <input
              id="payload-input"
              value={payloadHex}
              onChange={(e) => setPayloadHex(e.target.value)}
            />
          </div>

          <div className="cta-row" style={{ marginTop: 8 }}>
            <button className="btn-primary-pill" onClick={handleKeygen}>
              Generate ML-DSA-65 Keypair
              <span className="btn-plus-disc" aria-hidden="true">
                <Plus size={14} strokeWidth={2.5} />
              </span>
            </button>
            <button
              className="btn-glass-pill"
              onClick={handleSign}
              disabled={!pqKeys}
            >
              Sign Payload
            </button>
            <button
              className="btn-danger-pill"
              onClick={handleTamper}
              disabled={!pqSig}
            >
              <ShieldAlert size={14} /> Flip 1 Bit (Tamper Test)
            </button>
          </div>

          {pqKeys && (
            <div className="kv-list">
              <div className="kv">
                <span className="kv-label">
                  Public Key ({pqKeys.keygenMs} ms)
                </span>
                <span className="mono">{toHex(pqKeys.publicKey, 20)}</span>
              </div>
              {pqSig && (
                <>
                  <div className="kv">
                    <span className="kv-label">
                      Signature ({pqSig.signMs} ms)
                    </span>
                    <span className="mono">{toHex(pqSig.signature, 20)}</span>
                  </div>
                  <div className="kv">
                    <span className="kv-label">Verification Result</span>
                    <span className={`badge ${pqSig.valid ? "green" : "red"}`}>
                      {pqSig.valid
                        ? "VALID FIPS 204 ML-DSA-65"
                        : "INVALID SIGNATURE REJECTED"}
                    </span>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </details>

      <details className="proto-drawer">
        <summary>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}>
            <Shield size={16} color="#38bdf8" />
            <span>Zero-Wait Live Soroban RPC Firewall Probe &amp; Raw Vault State</span>
          </span>
          <ChevronDown size={16} className="drawer-caret" />
        </summary>
        <div className="proto-drawer-body">
          <InstantAttackProbe
            featuredVaultId={deployment?.contracts.quasarAccount}
            compact
          />
          {activeState && (
            <div className="codebox">
              {JSON.stringify(
                activeState,
                (_, v) => (typeof v === "bigint" ? v.toString() : v),
                2
              )}
            </div>
          )}
        </div>
      </details>
    </main>
  );
};
