import React, { useEffect, useState } from "react";
import { Account, Contract, Networks, TransactionBuilder, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import {
  ArrowRight,
  Bot,
  FileSpreadsheet,
  Play,
  Plus,
  Shield,
  ShieldCheck,
} from "lucide-react";
import { RoutePath } from "../components/Navbar";
import { InstantAttackProbe } from "../components/InstantAttackProbe";
import { StellarLogo } from "../components/StellarLogo";
import type { DeploymentManifest } from "./ProofsPage";
import { REFLECTOR_TESTNET_ORACLE } from "../../../../packages/sdk/src/index";

const REFERENCE_VAULT =
  "CDND5M3GKDYZCCCYS7NTGGPP5PTAIPXGL5BNJLYQY5CO4B7KV6BDCXRD";

interface LandingPageProps {
  onNavigate: (route: RoutePath) => void;
  ledger: number | null;
  deployment?: DeploymentManifest | null;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onNavigate,
  ledger,
  deployment,
}) => {
  const [xlmUsd, setXlmUsd] = useState<number | null>(null);

  useEffect(() => {
    const server = new rpc.Server("https://soroban-testnet.stellar.org");
    const oracle = new Contract(REFLECTOR_TESTNET_ORACLE);
    const tx = new TransactionBuilder(
      new Account(
        "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
        "0"
      ),
      { fee: "100", networkPassphrase: Networks.TESTNET }
    )
      .addOperation(
        oracle.call(
          "lastprice",
          xdr.ScVal.scvVec([
            xdr.ScVal.scvSymbol("Other"),
            xdr.ScVal.scvSymbol("XLM"),
          ])
        )
      )
      .setTimeout(20)
      .build();

    server
      .simulateTransaction(tx)
      .then((sim) => {
        if (!rpc.Api.isSimulationError(sim) && sim.result?.retval) {
          const v = scValToNative(sim.result.retval) as { price?: bigint };
          if (v?.price) setXlmUsd(Number(v.price) / 1e14);
        }
      })
      .catch(() => {});
  }, []);

  const refVault = deployment?.contracts.quasarAccount || REFERENCE_VAULT;
  const estTotalUsd = xlmUsd !== null ? (50 + 46.5 * xlmUsd).toFixed(2) : "55.15";

  return (
    <main id="main-content">
      {/* WEALTHCORE SPLIT-SCREEN HERO */}
      <section className="hero-section">
        <div className="container">
          <div className="hero-split">
            {/* Left Column */}
            <div>
              <div className="eyebrow">
                <StellarLogo size={14} />
                <span>Protocol 30 Bell · Reflector SEP-40 · Circle USDC</span>
              </div>
              <h1 className="hero-heading">
                Quantum-safe treasury &amp; spend firewall for teams and AI agents
              </h1>
              <p className="lead">
                Enforce ML-DSA-65 root governance, live Reflector SEP-40 USD
                caps, RP-bound Passkeys, CAP-0084 <code>W…</code> invoicing, and
                HTTP 402 escrow directly inside one Stellar Protocol 30{" "}
                <code>__check_auth</code> smart account.
              </p>

              <div className="cta-row">
                <button
                  className="btn-primary-pill"
                  onClick={() => onNavigate("/guardian")}
                >
                  Launch Live Treasury
                  <span className="btn-plus-disc" aria-hidden="true">
                    <Plus size={15} strokeWidth={2.5} />
                  </span>
                </button>
                <button
                  className="btn-glass-pill"
                  onClick={() => onNavigate("/proofs")}
                >
                  Run 60s Proof Check
                </button>
              </div>

              <div className="trust-strip">
                <span>CAP-0087 ML-DSA-65</span>
                <span>·</span>
                <span>CAP-0084 W…</span>
                <span>·</span>
                <span>Circle USDC</span>
                <span>·</span>
                <span>Reflector SEP-40</span>
                <span>·</span>
                <span>65 / 65 Rust Tests</span>
              </div>
            </div>

            {/* Right Column: Live Institutional Reference Vault Preview */}
            <div className="hero-preview-card">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <div className="hero-metric-label">Live Reference v3 Vault</div>
                  <div className="mono" style={{ marginTop: 2, color: "#fff" }}>
                    {refVault.slice(0, 10)}…{refVault.slice(-8)}
                  </div>
                </div>
                <div style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
                  <span className="badge green">ARMED</span>
                  <span className="badge telemetry">
                    {ledger ? `#${ledger.toLocaleString()}` : "Testnet P30"}
                  </span>
                </div>
              </div>

              <div className="hero-preview-grid">
                <div className="hero-metric-box">
                  <div className="hero-metric-label">Multi-Asset Balance</div>
                  <div className="hero-metric-val">${estTotalUsd}</div>
                  <div className="mono" style={{ color: "var(--muted)", fontSize: "0.74rem", marginTop: 4 }}>
                    50.00 USDC · 46.50 XLM
                  </div>
                </div>
                <div className="hero-metric-box">
                  <div className="hero-metric-label">Reflector SEP-40 Feed</div>
                  <div className="hero-metric-val" style={{ color: "#38bdf8" }}>
                    {xlmUsd !== null ? `$${xlmUsd.toFixed(4)}` : "Live RPC"}
                  </div>
                  <div className="mono" style={{ color: "var(--muted)", fontSize: "0.74rem", marginTop: 4 }}>
                    XLM/USD · Fail-Closed Guard
                  </div>
                </div>
              </div>

              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 7,
                }}
              >
                <div className="kv" style={{ padding: "9px 12px" }}>
                  <span className="kv-label">Tier 1 · Guardian</span>
                  <span className="badge">ML-DSA-65 · 1,952B</span>
                </div>
                <div className="kv" style={{ padding: "9px 12px" }}>
                  <span className="kv-label">Tier 2 · Operator</span>
                  <span className="badge telemetry">RP Passkey + P27 Delegate</span>
                </div>
                <div className="kv" style={{ padding: "9px 12px" }}>
                  <span className="kv-label">Tier 3 · AI Agent</span>
                  <span className="badge green">USD Cap + W… Firewall</span>
                </div>
              </div>

              <button
                type="button"
                className="btn-primary-pill"
                style={{ width: "100%", justifyContent: "space-between" }}
                onClick={() =>
                  document
                    .getElementById("instant-attack-probe")
                    ?.scrollIntoView({ behavior: "smooth", block: "center" })
                }
              >
                <span>Test Live Firewall Now (Zero Wait · 5 RPC Probes)</span>
                <span className="btn-plus-disc" aria-hidden="true">
                  <Play size={13} strokeWidth={2.5} />
                </span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 1: ZERO-WAIT LIVE SOROBAN RPC FIREWALL REPLAY */}
      <section className="section section-surface">
        <div className="container">
          <div style={{ marginBottom: 20 }}>
            <div className="eyebrow">
              <span className="eyebrow-ring" />
              Zero-Wait On-Chain Proof
            </div>
            <h2 className="section-heading">
              Prove it without even deploying a wallet
            </h2>
            <p className="lead">
              Run 5 live Soroban RPC <code>simulateTransaction</code> calls
              against our deployed Protocol 30 v3 contract right now and inspect
              genuine <code>DiagnosticEvent</code> error codes in ~2 seconds.
            </p>
          </div>
          <InstantAttackProbe
            featuredVaultId={deployment?.contracts.quasarAccount}
          />
        </div>
      </section>

      {/* SECTION 2: UNIT-ECONOMICS COMPARISON TABLE */}
      <section className="section">
        <div className="container">
          <div style={{ marginBottom: 22 }}>
            <div className="eyebrow">
              <span className="eyebrow-ring" />
              Operational ROI
            </div>
            <h2 className="section-heading">
              Why a Stellar team switches tomorrow
            </h2>
          </div>

          <div className="panel">
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Workload / Risk Scenario</th>
                    <th>Raw Stellar G… / Naive x402</th>
                    <th>Quasar Protocol 30 Treasury</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <strong>1,000 paid AI API calls</strong>
                    </td>
                    <td style={{ color: "var(--muted)" }}>
                      1,000 on-chain txs · ~5,000s cumulative finality
                    </td>
                    <td>
                      <span className="badge green">
                        2 txs (open + close) · &lt;15 ms / call
                      </span>
                    </td>
                  </tr>
                  <tr>
                    <td>
                      <strong>10,000 customer invoices</strong>
                    </td>
                    <td style={{ color: "var(--muted)" }}>
                      10,000 contract deploys or fragile off-chain memos
                    </td>
                    <td>
                      <span className="badge green">
                        1 contract · W… QR checkout + CSV/JSON
                      </span>
                    </td>
                  </tr>
                  <tr>
                    <td>
                      <strong>Multi-asset USD budgeting</strong>
                    </td>
                    <td style={{ color: "var(--muted)" }}>
                      Volatile XLM-only scripts &amp; manual FX tracking
                    </td>
                    <td>
                      <span className="badge telemetry">
                        Circle USDC + XLM unified via Reflector SEP-40
                      </span>
                    </td>
                  </tr>
                  <tr>
                    <td>
                      <strong>Compromised agent or server key</strong>
                    </td>
                    <td style={{ color: "#fca5a5" }}>
                      Instant 100% treasury drain
                    </td>
                    <td>
                      <span className="badge green">
                        Hard USD cap + 1-tap freeze() + ML-DSA-65 unfreeze()
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3: 4 BENTO WORKSPACE CARDS */}
      <section className="section section-surface">
        <div className="container">
          <div style={{ marginBottom: 24 }}>
            <div className="eyebrow">
              <span className="eyebrow-ring" />
              Institutional Console Modules
            </div>
            <h2 className="section-heading">
              Four focused workspaces, one smart account
            </h2>
          </div>

          <div className="grid-4">
            <button
              className="card interactive"
              onClick={() => onNavigate("/guardian")}
            >
              <div>
                <div className="card-icon">
                  <Shield size={18} />
                </div>
                <h3 className="card-title">Treasury &amp; Policy</h3>
                <p className="body-text">
                  4-KPI USD &amp; multi-asset telemetry, institutional SEP-40
                  presets, RP-bound Passkeys, P27 delegation, and emergency
                  freeze.
                </p>
              </div>
              <span className="card-footer-link">
                Open Treasury <ArrowRight size={14} />
              </span>
            </button>

            <button
              className="card interactive"
              onClick={() => onNavigate("/agents")}
            >
              <div>
                <div className="card-icon">
                  <Bot size={18} />
                </div>
                <h3 className="card-title">Agents &amp; HTTP 402</h3>
                <p className="body-text">
                  Virtual spending cards, on-chain KV-backed HTTP 402 channels,
                  live Reflector FX feed, MCP config, and 3-line seller SDK.
                </p>
              </div>
              <span className="card-footer-link">
                Open Agents <ArrowRight size={14} />
              </span>
            </button>

            <button
              className="card interactive"
              onClick={() => onNavigate("/routing")}
            >
              <div>
                <div className="card-icon">
                  <FileSpreadsheet size={18} />
                </div>
                <h3 className="card-title">Invoices (W…)</h3>
                <p className="body-text">
                  Zero-deploy CAP-0084 virtual invoices, shareable /pay QR
                  checkout links, live SAC reconciliation, and CSV/JSON export.
                </p>
              </div>
              <span className="card-footer-link">
                Open Invoices <ArrowRight size={14} />
              </span>
            </button>

            <button
              className="card interactive"
              onClick={() => onNavigate("/proofs")}
            >
              <div>
                <div className="card-icon">
                  <ShieldCheck size={18} />
                </div>
                <h3 className="card-title">Security &amp; Proofs</h3>
                <p className="body-text">
                  Read-only CFO/Auditor vault inspector, WASM hashes, 65/65 Rust
                  test suite, and all 17 verified Stellar Testnet transactions.
                </p>
              </div>
              <span className="card-footer-link">
                Inspect Proofs <ArrowRight size={14} />
              </span>
            </button>
          </div>
        </div>
      </section>
    </main>
  );
};
