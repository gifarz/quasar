import React, { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  GitBranch,
  KeyRound,
  Plus,
  Shield,
  Zap,
} from "lucide-react";
import { RoutePath } from "../components/Navbar";
import { InstantAttackProbe } from "../components/InstantAttackProbe";
import { StellarLogo } from "../components/StellarLogo";
import { TaglineReveal } from "../components/TaglineReveal";

interface LandingPageProps {
  onNavigate: (route: RoutePath) => void;
  ledger: number | null;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onNavigate,
  ledger,
}) => {
  const irisRef = useRef<HTMLDivElement | null>(null);
  const [irisRisen, setIrisRisen] = useState(false);

  useEffect(() => {
    const el = irisRef.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setIrisRisen(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setIrisRisen(true);
          observer.disconnect();
        }
      },
      { threshold: 0.18 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <main id="main-content">
      {/* HERO */}
      <section className="hero-section">
        <div className="container">
          <div className="hero-inner">
            <div className="eyebrow">
              <StellarLogo size={15} />
              Stellar Protocol 30 Treasury
            </div>
            <h1 className="hero-heading">
              Quantum safe treasury
              <br />
              for teams and AI agents
            </h1>
            <p className="lead">
              Quasar works like a corporate bank account with built in spending
              cards on Stellar. Hold real Circle USDC and XLM behind a post
              quantum ML-DSA-65 Guardian, enforce live Reflector USD budgets for
              staff or AI agents, and settle APIs in milliseconds.
            </p>

            <div className="cta-row">
              <button
                className="btn-primary-pill"
                onClick={() =>
                  document
                    .getElementById("instant-attack-probe")
                    ?.scrollIntoView({ behavior: "smooth", block: "center" })
                }
              >
                Try 1-Second Live Firewall Proof
                <span className="btn-plus-disc" aria-hidden="true">
                  <Plus size={15} strokeWidth={2.5} />
                </span>
              </button>
              <button
                className="btn-glass-pill"
                onClick={() => onNavigate("/guardian")}
              >
                Explore Guardian Vault
              </button>
              <button
                className="btn-glass-pill"
                onClick={() => onNavigate("/proofs")}
              >
                Inspect Live Testnet Proofs
              </button>
            </div>

            <div className="proof-strip">
              <div className="proof-stat">
                <strong>USDC + XLM</strong>
                <span>Circle SAC + Reflector USD</span>
              </div>
              <div className="proof-stat">
                <strong>65 / 65</strong>
                <span>Unit, attack &amp; fuzz tests</span>
              </div>
              <div className="proof-stat">
                <strong>17 Txs</strong>
                <span>Verified on Testnet</span>
              </div>
              <div className="proof-stat">
                <strong>HTTP 402</strong>
                <span>Live FX feed &amp; KV escrow</span>
              </div>
              <div className="proof-stat">
                <strong>{ledger ? `#${ledger.toLocaleString()}` : "Bell P30"}</strong>
                <span>Live Stellar Testnet</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ZERO-WAIT LIVE SOROBAN RPC FIREWALL PROOF (INSTANT JUDGE PLAYGROUND) */}
      <section className="section" style={{ paddingTop: 28, paddingBottom: 28 }}>
        <div className="container">
          <InstantAttackProbe compact />
        </div>
      </section>

      {/* PROBLEM TO SOLUTION (PLAIN ENGLISH) */}
      <section className="section section-surface">
        <div className="container">
          <div className="eyebrow">
            <span className="eyebrow-ring" />
            Built For Everyday Security
          </div>
          <h2 className="section-heading">
            Three problems standard wallets leave open
          </h2>
          <p className="lead">
            Classic blockchain accounts give one key all or nothing control.
            Quasar replaces that with clear roles and automatic on chain rules.
          </p>

          <div className="grid-3">
            <article className="card">
              <div className="card-icon">
                <KeyRound size={20} />
              </div>
              <h3 className="card-title">Future proof master key</h3>
              <p className="body-text">
                Standard Stellar accounts still use older signatures. Quasar
                locks master control behind a NIST post quantum Guardian key
                verified natively by Stellar Protocol 30.
              </p>
            </article>

            <article className="card">
              <div className="card-icon">
                <Shield size={20} />
              </div>
              <h3 className="card-title">Safe budgets for staff and AI</h3>
              <p className="body-text">
                Hand out daily Operator passkeys or temporary AI Agent keys with
                exact dollar caps and approved vendor lists. If an agent makes a
                mistake, Stellar blocks the transfer automatically.
              </p>
            </article>

            <article className="card">
              <div className="card-icon">
                <Zap size={20} />
              </div>
              <h3 className="card-title">Clean invoices and fast tabs</h3>
              <p className="body-text">
                Tag every invoice with a virtual W address under one contract,
                and open payment channels so AI tools can settle dozens of API
                calls in one transaction with automatic refunds.
              </p>
            </article>
          </div>

          {/* CONCRETE BUYER ROI COMPARISON */}
          <div className="panel" style={{ marginTop: 32 }}>
            <div className="panel-header">
              <h3 className="card-title" style={{ marginBottom: 0 }}>
                Why a Stellar Team Switches Tomorrow
              </h3>
              <span className="badge green">Measurable Operational ROI</span>
            </div>
            <div className="kv-list">
              <div className="kv" style={{ gap: 16 }}>
                <span className="kv-label" style={{ minWidth: 210 }}>
                  1,000 paid AI API calls
                </span>
                <span style={{ color: "var(--subtle)", flex: 1 }}>
                  Raw Stellar / naive x402: 1,000 on-chain txs &amp; ~5,000s cumulative finality
                </span>
                <span className="badge green">
                  Quasar: 2 txs (open + close) &amp; &lt;15 ms / call
                </span>
              </div>
              <div className="kv" style={{ gap: 16 }}>
                <span className="kv-label" style={{ minWidth: 210 }}>
                  10,000 customer invoices
                </span>
                <span style={{ color: "var(--subtle)", flex: 1 }}>
                  Standard setup: 10,000 contract deploys or fragile off-chain memos
                </span>
                <span className="badge green">
                  Quasar: 1 contract + shareable W… QR + CSV/JSON
                </span>
              </div>
              <div className="kv" style={{ gap: 16 }}>
                <span className="kv-label" style={{ minWidth: 210 }}>
                  Multi-asset USD budgets
                </span>
                <span style={{ color: "var(--subtle)", flex: 1 }}>
                  Single-asset scripts: volatile XLM-only limits &amp; manual FX tracking
                </span>
                <span className="badge green">
                  Quasar: Circle USDC + XLM unified via Reflector SEP-40
                </span>
              </div>
              <div className="kv" style={{ gap: 16 }}>
                <span className="kv-label" style={{ minWidth: 210 }}>
                  Compromised agent key
                </span>
                <span style={{ color: "var(--subtle)", flex: 1 }}>
                  Raw G… key: instant 100% treasury drain
                </span>
                <span className="badge green">
                  Quasar: Hard USD cap + 1-tap freeze() + ML-DSA-65 unfreeze()
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* MANDATORY WORD-BY-WORD TAGLINE REVEAL */}
      <TaglineReveal text="One quantum safe vault for your entire organization. Built so finance teams, autonomous AI agents, and Stellar developers can move value without risking the treasury." />

      {/* HOW IT WORKS (3 STEPS) */}
      <section className="section section-surface">
        <div className="container">
          <div className="eyebrow">
            <span className="eyebrow-ring" />
            How Quasar Works
          </div>
          <h2 className="section-heading">
            Three steps from classic wallet to smart treasury
          </h2>

          <div className="grid-3">
            <article className="card">
              <span className="step-num">STEP 01</span>
              <h3 className="card-title">Protect the vault</h3>
              <p className="body-text">
                Deploy a Quasar smart account and deposit XLM or stablecoins.
                Keep your post quantum ML-DSA-65 Guardian key offline for policy
                changes and emergency recovery.
              </p>
            </article>

            <article className="card">
              <span className="step-num">STEP 02</span>
              <h3 className="card-title">Assign bounded roles</h3>
              <p className="body-text">
                Add team members with Passkeys or Ed25519 keys for daily limits,
                and issue scoped Agent grants with an expiry time, rolling cap,
                and approved recipient list.
              </p>
            </article>

            <article className="card">
              <span className="step-num">STEP 03</span>
              <h3 className="card-title">Pay, stream, and control</h3>
              <p className="body-text">
                Agents pay specific W muxed invoices or stream off chain
                vouchers through a payment channel. Any Operator can pull the
                kill switch in one click.
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* DEDICATED FEATURE PAGES — rises out of the 360-degree Radial Golden Iris */}
      <section className="section iris-stage" ref={irisRef}>
        <div className="container">
          <div className={`iris-dashboard ${irisRisen ? "risen" : ""}`}>
            <div className="eyebrow">
              <span className="eyebrow-ring" />
              Interactive Feature Pages
            </div>
            <h2 className="section-heading">
              Try every capability on its own dedicated page
            </h2>
            <p className="lead">
              Each core feature of Quasar has a focused workspace with plain
              explanations and real cryptography running in your browser.
            </p>

            <div className="grid-2">
              <button
                className="card interactive"
                onClick={() => onNavigate("/guardian")}
              >
                <div>
                  <div className="card-icon">
                    <KeyRound size={20} />
                  </div>
                  <h3 className="card-title">Post Quantum Guardian Vault</h3>
                  <p className="body-text">
                    Generate a real 1,952 byte ML-DSA-65 keypair, sign a Soroban
                    authorization payload, and test 1 bit tamper detection live.
                  </p>
                </div>
                <span className="card-footer-link">
                  Open Guardian Lab <ArrowRight size={15} />
                </span>
              </button>

              <button
                className="card interactive"
                onClick={() => onNavigate("/routing")}
              >
                <div>
                  <div className="card-icon">
                    <GitBranch size={20} />
                  </div>
                  <h3 className="card-title">Smart Invoicing & W Routing</h3>
                  <p className="body-text">
                    Encode and decode Stellar Protocol 30 muxed contract addresses
                    so one contract handles unlimited customer invoices.
                  </p>
                </div>
                <span className="card-footer-link">
                  Open Routing Tool <ArrowRight size={15} />
                </span>
              </button>

              <button
                className="card interactive"
                onClick={() => onNavigate("/agents")}
              >
                <div>
                  <div className="card-icon">
                    <Zap size={20} />
                  </div>
                  <h3 className="card-title">Agent Firewall & Payment Channels</h3>
                  <p className="body-text">
                    Stream 25 real off chain Ed25519 payment vouchers in
                    milliseconds, test unauthorized transfer blocking, and trigger
                    the Operator kill switch.
                  </p>
                </div>
                <span className="card-footer-link">
                  Open Agent Workspace <ArrowRight size={15} />
                </span>
              </button>

              <button
                className="card interactive"
                onClick={() => onNavigate("/proofs")}
              >
                <div>
                  <div className="card-icon">
                    <CheckCircle2 size={20} />
                  </div>
                  <h3 className="card-title">Live Testnet Proofs & Builder Guide</h3>
                  <p className="body-text">
                    Inspect all deployed v3 Testnet contracts, click through 17
                    verified Stellar Expert transactions, and run the 1 command
                    read-only proof verifier locally.
                  </p>
                </div>
                <span className="card-footer-link">
                  View Live Proofs <ArrowRight size={15} />
                </span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="section section-surface">
        <div className="container">
          <div className="eyebrow">
            <span className="eyebrow-ring" />
            Common Questions
          </div>
          <h2 className="section-heading">Clear answers without jargon</h2>

          <div className="faq-list">
            <div className="faq-item">
              <h3>Do I need a special wallet to try this site?</h3>
              <p className="body-text">
                No. Every interactive lab runs real FIPS 204 ML-DSA-65, W
                address encoding, and Ed25519 voucher signing directly in your
                browser, alongside links to verified Testnet transactions.
              </p>
            </div>
            <div className="faq-item">
              <h3>Why does post quantum security matter on Stellar today?</h3>
              <p className="body-text">
                Classic G accounts rely on Ed25519. Protocol 30 introduced
                native ML-DSA verification for Soroban smart accounts so high
                value treasuries can upgrade now without waiting for a network
                wide migration.
              </p>
            </div>
            <div className="faq-item">
              <h3>What stops an AI agent from draining the account?</h3>
              <p className="body-text">
                Every transfer is checked inside the Soroban contract before
                funds move. Agents can only send one approved token, up to their
                rolling cap, before expiry, to explicitly allowlisted recipients.
              </p>
            </div>
            <div className="faq-item">
              <h3>How do off chain payment channels save time?</h3>
              <p className="body-text">
                Instead of waiting for a 5 second ledger on every API call, the
                agent signs cumulative vouchers off chain in under a millisecond.
                The vendor closes once on chain and unused funds return
                automatically.
              </p>
            </div>
            <div className="faq-item">
              <h3>Can other Stellar developers reuse these contracts?</h3>
              <p className="body-text">
                Yes. Both contracts and the TypeScript SDK are open source under
                Apache 2.0, built cleanly against Soroban SDK 30.0.0 and Stellar
                JS SDK 17.4.0.
              </p>
            </div>
            <div className="faq-item">
              <h3>Is Quasar audited for Mainnet funds?</h3>
              <p className="body-text">
                No. Quasar is a hackathon build deployed and verified on Stellar
                Testnet. Use it on Testnet for evaluation and integration
                testing.
              </p>
            </div>
          </div>

          <div className="cta-row" style={{ marginTop: 40 }}>
            <button
              className="btn-primary-pill"
              onClick={() => onNavigate("/proofs")}
            >
              Verify On Stellar Testnet
              <span className="btn-plus-disc" aria-hidden="true">
                <Plus size={15} strokeWidth={2.5} />
              </span>
            </button>
          </div>
        </div>
      </section>
    </main>
  );
};
