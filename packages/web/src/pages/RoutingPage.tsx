import React, { useEffect, useState } from "react";
import { StrKey, encodeMuxedContractAddress } from "@stellar/stellar-sdk";
import { ArrowLeft, ExternalLink, GitBranch } from "lucide-react";
import { RoutePath } from "../components/Navbar";

const EXPLORER = "https://stellar.expert/explorer/testnet";

interface RoutingPageProps {
  onNavigate: (route: RoutePath) => void;
  defaultContract: string;
  muxedTxHash?: string;
}

export const RoutingPage: React.FC<RoutingPageProps> = ({
  onNavigate,
  defaultContract,
  muxedTxHash,
}) => {
  const [contractId, setContractId] = useState(defaultContract);
  const [virtualId, setVirtualId] = useState("42");
  const [encoded, setEncoded] = useState<{
    wAddress: string;
    baseContract: string;
    decodedId: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <main id="main-content" className="page-wrap">
      <div className="container">
        <button className="back-btn" onClick={() => onNavigate("/")}>
          <ArrowLeft size={16} /> Back to Overview
        </button>

        <div className="page-header">
          <div className="eyebrow">
            <span className="eyebrow-ring" />
            CAP-0084 · Muxed Contract Addresses
          </div>
          <h1 className="page-heading">Smart Invoicing & W Routing</h1>
          <p className="lead">
            Protocol 30 introduces W addresses that combine one Soroban contract
            with a 64 bit virtual ID. Think of it like one corporate bank
            account with unlimited unique invoice reference numbers.
          </p>
        </div>

        <div className="grid-2" style={{ marginBottom: 32 }}>
          <div className="card">
            <h3 className="card-title">Zero extra contract deployments</h3>
            <p className="body-text">
              Vendors and treasuries issue deterministic W addresses for every
              customer, invoice, or department without paying rent for thousands
              of contracts.
            </p>
          </div>
          <div className="card">
            <h3 className="card-title">Firewall aware routing</h3>
            <p className="body-text">
              When an AI agent pays a W invoice address, Quasar extracts the
              underlying C contract automatically and checks it against the
              agent allowlist.
            </p>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <GitBranch size={18} color="#e7bd64" />
              <h2 className="card-title" style={{ marginBottom: 0 }}>
                Live W Address Encoder & Decoder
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

          {muxedTxHash && (
            <div className="kv-list" style={{ marginTop: 24 }}>
              <div className="kv">
                <span className="kv-label">
                  Verified On Chain W Invoice Payment (0.5 XLM)
                </span>
                <a
                  className="explorer-link"
                  href={`${EXPLORER}/tx/${muxedTxHash}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {muxedTxHash.slice(0, 12)}...{muxedTxHash.slice(-8)}{" "}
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
