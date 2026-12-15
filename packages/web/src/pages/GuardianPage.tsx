import React, { useState } from "react";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import {
  ArrowLeft,
  ExternalLink,
  Fingerprint,
  KeyRound,
  Plus,
  ShieldAlert,
} from "lucide-react";
import { RoutePath } from "../components/Navbar";
import { LiveVaultBar } from "../components/LiveVaultBar";
import { useSandbox } from "../context/SandboxContext";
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
    busyStep,
    registerPasskeyOnChain,
    payWithPasskeyOnChain,
    rotateLimitWithGuardianOnChain,
  } = useSandbox();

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

  return (
    <main id="main-content" className="page-wrap">
      <div className="container">
        <button className="back-btn" onClick={() => onNavigate("/")}>
          <ArrowLeft size={16} /> Back to Overview
        </button>

        <div className="page-header">
          <div className="eyebrow">
            <span className="eyebrow-ring" />
            CAP-0087 · ML-DSA-65 + WebAuthn Passkeys
          </div>
          <h1 className="page-heading">Guardian Vault & Passkeys</h1>
          <p className="lead">
            Protect master treasury policy with NIST FIPS 204 ML-DSA-65
            post-quantum signatures, and pair daily operations with hardware
            WebAuthn Passkeys (TouchID, FaceID, Windows Hello) or Protocol 27
            delegated signers.
          </p>
        </div>

        <LiveVaultBar deployment={deployment} />

        {/* LIVE ON-CHAIN GUARDIAN & WEBAUTHN PASSKEY CONSOLE */}
        <div className="panel" style={{ marginBottom: 24 }}>
          <div className="panel-header">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Fingerprint size={18} color="#ffffff" />
              <h2 className="card-title" style={{ marginBottom: 0 }}>
                Live On-Chain Passkey & ML-DSA-65 Execution
              </h2>
            </div>
            <span className="badge">Stellar Testnet RPC</span>
          </div>

          <p className="body-text">
            {session
              ? "Your personal Testnet vault is active. Register your device WebAuthn Passkey (or a Web Crypto P-256 Passkey) via an ML-DSA-65 Guardian transaction, then execute a real Passkey-authenticated transfer on Stellar Testnet."
              : "Click 'Deploy My Live Testnet Vault' above to unlock real on-chain ML-DSA-65 and WebAuthn Passkey transactions."}
          </p>

          <div className="cta-row" style={{ marginTop: 18 }}>
            <button
              className="btn-primary-pill"
              disabled={!session || Boolean(busyStep)}
              onClick={() =>
                registerPasskeyOnChain(true)
                  .then((h) => {
                    setLiveTxLabel("Registered Device WebAuthn Passkey On-Chain");
                    setLiveTxHash(h);
                  })
                  .catch(() => {})
              }
            >
              Register Device Passkey
              <span className="btn-plus-disc" aria-hidden="true">
                <Plus size={15} strokeWidth={2.5} />
              </span>
            </button>

            <button
              className="btn-glass-pill"
              disabled={!session || Boolean(busyStep)}
              onClick={() =>
                registerPasskeyOnChain(false)
                  .then((h) => {
                    setLiveTxLabel("Registered Web Crypto P-256 Passkey On-Chain");
                    setLiveTxHash(h);
                  })
                  .catch(() => {})
              }
            >
              Register P-256 Software Passkey
            </button>

            <button
              className="btn-glass-pill"
              disabled={!session?.passkey || Boolean(busyStep)}
              onClick={() =>
                payWithPasskeyOnChain()
                  .then((h) => {
                    setLiveTxLabel("Executed 0.25 XLM Transfer via WebAuthn Passkey");
                    setLiveTxHash(h);
                  })
                  .catch(() => {})
              }
            >
              Pay 0.25 XLM With Passkey
            </button>

            <button
              className="btn-glass-pill"
              disabled={!session || Boolean(busyStep)}
              onClick={() =>
                rotateLimitWithGuardianOnChain()
                  .then((h) => {
                    setLiveTxLabel("Updated Operator Policy via ML-DSA-65 Guardian");
                    setLiveTxHash(h);
                  })
                  .catch(() => {})
              }
            >
              Execute ML-DSA-65 Policy Tx
            </button>
          </div>

          {liveTxHash && (
            <div className="kv-list">
              <div className="kv">
                <span className="kv-label">{liveTxLabel}</span>
                <a
                  className="explorer-link"
                  href={`${EXPLORER}/tx/${liveTxHash}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {liveTxHash.slice(0, 12)}...{liveTxHash.slice(-8)}{" "}
                  <ExternalLink size={13} />
                </a>
              </div>
            </div>
          )}
        </div>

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
            <code>quasar:guardian:v1</code>), and 1-bit tamper rejection
            locally in milliseconds.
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

          {deployment?.transactions.grantAgentMlDsa65 && (
            <div className="kv-list" style={{ marginTop: 20 }}>
              <div className="kv">
                <span className="kv-label">
                  Reference Verified ML-DSA-65 Testnet Tx
                </span>
                <a
                  className="explorer-link"
                  href={`${EXPLORER}/tx/${deployment.transactions.grantAgentMlDsa65}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {deployment.transactions.grantAgentMlDsa65.slice(0, 12)}...
                  {deployment.transactions.grantAgentMlDsa65.slice(-8)}{" "}
                  <ExternalLink size={13} />
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  );
};
