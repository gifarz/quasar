import React, { useState } from "react";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import {
  ArrowLeft,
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

export const GuardianPage: React.FC<GuardianPageProps> = ({
  onNavigate,
  deployment,
}) => {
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

  const activeState =
    selectedAsset === "USDC" && usdcVaultOnChainState
      ? usdcVaultOnChainState
      : vaultOnChainState;
  const payAmtLabel = selectedAsset === "USDC" ? "0.50 USDC" : "0.25 XLM";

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

  return (
    <main id="main-content" className="page-wrap">
      <div className="container">
        <button className="back-btn" onClick={() => onNavigate("/")}>
          <ArrowLeft size={16} /> Back to Overview
        </button>

        <div className="page-header">
          <div className="eyebrow">
            <span className="eyebrow-ring" />
            CAP-0087 ML-DSA-65 · WebAuthn Passkeys · Protocol 27 Delegation
          </div>
          <h1 className="page-heading">Guardian Vault, Passkeys & P27</h1>
          <p className="lead">
            Anchor treasury governance in NIST FIPS 204 ML-DSA-65 lattice
            cryptography while empowering daily operations with hardware
            WebAuthn Passkeys and Protocol 27 delegated Stellar wallets.
          </p>
        </div>

        <LiveVaultBar deployment={deployment} />

        {!session && (
          <InstantAttackProbe
            featuredVaultId={deployment?.contracts.quasarAccount}
            compact
          />
        )}

        {/* VISUAL 3-TIER LIVE ON-CHAIN AUTHORITY & ROLLING WINDOW METER */}
        {session && activeState && (
          <div className="panel" style={{ marginBottom: 24 }}>
            <div className="panel-header">
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Shield size={18} color="#ffffff" />
                <h2 className="card-title" style={{ marginBottom: 0 }}>
                  Live On-Chain 3-Tier Authority ({selectedAsset} SAC)
                </h2>
              </div>
              <span className={`badge ${activeState.isFrozen ? "red" : "green"}`}>
                {activeState.isFrozen
                  ? "FROZEN · CIRCUIT BREAKER ACTIVE"
                  : "ACTIVE · SOROBAN PERSISTENT STORAGE"}
              </span>
            </div>

            <div className="grid-3" style={{ marginTop: 14 }}>
              <div className="card" style={{ padding: 18 }}>
                <span className="step-num">TIER 1 · GUARDIAN</span>
                <h3 className="card-title">ML-DSA-65 Lattice Root</h3>
                <p className="mono" style={{ color: "var(--muted)", marginTop: 6 }}>
                  Key Size: {activeState.guardianBytes} bytes
                  <br />
                  SHA-256: {activeState.guardianSha256Hex.slice(0, 16)}...
                  <br />
                  Oracle: {activeState.oracle ? `Reflector SEP-40 (${selectedAsset}) LIVE` : "Optional (apply preset)"}
                </p>
              </div>

              <div className="card" style={{ padding: 18 }}>
                <span className="step-num">TIER 2 · OPERATOR ({selectedAsset})</span>
                <h3 className="card-title">
                  Passkey / P27 Rolling Cap
                </h3>
                <div className="progress-track" style={{ margin: "10px 0 8px" }}>
                  <div
                    className="progress-fill"
                    style={{ width: `${opPct}%` }}
                  />
                </div>
                <p className="mono" style={{ color: "var(--muted)" }}>
                  {opSpent.toFixed(2)} / {opCap.toFixed(2)} {selectedAsset} used (
                  {activeState.operatorLimit
                    ? `${(
                        Number(activeState.operatorLimit.maxPerTx) / 1e7
                      ).toFixed(1)} ${selectedAsset}/tx`
                    : "unconfigured"}
                  )
                  {activeState.operatorUsdCap !== null && (
                    <>
                      <br />
                      USD Guard: $
                      {(Number(activeState.operatorUsdWindow.spent) / 1e7).toFixed(3)}{" "}
                      / ${(Number(activeState.operatorUsdCap) / 1e7).toFixed(2)}
                    </>
                  )}
                </p>
              </div>

              <div className="card" style={{ padding: 18 }}>
                <span className="step-num">TIER 3 · AI AGENT ({selectedAsset})</span>
                <h3 className="card-title">Scoped Firewall Window</h3>
                <div className="progress-track" style={{ margin: "10px 0 8px" }}>
                  <div
                    className="progress-fill"
                    style={{ width: `${agPct}%` }}
                  />
                </div>
                <p className="mono" style={{ color: "var(--muted)" }}>
                  {activeState.agentSession
                    ? `${agSpent.toFixed(2)} / ${agCap.toFixed(2)} ${selectedAsset} · ${activeState.agentSession.recipients.length} allowlisted`
                    : "REVOKED BY KILL SWITCH"}
                  {activeState.agentUsdCap !== undefined &&
                    activeState.agentUsdCap !== null && (
                      <>
                        <br />
                        USD Guard: $
                        {(
                          Number(activeState.agentUsdWindow?.spent ?? 0n) / 1e7
                        ).toFixed(3)}{" "}
                        / ${(Number(activeState.agentUsdCap) / 1e7).toFixed(2)}
                      </>
                    )}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ONE-CLICK TREASURY POLICY PRESETS (SEP-40 ORACLE) & EMERGENCY CIRCUIT BREAKER */}
        <div className="grid-2" style={{ marginTop: 0, marginBottom: 24 }}>
          <div className="panel">
            <div className="panel-header">
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Sliders size={18} color="#ffffff" />
                <h2 className="card-title" style={{ marginBottom: 0 }}>
                  One-Click Treasury Policy Presets
                </h2>
              </div>
              <span className="badge">Reflector SEP-40 USD Guard</span>
            </div>

            <p className="body-text">
              Apply an institutional policy profile signed by your ML-DSA-65
              Guardian. Each preset binds the live Reflector Testnet SEP-40
              price oracle and enforces real-time USD rolling caps inside{" "}
              <code>__check_auth</code> (fail-closed if stale).
            </p>

            <div className="cta-row" style={{ marginTop: 16 }}>
              {(
                [
                  {
                    id: "startup-ai" as TreasuryPresetId,
                    label: "Startup AI Eng ($50 Op / $5 Agent)",
                  },
                  {
                    id: "b2b-clearing" as TreasuryPresetId,
                    label: "B2B W… Clearing ($100 Op / $20 Agent)",
                  },
                  {
                    id: "dao-cold-hot" as TreasuryPresetId,
                    label: "DAO Cold-Hot ($10 Op / $2 Agent)",
                  },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  className="btn-glass-pill"
                  disabled={!session || Boolean(busyStep)}
                  onClick={() =>
                    applyTreasuryPresetOnChain(preset.id)
                      .then((h) => {
                        setLiveTxLabel(`Applied Policy Preset: ${preset.label}`);
                        setLiveTxHash(h);
                      })
                      .catch(() => {})
                  }
                >
                  {busyAction === `preset-${preset.id}` && (
                    <Loader2 size={14} className="spin" />
                  )}
                  {busyAction === `preset-${preset.id}`
                    ? "Applying On-Chain…"
                    : preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="panel">
            <div className="panel-header">
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Snowflake size={18} color="#ffffff" />
                <h2 className="card-title" style={{ marginBottom: 0 }}>
                  Emergency Vault Circuit Breaker
                </h2>
              </div>
              <span
                className={`badge ${
                  vaultOnChainState?.isFrozen ? "red" : "green"
                }`}
              >
                {vaultOnChainState?.isFrozen ? "FROZEN" : "ARMED (UNFROZEN)"}
              </span>
            </div>

            <p className="body-text">
              Any Operator can immediately call <code>freeze()</code> to halt
              all Operator, Passkey, P27 Delegate, and AI Agent transfers
              on-chain. Only the post-quantum <strong>ML-DSA-65 Guardian</strong>{" "}
              can call <code>unfreeze()</code> to resume operations.
            </p>

            <div className="cta-row" style={{ marginTop: 16 }}>
              <button
                className="btn-danger-pill"
                disabled={
                  !session ||
                  Boolean(vaultOnChainState?.isFrozen) ||
                  Boolean(busyStep)
                }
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
                  <Loader2 size={15} className="spin" />
                ) : (
                  <Snowflake size={15} />
                )}
                {busyAction === "vault-freeze"
                  ? "Freezing Vault…"
                  : "Emergency Freeze Vault"}
              </button>

              <button
                className="btn-primary-pill"
                disabled={
                  !session ||
                  !vaultOnChainState?.isFrozen ||
                  Boolean(busyStep)
                }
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
                    <Unlock size={14} strokeWidth={2.5} />
                  )}
                </span>
              </button>
            </div>
          </div>
        </div>

        <div id="tour-passkey" className="grid-2 tour-target" style={{ marginTop: 0, marginBottom: 24 }}>
          {/* WEBAUTHN PASSKEYS & ML-DSA-65 */}
          <div className="panel">
            <div className="panel-header">
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Fingerprint size={18} color="#ffffff" />
                <h2 className="card-title" style={{ marginBottom: 0 }}>
                  WebAuthn Passkeys & ML-DSA-65
                </h2>
              </div>
              <span className="badge">secp256r1 ES256</span>
            </div>

            <p className="body-text">
              Register your device TouchID / FaceID / Windows Hello Passkey (or
              a Web Crypto P-256 Passkey) bound on-chain to exact{" "}
              <code>rpIdHash</code> + <code>origin</code> + <code>UV</code> via
              an ML-DSA-65 Guardian transaction, then execute a live gasless
              Passkey transfer.
            </p>

            <div className="cta-row" style={{ marginTop: 18 }}>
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
                    <Plus size={15} strokeWidth={2.5} />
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

            {!session && (
              <div className="inline-hint">
                <span>Deploy a live Testnet vault above to enable Passkeys.</span>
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

          {/* PROTOCOL 27 DELEGATED AUTH (VARIAL / FREIGHTER OR INSTANT G... WALLET) */}
          <div className="panel">
            <div className="panel-header">
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Link2 size={18} color="#ffffff" />
                <h2 className="card-title" style={{ marginBottom: 0 }}>
                  Protocol 27 Wallet Delegation
                </h2>
              </div>
              <span className="badge">CAP-71-01 Zipper</span>
            </div>

            <p className="body-text">
              Attach an existing classic <code>G...</code> wallet (Varial /
              Freighter extension, or an instant browser <code>G...</code>{" "}
              account) as a bounded Operator delegate verified natively via{" "}
              <code>env.custom_account().delegate_auth()</code>.
            </p>

            {session?.delegate && (
              <div className="kv" style={{ marginTop: 14 }}>
                <span className="kv-label">
                  Active P27 Delegate ({session.delegate.mode})
                </span>
                <span className="mono">
                  {session.delegate.address.slice(0, 10)}...
                  {session.delegate.address.slice(-6)}
                </span>
              </div>
            )}

            <div className="cta-row" style={{ marginTop: 18 }}>
              <button
                className="btn-primary-pill"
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
                {busyAction === "delegate-instant"
                  ? "Registering Delegate…"
                  : "Register Instant G... Delegate"}
                <span className="btn-plus-disc" aria-hidden="true">
                  {busyAction === "delegate-instant" ? (
                    <Loader2 size={14} className="spin" />
                  ) : (
                    <Plus size={15} strokeWidth={2.5} />
                  )}
                </span>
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
                {busyAction === "delegate-ext"
                  ? "Connecting Wallet…"
                  : "Connect Varial / Freighter"}
              </button>

              <button
                className="btn-glass-pill"
                disabled={!session?.delegate || Boolean(busyStep)}
                onClick={() =>
                  payWithDelegateOnChain(selectedAsset)
                    .then((h) => {
                      setLiveTxLabel(`Paid ${payAmtLabel} via Protocol 27 AddressWithDelegates`);
                      setLiveTxHash(h);
                    })
                    .catch(() => {})
                }
              >
                {busyAction === "delegate-pay" && (
                  <Loader2 size={14} className="spin" />
                )}
                {busyAction === "delegate-pay"
                  ? "Signing P27 Transfer…"
                  : `Pay ${payAmtLabel} With P27 Delegate`}
              </button>
            </div>

            {!session && (
              <div className="inline-hint">
                <span>Deploy a live Testnet vault above to attach a P27 delegate.</span>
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
        </div>

        {liveTxHash && (
          <div className="panel" style={{ marginBottom: 24 }}>
            <div className="kv" style={{ marginTop: 0 }}>
              <span className="kv-label">{liveTxLabel}</span>
              <a
                className="explorer-link"
                href={`${EXPLORER}/tx/${liveTxHash}`}
                target="_blank"
                rel="noreferrer"
              >
                {liveTxHash.slice(0, 14)}...{liveTxHash.slice(-10)}{" "}
                <ExternalLink size={13} />
              </a>
            </div>
          </div>
        )}

        {/* INSTANT BYTE-LEVEL FIPS 204 INSPECTOR */}
        <div className="panel">
          <div className="panel-header">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <KeyRound size={18} color="#ffffff" />
              <h2 className="card-title" style={{ marginBottom: 0 }}>
                Instant FIPS 204 ML-DSA-65 Byte Inspector
              </h2>
            </div>
            <span className="badge">1,952B PK · 3,309B Sig</span>
          </div>
          <p className="body-text" style={{ marginBottom: 20 }}>
            Inspect raw lattice key generation, domain-separated signing (
            <code>quasar:guardian:v1</code>), and 1-bit tamper rejection locally
            in milliseconds.
          </p>

          <div className="field">
            <label htmlFor="payload-input">
              32 byte Soroban authorization hash (hex)
            </label>
            <input
              id="payload-input"
              value={payloadHex}
              onChange={(e) => setPayloadHex(e.target.value)}
            />
          </div>

          <div className="cta-row" style={{ marginTop: 12 }}>
            <button className="btn-primary-pill" onClick={handleKeygen}>
              Generate ML-DSA-65 Keypair
              <span className="btn-plus-disc" aria-hidden="true">
                <Plus size={15} strokeWidth={2.5} />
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
              <ShieldAlert size={15} /> Flip 1 Bit (Tamper Test)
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
      </div>
    </main>
  );
};
