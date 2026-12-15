import React from "react";
import { ArrowLeft, CheckCircle2, Cpu, ExternalLink, Terminal } from "lucide-react";
import { RoutePath } from "../components/Navbar";

const EXPLORER = "https://stellar.expert/explorer/testnet";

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
  return (
    <main id="main-content" className="page-wrap">
      <div className="container">
        <button className="back-btn" onClick={() => onNavigate("/")}>
          <ArrowLeft size={16} /> Back to Overview
        </button>

        <div className="page-header">
          <div className="eyebrow">
            <span className="eyebrow-ring" />
            On Chain Verification · Protocol 30
          </div>
          <h1 className="page-heading">Live Testnet Proofs & Builder Guide</h1>
          <p className="lead">
            Every contract and transaction below ran live on Stellar Testnet
            using Soroban SDK 30.0.0 and Stellar CLI 30.0.1. Click any ID to
            inspect it directly on Stellar Expert.
          </p>
        </div>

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
                {deployment ? `${Object.keys(deployment.transactions).length} Proofs` : "12 Proofs"}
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

        <div className="panel" style={{ marginTop: 24 }}>
          <div className="panel-header">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Terminal size={18} color="#ffffff" />
              <h2 className="card-title" style={{ marginBottom: 0 }}>
                Verify Locally In Four Commands
              </h2>
            </div>
            <span className="badge">Apache 2.0</span>
          </div>
          <div className="codebox">{`# 1. Run all 15 Soroban unit, security regression & proptest fuzz tests
cargo test --workspace

# 2. Build optimized Protocol 30 WASM binaries
stellar contract build --optimize

# 3. Deploy fresh contracts and run all 9 live Testnet proofs (12 txs)
npm install && npm run demo

# 4. Launch web app + local HTTP 402 MPP server (/api/mpp)
npm run web`}</div>
        </div>
      </div>
    </main>
  );
};
