import React, { useEffect, useState } from "react";
import { StrKey, encodeMuxedContractAddress } from "@stellar/stellar-sdk";
import { ArrowLeft, CheckCircle2, ExternalLink, GitBranch, Plus } from "lucide-react";
import { RoutePath } from "../components/Navbar";
import { LiveVaultBar } from "../components/LiveVaultBar";
import { useSandbox } from "../context/SandboxContext";
import { DeploymentManifest } from "./ProofsPage";
import { MuxedTransferReceipt } from "../../../../packages/sdk/src/index";

const EXPLORER = "https://stellar.expert/explorer/testnet";

interface RoutingPageProps {
  onNavigate: (route: RoutePath) => void;
  deployment: DeploymentManifest | null;
}

export const RoutingPage: React.FC<RoutingPageProps> = ({
  onNavigate,
  deployment,
}) => {
  const { session, busyStep, payMuxedInvoiceOnChain } = useSandbox();
  const defaultContract =
    session?.vendorContractId || deployment?.contracts.vendorContract || "";

  const [contractId, setContractId] = useState(defaultContract);
  const [virtualId, setVirtualId] = useState("42");
  const [encoded, setEncoded] = useState<{
    wAddress: string;
    baseContract: string;
    decodedId: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [liveReceipt, setLiveReceipt] = useState<{
    txHash: string;
    receipt: MuxedTransferReceipt | null;
  } | null>(null);

  useEffect(() => {
    if (defaultContract && !contractId) {
      setContractId(defaultContract);
    }
  }, [defaultContract, contractId]);

  useEffect(() => {
    if (!contractId) return;
    try {
      const idBig = BigInt(virtualId || "0");
      if (idBig < 0n || idBig > 18446744073709551615n) {
        throw new Error("Invoice ID must fit in an unsigned 64 bit integer.");
      }
      const wAddress = encodeMuxedContractAddress(contractId, idBig.toString());
      const raw = StrKey.decodeMuxedContract(wAddress);
      const baseContract = StrKey.encodeContract(raw.subarray(0, 32));
      const decodedId = new DataView(raw.buffer, raw.byteOffset + 32, 8)
        .getBigUint64(0, false)
        .toString();
      setEncoded({ wAddress, baseContract, decodedId });
      setError(null);
    } catch (err) {
      setEncoded(null);
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [contractId, virtualId]);

  async function handleLivePay() {
    if (!encoded) return;
    const res = await payMuxedInvoiceOnChain(
      encoded.baseContract,
      BigInt(encoded.decodedId)
    );
    setLiveReceipt({ txHash: res.txHash, receipt: res.receipt });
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
            CAP-0084 · Muxed Contract Addresses & Reconciliation
          </div>
          <h1 className="page-heading">Smart Invoicing & W Routing</h1>
          <p className="lead">
            Protocol 30 introduces W addresses that combine one Soroban contract
            with a 64 bit virtual ID. Pay any virtual invoice live on Stellar
            Testnet and watch Quasar reconcile the on-chain{" "}
            <code>to_muxed_id</code> event automatically.
          </p>
        </div>

        <LiveVaultBar deployment={deployment} />

        <div className="panel">
          <div className="panel-header">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <GitBranch size={18} color="#ffffff" />
              <h2 className="card-title" style={{ marginBottom: 0 }}>
                Live W Address Encoder, Payer & Event Reconciler
              </h2>
            </div>
            <span className="badge">40 byte StrKey: C + u64</span>
          </div>

          <div className="preset-row">
            <button className="preset-chip" onClick={() => setVirtualId("42")}>
              Invoice #42
            </button>
            <button className="preset-chip" onClick={() => setVirtualId("108")}>
              Payroll #108
            </button>
            <button className="preset-chip" onClick={() => setVirtualId("9001")}>
              AI Compute #9001
            </button>
            <button className="preset-chip" onClick={() => setVirtualId("7777")}>
              Vendor Sub-Ledger #7777
            </button>
          </div>

          <div className="field">
            <label htmlFor="contract-input">Base Soroban Contract ID (C...)</label>
            <input
              id="contract-input"
              value={contractId}
              placeholder="C..."
              onChange={(e) => setContractId(e.target.value.trim())}
            />
          </div>

          <div className="field">
            <label htmlFor="virtual-id-input">
              Virtual Invoice or Department ID (u64)
            </label>
            <input
              id="virtual-id-input"
              value={virtualId}
              onChange={(e) => setVirtualId(e.target.value.trim())}
            />
          </div>

          {error && <div className="badge red">{error}</div>}

          {encoded && (
            <div className="kv-list">
              <div className="kv">
                <span className="kv-label">Encoded W Address</span>
                <span className="mono">{encoded.wAddress}</span>
              </div>
              <div className="kv">
                <span className="kv-label">Decoded Base Contract</span>
                <span className="mono">{encoded.baseContract}</span>
              </div>
              <div className="kv">
                <span className="kv-label">Decoded Virtual ID</span>
                <span className="badge green">#{encoded.decodedId}</span>
              </div>
            </div>
          )}

          <div className="cta-row" style={{ marginTop: 20 }}>
            <button
              className="btn-primary-pill"
              disabled={!session || !encoded || Boolean(busyStep)}
              onClick={() => handleLivePay().catch(() => {})}
            >
              Pay 0.5 XLM to Invoice #{encoded?.decodedId ?? virtualId} On Testnet
              <span className="btn-plus-disc" aria-hidden="true">
                <Plus size={15} strokeWidth={2.5} />
              </span>
            </button>
          </div>

          {liveReceipt && (
            <div className="kv-list" style={{ marginTop: 20 }}>
              <div className="kv">
                <span className="kv-label">
                  <CheckCircle2
                    size={14}
                    style={{ verticalAlign: "middle", marginRight: 6 }}
                  />
                  Live On-Chain SAC Event Reconciliation
                </span>
                <span className="badge green">
                  {liveReceipt.receipt
                    ? `INVOICE #${liveReceipt.receipt.toMuxedId.toString()} PAID · ${(Number(liveReceipt.receipt.amount) / 1e7).toFixed(2)} XLM · LEDGER #${liveReceipt.receipt.ledger}`
                    : "CONFIRMED ON-CHAIN"}
                </span>
              </div>
              <div className="kv">
                <span className="kv-label">Confirmed Testnet Transaction</span>
                <a
                  className="explorer-link"
                  href={`${EXPLORER}/tx/${liveReceipt.txHash}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {liveReceipt.txHash.slice(0, 12)}...
                  {liveReceipt.txHash.slice(-8)} <ExternalLink size={13} />
                </a>
              </div>
            </div>
          )}

          {deployment?.transactions.agentMuxedPayment && (
            <div className="kv-list" style={{ marginTop: 20 }}>
              <div className="kv">
                <span className="kv-label">
                  Reference Verified W Invoice #42 Payment (0.5 XLM)
                </span>
                <a
                  className="explorer-link"
                  href={`${EXPLORER}/tx/${deployment.transactions.agentMuxedPayment}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {deployment.transactions.agentMuxedPayment.slice(0, 12)}...
                  {deployment.transactions.agentMuxedPayment.slice(-8)}{" "}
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
