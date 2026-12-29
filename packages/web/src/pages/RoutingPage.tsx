import React, { useEffect, useState } from "react";
import { StrKey, encodeMuxedContractAddress } from "@stellar/stellar-sdk";
import {
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  GitBranch,
  Loader2,
  Plus,
  QrCode,
} from "lucide-react";
import { RoutePath } from "../components/Navbar";
import { LiveVaultBar } from "../components/LiveVaultBar";
import { QrCodeSvg } from "../components/QrCodeSvg";
import { useSandbox } from "../context/SandboxContext";
import { DeploymentManifest } from "./ProofsPage";
import { MuxedTransferReceipt } from "../../../../packages/sdk/src/index";

const EXPLORER = "https://stellar.expert/explorer/testnet";

interface RoutingPageProps {
  onNavigate: (route: RoutePath) => void;
  deployment: DeploymentManifest | null;
}

const SAMPLE_INVOICES = [
  { id: "42", vendorDept: "Cloud GPU Inference Cluster", usdc: "1.00", xlm: "0.50" },
  { id: "108", vendorDept: "Global Contractor Payroll", usdc: "2.50", xlm: "0.50" },
  { id: "9001", vendorDept: "Reflector FX & Risk Feed", usdc: "1.50", xlm: "0.50" },
  { id: "7777", vendorDept: "Soroban Security Audit Retainer", usdc: "5.00", xlm: "0.50" },
];

export const RoutingPage: React.FC<RoutingPageProps> = ({
  onNavigate,
  deployment,
}) => {
  const {
    session,
    selectedAsset,
    setSelectedAsset,
    busyStep,
    busyAction,
    paidInvoices,
    payMuxedInvoiceOnChain,
  } = useSandbox();

  const defaultContract =
    session?.vendorContractId ||
    deployment?.contracts.vendorContract ||
    "CAZG2LQ5XFMA6DFLXZ6AMKH34B4UK2RVURHN6BASMB5U6ELIFCY7PJXD";

  const [contractId, setContractId] = useState(defaultContract);
  const [virtualId, setVirtualId] = useState("42");
  const [customAmount, setCustomAmount] = useState("1.00");
  const [customLabel, setCustomLabel] = useState("Cloud GPU Inference Cluster");
  const [encoded, setEncoded] = useState<{
    wAddress: string;
    baseContract: string;
    decodedId: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);
  const [copiedW, setCopiedW] = useState<string | null>(null);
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
    const matched = SAMPLE_INVOICES.find((i) => i.id === virtualId);
    if (matched) {
      setCustomAmount(selectedAsset === "USDC" ? matched.usdc : matched.xlm);
      setCustomLabel(matched.vendorDept);
    }
  }, [selectedAsset, virtualId]);

  useEffect(() => {
    if (!contractId) return;
    try {
      const idBig = BigInt(virtualId || "0");
      if (idBig < 0n || idBig > 18446744073709551615n) {
        throw new Error("Invoice ID must fit in an unsigned 64-bit integer.");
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

  async function handlePayInvoiceId(idStr: string, amountUnits?: string) {
    const base = contractId || defaultContract;
    if (!base) return;
    setVirtualId(idStr);
    const stroops = amountUnits
      ? BigInt(Math.round(Number(amountUnits) * 1e7))
      : undefined;
    const res = await payMuxedInvoiceOnChain(
      base,
      BigInt(idStr),
      selectedAsset,
      stroops
    );
    setLiveReceipt({ txHash: res.txHash, receipt: res.receipt });
  }

  function buildPayCheckoutUrl(
    idStr: string,
    label: string,
    amountUnits: string
  ) {
    const base = contractId || defaultContract;
    const w = base ? encodeMuxedContractAddress(base, idStr) : "";
    const vaultId =
      session?.accountContractId || deployment?.contracts.quasarAccount || "";
    return `${window.location.origin}/pay?w=${encodeURIComponent(
      w
    )}&invoice=${encodeURIComponent(idStr)}&amount=${encodeURIComponent(
      amountUnits
    )}&asset=${selectedAsset}&label=${encodeURIComponent(label)}${
      vaultId ? `&vault=${encodeURIComponent(vaultId)}` : ""
    }`;
  }

  function exportReconciledLedger(format: "csv" | "json") {
    const liveRows = Object.values(paidInvoices).map((p) => ({
      invoiceId: p.invoiceId,
      toMuxedId: p.reconciledMuxedId ?? p.invoiceId,
      asset: p.asset ?? "XLM",
      amount: p.amountXlm,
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
              asset: "XLM",
              amount: deployment.muxedExample.reconciledAmountStroops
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
            "invoice_id,to_muxed_id,asset,amount,ledger,muxed_address,tx_hash,source",
            ...rows.map((r) =>
              [
                r.invoiceId,
                r.toMuxedId,
                r.asset,
                r.amount,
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

  const activeCheckoutUrl = encoded
    ? buildPayCheckoutUrl(encoded.decodedId, customLabel, customAmount)
    : "";

  return (
    <main id="main-content" className="console-content">
      <div className="page-header">
        <div className="eyebrow">
          <span className="eyebrow-ring" />
          CAP-0084 Virtual Invoicing · Zero Extra Contract Deployments
        </div>
        <h1 className="page-heading">Invoices (W…) &amp; Reconciliation</h1>
        <p className="body-text" style={{ maxWidth: 680 }}>
          Generate unlimited virtual <code>W…</code> invoice addresses under one
          Soroban vendor contract, share standalone <code>/pay</code> QR
          checkouts for external customers, and export auto-reconciled CFO
          ledgers.
        </p>
      </div>

      <LiveVaultBar deployment={deployment} />

      {/* 2-COLUMN SPLIT (40% CREATE & QR / 60% CFO RECONCILIATION LEDGER) */}
      <section
        id="tour-routing"
        className="grid-40-60 tour-target"
        style={{ marginBottom: 16 }}
      >
        {/* LEFT (40%): CREATE INVOICE & LIVE QR PREVIEW */}
        <div className="panel-elevated">
          <div className="panel-header">
            <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
              <QrCode size={17} color="#38bdf8" />
              <h2 className="card-title" style={{ marginBottom: 0 }}>
                Create &amp; Share Invoice
              </h2>
            </div>
            <div className="segmented-bar">
              {(["USDC", "XLM"] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  className={`segmented-btn ${selectedAsset === code ? "active" : ""}`}
                  onClick={() => setSelectedAsset(code)}
                >
                  {code}
                </button>
              ))}
            </div>
          </div>

          <div className="grid-2" style={{ gap: 10 }}>
            <div className="field" style={{ marginBottom: 10 }}>
              <label htmlFor="virtual-id-input">Invoice ID (u64)</label>
              <input
                id="virtual-id-input"
                value={virtualId}
                onChange={(e) => setVirtualId(e.target.value.trim())}
              />
            </div>

            <div className="field" style={{ marginBottom: 10 }}>
              <label htmlFor="invoice-amount-create">
                Amount ({selectedAsset})
              </label>
              <input
                id="invoice-amount-create"
                value={customAmount}
                onChange={(e) => setCustomAmount(e.target.value)}
              />
            </div>
          </div>

          <div className="preset-row" style={{ marginBottom: 14 }}>
            {SAMPLE_INVOICES.map((inv) => (
              <button
                key={inv.id}
                type="button"
                className={`preset-chip ${virtualId === inv.id ? "active" : ""}`}
                onClick={() => {
                  setVirtualId(inv.id);
                  setCustomAmount(selectedAsset === "USDC" ? inv.usdc : inv.xlm);
                  setCustomLabel(inv.vendorDept);
                }}
              >
                #{inv.id}
              </button>
            ))}
          </div>

          {error && <div className="badge red">{error}</div>}

          {encoded && activeCheckoutUrl && (
            <>
              <div style={{ textAlign: "center", margin: "12px 0 14px" }}>
                <QrCodeSvg value={activeCheckoutUrl} size={160} />
              </div>

              <div className="kv" style={{ marginBottom: 12 }}>
                <span className="kv-label">W… Address</span>
                <span className="mono">
                  {encoded.wAddress.slice(0, 14)}…{encoded.wAddress.slice(-10)}
                </span>
              </div>

              <div className="cta-row" style={{ marginTop: 10 }}>
                <button
                  className="btn-primary-pill"
                  disabled={!session || Boolean(busyStep)}
                  onClick={() =>
                    handlePayInvoiceId(encoded.decodedId, customAmount).catch(
                      () => {}
                    )
                  }
                >
                  {busyAction === `invoice-${encoded.decodedId}`
                    ? `Paying #${encoded.decodedId}…`
                    : `Pay ${customAmount} ${selectedAsset} (#${encoded.decodedId})`}
                  <span className="btn-plus-disc" aria-hidden="true">
                    {busyAction === `invoice-${encoded.decodedId}` ? (
                      <Loader2 size={14} className="spin" />
                    ) : (
                      <Plus size={14} strokeWidth={2.5} />
                    )}
                  </span>
                </button>

                <button
                  type="button"
                  className="btn-glass-pill"
                  onClick={() => {
                    navigator.clipboard?.writeText(activeCheckoutUrl);
                    setCopiedShare(true);
                    setTimeout(() => setCopiedShare(false), 2000);
                  }}
                >
                  {copiedShare ? (
                    <ClipboardCheck size={14} />
                  ) : (
                    <Copy size={14} />
                  )}
                  {copiedShare ? "Copied /pay Link" : "Copy /pay Link"}
                </button>

                <a
                  className="btn-glass-pill"
                  href={activeCheckoutUrl}
                  onClick={(e) => {
                    e.preventDefault();
                    const u = new URL(activeCheckoutUrl);
                    window.history.pushState({}, "", `${u.pathname}${u.search}`);
                    onNavigate("/pay");
                  }}
                >
                  Open Checkout Page <ExternalLink size={13} />
                </a>
              </div>
            </>
          )}
        </div>

        {/* RIGHT (60%): CFO VIRTUAL INVOICE RECONCILIATION LEDGER */}
        <div className="panel">
          <div className="panel-header">
            <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
              <FileSpreadsheet size={17} color="#38bdf8" />
              <h2 className="card-title" style={{ marginBottom: 0 }}>
                Reconciled CFO Invoice Ledger
              </h2>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="preset-chip"
                onClick={() => exportReconciledLedger("csv")}
              >
                <Download size={12} /> Export CSV
              </button>
              <button
                type="button"
                className="preset-chip"
                onClick={() => exportReconciledLedger("json")}
              >
                <Download size={12} /> Export JSON
              </button>
            </div>
          </div>

          <p className="body-text" style={{ marginBottom: 14, fontSize: "0.84rem" }}>
            All invoices share base vendor contract{" "}
            <code>
              {defaultContract.slice(0, 8)}…{defaultContract.slice(-6)}
            </code>
            . Submitted CLI proof settled Invoice #42 at <code>0.50 XLM</code>{" "}
            (ledger #6447695); this live ledger defaults to{" "}
            <code>1.00 USDC</code> / <code>0.50 XLM</code>.
          </p>

          <div className="invoice-table">
            {SAMPLE_INVOICES.map((inv) => {
              const base = contractId || defaultContract;
              const invAmount = selectedAsset === "USDC" ? inv.usdc : inv.xlm;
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
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        flexWrap: "wrap",
                      }}
                    >
                      <strong className="mono">INVOICE #{inv.id}</strong>
                      <span style={{ fontSize: "0.88rem" }}>{inv.vendorDept}</span>
                      <span className="badge telemetry">
                        {invAmount} {selectedAsset}
                      </span>
                    </div>
                    {wPreview && (
                      <div
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          marginTop: 3,
                        }}
                      >
                        <span
                          className="mono"
                          style={{ color: "var(--subtle)", fontSize: "0.74rem" }}
                        >
                          {wPreview.slice(0, 18)}…{wPreview.slice(-12)}
                        </span>
                        <button
                          type="button"
                          className="preset-chip"
                          style={{ padding: "2px 7px", fontSize: "0.68rem" }}
                          onClick={() => {
                            navigator.clipboard?.writeText(wPreview);
                            setCopiedW(inv.id);
                            setTimeout(() => setCopiedW(null), 1500);
                          }}
                        >
                          {copiedW === inv.id ? "Copied" : "Copy W…"}
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="invoice-actions">
                    <button
                      type="button"
                      className="preset-chip"
                      onClick={() => {
                        setVirtualId(inv.id);
                        setCustomAmount(invAmount);
                        setCustomLabel(inv.vendorDept);
                      }}
                      title="Load into QR checkout preview on the left"
                    >
                      <QrCode size={12} /> Share / QR
                    </button>

                    {paid ? (
                      <>
                        <span className="badge green">
                          PAID ({paid.amountXlm} {paid.asset ?? "XLM"}) ·
                          to_muxed_id={paid.reconciledMuxedId}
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
                      <button
                        className="preset-chip active"
                        disabled={!session || Boolean(busyStep)}
                        onClick={() =>
                          handlePayInvoiceId(inv.id, invAmount).catch(() => {})
                        }
                      >
                        {busyAction === `invoice-${inv.id}` ? (
                          <>
                            <Loader2 size={12} className="spin" /> Paying…
                          </>
                        ) : (
                          `Pay Live (${selectedAsset})`
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {liveReceipt && (
            <div className="kv-list" style={{ marginTop: 14 }}>
              <div className="kv" style={{ borderColor: "rgba(74,222,128,0.4)" }}>
                <span className="kv-label" style={{ color: "#86efac" }}>
                  <CheckCircle2
                    size={14}
                    style={{ verticalAlign: "middle", marginRight: 6 }}
                  />
                  Latest Reconciled SAC Event
                </span>
                <span className="badge green">
                  {liveReceipt.receipt
                    ? `to_muxed_id=${liveReceipt.receipt.toMuxedId.toString()} · Ledger #${liveReceipt.receipt.ledger}`
                    : "CONFIRMED"}
                </span>
              </div>
              <div className="kv">
                <span className="kv-label">Transaction</span>
                <a
                  className="explorer-link"
                  href={`${EXPLORER}/tx/${liveReceipt.txHash}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {liveReceipt.txHash.slice(0, 12)}…
                  {liveReceipt.txHash.slice(-8)} <ExternalLink size={12} />
                </a>
              </div>
            </div>
          )}

          {!session && (
            <div className="inline-hint">
              <span>
                Deploy a live vault above to settle invoices from your Agent key,
                or click <strong>Open Checkout Page</strong> on the left to pay
                as an external customer with zero Quasar account.
              </span>
            </div>
          )}
        </div>
      </section>

      {/* COLLAPSIBLE RAW W... ENCODER / DECODER DRAWER */}
      <details className="proto-drawer">
        <summary>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}>
            <GitBranch size={16} color="#38bdf8" />
            <span>Custom CAP-0084 W… StrKey Encoder &amp; Decoder (40-byte C + u64)</span>
          </span>
          <ChevronDown size={16} className="drawer-caret" />
        </summary>
        <div className="proto-drawer-body">
          <div className="field">
            <label htmlFor="contract-input">Base Soroban Contract ID (C…)</label>
            <input
              id="contract-input"
              value={contractId}
              placeholder="C..."
              onChange={(e) => setContractId(e.target.value.trim())}
            />
          </div>
          {encoded && (
            <div className="kv-list">
              <div className="kv">
                <span className="kv-label">Encoded W… Address</span>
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
        </div>
      </details>
    </main>
  );
};
