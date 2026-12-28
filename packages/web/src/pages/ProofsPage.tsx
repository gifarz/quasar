import React, { useEffect, useState } from "react";
import { Asset, Networks, StrKey } from "@stellar/stellar-sdk";
import {
  ArrowLeft,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Cpu,
  ExternalLink,
  Search,
  Share2,
  Terminal,
} from "lucide-react";
import { RoutePath } from "../components/Navbar";
import { useSandbox } from "../context/SandboxContext";
import {
  OnChainVaultState,
  QuasarClient,
  USDC_TESTNET_SAC,
  VaultEventSummary,
} from "../../../../packages/sdk/src/index";

const EXPLORER = "https://stellar.expert/explorer/testnet";
const XLM_SAC = Asset.native().contractId(Networks.TESTNET);
const REFERENCE_VAULT =
  "CDND5M3GKDYZCCCYS7NTGGPP5PTAIPXGL5BNJLYQY5CO4B7KV6BDCXRD";

export interface DeploymentManifest {
  network: string;
  rpcUrl: string;
  deployedAt: string;
  wasmHashes?: {
    quasarAccount: string;
    quasarChannel: string;
  };
  contracts: {
    quasarAccount: string;
    quasarChannel: string;
    vendorContract: string;
    xlmSac: string;
    reflectorOracle?: string;
  };
  muxedExample: {
    invoice42: string;
    baseContract: string;
    virtualId: string;
    reconciledLedger?: number;
    reconciledAmountStroops?: string;
  };
  transactions: Record<string, string>;
}

interface ProofsPageProps {
  onNavigate: (route: RoutePath) => void;
  deployment: DeploymentManifest | null;
  ledger: number | null;
}

function shortId(s: string): string {
  return s.length > 18 ? `${s.slice(0, 8)}...${s.slice(-6)}` : s;
}

export const ProofsPage: React.FC<ProofsPageProps> = ({
  onNavigate,
  deployment,
  ledger,
}) => {
  const { session } = useSandbox();

  const initialTarget = (() => {
    const param = new URLSearchParams(window.location.search).get("vault");
    if (param && StrKey.isValidContract(param.trim())) {
      return param.trim();
    }
    return (
      session?.accountContractId ||
      deployment?.contracts.quasarAccount ||
      REFERENCE_VAULT
    );
  })();

  const [vaultInput, setVaultInput] = useState<string>(initialTarget);
  const [inspecting, setInspecting] = useState<boolean>(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [inspectedState, setInspectedState] =
    useState<OnChainVaultState | null>(null);
  const [inspectedUsdcStroops, setInspectedUsdcStroops] = useState<bigint>(0n);
  const [vaultEvents, setVaultEvents] = useState<VaultEventSummary[]>([]);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [copiedMcp, setCopiedMcp] = useState<boolean>(false);

  async function runInspection(targetAddr: string) {
    const clean = targetAddr.trim();
    if (!StrKey.isValidContract(clean)) {
      setInspectError(
        "Enter a valid 56-character Soroban contract address starting with C..."
      );
      return;
    }
    setInspecting(true);
    setInspectError(null);
    try {
      const client = new QuasarClient({ accountContractId: clean });
      const token = deployment?.contracts.xlmSac || XLM_SAC;
      const agentBytes =
        session && session.accountContractId === clean
          ? session.agent.rawPublicKey()
          : undefined;
      const [state, usdcBal, events] = await Promise.all([
        client.inspectVaultState(token, agentBytes),
        client.getBalance(USDC_TESTNET_SAC, clean),
        client.getRecentVaultEvents(6),
      ]);
      setInspectedState(state);
      setInspectedUsdcStroops(usdcBal);
      setVaultEvents(events);
    } catch (err) {
      setInspectError(
        err instanceof Error ? err.message : "Unable to inspect contract state."
      );
      setInspectedState(null);
      setVaultEvents([]);
    } finally {
      setInspecting(false);
    }
  }

  useEffect(() => {
    runInspection(initialTarget).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleCopyVaultLink() {
    const clean = vaultInput.trim();
    const url = `${window.location.origin}/proofs?vault=${encodeURIComponent(
      clean
    )}`;
    navigator.clipboard?.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  }

  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        "quasar-treasury": {
          command: "npx",
          args: ["tsx", "packages/mcp/src/index.ts"],
          env: {
            QUASAR_ACCOUNT_ID:
              session?.accountContractId ||
              deployment?.contracts.quasarAccount ||
              REFERENCE_VAULT,
            QUASAR_CHANNEL_ID:
              session?.channelContractId ||
              deployment?.contracts.quasarChannel ||
              "CB7FAKHHYCCOV27BEPIB6ZHL25HP25R5S6P4H3T6FDGUG3XGJOTSASFM",
            QUASAR_AGENT_SECRET: "S...SCOPED_AGENT_KEY_ONLY",
            QUASAR_SPONSOR_URL: "https://usequasar.pages.dev/api/sponsor",
            QUASAR_MPP_URL: "https://usequasar.pages.dev/api/mpp",
          },
        },
      },
    },
    null,
    2
  );

  function handleCopyMcp() {
    navigator.clipboard?.writeText(mcpSnippet);
    setCopiedMcp(true);
    setTimeout(() => setCopiedMcp(false), 2000);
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
            On Chain Verification · Live Vault Inspector · AI Agent MCP
          </div>
          <h1 className="page-heading">Live Testnet Proofs & Builder Guide</h1>
          <p className="lead">
            Inspect any live <code>QuasarAccount</code> contract directly via
            Soroban Testnet RPC, connect Claude or Cursor through{" "}
            repo-local MCP server (<code>packages/mcp</code>), or audit every deployed contract and
            transaction on Stellar Expert.
          </p>
        </div>

        {/* LIVE ON-CHAIN VAULT INSPECTOR */}
        <div className="panel" style={{ marginBottom: 24 }}>
          <div className="panel-header">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Search size={18} color="#ffffff" />
              <h2 className="card-title" style={{ marginBottom: 0 }}>
                Live Any-Vault On-Chain Inspector
              </h2>
            </div>
            <span className="badge green">
              {inspecting
                ? "Querying Soroban RPC..."
                : ledger
                ? `Testnet Ledger #${ledger.toLocaleString()}`
                : "Soroban RPC Live"}
            </span>
          </div>

          <p className="body-text" style={{ marginBottom: 16 }}>
            Paste any deployed <code>C...</code> QuasarAccount address (or share
            a <code>/proofs?vault=C...</code> deep link) to read its live Circle
            USDC &amp; XLM balances, 1,952-byte ML-DSA-65 Guardian SHA-256
            fingerprint, Reflector SEP-40 USD caps, circuit breaker status, and
            recent contract events straight from Stellar Testnet.
          </p>

          <div className="field">
            <label htmlFor="vault-inspector-input">
              QuasarAccount Contract ID (C...)
            </label>
            <input
              id="vault-inspector-input"
              value={vaultInput}
              onChange={(e) => setVaultInput(e.target.value.trim())}
              placeholder="C..."
            />
          </div>

          <div className="preset-row">
            <button
              type="button"
              className="preset-chip"
              onClick={() => {
                const ref =
                  deployment?.contracts.quasarAccount || REFERENCE_VAULT;
                setVaultInput(ref);
                runInspection(ref).catch(() => {});
              }}
            >
              Reference Demo Vault
            </button>
            {session && (
              <button
                type="button"
                className="preset-chip"
                onClick={() => {
                  setVaultInput(session.accountContractId);
                  runInspection(session.accountContractId).catch(() => {});
                }}
              >
                My Personal Live Vault
              </button>
            )}
          </div>

          <div className="cta-row" style={{ marginTop: 12 }}>
            <button
              className="btn-primary-pill"
              disabled={inspecting}
              onClick={() => runInspection(vaultInput)}
            >
              {inspecting ? "Inspecting On-Chain..." : "Inspect Live On-Chain"}
              <span className="btn-plus-disc" aria-hidden="true">
                <Search size={14} strokeWidth={2.5} />
              </span>
            </button>

            <button className="btn-glass-pill" onClick={handleCopyVaultLink}>
              {copiedLink ? <ClipboardCheck size={15} /> : <Share2 size={15} />}
              {copiedLink ? "Copied Deep Link" : "Copy Shareable Vault Link"}
            </button>

            {StrKey.isValidContract(vaultInput.trim()) && (
              <a
                className="btn-glass-pill"
                href={`${EXPLORER}/contract/${vaultInput.trim()}`}
                target="_blank"
                rel="noreferrer"
              >
                Stellar Expert <ExternalLink size={14} />
              </a>
            )}
          </div>

          {inspectError && (
            <div className="badge red" style={{ marginTop: 16 }}>
              {inspectError}
            </div>
          )}

          {inspectedState && (
            <div className="kv-list" style={{ marginTop: 20 }}>
              <div className="kv">
                <span className="kv-label">Live Multi-Asset Balances (SAC)</span>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <span className="badge green">
                    {(Number(inspectedUsdcStroops) / 1e7).toFixed(2)} USDC
                  </span>
                  <span className="badge green">
                    {(Number(inspectedState.balanceStroops) / 1e7).toFixed(2)} XLM
                  </span>
                </div>
              </div>

              <div className="kv">
                <span className="kv-label">
                  CAP-0087 ML-DSA-65 Guardian Key
                </span>
                <span className="mono">
                  {inspectedState.guardianBytes > 0
                    ? `${inspectedState.guardianBytes.toLocaleString()} bytes · sha256:${inspectedState.guardianSha256Hex.slice(
                        0,
                        16
                      )}...`
                    : "Not initialized"}
                </span>
              </div>

              <div className="kv">
                <span className="kv-label">Linked QuasarChannel Contract</span>
                {inspectedState.channelContractId ? (
                  <a
                    className="explorer-link"
                    href={`${EXPLORER}/contract/${inspectedState.channelContractId}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {shortId(inspectedState.channelContractId)}{" "}
                    <ExternalLink size={13} />
                  </a>
                ) : (
                  <span className="mono">None configured</span>
                )}
              </div>

              <div className="kv">
                <span className="kv-label">Emergency Circuit Breaker</span>
                <span className={`badge ${inspectedState.isFrozen ? "red" : "green"}`}>
                  {inspectedState.isFrozen
                    ? "FROZEN (GUARDIAN UNFREEZE ONLY)"
                    : "ARMED (UNFROZEN)"}
                </span>
              </div>

              <div className="kv">
                <span className="kv-label">SEP-40 Oracle &amp; USD Guard</span>
                <span className="mono">
                  {inspectedState.oracle
                    ? `${shortId(inspectedState.oracle.oracle)} · $${(
                        Number(inspectedState.operatorUsdWindow.spent) / 1e7
                      ).toFixed(4)} / $${
                        inspectedState.operatorUsdCap !== null
                          ? (Number(inspectedState.operatorUsdCap) / 1e7).toFixed(2)
                          : "∞"
                      }`
                    : "Not configured"}
                </span>
              </div>

              <div className="kv">
                <span className="kv-label">
                  Operator Tier Policy & Rolling Spend
                </span>
                <span className="mono">
                  {inspectedState.operatorLimit
                    ? `${(
                        Number(inspectedState.operatorWindow.spent) / 1e7
                      ).toFixed(2)} / ${(
                        Number(inspectedState.operatorLimit.maxPerWindow) / 1e7
                      ).toFixed(2)} XLM window · ${(
                        Number(inspectedState.operatorLimit.maxPerTx) / 1e7
                      ).toFixed(2)} XLM max/tx`
                    : "No operator cap set"}
                </span>
              </div>

              {vaultEvents.length > 0 && (
                <div className="kv" style={{ flexDirection: "column", alignItems: "flex-start" }}>
                  <span className="kv-label">
                    Recent On-Chain Contract Events ({vaultEvents.length})
                  </span>
                  <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: 6, marginTop: 6 }}>
                    {vaultEvents.map((ev) => (
                      <div
                        key={ev.id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          gap: 12,
                          flexWrap: "wrap",
                          fontSize: "0.78rem",
                        }}
                      >
                        <span className="mono">
                          Ledger #{ev.ledger} · [{ev.topics.join(", ")}]{" "}
                          {ev.summary}
                        </span>
                        {ev.txHash && (
                          <a
                            className="explorer-link"
                            href={`${EXPLORER}/tx/${ev.txHash}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {shortId(ev.txHash)} <ExternalLink size={12} />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* DEPLOYED CONTRACTS & VERIFIED TRANSACTIONS */}
        <div className="grid-2">
          <div className="panel">
            <div className="panel-header">
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Cpu size={18} color="#ffffff" />
                <h2 className="card-title" style={{ marginBottom: 0 }}>
                  Deployed Testnet Contracts
                </h2>
              </div>
              <span className="badge green">
                {ledger ? `Ledger #${ledger.toLocaleString()}` : "Live Testnet"}
              </span>
            </div>

            {deployment ? (
              <div className="kv-list">
                {Object.entries(deployment.contracts).map(([label, id]) => (
                  <div className="kv" key={label}>
                    <span className="kv-label">{label}</span>
                    <a
                      className="explorer-link"
                      href={`${EXPLORER}/contract/${id}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {shortId(id)} <ExternalLink size={13} />
                    </a>
                  </div>
                ))}
              </div>
            ) : (
              <p className="body-text">
                Run <code>npm run demo</code> to deploy fresh contracts and
                generate <code>deployments/testnet.json</code>.
              </p>
            )}
          </div>

          <div className="panel">
            <div className="panel-header">
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <CheckCircle2 size={18} color="#ffffff" />
                <h2 className="card-title" style={{ marginBottom: 0 }}>
                  Verified On Chain Transactions
                </h2>
              </div>
              <span className="badge">
                {deployment
                  ? `${Object.keys(deployment.transactions).length} Proofs`
                  : "17 Proofs"}
              </span>
            </div>

            {deployment ? (
              <div className="kv-list">
                {Object.entries(deployment.transactions).map(([label, hash]) => (
                  <div className="kv" key={label}>
                    <span className="kv-label">{label}</span>
                    <a
                      className="explorer-link"
                      href={`${EXPLORER}/tx/${hash}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {shortId(hash)} <ExternalLink size={13} />
                    </a>
                  </div>
                ))}
              </div>
            ) : (
              <p className="body-text">No Testnet manifest found yet.</p>
            )}
          </div>
        </div>

        {/* AI AGENT MCP SERVER PANEL */}
        <div className="panel" style={{ marginTop: 24 }}>
          <div className="panel-header">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Bot size={18} color="#ffffff" />
              <h2 className="card-title" style={{ marginBottom: 0 }}>
                Connect Claude, Cursor, or Antigravity (local MCP: packages/mcp)
              </h2>
            </div>
            <button className="preset-chip" onClick={handleCopyMcp}>
              {copiedMcp ? (
                <>
                  <ClipboardCheck
                    size={13}
                    style={{ verticalAlign: "middle", marginRight: 5 }}
                  />
                  Copied Config
                </>
              ) : (
                <>
                  <Copy
                    size={13}
                    style={{ verticalAlign: "middle", marginRight: 5 }}
                  />
                  Copy mcpServers JSON
                </>
              )}
            </button>
          </div>

          <p className="body-text" style={{ marginBottom: 14 }}>
            Give AI coding agents bounded spending power without ever exposing a
            treasury master key. <code>packages/mcp</code> exposes{" "}
            <code>quasar_vault_status</code>,{" "}
            <code>quasar_encode_muxed_invoice</code>,{" "}
            <code>quasar_pay_muxed_invoice</code>,{" "}
            <code>quasar_fetch_http402_intelligence</code>, and{" "}
            <code>quasar_reconcile_tx</code> over JSON-RPC 2.0 stdio.
          </p>

          <div className="codebox">{mcpSnippet}</div>
        </div>

        {/* VERIFY LOCALLY */}
        <div className="panel" style={{ marginTop: 24 }}>
          <div className="panel-header">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Terminal size={18} color="#ffffff" />
              <h2 className="card-title" style={{ marginBottom: 0 }}>
                Verify Locally In Five Commands
              </h2>
            </div>
            <span className="badge">Apache 2.0</span>
          </div>
          <div className="codebox">{`# 0. Read-only verification of all submitted contracts, WASM hashes, SEP-40 state & 17 Testnet txs
npm install && npm run verify:proofs

# 1. Run all 65 Soroban unit, adversarial security & proptest fuzz tests
cargo test --workspace

# 2. Build optimized Protocol 30 WASM binaries
stellar contract build --optimize

# 3. Verify HTTP 402 RPC escrow + KV binding, Fee-Bump relayer & repo-local MCP server
npm run typecheck && npm run test:mpp && npm run test:mcp

# 4. Deploy fresh v3 contracts and run all 17 live Testnet proofs
npm run demo

# 5. Launch web app + local HTTP 402 MPP & gasless sponsor server
npm run web`}</div>
        </div>
      </div>
    </main>
  );
};
