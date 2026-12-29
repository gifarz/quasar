import React, { useEffect, useMemo, useState } from "react";
import {
  Contract,
  Keypair,
  Networks,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
} from "@stellar/stellar-sdk";
import {
  CheckCircle2,
  ClipboardCheck,
  Copy,
  ExternalLink,
  Loader2,
  Plus,
  Wallet,
} from "lucide-react";
import { RoutePath } from "../components/Navbar";
import { QrCodeSvg } from "../components/QrCodeSvg";
import { useSandbox } from "../context/SandboxContext";
import { DeploymentManifest } from "./ProofsPage";
import {
  QuasarAssetCode,
  TREASURY_ASSETS,
  acquireTestnetUsdcViaDex,
  decodeMuxedContract,
  encodeMuxedContract,
  muxedAddressToScVal,
} from "../../../../packages/sdk/src/index";

const RPC_URL = "https://soroban-testnet.stellar.org";
const EXPLORER = "https://stellar.expert/explorer/testnet";
const DEFAULT_VENDOR =
  "CAZG2LQ5XFMA6DFLXZ6AMKH34B4UK2RVURHN6BASMB5U6ELIFCY7PJXD";

interface FreighterPayApi {
  requestAccess?: () => Promise<string | { address?: string; error?: string }>;
  signTransaction?: (
    xdr: string,
    opts?: { networkPassphrase?: string; address?: string }
  ) => Promise<string | { signedTxXdr?: string; error?: string }>;
}

interface PayInvoicePageProps {
  onNavigate: (route: RoutePath) => void;
  deployment: DeploymentManifest | null;
}

interface ReconciledMatch {
  txHash: string;
  ledger: number;
  amount: string;
  from: string;
  toMuxedId: string;
}

async function fundFriendbot(pub: string): Promise<void> {
  const res = await fetch(
    `https://friendbot.stellar.org/?addr=${encodeURIComponent(pub)}`
  );
  if (!res.ok) {
    const txt = await res.text();
    if (!txt.includes("createAccountAlreadyExist")) {
      throw new Error(`Friendbot failed (${res.status})`);
    }
  }
}

export const PayInvoicePage: React.FC<PayInvoicePageProps> = ({
  onNavigate,
  deployment,
}) => {
  const { session, payMuxedInvoiceOnChain } = useSandbox();

  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const fallbackVendor =
    session?.vendorContractId ||
    deployment?.contracts.vendorContract ||
    DEFAULT_VENDOR;

  const initialAsset: QuasarAssetCode =
    params.get("asset")?.toUpperCase() === "XLM" ? "XLM" : "USDC";
  const initialAmount =
    params.get("amount") || (initialAsset === "USDC" ? "1.00" : "0.50");
  const initialLabel = params.get("label") || "Cloud GPU Inference Cluster";
  const auditorVault =
    params.get("vault") ||
    session?.accountContractId ||
    deployment?.contracts.quasarAccount ||
    "";

  const resolved = useMemo(() => {
    const rawW = params.get("w")?.trim() || "";
    if (rawW && StrKey.isValidMuxedContract(rawW)) {
      try {
        const dec = decodeMuxedContract(rawW);
        return {
          wAddress: rawW,
          baseContract: dec.contractId,
          virtualId: dec.virtualId,
          valid: true,
        };
      } catch {
        // fallback below
      }
    }
    const invIdStr = params.get("invoice") || "42";
    const idBig = BigInt(/^\d+$/.test(invIdStr) ? invIdStr : "42");
    return {
      wAddress: encodeMuxedContract(fallbackVendor, idBig),
      baseContract: fallbackVendor,
      virtualId: idBig,
      valid: true,
    };
  }, [params, fallbackVendor]);

  const [asset, setAsset] = useState<QuasarAssetCode>(initialAsset);
  const [amount, setAmount] = useState<string>(initialAmount);
  const [busyMode, setBusyMode] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [paidMatch, setPaidMatch] = useState<ReconciledMatch | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [watching, setWatching] = useState(true);

  const assetInfo = TREASURY_ASSETS[asset];
  const shareUrl = `${window.location.origin}/pay?w=${encodeURIComponent(
    resolved.wAddress
  )}&invoice=${resolved.virtualId.toString()}&amount=${encodeURIComponent(
    amount
  )}&asset=${asset}&label=${encodeURIComponent(initialLabel)}${
    auditorVault ? `&vault=${encodeURIComponent(auditorVault)}` : ""
  }`;

  // Live Soroban SAC event watcher: flips to PAID automatically when `to_muxed_id` lands on-chain
  useEffect(() => {
    if (paidMatch) return;
    let cancelled = false;
    const server = new rpc.Server(RPC_URL);

    const checkEvents = async () => {
      try {
        const latest = await server.getLatestLedger();
        const startLedger = Math.max(1, latest.sequence - 2_500);
        const res = await server.getEvents({
          startLedger,
          filters: [
            {
              type: "contract",
              contractIds: [assetInfo.contractId],
            },
          ],
          limit: 50,
        });
        for (const ev of (res.events ?? []).reverse()) {
          const topics = (ev.topic ?? []).map((t) => scValToNative(t));
          if (
            topics[0] === "transfer" &&
            String(topics[2]) === resolved.baseContract
          ) {
            const data = ev.value ? scValToNative(ev.value) : null;
            if (
              data &&
              typeof data === "object" &&
              "to_muxed_id" in data &&
              BigInt((data as { to_muxed_id: bigint | number }).to_muxed_id) ===
                resolved.virtualId
            ) {
              const amtBig = BigInt(
                (data as { amount: bigint | number }).amount
              );
              if (!cancelled) {
                setPaidMatch({
                  txHash: ev.txHash,
                  ledger: ev.ledger,
                  amount: (Number(amtBig) / 1e7).toFixed(2),
                  from: String(topics[1]),
                  toMuxedId: resolved.virtualId.toString(),
                });
                setWatching(false);
              }
              return;
            }
          }
        }
      } catch {
        // Ignore transient polling hiccups
      }
    };

    checkEvents();
    const timer = window.setInterval(checkEvents, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [assetInfo.contractId, resolved.baseContract, resolved.virtualId, paidMatch]);

  async function submitSacTransferFromCustomer(
    customerAddress: string,
    signFn: (txXdr: string) => Promise<string>
  ): Promise<ReconciledMatch> {
    const server = new rpc.Server(RPC_URL);
    const source = await server.getAccount(customerAddress);
    const stroops = BigInt(Math.max(1, Math.round(Number(amount || "1") * 1e7)));
    const contract = new Contract(assetInfo.contractId);

    const tx = new TransactionBuilder(source, {
      fee: "1000000",
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(
        contract.call(
          "transfer",
          nativeToScVal(customerAddress, { type: "address" }),
          muxedAddressToScVal(resolved.wAddress),
          nativeToScVal(stroops, { type: "i128" })
        )
      )
      .setTimeout(60)
      .build();

    const sim = await server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) {
      throw new Error(`Transfer simulation failed: ${sim.error}`);
    }
    const assembled = rpc.assembleTransaction(tx, sim).build();
    const signedXdr = await signFn(assembled.toXDR());
    const signedTx = TransactionBuilder.fromXDR(signedXdr, Networks.TESTNET);

    const sent = await server.sendTransaction(signedTx);
    if (sent.status === "ERROR") {
      throw new Error("Soroban RPC rejected payment transaction");
    }

    for (let i = 0; i < 40; i++) {
      const got = await server.getTransaction(sent.hash);
      if (got.status === rpc.Api.GetTransactionStatus.SUCCESS) {
        return {
          txHash: sent.hash,
          ledger: got.ledger,
          amount: (Number(stroops) / 1e7).toFixed(2),
          from: customerAddress,
          toMuxedId: resolved.virtualId.toString(),
        };
      }
      if (got.status === rpc.Api.GetTransactionStatus.FAILED) {
        throw new Error(`Payment transaction ${sent.hash} failed on-chain`);
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
    throw new Error("Timed out confirming payment transaction");
  }

  async function handlePayWithFreighter() {
    setErrorMsg(null);
    setBusyMode("freighter");
    try {
      const freighter = (
        window as unknown as { freighterApi?: FreighterPayApi }
      ).freighterApi;
      if (!freighter?.requestAccess || !freighter?.signTransaction) {
        throw new Error(
          "Varial / Freighter extension not detected. Use 'Pay via External Testnet Customer Wallet' below (zero extension required)."
        );
      }
      setStatusMsg("Connecting Varial / Freighter wallet...");
      const access = await freighter.requestAccess();
      const addr = typeof access === "string" ? access : access?.address || "";
      if (!addr.startsWith("G")) {
        throw new Error("Wallet did not return a G... Stellar address.");
      }
      setStatusMsg(`Signing ${amount} ${asset} payment in Varial / Freighter...`);
      const match = await submitSacTransferFromCustomer(addr, async (xdr) => {
        const out = await freighter.signTransaction!(xdr, {
          networkPassphrase: Networks.TESTNET,
          address: addr,
        });
        const signed = typeof out === "string" ? out : out?.signedTxXdr || "";
        if (!signed) throw new Error("Transaction signature was cancelled.");
        return signed;
      });
      setPaidMatch(match);
      setWatching(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyMode(null);
      setStatusMsg(null);
    }
  }

  async function handlePayWithExternalCustomer() {
    setErrorMsg(null);
    setBusyMode("external");
    try {
      const customer = Keypair.random();
      setStatusMsg("Funding fresh external customer wallet via Friendbot...");
      await fundFriendbot(customer.publicKey());

      if (asset === "USDC") {
        const swapAmt = Math.max(Number(amount || "1") + 1, 5).toFixed(2);
        setStatusMsg(
          `Acquiring ${swapAmt} real Circle Testnet USDC via Stellar SDEX...`
        );
        await acquireTestnetUsdcViaDex(customer, swapAmt);
      }

      setStatusMsg(
        `Sending ${amount} ${asset} to W… Invoice #${resolved.virtualId}...`
      );
      const match = await submitSacTransferFromCustomer(
        customer.publicKey(),
        async (xdr) => {
          const parsed = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
          parsed.sign(customer);
          return parsed.toXDR();
        }
      );
      setPaidMatch(match);
      setWatching(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyMode(null);
      setStatusMsg(null);
    }
  }

  async function handlePayWithQuasarVault() {
    if (!session) return;
    setErrorMsg(null);
    setBusyMode("vault");
    try {
      const stroops = BigInt(Math.max(1, Math.round(Number(amount || "1") * 1e7)));
      setStatusMsg(
        `Paying ${amount} ${asset} from Quasar vault (${session.accountContractId.slice(
          0,
          8
        )}…)…`
      );
      const res = await payMuxedInvoiceOnChain(
        resolved.baseContract,
        resolved.virtualId,
        asset,
        stroops
      );
      setPaidMatch({
        txHash: res.txHash,
        ledger: res.receipt?.ledger ?? 0,
        amount: (Number(stroops) / 1e7).toFixed(2),
        from: session.accountContractId,
        toMuxedId: resolved.virtualId.toString(),
      });
      setWatching(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyMode(null);
      setStatusMsg(null);
    }
  }

  function handleCopyLink() {
    navigator.clipboard?.writeText(shareUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  }

  return (
    <main id="main-content" className="checkout-main">
      <div className="checkout-card">
        {/* Top Invoice Amount & Live Status */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 12,
            flexWrap: "wrap",
            marginBottom: 18,
          }}
        >
          <div>
            <div className="hero-metric-label">{initialLabel}</div>
            <h1
              className="tabular"
              style={{
                fontSize: "1.85rem",
                fontWeight: 600,
                letterSpacing: "-0.03em",
                marginTop: 4,
                lineHeight: 1.12,
              }}
            >
              Invoice #{resolved.virtualId.toString()} · {amount} {asset}
            </h1>
          </div>
          <span className={`badge ${paidMatch ? "green" : "telemetry"}`}>
            {paidMatch
              ? "PAID ON STELLAR TESTNET"
              : watching
              ? "LIVE RPC WATCH"
              : "UNPAID"}
          </span>
        </div>

        {/* Centered Crisp QR Code */}
        <div style={{ textAlign: "center", margin: "14px 0 18px" }}>
          <QrCodeSvg value={shareUrl} size={184} />
        </div>

        {/* Asset & Amount Selector (when unpaid) */}
        {!paidMatch && (
          <div className="grid-2" style={{ gap: 10, marginBottom: 10 }}>
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="pay-amount-input">Amount ({asset})</label>
              <input
                id="pay-amount-input"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                disabled={Boolean(busyMode)}
              />
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Settlement Asset</label>
              <div className="segmented-bar" style={{ height: 42 }}>
                {(["USDC", "XLM"] as QuasarAssetCode[]).map((code) => (
                  <button
                    key={code}
                    type="button"
                    style={{ flex: 1, justifyContent: "center" }}
                    className={`segmented-btn ${asset === code ? "active" : ""}`}
                    onClick={() => setAsset(code)}
                  >
                    {code}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Compact Destination Details */}
        <div className="kv-list" style={{ marginTop: 10 }}>
          <div className="kv">
            <span className="kv-label">CAP-0084 W… Address</span>
            <span className="mono">
              {resolved.wAddress.slice(0, 14)}…{resolved.wAddress.slice(-10)}
            </span>
          </div>
          <div className="kv">
            <span className="kv-label">Settlement SAC</span>
            <span className="mono">
              {assetInfo.name} ({assetInfo.contractId.slice(0, 6)}…
              {assetInfo.contractId.slice(-5)})
            </span>
          </div>
        </div>

        {statusMsg && (
          <div className="kv" style={{ marginTop: 12, borderColor: "rgba(56,189,248,0.35)" }}>
            <span className="kv-label" style={{ display: "inline-flex", gap: 7, alignItems: "center", color: "#38bdf8" }}>
              <Loader2 size={14} className="spin" /> Settling
            </span>
            <span className="mono">{statusMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div className="badge red" style={{ marginTop: 12, display: "inline-block" }}>
            {errorMsg}
          </div>
        )}

        {/* Paid Confirmation OR Action Buttons */}
        {paidMatch ? (
          <div className="kv-list" style={{ marginTop: 16 }}>
            <div
              className="kv"
              style={{
                borderColor: "rgba(74,222,128,0.48)",
                background: "rgba(74,222,128,0.08)",
              }}
            >
              <span className="kv-label" style={{ color: "#86efac", fontWeight: 600 }}>
                <CheckCircle2
                  size={15}
                  style={{ verticalAlign: "middle", marginRight: 6 }}
                />
                Reconciled On-Chain Event
              </span>
              <span className="badge green">
                {paidMatch.amount} {asset} · to_muxed_id={paidMatch.toMuxedId}
                {paidMatch.ledger ? ` · #${paidMatch.ledger}` : ""}
              </span>
            </div>
            <div className="kv">
              <span className="kv-label">Stellar Expert Receipt</span>
              <a
                className="explorer-link"
                href={`${EXPLORER}/tx/${paidMatch.txHash}`}
                target="_blank"
                rel="noreferrer"
              >
                {paidMatch.txHash.slice(0, 12)}…{paidMatch.txHash.slice(-8)}{" "}
                <ExternalLink size={12} />
              </a>
            </div>
          </div>
        ) : (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 10,
              marginTop: 18,
            }}
          >
            <button
              className="btn-primary-pill"
              style={{ width: "100%", justifyContent: "space-between" }}
              disabled={Boolean(busyMode)}
              onClick={() => handlePayWithFreighter()}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                {busyMode === "freighter" ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <Wallet size={15} />
                )}
                Pay With Varial / Freighter
              </span>
              <span className="btn-plus-disc" aria-hidden="true">
                <Plus size={14} strokeWidth={2.5} />
              </span>
            </button>

            <button
              className="btn-glass-pill"
              style={{ width: "100%", justifyContent: "center" }}
              disabled={Boolean(busyMode)}
              onClick={() => handlePayWithExternalCustomer()}
            >
              {busyMode === "external" && <Loader2 size={14} className="spin" />}
              {busyMode === "external"
                ? `Paying ${amount} ${asset}…`
                : `Pay ${amount} ${asset} (External Customer Wallet)`}
            </button>

            {session && (
              <button
                className="btn-glass-pill"
                style={{ width: "100%", justifyContent: "center" }}
                disabled={Boolean(busyMode)}
                onClick={() => handlePayWithQuasarVault()}
              >
                {busyMode === "vault" && <Loader2 size={14} className="spin" />}
                Pay From My Demo Sandbox Vault
              </button>
            )}
          </div>
        )}

        {/* Footer Utility Actions */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
            flexWrap: "wrap",
            marginTop: 18,
            paddingTop: 14,
            borderTop: "1px solid var(--border)",
          }}
        >
          <button type="button" className="preset-chip" onClick={handleCopyLink}>
            {copiedUrl ? <ClipboardCheck size={12} /> : <Copy size={12} />}
            {copiedUrl ? "Copied Checkout Link" : "Copy Checkout Link"}
          </button>

          {auditorVault && (
            <a
              className="preset-chip"
              href={`/proofs?vault=${encodeURIComponent(auditorVault)}`}
              onClick={(e) => {
                e.preventDefault();
                window.history.pushState(
                  {},
                  "",
                  `/proofs?vault=${encodeURIComponent(auditorVault)}`
                );
                onNavigate("/proofs");
              }}
            >
              Read-Only Auditor View <ExternalLink size={12} />
            </a>
          )}
        </div>
      </div>
    </main>
  );
};
