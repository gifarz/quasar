import React, { useEffect, useState } from "react";
import { StrKey, encodeMuxedContractAddress } from "@stellar/stellar-sdk";
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  GitBranch,
  Loader2,
  Plus,
} from "lucide-react";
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

const SAMPLE_INVOICES = [
  { id: "42", vendorDept: "Cloud GPU Inference Cluster", amount: "0.50 XLM" },
  { id: "108", vendorDept: "Global Contractor Payroll", amount: "0.50 XLM" },
  { id: "9001", vendorDept: "Quantum Risk Data Feed", amount: "0.50 XLM" },
  { id: "7777", vendorDept: "Soroban Security Audit Retainer", amount: "0.50 XLM" },
];

export const RoutingPage: React.FC<RoutingPageProps> = ({
  onNavigate,
  deployment,
}) => {
  const { session, busyStep, busyAction, paidInvoices, payMuxedInvoiceOnChain } =
    useSandbox();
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

  async function handlePayInvoiceId(idStr: string) {
    const base = contractId || defaultContract;
    if (!base) return;
    setVirtualId(idStr);
    const res = await payMuxedInvoiceOnChain(base, BigInt(idStr));
    setLiveReceipt({ txHash: res.txHash, receipt: res.receipt });
  }

  function exportReconciledLedger(format: "csv" | "json") {
    const liveRows = Object.values(paidInvoices).map((p) => ({
      invoiceId: p.invoiceId,
      toMuxedId: p.reconciledMuxedId ?? p.invoiceId,
      amountXlm: p.amountXlm,
      ledger: p.ledger ?? null,
      muxedAddress: p.muxedAddress,
      txHash: p.txHash,
      source: "live-session",
    }));
    const rows =
      liveRows.length > 0
        ? liveRows
        : deployment?.muxedExample
        ? [
            {
              invoiceId: deployment.muxedExample.virtualId,
              toMuxedId: deployment.muxedExample.virtualId,
              amountXlm: deployment.muxedExample.reconciledAmountStroops
                ? (
                    Number(deployment.muxedExample.reconciledAmountStroops) / 1e7
                  ).toFixed(2)
                : "0.50",
              ledger: deployment.muxedExample.reconciledLedger ?? null,
              muxedAddress: deployment.muxedExample.invoice42,
              txHash: deployment.transactions.agentMuxedPayment ?? "",
              source: "reference-deployment",
            },
          ]
        : [];
    const content =
      format === "json"
        ? JSON.stringify(rows, null, 2)
        : [
            "invoice_id,to_muxed_id,amount_xlm,ledger,muxed_address,tx_hash,source",
            ...rows.map((r) =>
              [
                r.invoiceId,
                r.toMuxedId,
                r.amountXlm,
                r.ledger ?? "",
                r.muxedAddress,
                r.txHash,
                r.source,
              ].join(",")
            ),
          ].join("\n");
    const blob = new Blob([content], {
      type: format === "json" ? "application/json" : "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `quasar-reconciled-invoices.${format}`;
    a.click();
    URL.revokeObjectURL(url);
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
            Route unlimited virtual invoices through one Soroban contract using
            Protocol 30 <code>W...</code> addresses. Quasar de-muxes the base{" "}
            <code>C...</code> address inside its spend firewall and reconciles
            the on-chain <code>to_muxed_id</code> SAC event automatically.
          </p>
        </div>

        <LiveVaultBar deployment={deployment} />

        {/* CFO VIRTUAL INVOICE RECONCILIATION TABLE */}
        <div id="tour-routing" className="panel tour-target" style={{ marginBottom: 24 }}>
          <div className="panel-header">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <FileSpreadsheet size={18} color="#ffffff" />
              <h2 className="card-title" style={{ marginBottom: 0 }}>
                CFO Virtual Invoice Reconciliation Ledger
              </h2>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="preset-chip"
                onClick={() => exportReconciledLedger("csv")}
              >
                <Download size={12} style={{ verticalAlign: "middle", marginRight: 5 }} />
                Export CSV
              </button>
              <button
                type="button"
                className="preset-chip"
                onClick={() => exportReconciledLedger("json")}
              >
                <Download size={12} style={{ verticalAlign: "middle", marginRight: 5 }} />
                Export JSON
              </button>
              <span className="badge">Zero Extra Contract Deployments</span>
            </div>
          </div>

          <p className="body-text" style={{ marginBottom: 16 }}>
            All 4 invoices below share the exact same base vendor contract{" "}
            {defaultContract ? (
              <code>
                {defaultContract.slice(0, 8)}...{defaultContract.slice(-6)}
              </code>
            ) : null}{" "}
            with distinct 64-bit virtual IDs. Click pay on any row to settle via
            your scoped Agent key and verify its <code>to_muxed_id</code> event
            on Stellar Testnet.
          </p>

          <div className="invoice-table">
            {SAMPLE_INVOICES.map((inv) => {
              const base = contractId || defaultContract;
              let wPreview = "";
              try {
                if (base) wPreview = encodeMuxedContractAddress(base, inv.id);
              } catch {
                wPreview = "";
              }
              const paid = paidInvoices[inv.id];

              return (
                <div className="invoice-row" key={inv.id}>
                  <div className="invoice-meta">
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      <strong className="mono">INVOICE #{inv.id}</strong>
                      <span>{inv.vendorDept}</span>
                      <span className="badge">{inv.amount}</span>
                    </div>
                    {wPreview && (
                      <div className="mono" style={{ color: "var(--subtle)", fontSize: "0.75rem", marginTop: 4 }}>
                        {wPreview.slice(0, 22)}...{wPreview.slice(-14)}
                      </div>
                    )}
                  </div>

                  <div className="invoice-actions">
                    {paid ? (
                      <>
                        <span className="badge green">
                          PAID · to_muxed_id={paid.reconciledMuxedId}
                          {paid.ledger ? ` · #${paid.ledger}` : ""}
                        </span>
                        <a
                          className="explorer-link"
                          href={`${EXPLORER}/tx/${paid.txHash}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Tx <ExternalLink size={12} />
                        </a>
                      </>
                    ) : (
                      <>
                        <span className="badge">UNPAID</span>
                        <button
                          className="preset-chip"
                          disabled={!session || Boolean(busyStep)}
                          onClick={() => handlePayInvoiceId(inv.id).catch(() => {})}
                        >
                          {busyAction === `invoice-${inv.id}` ? (
                            <>
                              <Loader2
                                size={12}
                                className="spin"
                                style={{ verticalAlign: "middle", marginRight: 5 }}
                              />
                              Paying…
                            </>
                          ) : (
                            "Pay Live"
                          )}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {!session && (
            <div className="inline-hint">
              <span>Deploy a live Testnet vault above to pay &amp; reconcile W… invoices.</span>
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

        {/* CUSTOM ENCODER & DECODER */}
        <div className="panel">
          <div className="panel-header">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <GitBranch size={18} color="#ffffff" />
              <h2 className="card-title" style={{ marginBottom: 0 }}>
                Custom CAP-0084 W... Encoder, Decoder & Payer
              </h2>
            </div>
            <span className="badge">40 byte StrKey: C + u64</span>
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
              onClick={() =>
                encoded &&
                handlePayInvoiceId(encoded.decodedId).catch(() => {})
              }
            >
              {busyAction === `invoice-${encoded?.decodedId ?? virtualId}`
                ? `Paying Invoice #${encoded?.decodedId ?? virtualId}…`
                : `Pay 0.5 XLM to Invoice #${encoded?.decodedId ?? virtualId} On Testnet`}
              <span className="btn-plus-disc" aria-hidden="true">
                {busyAction === `invoice-${encoded?.decodedId ?? virtualId}` ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <Plus size={15} strokeWidth={2.5} />
                )}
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
                  Reconciled SAC Event Payload
                </span>
                <span className="badge green">
                  {liveReceipt.receipt
                    ? `topics=["transfer"] · data.to_muxed_id=${liveReceipt.receipt.toMuxedId.toString()} · ${(Number(liveReceipt.receipt.amount) / 1e7).toFixed(2)} XLM · Ledger #${liveReceipt.receipt.ledger}`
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
        </div>
      </div>
    </main>
  );
};
