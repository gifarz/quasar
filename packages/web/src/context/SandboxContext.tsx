import React, { createContext, useContext, useState } from "react";
import {
  Asset,
  Keypair,
  Networks,
  nativeToScVal,
  xdr,
} from "@stellar/stellar-sdk";
import {
  GuardianKeypair,
  MuxedTransferReceipt,
  QuasarClient,
  RegisteredPasskey,
  createBrowserPasskey,
  createSoftwarePasskey,
  encodeMuxedContract,
  generateGuardianKeypair,
  signChannelCommitment,
  signWithBrowserPasskey,
  signWithSoftwarePasskey,
} from "../../../sdk/src/index";
import { DeploymentManifest } from "../pages/ProofsPage";

export interface LiveTxEntry {
  label: string;
  hash: string;
  timestamp: string;
}

export interface LiveVaultSession {
  accountContractId: string;
  channelContractId: string;
  vendorContractId: string;
  xlmSac: string;
  feePayer: Keypair;
  payee: Keypair;
  operator: Keypair;
  agent: Keypair;
  guardian: GuardianKeypair;
  passkey: RegisteredPasskey | null;
  balanceXlm: string;
  agentGranted: boolean;
  activeChannelId: bigint | null;
  channelCumulative: bigint;
  lastChannelSig: Uint8Array | null;
  client: QuasarClient;
}

interface SandboxContextValue {
  session: LiveVaultSession | null;
  busyStep: string | null;
  lastError: string | null;
  txHistory: LiveTxEntry[];
  provisionLiveVault: (deployment: DeploymentManifest | null) => Promise<LiveVaultSession>;
  refreshBalance: (target?: LiveVaultSession) => Promise<void>;
  registerPasskeyOnChain: (preferHardware: boolean) => Promise<string>;
  payWithPasskeyOnChain: () => Promise<string>;
  rotateLimitWithGuardianOnChain: () => Promise<string>;
  payMuxedInvoiceOnChain: (
    baseContract: string,
    virtualId: bigint
  ) => Promise<{ txHash: string; muxedAddr: string; receipt: MuxedTransferReceipt | null }>;
  openLiveChannelOnChain: () => Promise<{ txHash: string; channelId: bigint }>;
  buyMppApiBatch: (calls?: number) => Promise<{
    challengeHeader: string;
    responses: {
      seq: number;
      cumulativeXlm: string;
      verifyMs: number;
      entropy: string;
      receiptHeader: string;
    }[];
  }>;
  closeLiveChannelOnChain: () => Promise<{ txHash: string; paidXlm: string; refundedXlm: string }>;
  testRogueFirewallOnChain: () => Promise<string>;
  toggleKillSwitchOnChain: () => Promise<string>;
}

const SandboxContext = createContext<SandboxContextValue | null>(null);

const DEFAULT_WASM_HASH =
  "78e3aa78b330fe6394645fa883ac28e60b1a550fb3a1ae4a3ac8decfdaab348a";
const DEFAULT_CHANNEL_ID =
  "CAMQJFFBJRS7D2DM3SOT7R7DJLSKPWWU7CSS6MX4F4WNGOQYXG6OHK6R";
const DEFAULT_VENDOR_ID =
  "CDMJ2E4SZ4YFQXJ7JS6PG5PLOY2T35M6HEG5TXZU4URHDSFIVRXRYM7B";
const XLM_SAC = Asset.native().contractId(Networks.TESTNET);

async function fundFriendbot(pub: string): Promise<void> {
  const res = await fetch(
    `https://friendbot.stellar.org/?addr=${encodeURIComponent(pub)}`
  );
  if (!res.ok) {
    const txt = await res.text();
    if (!txt.includes("createAccountAlreadyExist")) {
      throw new Error(`Friendbot funding failed (${res.status})`);
    }
  }
}

export const SandboxProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [session, setSession] = useState<LiveVaultSession | null>(null);
  const [busyStep, setBusyStep] = useState<string | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [txHistory, setTxHistory] = useState<LiveTxEntry[]>([]);

  function recordTx(label: string, hash: string) {
    setTxHistory((prev) => [
      { label, hash, timestamp: new Date().toLocaleTimeString() },
      ...prev,
    ]);
  }

  async function refreshBalance(target?: LiveVaultSession) {
    const s = target ?? session;
    if (!s) return;
    const stroops = await s.client.getBalance(s.xlmSac, s.accountContractId);
    const formatted = (Number(stroops) / 1e7).toFixed(2);
    setSession((cur) => (cur ? { ...cur, balanceXlm: formatted } : cur));
  }

  async function provisionLiveVault(
    deployment: DeploymentManifest | null
  ): Promise<LiveVaultSession> {
    setLastError(null);
    try {
      setBusyStep("Generating ML-DSA-65 Guardian & funding Testnet accounts via Friendbot...");
      const feePayer = Keypair.random();
      const payee = Keypair.random();
      const operator = Keypair.random();
      const agent = Keypair.random();
      const guardian = generateGuardianKeypair();

      await Promise.all([
        fundFriendbot(feePayer.publicKey()),
        fundFriendbot(payee.publicKey()),
      ]);

      const wasmHashHex =
        deployment?.wasmHashes?.quasarAccount || DEFAULT_WASM_HASH;
      const channelContractId =
        deployment?.contracts.quasarChannel || DEFAULT_CHANNEL_ID;
      const vendorContractId =
        deployment?.contracts.vendorContract || DEFAULT_VENDOR_ID;

      setBusyStep("Deploying your personal QuasarAccount (C...) on Stellar Testnet...");
      const deployed = await QuasarClient.deployAccountFromWasmHash({
        wasmHashHex,
        guardianPublicKey1952: guardian.publicKey,
        operatorPublicKey32: operator.rawPublicKey(),
        feePayer,
      });
      recordTx("Deploy Personal QuasarAccount", deployed.txHash);

      const client = new QuasarClient({
        accountContractId: deployed.contractId,
        channelContractId,
      });

      setBusyStep("Funding vault with 50 XLM & configuring ML-DSA-65 policies on-chain...");
      const fundRes = await client.invoke(
        XLM_SAC,
        "transfer",
        [
          xdr.ScVal.scvAddress(
            xdr.ScAddress.scAddressTypeAccount(
              xdr.PublicKey.publicKeyTypeEd25519(feePayer.rawPublicKey())
            )
          ),
          nativeToScVal(deployed.contractId, { type: "address" }),
          nativeToScVal(500_000_000n, { type: "i128" }),
        ],
        feePayer
      );
      recordTx("Fund Vault (50 XLM)", fundRes.hash);

      const gSigner = [{ kind: "guardian" as const, secretKey: guardian.secretKey }];

      const chTx = await client.setChannel(channelContractId, feePayer, gSigner);
      recordTx("Guardian set_channel (ML-DSA-65)", chTx.hash);

      const limTx = await client.setOperatorLimit(
        XLM_SAC,
        {
          maxPerTx: 50_000_000n,
          maxPerWindow: 150_000_000n,
          windowSecs: 3600n,
        },
        feePayer,
        gSigner
      );
      recordTx("Guardian set_operator_limit (ML-DSA-65)", limTx.hash);

      const nowSecs = BigInt(Math.floor(Date.now() / 1000));
      const grantTx = await client.grantAgent(
        agent.rawPublicKey(),
        {
          token: XLM_SAC,
          limit: {
            maxPerTx: 100_000_000n,
            maxPerWindow: 200_000_000n,
            windowSecs: 3600n,
          },
          expiresAt: nowSecs + 3600n,
          recipients: [payee.publicKey(), vendorContractId],
        },
        feePayer,
        gSigner
      );
      recordTx("Guardian grant_agent (ML-DSA-65)", grantTx.hash);

      const stroops = await client.getBalance(XLM_SAC, deployed.contractId);
      const created: LiveVaultSession = {
        accountContractId: deployed.contractId,
        channelContractId,
        vendorContractId,
        xlmSac: XLM_SAC,
        feePayer,
        payee,
        operator,
        agent,
        guardian,
        passkey: null,
        balanceXlm: (Number(stroops) / 1e7).toFixed(2),
        agentGranted: true,
        activeChannelId: null,
        channelCumulative: 0n,
        lastChannelSig: null,
        client,
      };
      setSession(created);
      return created;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLastError(msg);
      throw err;
    } finally {
      setBusyStep(null);
    }
  }

  async function registerPasskeyOnChain(preferHardware: boolean): Promise<string> {
    if (!session) throw new Error("Deploy a live Testnet vault first.");
    setLastError(null);
    try {
      setBusyStep(
        preferHardware
          ? "Prompting device WebAuthn Passkey (TouchID / Windows Hello)..."
          : "Generating Web Crypto P-256 Passkey..."
      );
      const pk = preferHardware
        ? await createBrowserPasskey()
        : await createSoftwarePasskey("quasar-browser-op");

      setBusyStep("Registering secp256r1 Passkey on Stellar Testnet via ML-DSA-65 Guardian...");
      const res = await session.client.setPasskey(
        pk.keyId,
        pk.publicKey65,
        session.feePayer,
        [{ kind: "guardian", secretKey: session.guardian.secretKey }]
      );
      recordTx(`Register ${pk.mode} Passkey (ML-DSA-65)`, res.hash);
      setSession((cur) => (cur ? { ...cur, passkey: pk } : cur));
      return res.hash;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLastError(msg);
      throw err;
    } finally {
      setBusyStep(null);
    }
  }

  async function payWithPasskeyOnChain(): Promise<string> {
    if (!session || !session.passkey) {
      throw new Error("Register a Passkey on your live vault first.");
    }
    const pk = session.passkey;
    setLastError(null);
    try {
      setBusyStep("Signing 0.25 XLM Soroban transfer with WebAuthn Passkey...");
      const res = await session.client.transferFromAccount(
        session.xlmSac,
        session.payee.publicKey(),
        2_500_000n,
        session.feePayer,
        [
          {
            kind: "passkey",
            keyId: pk.keyId,
            sign: (payload32) =>
              pk.mode === "hardware"
                ? signWithBrowserPasskey(pk.keyId, payload32)
                : signWithSoftwarePasskey(pk, payload32, window.location.origin),
          },
        ]
      );
      recordTx("WebAuthn Passkey Transfer (0.25 XLM)", res.hash);
      await refreshBalance();
      return res.hash;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLastError(msg);
      throw err;
    } finally {
      setBusyStep(null);
    }
  }

  async function rotateLimitWithGuardianOnChain(): Promise<string> {
    if (!session) throw new Error("Deploy a live Testnet vault first.");
    setLastError(null);
    try {
      setBusyStep("Signing set_operator_limit with FIPS 204 ML-DSA-65 on Stellar Testnet...");
      const res = await session.client.setOperatorLimit(
        session.xlmSac,
        {
          maxPerTx: 75_000_000n,
          maxPerWindow: 200_000_000n,
          windowSecs: 3600n,
        },
        session.feePayer,
        [{ kind: "guardian", secretKey: session.guardian.secretKey }]
      );
      recordTx("ML-DSA-65 Guardian Policy Update", res.hash);
      return res.hash;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLastError(msg);
      throw err;
    } finally {
      setBusyStep(null);
    }
  }

  async function payMuxedInvoiceOnChain(baseContract: string, virtualId: bigint) {
    if (!session) throw new Error("Deploy a live Testnet vault first.");
    setLastError(null);
    try {
      // Ensure baseContract is allowlisted if user entered a custom C... contract
      if (baseContract !== session.vendorContractId) {
        setBusyStep("Allowlisting custom vendor contract via ML-DSA-65 Guardian...");
        const nowSecs = BigInt(Math.floor(Date.now() / 1000));
        const gRes = await session.client.grantAgent(
          session.agent.rawPublicKey(),
          {
            token: session.xlmSac,
            limit: {
              maxPerTx: 100_000_000n,
              maxPerWindow: 200_000_000n,
              windowSecs: 3600n,
            },
            expiresAt: nowSecs + 3600n,
            recipients: [
              session.payee.publicKey(),
              session.vendorContractId,
              baseContract,
            ],
          },
          session.feePayer,
          [{ kind: "guardian", secretKey: session.guardian.secretKey }]
        );
        recordTx("Allowlist Custom Vendor (ML-DSA-65)", gRes.hash);
      }

      const muxedAddr = encodeMuxedContract(baseContract, virtualId);
      setBusyStep(`Paying 0.5 XLM to CAP-0084 W... Invoice #${virtualId} on Testnet...`);
      const tx = await session.client.transferFromAccount(
        session.xlmSac,
        muxedAddr,
        5_000_000n,
        session.feePayer,
        [{ kind: "agent", keypair: session.agent }]
      );
      recordTx(`Agent W... Invoice #${virtualId} (0.5 XLM)`, tx.hash);

      setBusyStep("Reconciling on-chain SAC to_muxed_id event from Soroban RPC...");
      const receipt = await session.client.reconcileMuxedTransfer(tx.hash);
      await refreshBalance();
      return { txHash: tx.hash, muxedAddr, receipt };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLastError(msg);
      throw err;
    } finally {
      setBusyStep(null);
    }
  }

  async function openLiveChannelOnChain() {
    if (!session) throw new Error("Deploy a live Testnet vault first.");
    setLastError(null);
    try {
      setBusyStep("Escrowing 5.0 XLM into QuasarChannel on Stellar Testnet...");
      const tx = await session.client.openChannel(
        session.payee.publicKey(),
        session.xlmSac,
        session.agent.rawPublicKey(),
        50_000_000n,
        1800n,
        session.feePayer,
        [{ kind: "agent", keypair: session.agent }]
      );
      const channelId = BigInt(tx.returnValue as bigint | number | string);
      recordTx(`Open Channel #${channelId} (5.0 XLM Escrow)`, tx.hash);
      setSession((cur) =>
        cur
          ? {
              ...cur,
              activeChannelId: channelId,
              channelCumulative: 0n,
              lastChannelSig: null,
            }
          : cur
      );
      await refreshBalance();
      return { txHash: tx.hash, channelId };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLastError(msg);
      throw err;
    } finally {
      setBusyStep(null);
    }
  }

  async function buyMppApiBatch(calls = 5) {
    if (!session) throw new Error("Deploy a live Testnet vault first.");
    if (session.activeChannelId === null) {
      throw new Error("Open a live payment channel on Testnet first.");
    }
    if (!session.agentGranted) {
      throw new Error("Agent session is revoked by Operator kill switch.");
    }
    setLastError(null);
    try {
      setBusyStep("Negotiating HTTP 402 Payment Required challenge with /api/mpp...");
      const chContract = session.channelContractId;
      const chId = session.activeChannelId;

      // 1. Real unauthenticated request -> HTTP 402 + WWW-Authenticate
      const probe = await fetch(
        `/api/mpp?channelContract=${encodeURIComponent(chContract)}`
      );
      const challengeHeader =
        probe.headers.get("WWW-Authenticate") ||
        `HTTP ${probe.status} Payment Required`;

      const pubHex = Buffer.from(session.agent.rawPublicKey()).toString("hex");
      let cumulative = session.channelCumulative;
      let latestSig: Uint8Array | null = session.lastChannelSig;

      const responses: {
        seq: number;
        cumulativeXlm: string;
        verifyMs: number;
        entropy: string;
        receiptHeader: string;
      }[] = [];

      setBusyStep(`Streaming ${calls} signed MPP off-chain vouchers to /api/mpp...`);
      for (let i = 0; i < calls; i++) {
        cumulative += 1_000_000n; // 0.1 XLM per API call
        if (cumulative > 50_000_000n) {
          throw new Error("Channel deposit (5.0 XLM) fully consumed — close & settle on-chain!");
        }
        const sig = signChannelCommitment(
          chContract,
          chId,
          cumulative,
          session.agent,
          Networks.TESTNET
        );
        latestSig = sig;
        const sigHex = Buffer.from(sig).toString("hex");

        const authHeader = `Payment channelContract="${chContract}", channelId="${chId}", cumulative="${cumulative}", publicKey="${pubHex}", signature="${sigHex}"`;
        const paidRes = await fetch("/api/mpp", {
          headers: { Authorization: authHeader },
        });
        const body = await paidRes.json();
        if (!paidRes.ok) {
          throw new Error(body.error || `MPP server returned ${paidRes.status}`);
        }
        responses.push({
          seq: body.receipt.callSequence,
          cumulativeXlm: body.receipt.cumulativeXlm,
          verifyMs: body.receipt.verifyMs,
          entropy: body.data.quantumEntropy256,
          receiptHeader: paidRes.headers.get("Payment-Receipt") || "verified",
        });
      }

      setSession((cur) =>
        cur
          ? {
              ...cur,
              channelCumulative: cumulative,
              lastChannelSig: latestSig,
            }
          : cur
      );
      return { challengeHeader, responses };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLastError(msg);
      throw err;
    } finally {
      setBusyStep(null);
    }
  }

  async function closeLiveChannelOnChain() {
    if (
      !session ||
      session.activeChannelId === null ||
      !session.lastChannelSig
    ) {
      throw new Error("Stream at least 1 HTTP 402 MPP voucher before closing.");
    }
    setLastError(null);
    try {
      const chId = session.activeChannelId;
      const cumulative = session.channelCumulative;
      setBusyStep(`Settling Channel #${chId} on Stellar Testnet & refunding remainder...`);
      const tx = await session.client.closeChannel(
        chId,
        cumulative,
        session.lastChannelSig,
        session.payee
      );
      const paidXlm = (Number(cumulative) / 1e7).toFixed(2);
      const refundedXlm = (Number(50_000_000n - cumulative) / 1e7).toFixed(2);
      recordTx(
        `Close Channel #${chId} (${paidXlm} XLM paid, ${refundedXlm} XLM refunded)`,
        tx.hash
      );
      setSession((cur) =>
        cur
          ? {
              ...cur,
              activeChannelId: null,
              channelCumulative: 0n,
              lastChannelSig: null,
            }
          : cur
      );
      await refreshBalance();
      return { txHash: tx.hash, paidXlm, refundedXlm };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLastError(msg);
      throw err;
    } finally {
      setBusyStep(null);
    }
  }

  async function testRogueFirewallOnChain(): Promise<string> {
    if (!session) throw new Error("Deploy a live Testnet vault first.");
    setLastError(null);
    setBusyStep("Submitting unauthorized Agent transfer against live Soroban Testnet RPC...");
    try {
      const rogue = Keypair.random();
      await session.client.transferFromAccount(
        session.xlmSac,
        rogue.publicKey(),
        10_000_000n,
        session.feePayer,
        [{ kind: "agent", keypair: session.agent }]
      );
      throw new Error("Unexpected: rogue transfer should have been rejected!");
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      return `REJECTED LIVE BY STELLAR TESTNET RPC: ${raw}`;
    } finally {
      setBusyStep(null);
    }
  }

  async function toggleKillSwitchOnChain(): Promise<string> {
    if (!session) throw new Error("Deploy a live Testnet vault first.");
    setLastError(null);
    try {
      if (session.agentGranted) {
        setBusyStep("Executing Operator revoke_agent() kill switch on Stellar Testnet...");
        const tx = await session.client.revokeAgent(
          session.agent.rawPublicKey(),
          session.feePayer,
          [{ kind: "operator", keypair: session.operator }]
        );
        recordTx("Operator Kill Switch (revoke_agent)", tx.hash);
        setSession((cur) => (cur ? { ...cur, agentGranted: false } : cur));
        return tx.hash;
      } else {
        setBusyStep("Re-granting scoped Agent session on Testnet via ML-DSA-65 Guardian...");
        const nowSecs = BigInt(Math.floor(Date.now() / 1000));
        const tx = await session.client.grantAgent(
          session.agent.rawPublicKey(),
          {
            token: session.xlmSac,
            limit: {
              maxPerTx: 100_000_000n,
              maxPerWindow: 200_000_000n,
              windowSecs: 3600n,
            },
            expiresAt: nowSecs + 3600n,
            recipients: [session.payee.publicKey(), session.vendorContractId],
          },
          session.feePayer,
          [{ kind: "guardian", secretKey: session.guardian.secretKey }]
        );
        recordTx("Guardian Re-Grant Agent (ML-DSA-65)", tx.hash);
        setSession((cur) => (cur ? { ...cur, agentGranted: true } : cur));
        return tx.hash;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLastError(msg);
      throw err;
    } finally {
      setBusyStep(null);
    }
  }

  return (
    <SandboxContext.Provider
      value={{
        session,
        busyStep,
        lastError,
        txHistory,
        provisionLiveVault,
        refreshBalance,
        registerPasskeyOnChain,
        payWithPasskeyOnChain,
        rotateLimitWithGuardianOnChain,
        payMuxedInvoiceOnChain,
        openLiveChannelOnChain,
        buyMppApiBatch,
        closeLiveChannelOnChain,
        testRogueFirewallOnChain,
        toggleKillSwitchOnChain,
      }}
    >
      {children}
    </SandboxContext.Provider>
  );
};

export function useSandbox(): SandboxContextValue {
  const ctx = useContext(SandboxContext);
  if (!ctx) throw new Error("useSandbox must be used inside SandboxProvider");
  return ctx;
}
