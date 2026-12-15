import React, { useState } from "react";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { ArrowLeft, ExternalLink, KeyRound, Plus, ShieldAlert } from "lucide-react";
import { RoutePath } from "../components/Navbar";

const GUARDIAN_CONTEXT = new TextEncoder().encode("quasar:guardian:v1");
const EXPLORER = "https://stellar.expert/explorer/testnet";

interface GuardianPageProps {
  onNavigate: (route: RoutePath) => void;
  grantTxHash?: string;
}

function toHex(bytes: Uint8Array, limit = 24): string {
  const hex = Array.from(bytes.subarray(0, limit))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return bytes.length > limit ? `${hex}... (${bytes.length} bytes)` : hex;
}

export const GuardianPage: React.FC<GuardianPageProps> = ({
  onNavigate,
  grantTxHash,
}) => {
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
    const clean = payloadHex.replace(/[^0-9a-fA-F]/g, "").padEnd(64, "0").slice(0, 64);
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
            CAP-0087 · Post Quantum Root Key
          </div>
          <h1 className="page-heading">Guardian Vault (ML-DSA-65)</h1>
          <p className="lead">
            The Guardian is your treasury master key. Unlike classic Ed25519
            keys, ML-DSA-65 is a NIST standardized lattice signature verified
            natively inside Stellar Protocol 30 host functions.
          </p>
        </div>

        <div className="grid-3" style={{ marginBottom: 32 }}>
          <div className="card">
            <h3 className="card-title">1,952 byte public key</h3>
            <p className="body-text">
              Stored once in persistent contract storage when your Quasar
              account is deployed.
            </p>
          </div>
          <div className="card">
            <h3 className="card-title">3,309 byte signature</h3>
            <p className="body-text">
              Verified directly by Stellar Core in native C++/Rust host code so
              it stays fast and affordable on chain.
            </p>
          </div>
          <div className="card">
            <h3 className="card-title">Domain separated context</h3>
            <p className="body-text">
              Every signature binds to <code>quasar:guardian:v1</code> so keys
              cannot be replayed across different protocols.
            </p>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <KeyRound size={18} color="#ffffff" />
              <h2 className="card-title" style={{ marginBottom: 0 }}>
                Interactive FIPS 204 Signer Lab
              </h2>
            </div>
            <span className="badge">Real Browser Cryptography</span>
          </div>
          <p className="body-text" style={{ marginBottom: 20 }}>
            Generate a fresh ML-DSA-65 keypair right in your browser, sign a 32
            byte Soroban authorization payload, and flip 1 bit to watch
            verification reject the tampered signature.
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

          {grantTxHash && (
            <div className="kv-list" style={{ marginTop: 24 }}>
              <div className="kv">
                <span className="kv-label">
                  Verified On Chain ML-DSA-65 Transaction
                </span>
                <a
                  className="explorer-link"
                  href={`${EXPLORER}/tx/${grantTxHash}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {grantTxHash.slice(0, 12)}...{grantTxHash.slice(-8)}{" "}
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
