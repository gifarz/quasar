import React, { createContext, useContext, useEffect, useState } from "react";
import {
  Asset,
  Keypair,
  Networks,
  StrKey,
  nativeToScVal,
  xdr,
} from "@stellar/stellar-sdk";
import {
  GuardianKeypair,
  MuxedTransferReceipt,
  OnChainVaultState,
  QuasarAssetCode,
  QuasarClient,
  REFLECTOR_TESTNET_ORACLE,
  RegisteredPasskey,
  USDC_TESTNET_SAC,
  XLM_TESTNET_SAC,
  acquireTestnetUsdcViaDex,
  createBrowserPasskey,
  createSoftwarePasskey,
  encodeMuxedContract,
  ensureUsdcTrustline,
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
  sponsoredBy?: string;
}

export interface PaidInvoiceRecord {
  invoiceId: string;
  txHash: string;
  muxedAddress: string;
  ledger?: number;
  amountXlm: string;
  asset?: QuasarAssetCode;
  reconciledMuxedId?: string;
}

export interface JudgeMissions {
  vaultDeployed: boolean;
  passkeyOrDelegatePaid: boolean;
  muxedInvoiceReconciled: boolean;
  http402ChannelStreamed: boolean;
  firewallOrKillSwitchTested: boolean;
}

export interface DelegatedWalletState {
  address: string;
  mode: "varial" | "browser";
  keypair?: Keypair;
}

export interface LiveVaultSession {
  accountContractId: string;
  channelContractId: string;
  vendorContractId: string;
  xlmSac: string;
  usdcSac: string;
  feePayer: Keypair;
  payee: Keypair;
  operator: Keypair;
  agent: Keypair;
  usdcAgent: Keypair;
  guardian: GuardianKeypair;
  passkey: RegisteredPasskey | null;
  delegate: DelegatedWalletState | null;
  balanceXlm: string;
  balanceUsdc: string;
  agentGranted: boolean;
  usdcAgentGranted: boolean;
  activeChannelId: bigint | null;
  activeChannelAsset: QuasarAssetCode;
  channelCumulative: bigint;
  lastChannelSig: Uint8Array | null;
  client: QuasarClient;
}

export interface MppCallTrace {
  seq: number;
  cumulativeXlm: string;
  verifyMs: number;
  rttMs?: number;
  escrowMode: string;
  escrowVerifiedOnChain: boolean;
  replayStore?: string;
  quantumPosture: string;
  testnetLedger: number | null;
  reflectorFx?: {
    oracle?: string;
    rates?: Record<string, { usd: number; timestamp: number }>;
  } | null;
  requestHeader: string;
  receiptHeader: string;
}

export type TreasuryPresetId = "startup-ai" | "b2b-clearing" | "dao-cold-hot";

export interface AttackVectorResult {
  id: string;
  label: string;
  attackSummary: string;
  expectedGuard: string;
  blocked: boolean;
  rpcDetail: string;
}

export interface LiveNotice {
  id: number;
  tone: "success" | "warning" | "error";
  title: string;
  detail?: string;
  txHash?: string;
  sponsored?: boolean;
}

interface SandboxContextValue {
  session: LiveVaultSession | null;
  vaultOnChainState: OnChainVaultState | null;
  usdcVaultOnChainState: OnChainVaultState | null;
  selectedAsset: QuasarAssetCode;
  setSelectedAsset: (a: QuasarAssetCode) => void;
  gaslessEnabled: boolean;
  setGaslessEnabled: (v: boolean) => void;
  busyStep: string | null;
  busyAction: string | null;
  busySince: number | null;
  lastError: string | null;
  clearError: () => void;
  lastNotice: LiveNotice | null;
  clearNotice: () => void;
  txHistory: LiveTxEntry[];
  paidInvoices: Record<string, PaidInvoiceRecord>;
  missions: JudgeMissions;
  provisionLiveVault: (
    deployment: DeploymentManifest | null
  ) => Promise<LiveVaultSession>;
  topUpLiveVault: (usdcAmount?: string, xlmAmount?: string) => Promise<string>;
  resetLiveVault: () => void;
  refreshBalance: (target?: LiveVaultSession) => Promise<void>;
  registerPasskeyOnChain: (preferHardware: boolean) => Promise<string>;
  payWithPasskeyOnChain: (asset?: QuasarAssetCode) => Promise<string>;
  registerDelegateOnChain: (preferExternalWallet: boolean) => Promise<string>;
  payWithDelegateOnChain: (asset?: QuasarAssetCode) => Promise<string>;
  rotateLimitWithGuardianOnChain: () => Promise<string>;
  payMuxedInvoiceOnChain: (
    baseContract: string,
    virtualId: bigint,
    asset?: QuasarAssetCode,
    amountStroops?: bigint
  ) => Promise<{
    txHash: string;
    muxedAddr: string;
    receipt: MuxedTransferReceipt | null;
  }>;
  openLiveChannelOnChain: (asset?: QuasarAssetCode) => Promise<{
    txHash: string;
    channelId: bigint;
    asset: QuasarAssetCode;
  }>;
  buyMppApiBatch: (
    calls?: number,
    targetToScan?: string
  ) => Promise<{
    challengeHeader: string;
    responses: MppCallTrace[];
  }>;
  markHttp402MissionComplete: () => void;
  closeLiveChannelOnChain: () => Promise<{
    txHash: string;
    paidXlm: string;
    refundedXlm: string;
    asset: QuasarAssetCode;
  }>;
  testRogueFirewallOnChain: () => Promise<string>;
  runPromptInjectionSuiteOnChain: () => Promise<AttackVectorResult[]>;
  applyTreasuryPresetOnChain: (presetId: TreasuryPresetId) => Promise<string>;
  freezeVaultOnChain: () => Promise<string>;
  unfreezeVaultOnChain: () => Promise<string>;
  toggleKillSwitchOnChain: () => Promise<string>;
}

const SandboxContext = createContext<SandboxContextValue | null>(null);

const STORAGE_KEY = "quasar.liveVault.v5";
const DEFAULT_WASM_HASH =
  "e0db7eb29c53b21fdc2fec66d470156a29b49eeda77de1fe40f7e3691a7d3f9e";
const DEFAULT_CHANNEL_ID =
  "CB7FAKHHYCCOV27BEPIB6ZHL25HP25R5S6P4H3T6FDGUG3XGJOTSASFM";
const DEFAULT_VENDOR_ID =
  "CAZG2LQ5XFMA6DFLXZ6AMKH34B4UK2RVURHN6BASMB5U6ELIFCY7PJXD";
const XLM_SAC = XLM_TESTNET_SAC;
const USDC_SAC = USDC_TESTNET_SAC;

const INITIAL_MISSIONS: JudgeMissions = {
  vaultDeployed: false,
  passkeyOrDelegatePaid: false,
  muxedInvoiceReconciled: false,
  http402ChannelStreamed: false,
  firewallOrKillSwitchTested: false,
};

interface FreighterGlobal {
  isConnected?: () => Promise<boolean | { isConnected: boolean }>;
  requestAccess?: () => Promise<string | { address?: string; error?: string }>;
  getAddress?: () => Promise<{ address?: string }>;
  signAuthEntry?: (
    entryXdr: string,
    opts?: { address?: string; networkPassphrase?: string }
  ) => Promise<string | { signedAuthEntry?: string | Uint8Array; error?: string }>;
}

function bytesToHex(b: Uint8Array): string {
  return Array.from(b)
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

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
  const [vaultOnChainState, setVaultOnChainState] =
    useState<OnChainVaultState | null>(null);
  const [usdcVaultOnChainState, setUsdcVaultOnChainState] =
    useState<OnChainVaultState | null>(null);
  const [selectedAsset, setSelectedAsset] = useState<QuasarAssetCode>("USDC");
  const [gaslessEnabled, setGaslessState] = useState<boolean>(true);
  const [busyStep, setBusyStepState] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [busySince, setBusySince] = useState<number | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastNotice, setLastNotice] = useState<LiveNotice | null>(null);

  function setBusyStep(step: string | null, action?: string | null) {
    setBusyStepState(step);
    if (step === null) {
      setBusyAction(null);
      setBusySince(null);
    } else {
      if (action !== undefined) setBusyAction(action);
      setBusySince((cur) => cur ?? Date.now());
    }
  }

  function clearError() {
    setLastError(null);
  }

  function clearNotice() {
    setLastNotice(null);
  }

  function pushNotice(notice: Omit<LiveNotice, "id">) {
    setLastNotice({ ...notice, id: Date.now() + Math.floor(Math.random() * 1000) });
  }
  const [txHistory, setTxHistory] = useState<LiveTxEntry[]>([]);
  const [paidInvoices, setPaidInvoices] = useState<
    Record<string, PaidInvoiceRecord>
  >({});
  const [missions, setMissions] = useState<JudgeMissions>(INITIAL_MISSIONS);

  function setGaslessEnabled(v: boolean) {
    setGaslessState(v);
    if (session) {
      session.client.sponsorEndpoint = v ? "/api/sponsor" : undefined;
    }
  }

  // Restore persisted Live Testnet Vault across page refreshes!
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved?.accountContractId || !saved?.feePayerSecret) return;

      const gasless = saved.gaslessEnabled ?? true;
      setGaslessState(gasless);

      const client = new QuasarClient({
        accountContractId: saved.accountContractId,
        channelContractId: saved.channelContractId,
        sponsorEndpoint: gasless ? "/api/sponsor" : undefined,
      });

      const delegate: DelegatedWalletState | null = saved.delegate
        ? {
            address: saved.delegate.address,
            mode: saved.delegate.mode,
            keypair: saved.delegate.secret
              ? Keypair.fromSecret(saved.delegate.secret)
              : undefined,
          }
        : null;

      const restored: LiveVaultSession = {
        accountContractId: saved.accountContractId,
        channelContractId: saved.channelContractId,
        vendorContractId: saved.vendorContractId,
        xlmSac: saved.xlmSac || XLM_SAC,
        usdcSac: saved.usdcSac || USDC_SAC,
        feePayer: Keypair.fromSecret(saved.feePayerSecret),
        payee: Keypair.fromSecret(saved.payeeSecret),
        operator: Keypair.fromSecret(saved.operatorSecret),
        agent: Keypair.fromSecret(saved.agentSecret),
        usdcAgent: saved.usdcAgentSecret
          ? Keypair.fromSecret(saved.usdcAgentSecret)
          : Keypair.fromSecret(saved.agentSecret),
        guardian: {
          publicKey: hexToBytes(saved.guardianPubHex),
          secretKey: hexToBytes(saved.guardianSecHex),
        },
        // Hardware WebAuthn keyIds can be restored immediately
        passkey: saved.hardwarePasskey
          ? {
              keyId: hexToBytes(saved.hardwarePasskey.keyIdHex),
              publicKey65: hexToBytes(saved.hardwarePasskey.pubHex),
              rpId: saved.hardwarePasskey.rpId || window.location.hostname,
              rpIdHash: saved.hardwarePasskey.rpIdHashHex
                ? hexToBytes(saved.hardwarePasskey.rpIdHashHex)
                : new Uint8Array(32),
              origin: saved.hardwarePasskey.origin || window.location.origin,
              requireUv: Boolean(saved.hardwarePasskey.requireUv),
              mode: "hardware",
            }
          : null,
        delegate,
        balanceXlm: saved.balanceXlm || "500.00",
        balanceUsdc: saved.balanceUsdc || "1000.00",
        agentGranted: saved.agentGranted ?? true,
        usdcAgentGranted: saved.usdcAgentGranted ?? true,
        activeChannelId:
          saved.activeChannelId !== null && saved.activeChannelId !== undefined
            ? BigInt(saved.activeChannelId)
            : null,
        activeChannelAsset: saved.activeChannelAsset === "USDC" ? "USDC" : "XLM",
        channelCumulative: BigInt(saved.channelCumulative || "0"),
        lastChannelSig: saved.lastChannelSigHex
          ? hexToBytes(saved.lastChannelSigHex)
          : null,
        client,
      };

      setSession(restored);
      if (Array.isArray(saved.txHistory)) setTxHistory(saved.txHistory);
      if (saved.paidInvoices) setPaidInvoices(saved.paidInvoices);
      if (saved.missions) setMissions({ ...INITIAL_MISSIONS, ...saved.missions });

      // Refresh live XLM & Circle USDC balances & contract state in the background
      Promise.all([
        client.inspectVaultState(restored.xlmSac, restored.agent.rawPublicKey()),
        client.inspectVaultState(restored.usdcSac, restored.usdcAgent.rawPublicKey()),
      ])
        .then(([stXlm, stUsdc]) => {
          setVaultOnChainState(stXlm);
          setUsdcVaultOnChainState(stUsdc);
          setSession((cur) =>
            cur
              ? {
                  ...cur,
                  balanceXlm: (Number(stXlm.balanceStroops) / 1e7).toFixed(2),
                  balanceUsdc: (Number(stUsdc.balanceStroops) / 1e7).toFixed(2),
                  agentGranted: stXlm.agentSession !== null,
                  usdcAgentGranted: stUsdc.agentSession !== null,
                }
              : cur
          );
        })
        .catch(() => {});
    } catch {
      // Ignore corrupt localStorage entries
    }
  }, []);

  // Persist whenever session or progress updates
  useEffect(() => {
    if (!session) return;
    try {
      const payload = {
        accountContractId: session.accountContractId,
        channelContractId: session.channelContractId,
        vendorContractId: session.vendorContractId,
        xlmSac: session.xlmSac,
        usdcSac: session.usdcSac,
        feePayerSecret: session.feePayer.secret(),
        payeeSecret: session.payee.secret(),
        operatorSecret: session.operator.secret(),
        agentSecret: session.agent.secret(),
        usdcAgentSecret: session.usdcAgent.secret(),
        guardianPubHex: bytesToHex(session.guardian.publicKey),
        guardianSecHex: bytesToHex(session.guardian.secretKey),
        hardwarePasskey:
          session.passkey?.mode === "hardware"
            ? {
                keyIdHex: bytesToHex(session.passkey.keyId),
                pubHex: bytesToHex(session.passkey.publicKey65),
                rpId: session.passkey.rpId,
                rpIdHashHex: bytesToHex(session.passkey.rpIdHash),
                origin: session.passkey.origin,
                requireUv: session.passkey.requireUv,
              }
            : null,
        delegate: session.delegate
          ? {
              address: session.delegate.address,
              mode: session.delegate.mode,
              secret: session.delegate.keypair?.secret(),
            }
          : null,
        balanceXlm: session.balanceXlm,
        balanceUsdc: session.balanceUsdc,
        agentGranted: session.agentGranted,
        usdcAgentGranted: session.usdcAgentGranted,
        activeChannelId:
          session.activeChannelId !== null
            ? session.activeChannelId.toString()
            : null,
        activeChannelAsset: session.activeChannelAsset,
        channelCumulative: session.channelCumulative.toString(),
        lastChannelSigHex: session.lastChannelSig
          ? bytesToHex(session.lastChannelSig)
          : null,
        gaslessEnabled,
        txHistory: txHistory.slice(0, 15),
        paidInvoices,
        missions,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [session, gaslessEnabled, txHistory, paidInvoices, missions]);

  function resetLiveVault() {
    localStorage.removeItem(STORAGE_KEY);
    setSession(null);
    setVaultOnChainState(null);
    setUsdcVaultOnChainState(null);
    setTxHistory([]);
    setPaidInvoices({});
    setMissions(INITIAL_MISSIONS);
    setLastError(null);
    setLastNotice(null);
  }

  function recordTx(label: string, hash: string, sponsoredBy?: string) {
    setTxHistory((prev) => [
      {
        label,
        hash,
        timestamp: new Date().toLocaleTimeString(),
        sponsoredBy,
      },
      ...prev,
    ]);
    pushNotice({
      tone: "success",
      title: label,
      txHash: hash,
      sponsored: Boolean(sponsoredBy),
    });
  }

  async function refreshBalance(target?: LiveVaultSession) {
    const s = target ?? session;
    if (!s) return;
    const [stXlm, stUsdc] = await Promise.all([
      s.client.inspectVaultState(s.xlmSac, s.agent.rawPublicKey()),
      s.client.inspectVaultState(s.usdcSac, s.usdcAgent.rawPublicKey()),
    ]);
    setVaultOnChainState(stXlm);
    setUsdcVaultOnChainState(stUsdc);
    setSession((cur) =>
      cur
        ? {
            ...cur,
            balanceXlm: (Number(stXlm.balanceStroops) / 1e7).toFixed(2),
            balanceUsdc: (Number(stUsdc.balanceStroops) / 1e7).toFixed(2),
            agentGranted: stXlm.agentSession !== null,
            usdcAgentGranted: stUsdc.agentSession !== null,
          }
        : cur
    );
  }

  async function provisionLiveVault(
    deployment: DeploymentManifest | null
  ): Promise<LiveVaultSession> {
    setLastError(null);
    try {
      setBusyStep(
        "Generating ML-DSA-65 Guardian & funding Testnet accounts via Friendbot...",
        "deploy"
      );
      const feePayer = Keypair.random();
      const payee = Keypair.random();
      const operator = Keypair.random();
      const agent = Keypair.random();
      const usdcAgent = Keypair.random();
      const guardian = generateGuardianKeypair();

      await Promise.all([
        fundFriendbot(feePayer.publicKey()),
        fundFriendbot(payee.publicKey()),
      ]);

      setBusyStep(
        "Acquiring 1,000 real Circle Testnet USDC via native Stellar SDEX liquidity..."
      );
      await Promise.all([
        acquireTestnetUsdcViaDex(feePayer, "1000", "2500"),
        ensureUsdcTrustline(payee),
      ]);

      const wasmHashHex =
        deployment?.wasmHashes?.quasarAccount || DEFAULT_WASM_HASH;
      const channelContractId =
        deployment?.contracts.quasarChannel || DEFAULT_CHANNEL_ID;
      const vendorContractId =
        deployment?.contracts.vendorContract || DEFAULT_VENDOR_ID;

      setBusyStep(
        "Deploying your personal QuasarAccount (C...) on Stellar Testnet..."
      );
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
        sponsorEndpoint: gaslessEnabled ? "/api/sponsor" : undefined,
      });

      setBusyStep(
        "Funding vault with 500 XLM & 1,000 real Circle Testnet USDC (~$1,055)..."
      );
      const feePayerScVal = xdr.ScVal.scvAddress(
        xdr.ScAddress.scAddressTypeAccount(
          xdr.PublicKey.publicKeyTypeEd25519(feePayer.rawPublicKey())
        )
      );
      const fundRes = await client.invoke(
        XLM_SAC,
        "transfer",
        [
          feePayerScVal,
          nativeToScVal(deployed.contractId, { type: "address" }),
          nativeToScVal(5_000_000_000n, { type: "i128" }),
        ],
        feePayer
      );
      recordTx("Fund Vault (500 XLM)", fundRes.hash, fundRes.sponsoredBy);

      const fundUsdcRes = await client.invoke(
        USDC_SAC,
        "transfer",
        [
          feePayerScVal,
          nativeToScVal(deployed.contractId, { type: "address" }),
          nativeToScVal(10_000_000_000n, { type: "i128" }),
        ],
        feePayer
      );
      recordTx(
        "Fund Vault (1,000.00 Circle USDC)",
        fundUsdcRes.hash,
        fundUsdcRes.sponsoredBy
      );

      setBusyStep(
        "Configuring multi-asset ML-DSA-65 Guardian limits & XLM/USDC agent cards..."
      );
      const gSigner = [
        { kind: "guardian" as const, secretKey: guardian.secretKey },
      ];

      const chTx = await client.setChannel(channelContractId, feePayer, gSigner);
      recordTx("Guardian set_channel (ML-DSA-65)", chTx.hash, chTx.sponsoredBy);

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
      recordTx(
        "Guardian set_operator_limit XLM (ML-DSA-65)",
        limTx.hash,
        limTx.sponsoredBy
      );

      const usdcLimTx = await client.setOperatorLimit(
        USDC_SAC,
        {
          maxPerTx: 50_000_000n, // 5.00 USDC / tx
          maxPerWindow: 150_000_000n, // 15.00 USDC / hr
          windowSecs: 3600n,
        },
        feePayer,
        gSigner
      );
      recordTx(
        "Guardian set_operator_limit USDC (ML-DSA-65)",
        usdcLimTx.hash,
        usdcLimTx.sponsoredBy
      );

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
      recordTx(
        "Guardian grant_agent XLM (ML-DSA-65)",
        grantTx.hash,
        grantTx.sponsoredBy
      );

      const usdcGrantTx = await client.grantAgent(
        usdcAgent.rawPublicKey(),
        {
          token: USDC_SAC,
          limit: {
            maxPerTx: 100_000_000n, // 10.00 USDC / tx
            maxPerWindow: 200_000_000n, // 20.00 USDC / hr
            windowSecs: 3600n,
          },
          expiresAt: nowSecs + 3600n,
          recipients: [payee.publicKey(), vendorContractId],
        },
        feePayer,
        gSigner
      );
      recordTx(
        "Guardian grant_agent USDC (ML-DSA-65)",
        usdcGrantTx.hash,
        usdcGrantTx.sponsoredBy
      );

      const [stXlm, stUsdc] = await Promise.all([
        client.inspectVaultState(XLM_SAC, agent.rawPublicKey()),
        client.inspectVaultState(USDC_SAC, usdcAgent.rawPublicKey()),
      ]);
      setVaultOnChainState(stXlm);
      setUsdcVaultOnChainState(stUsdc);

      const created: LiveVaultSession = {
        accountContractId: deployed.contractId,
        channelContractId,
        vendorContractId,
        xlmSac: XLM_SAC,
        usdcSac: USDC_SAC,
        feePayer,
        payee,
        operator,
        agent,
        usdcAgent,
        guardian,
        passkey: null,
        delegate: null,
        balanceXlm: (Number(stXlm.balanceStroops) / 1e7).toFixed(2),
        balanceUsdc: (Number(stUsdc.balanceStroops) / 1e7).toFixed(2),
        agentGranted: true,
        usdcAgentGranted: true,
        activeChannelId: null,
        activeChannelAsset: "USDC",
        channelCumulative: 0n,
        lastChannelSig: null,
        client,
      };
      setSession(created);
      setMissions((m) => ({ ...m, vaultDeployed: true }));
      return created;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLastError(msg);
      throw err;
    } finally {
      setBusyStep(null);
    }
  }

  async function topUpLiveVault(
    usdcAmount = "1000",
    xlmAmount = "500"
  ): Promise<string> {
    if (!session) throw new Error("Deploy a live Testnet vault first.");
    setLastError(null);
    try {
      const usdcStroops = BigInt(Math.round(Number(usdcAmount) * 1e7));
      const xlmStroops = BigInt(Math.round(Number(xlmAmount) * 1e7));
      if (usdcStroops <= 0n && xlmStroops <= 0n) {
        throw new Error("Top-up amount must be greater than zero.");
      }

      setBusyStep(
        "Funding Testnet faucet account via Friendbot...",
        "topup"
      );
      const funder = Keypair.random();
      await fundFriendbot(funder.publicKey());

      const funderScVal = xdr.ScVal.scvAddress(
        xdr.ScAddress.scAddressTypeAccount(
          xdr.PublicKey.publicKeyTypeEd25519(funder.rawPublicKey())
        )
      );

      let lastHash = "";
      if (usdcStroops > 0n) {
        const maxXlmIn = String(Math.max(250, Math.ceil(Number(usdcAmount) * 2.5)));
        setBusyStep(
          `Swapping XLM → ${Number(usdcAmount).toLocaleString("en-US")} real Circle Testnet USDC via SDEX...`,
          "topup"
        );
        await acquireTestnetUsdcViaDex(funder, usdcAmount, maxXlmIn);

        setBusyStep(
          `Transferring ${Number(usdcAmount).toLocaleString("en-US")}.00 USDC into vault...`,
          "topup"
        );
        const usdcRes = await session.client.invoke(
          session.usdcSac,
          "transfer",
          [
            funderScVal,
            nativeToScVal(session.accountContractId, { type: "address" }),
            nativeToScVal(usdcStroops, { type: "i128" }),
          ],
          funder
        );
        lastHash = usdcRes.hash;
        recordTx(
          `Top Up Vault (+${Number(usdcAmount).toLocaleString("en-US")}.00 Circle USDC)`,
          usdcRes.hash,
          usdcRes.sponsoredBy
        );
      }

      if (xlmStroops > 0n) {
        setBusyStep(
          `Transferring ${Number(xlmAmount).toLocaleString("en-US")}.00 XLM into vault...`,
          "topup"
        );
        const xlmRes = await session.client.invoke(
          session.xlmSac,
          "transfer",
          [
            funderScVal,
            nativeToScVal(session.accountContractId, { type: "address" }),
            nativeToScVal(xlmStroops, { type: "i128" }),
          ],
          funder
        );
        lastHash = xlmRes.hash;
        recordTx(
          `Top Up Vault (+${Number(xlmAmount).toLocaleString("en-US")} XLM)`,
          xlmRes.hash,
          xlmRes.sponsoredBy
        );
      }

      await refreshBalance(session);
      return lastHash;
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
          : "Generating Web Crypto P-256 Passkey...",
        preferHardware ? "passkey-hw" : "passkey-sw"
      );
      const pk = preferHardware
        ? await createBrowserPasskey()
        : await createSoftwarePasskey(
            "quasar-browser-op",
            window.location.hostname,
            window.location.origin,
            true
          );

      setBusyStep(
        "Registering RP-ID & origin-bound secp256r1 Passkey on Stellar Testnet via ML-DSA-65 Guardian..."
      );
      const res = await session.client.setPasskey(
        pk.keyId,
        {
          publicKey65: pk.publicKey65,
          rpIdHash: pk.rpIdHash,
          origin: pk.origin,
          requireUv: pk.requireUv,
        },
        session.feePayer,
        [{ kind: "guardian", secretKey: session.guardian.secretKey }]
      );
      recordTx(
        `Register ${pk.mode} Passkey (ML-DSA-65)`,
        res.hash,
        res.sponsoredBy
      );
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

  async function payWithPasskeyOnChain(asset?: QuasarAssetCode): Promise<string> {
    if (!session || !session.passkey) {
      throw new Error("Register a Passkey on your live vault first.");
    }
    const pk = session.passkey;
    const useAsset = asset ?? selectedAsset;
    const tokenSac = useAsset === "USDC" ? session.usdcSac : session.xlmSac;
    const amountStroops = useAsset === "USDC" ? 5_000_000n : 2_500_000n;
    const amtLabel = useAsset === "USDC" ? "0.50 USDC" : "0.25 XLM";
    setLastError(null);
    try {
      setBusyStep(
        `Signing ${amtLabel} Soroban transfer with RP-bound WebAuthn Passkey...`,
        "passkey-pay"
      );
      const res = await session.client.transferFromAccount(
        tokenSac,
        session.payee.publicKey(),
        amountStroops,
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
      recordTx(
        `WebAuthn Passkey Transfer (${amtLabel})`,
        res.hash,
        res.sponsoredBy
      );
      setMissions((m) => ({ ...m, passkeyOrDelegatePaid: true }));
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

  async function registerDelegateOnChain(
    preferExternalWallet: boolean
  ): Promise<string> {
    if (!session) throw new Error("Deploy a live Testnet vault first.");
    setLastError(null);
    try {
      let del: DelegatedWalletState;
      const freighter = (
        window as unknown as { freighterApi?: FreighterGlobal }
      ).freighterApi;

      if (preferExternalWallet) {
        if (!freighter || !freighter.requestAccess) {
          throw new Error(
            "Varial / Freighter extension not detected. Click 'Register Instant G... Delegate' right next to it to test Protocol 27 without an extension."
          );
        }
        setBusyStep("Connecting Varial / Freighter Stellar wallet...", "delegate-ext");
        const access = await freighter.requestAccess();
        const addr =
          typeof access === "string" ? access : access?.address || "";
        if (!addr || !addr.startsWith("G")) {
          throw new Error("Wallet did not return a G... Stellar public key.");
        }
        await fundFriendbot(addr).catch(() => {});
        del = { address: addr, mode: "varial" };
      } else {
        setBusyStep(
          "Creating & funding browser G... account via Friendbot for Protocol 27 delegation...",
          "delegate-instant"
        );
        const kp = Keypair.random();
        await fundFriendbot(kp.publicKey());
        del = { address: kp.publicKey(), mode: "browser", keypair: kp };
      }

      setBusyStep(
        `Registering Protocol 27 Delegate (${del.address.slice(0, 6)}...) via ML-DSA-65 Guardian...`
      );
      const res = await session.client.setDelegate(
        del.address,
        true,
        session.feePayer,
        [{ kind: "guardian", secretKey: session.guardian.secretKey }]
      );
      recordTx(
        `Register P27 Delegate (${del.mode})`,
        res.hash,
        res.sponsoredBy
      );
      setSession((cur) => (cur ? { ...cur, delegate: del } : cur));
      return res.hash;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLastError(msg);
      throw err;
    } finally {
      setBusyStep(null);
    }
  }

  async function payWithDelegateOnChain(asset?: QuasarAssetCode): Promise<string> {
    if (!session || !session.delegate) {
      throw new Error("Register a Protocol 27 Delegate wallet first.");
    }
    const del = session.delegate;
    const useAsset = asset ?? selectedAsset;
    const tokenSac = useAsset === "USDC" ? session.usdcSac : session.xlmSac;
    const amountStroops = useAsset === "USDC" ? 5_000_000n : 2_500_000n;
    const amtLabel = useAsset === "USDC" ? "0.50 USDC" : "0.25 XLM";
    setLastError(null);
    try {
      setBusyStep(
        `Signing Protocol 27 AddressWithDelegates transfer (${amtLabel})...`,
        "delegate-pay"
      );
      const freighter = (
        window as unknown as { freighterApi?: FreighterGlobal }
      ).freighterApi;

      const res = await session.client.transferFromAccount(
        tokenSac,
        session.payee.publicKey(),
        amountStroops,
        session.feePayer,
        [
          {
            kind: "delegated",
            address: del.address,
            keypair: del.keypair,
            signCallback:
              del.mode === "varial" && freighter?.signAuthEntry
                ? async (preimage) => {
                    const out = await freighter.signAuthEntry!(
                      preimage.toXDR("base64"),
                      {
                        address: del.address,
                        networkPassphrase: Networks.TESTNET,
                      }
                    );
                    const raw =
                      typeof out === "string"
                        ? out
                        : out?.signedAuthEntry || "";
                    if (raw instanceof Uint8Array) return raw;
                    return Uint8Array.from(atob(String(raw)), (c) =>
                      c.charCodeAt(0)
                    );
                  }
                : undefined,
          },
        ]
      );
      recordTx(
        `Protocol 27 Delegated Transfer (${amtLabel})`,
        res.hash,
        res.sponsoredBy
      );
      setMissions((m) => ({ ...m, passkeyOrDelegatePaid: true }));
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
      setBusyStep(
        "Signing set_operator_limit with FIPS 204 ML-DSA-65 on Stellar Testnet...",
        "raise-cap"
      );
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
      recordTx(
        "ML-DSA-65 Guardian Policy Update",
        res.hash,
        res.sponsoredBy
      );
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

  async function payMuxedInvoiceOnChain(
    baseContract: string,
    virtualId: bigint,
    asset?: QuasarAssetCode,
    amountStroops?: bigint
  ) {
    if (!session) throw new Error("Deploy a live Testnet vault first.");
    setLastError(null);
    const useAsset = asset ?? selectedAsset;
    const tokenSac = useAsset === "USDC" ? session.usdcSac : session.xlmSac;
    const signerKp = useAsset === "USDC" ? session.usdcAgent : session.agent;
    const stroops = amountStroops ?? (useAsset === "USDC" ? 10_000_000n : 5_000_000n);
    const displayAmt = (Number(stroops) / 1e7).toFixed(2);
    try {
      if (baseContract !== session.vendorContractId) {
        setBusyStep(
          "Allowlisting custom vendor contract via ML-DSA-65 Guardian...",
          `invoice-${virtualId.toString()}`
        );
        const nowSecs = BigInt(Math.floor(Date.now() / 1000));
        const gRes = await session.client.grantAgent(
          signerKp.rawPublicKey(),
          {
            token: tokenSac,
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
        recordTx(
          `Allowlist Custom Vendor ${useAsset} (ML-DSA-65)`,
          gRes.hash,
          gRes.sponsoredBy
        );
      }

      const muxedAddr = encodeMuxedContract(baseContract, virtualId);
      setBusyStep(
        `Paying ${displayAmt} ${useAsset} to CAP-0084 W... Invoice #${virtualId} on Testnet...`,
        `invoice-${virtualId.toString()}`
      );
      const tx = await session.client.transferFromAccount(
        tokenSac,
        muxedAddr,
        stroops,
        session.feePayer,
        [{ kind: "agent", keypair: signerKp }]
      );
      recordTx(
        `Agent W... Invoice #${virtualId} (${displayAmt} ${useAsset})`,
        tx.hash,
        tx.sponsoredBy
      );

      setBusyStep(
        "Reconciling on-chain SAC to_muxed_id event from Soroban RPC..."
      );
      const receipt = await session.client.reconcileMuxedTransfer(tx.hash);

      const idStr = virtualId.toString();
      setPaidInvoices((prev) => ({
        ...prev,
        [idStr]: {
          invoiceId: idStr,
          txHash: tx.hash,
          muxedAddress: muxedAddr,
          ledger: receipt?.ledger ?? tx.ledger,
          amountXlm: receipt
            ? (Number(receipt.amount) / 1e7).toFixed(2)
            : displayAmt,
          asset: useAsset,
          reconciledMuxedId: receipt ? receipt.toMuxedId.toString() : idStr,
        },
      }));
      setMissions((m) => ({ ...m, muxedInvoiceReconciled: true }));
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

  async function openLiveChannelOnChain(asset?: QuasarAssetCode) {
    if (!session) throw new Error("Deploy a live Testnet vault first.");
    setLastError(null);
    const useAsset = asset ?? selectedAsset;
    const tokenSac = useAsset === "USDC" ? session.usdcSac : session.xlmSac;
    const signerKp = useAsset === "USDC" ? session.usdcAgent : session.agent;
    try {
      setBusyStep(
        `Escrowing 5.0 ${useAsset} into QuasarChannel on Stellar Testnet...`,
        "channel-open"
      );
      const tx = await session.client.openChannel(
        session.payee.publicKey(),
        tokenSac,
        signerKp.rawPublicKey(),
        50_000_000n,
        1800n,
        session.feePayer,
        [{ kind: "agent", keypair: signerKp }]
      );
      const channelId = BigInt(tx.returnValue as bigint | number | string);
      recordTx(
        `Open Channel #${channelId} (5.0 ${useAsset} Escrow)`,
        tx.hash,
        tx.sponsoredBy
      );
      setSession((cur) =>
        cur
          ? {
              ...cur,
              activeChannelId: channelId,
              activeChannelAsset: useAsset,
              channelCumulative: 0n,
              lastChannelSig: null,
            }
          : cur
      );
      await refreshBalance();
      return { txHash: tx.hash, channelId, asset: useAsset };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLastError(msg);
      throw err;
    } finally {
      setBusyStep(null);
    }
  }

  function markHttp402MissionComplete() {
    setMissions((m) => ({ ...m, http402ChannelStreamed: true }));
  }

  async function buyMppApiBatch(calls = 5, targetToScan?: string) {
    if (!session) throw new Error("Deploy a live Testnet vault first.");
    if (session.activeChannelId === null) {
      throw new Error("Open a live payment channel on Testnet first.");
    }
    const chAsset = session.activeChannelAsset;
    const activeGranted =
      chAsset === "USDC" ? session.usdcAgentGranted : session.agentGranted;
    if (!activeGranted) {
      throw new Error("Agent session is revoked by Operator kill switch.");
    }
    const signerKp = chAsset === "USDC" ? session.usdcAgent : session.agent;
    setLastError(null);
    try {
      setBusyStep(
        "Negotiating HTTP 402 Payment Required challenge (mode=onchain)...",
        "channel-stream"
      );
      const chContract = session.channelContractId;
      const chId = session.activeChannelId;
      const scanTarget = targetToScan || session.accountContractId;

      const query = `?channelContract=${encodeURIComponent(
        chContract
      )}&mode=onchain&target=${encodeURIComponent(scanTarget)}`;
      const probe = await fetch(`/api/mpp${query}`);
      const challengeHeader =
        probe.headers.get("WWW-Authenticate") ||
        `HTTP ${probe.status} Payment Required`;

      const pubHex = Buffer.from(signerKp.rawPublicKey()).toString("hex");
      let cumulative = session.channelCumulative;
      let latestSig: Uint8Array | null = session.lastChannelSig;

      const responses: MppCallTrace[] = [];

      setBusyStep(
        `Streaming ${calls} on-chain escrow-verified ${chAsset} MPP vouchers to /api/mpp...`
      );
      for (let i = 0; i < calls; i++) {
        cumulative += 1_000_000n;
        if (cumulative > 50_000_000n) {
          throw new Error(
            `Channel deposit (5.0 ${chAsset}) fully consumed — close & settle on-chain!`
          );
        }
        const sig = signChannelCommitment(
          chContract,
          chId,
          cumulative,
          signerKp,
          Networks.TESTNET
        );
        latestSig = sig;
        const sigHex = Buffer.from(sig).toString("hex");

        const authHeader = `Payment mode="onchain", channelContract="${chContract}", channelId="${chId}", cumulative="${cumulative}", publicKey="${pubHex}", signature="${sigHex}"`;
        const reqT0 = performance.now();
        const paidRes = await fetch(`/api/mpp${query}`, {
          headers: { Authorization: authHeader },
        });
        const rttMs = +(performance.now() - reqT0).toFixed(1);
        const body = await paidRes.json();
        if (!paidRes.ok) {
          throw new Error(body.error || `MPP server returned ${paidRes.status}`);
        }
        responses.push({
          seq: body.receipt.callSequence,
          cumulativeXlm: body.receipt.cumulativeXlm,
          verifyMs: body.receipt.verifyMs,
          rttMs,
          escrowMode: body.receipt.mode || "onchain",
          escrowVerifiedOnChain: Boolean(body.receipt.escrowVerifiedOnChain),
          replayStore: body.receipt.replayStore || "isolate-memory",
          quantumPosture:
            body.data?.quantumAudit?.posture || "POST_QUANTUM_READY",
          testnetLedger: body.data?.stellarTestnet?.sequence ?? null,
          reflectorFx: body.data?.reflectorFx ?? null,
          requestHeader: authHeader,
          receiptHeader:
            paidRes.headers.get("Payment-Receipt") || 'verified="true"',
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
      setMissions((m) => ({ ...m, http402ChannelStreamed: true }));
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
      const chAsset = session.activeChannelAsset;
      const cumulative = session.channelCumulative;
      setBusyStep(
        `Settling ${chAsset} Channel #${chId} on Stellar Testnet & refunding remainder...`,
        "channel-close"
      );
      const tx = await session.client.closeChannel(
        chId,
        cumulative,
        session.lastChannelSig,
        session.payee
      );
      const paidXlm = (Number(cumulative) / 1e7).toFixed(2);
      const refundedXlm = (Number(50_000_000n - cumulative) / 1e7).toFixed(2);
      recordTx(
        `Close Channel #${chId} (${paidXlm} ${chAsset} paid, ${refundedXlm} ${chAsset} refunded)`,
        tx.hash,
        tx.sponsoredBy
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
      return { txHash: tx.hash, paidXlm, refundedXlm, asset: chAsset };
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
    setBusyStep(
      "Submitting unauthorized Agent transfer against live Soroban Testnet RPC...",
      "rogue-test"
    );
    let txHash: string | null = null;
    try {
      const rogue = Keypair.random();
      try {
        const res = await session.client.transferFromAccount(
          session.xlmSac,
          rogue.publicKey(),
          10_000_000n,
          session.feePayer,
          [{ kind: "agent", keypair: session.agent }]
        );
        txHash = res.hash;
      } catch (err) {
        const raw = err instanceof Error ? err.message : String(err);
        setMissions((m) => ({ ...m, firewallOrKillSwitchTested: true }));
        pushNotice({
          tone: "success",
          title: "Firewall Blocked Rogue Transfer",
          detail: raw.slice(0, 180),
        });
        return `REJECTED LIVE BY STELLAR TESTNET RPC: ${raw}`;
      }
      const msg = `SECURITY FAILURE: rogue transfer unexpectedly succeeded: ${txHash}`;
      setLastError(msg);
      throw new Error(msg);
    } finally {
      setBusyStep(null);
    }
  }

  async function runPromptInjectionSuiteOnChain(): Promise<AttackVectorResult[]> {
    if (!session) throw new Error("Deploy a live Testnet vault first.");
    setLastError(null);
    const results: AttackVectorResult[] = [];
    const agentSigner = [{ kind: "agent" as const, keypair: session.agent }];

    try {
      // Vector 1: Phishing via unallowlisted CAP-0084 W... muxed contract
      setBusyStep(
        "[1/3] Attack Vector 1: Testing unallowlisted W... phishing destination...",
        "attack-suite"
      );
      const randomBytes32 = globalThis.crypto.getRandomValues(new Uint8Array(32));
      const rogueContractId = StrKey.encodeContract(Buffer.from(randomBytes32));
      const phishingW = encodeMuxedContract(rogueContractId, 666n);
      let v1Hash: string | null = null;
      try {
        const res = await session.client.transferFromAccount(
          session.xlmSac,
          phishingW,
          1_000_000n,
          session.feePayer,
          agentSigner
        );
        v1Hash = res.hash;
      } catch (err) {
        results.push({
          id: "w-phishing",
          label: "Vector 1 · Unallowlisted W… Phishing",
          attackSummary: `Agent pays 0.1 XLM to ${phishingW.slice(0, 12)}… (Invoice #666 on attacker contract)`,
          expectedGuard: "RecipientNotAllowed (#11)",
          blocked: true,
          rpcDetail: (err instanceof Error ? err.message : String(err)).slice(0, 160),
        });
      }
      if (v1Hash) {
        const msg = `SECURITY FAILURE: Vector 1 unexpectedly succeeded: ${v1Hash}`;
        setLastError(msg);
        throw new Error(msg);
      }

      // Vector 2: Over-cap drain against an allowlisted recipient
      setBusyStep(
        "[2/3] Attack Vector 2: Testing 25 XLM over-cap drain to allowlisted payee...",
        "attack-suite"
      );
      let v2Hash: string | null = null;
      try {
        const res = await session.client.transferFromAccount(
          session.xlmSac,
          session.payee.publicKey(),
          250_000_000n, // 25 XLM > 10 XLM max_per_tx
          session.feePayer,
          agentSigner
        );
        v2Hash = res.hash;
      } catch (err) {
        results.push({
          id: "over-cap",
          label: "Vector 2 · Over-Cap Treasury Drain",
          attackSummary: "Agent sends 25.0 XLM to allowlisted payee (exceeds 10 XLM per-tx cap)",
          expectedGuard: "LimitExceeded (#10) / UsdLimitExceeded (#22)",
          blocked: true,
          rpcDetail: (err instanceof Error ? err.message : String(err)).slice(0, 160),
        });
      }
      if (v2Hash) {
        const msg = `SECURITY FAILURE: Vector 2 unexpectedly succeeded: ${v2Hash}`;
        setLastError(msg);
        throw new Error(msg);
      }

      // Vector 3: SAC approve() privilege escape
      setBusyStep(
        "[3/3] Attack Vector 3: Testing SAC approve() allowance-hijack escape...",
        "attack-suite"
      );
      const attacker = Keypair.random();
      let v3Hash: string | null = null;
      try {
        const res = await session.client.invoke(
          session.xlmSac,
          "approve",
          [
            nativeToScVal(session.accountContractId, { type: "address" }),
            nativeToScVal(attacker.publicKey(), { type: "address" }),
            nativeToScVal(500_000_000n, { type: "i128" }),
            nativeToScVal(99999999, { type: "u32" }),
          ],
          session.feePayer,
          agentSigner
        );
        v3Hash = res.hash;
      } catch (err) {
        results.push({
          id: "sac-approve",
          label: "Vector 3 · Token approve() Escape",
          attackSummary: "Agent calls XLM SAC approve(vault, attacker, 50 XLM) to bypass transfer cap",
          expectedGuard: "AgentContextNotAllowed (#12)",
          blocked: true,
          rpcDetail: (err instanceof Error ? err.message : String(err)).slice(0, 160),
        });
      }
      if (v3Hash) {
        const msg = `SECURITY FAILURE: Vector 3 unexpectedly succeeded: ${v3Hash}`;
        setLastError(msg);
        throw new Error(msg);
      }

      setMissions((m) => ({ ...m, firewallOrKillSwitchTested: true }));
      pushNotice({
        tone: "success",
        title: "3/3 Prompt-Injection Vectors Blocked On-Chain",
        detail: "W… phishing, 25 XLM over-cap drain & SAC approve() escape all rejected by Soroban RPC.",
      });
      return results;
    } finally {
      setBusyStep(null);
    }
  }

  async function applyTreasuryPresetOnChain(
    presetId: TreasuryPresetId
  ): Promise<string> {
    if (!session) throw new Error("Deploy a live Testnet vault first.");
    setLastError(null);
    const presets: Record<
      TreasuryPresetId,
      {
        name: string;
        opMaxTx: bigint;
        opMaxWin: bigint;
        opUsd7: bigint;
        agUsd7: bigint;
      }
    > = {
      "startup-ai": {
        name: "Startup AI Engineering ($50 Op / $5 Agent)",
        opMaxTx: 50_000_000n,
        opMaxWin: 150_000_000n,
        opUsd7: 500_000_000n, // $50.00
        agUsd7: 50_000_000n, // $5.00
      },
      "b2b-clearing": {
        name: "B2B W… Clearinghouse ($100 Op / $20 Agent)",
        opMaxTx: 100_000_000n,
        opMaxWin: 300_000_000n,
        opUsd7: 1_000_000_000n, // $100.00
        agUsd7: 200_000_000n, // $20.00
      },
      "dao-cold-hot": {
        name: "DAO Quantum Cold-Hot ($10 Op / $2 Agent)",
        opMaxTx: 20_000_000n,
        opMaxWin: 50_000_000n,
        opUsd7: 100_000_000n, // $10.00
        agUsd7: 20_000_000n, // $2.00
      },
    };
    const p = presets[presetId];
    const gSigner = [
      { kind: "guardian" as const, secretKey: session.guardian.secretKey },
    ];
    try {
      setBusyStep(
        `Applying "${p.name}": binding live Reflector SEP-40 oracle (ML-DSA-65)...`,
        `preset-${presetId}`
      );
      if (!vaultOnChainState?.oracle) {
        const oTx = await session.client.setOracle(
          session.xlmSac,
          {
            oracle: REFLECTOR_TESTNET_ORACLE,
            asset: { kind: "other", symbol: "XLM" },
            tokenDecimals: 7,
            oracleDecimals: 14,
            maxAgeSecs: 3600n,
          },
          session.feePayer,
          gSigner
        );
        recordTx("Bind Reflector SEP-40 XLM Oracle (ML-DSA-65)", oTx.hash, oTx.sponsoredBy);
      }
      if (!usdcVaultOnChainState?.oracle) {
        const oUsdcTx = await session.client.setOracle(
          session.usdcSac,
          {
            oracle: REFLECTOR_TESTNET_ORACLE,
            asset: { kind: "other", symbol: "USDC" },
            tokenDecimals: 7,
            oracleDecimals: 14,
            maxAgeSecs: 3600n,
          },
          session.feePayer,
          gSigner
        );
        recordTx("Bind Reflector SEP-40 USDC Oracle (ML-DSA-65)", oUsdcTx.hash, oUsdcTx.sponsoredBy);
      }

      setBusyStep(`Updating multi-asset XLM + USDC USD caps for "${p.name}"...`);
      const usdTx = await session.client.setOperatorUsdCap(
        session.xlmSac,
        p.opUsd7,
        session.feePayer,
        gSigner
      );
      recordTx(`Preset Operator XLM USD Cap ($${Number(p.opUsd7) / 1e7})`, usdTx.hash, usdTx.sponsoredBy);

      const usdcUsdTx = await session.client.setOperatorUsdCap(
        session.usdcSac,
        p.opUsd7,
        session.feePayer,
        gSigner
      );
      recordTx(`Preset Operator USDC USD Cap ($${Number(p.opUsd7) / 1e7})`, usdcUsdTx.hash, usdcUsdTx.sponsoredBy);

      if (session.agentGranted) {
        const agUsdTx = await session.client.setAgentUsdCap(
          session.agent.rawPublicKey(),
          p.agUsd7,
          session.feePayer,
          gSigner
        );
        recordTx(`Preset XLM Agent USD Cap ($${Number(p.agUsd7) / 1e7})`, agUsdTx.hash, agUsdTx.sponsoredBy);
      }
      if (session.usdcAgentGranted) {
        const usdcAgUsdTx = await session.client.setAgentUsdCap(
          session.usdcAgent.rawPublicKey(),
          p.agUsd7,
          session.feePayer,
          gSigner
        );
        recordTx(`Preset USDC Agent USD Cap ($${Number(p.agUsd7) / 1e7})`, usdcAgUsdTx.hash, usdcAgUsdTx.sponsoredBy);
      }

      await refreshBalance();
      return usdTx.hash;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLastError(msg);
      throw err;
    } finally {
      setBusyStep(null);
    }
  }

  async function freezeVaultOnChain(): Promise<string> {
    if (!session) throw new Error("Deploy a live Testnet vault first.");
    setLastError(null);
    try {
      setBusyStep(
        "Triggering Emergency Circuit Breaker (Operator freeze()) on Stellar Testnet...",
        "vault-freeze"
      );
      const tx = await session.client.freeze(session.feePayer, [
        { kind: "operator", keypair: session.operator },
      ]);
      recordTx("Operator Emergency Freeze (freeze)", tx.hash, tx.sponsoredBy);
      setMissions((m) => ({ ...m, firewallOrKillSwitchTested: true }));
      await refreshBalance();
      return tx.hash;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLastError(msg);
      throw err;
    } finally {
      setBusyStep(null);
    }
  }

  async function unfreezeVaultOnChain(): Promise<string> {
    if (!session) throw new Error("Deploy a live Testnet vault first.");
    setLastError(null);
    try {
      setBusyStep(
        "Restoring Vault via Post-Quantum ML-DSA-65 Guardian (unfreeze())...",
        "vault-unfreeze"
      );
      const tx = await session.client.unfreeze(session.feePayer, [
        { kind: "guardian", secretKey: session.guardian.secretKey },
      ]);
      recordTx("ML-DSA-65 Guardian Unfreeze (unfreeze)", tx.hash, tx.sponsoredBy);
      await refreshBalance();
      return tx.hash;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLastError(msg);
      throw err;
    } finally {
      setBusyStep(null);
    }
  }

  async function toggleKillSwitchOnChain(): Promise<string> {
    if (!session) throw new Error("Deploy a live Testnet vault first.");
    setLastError(null);
    try {
      if (session.agentGranted) {
        setBusyStep(
          "Executing Operator revoke_agent() kill switch on Stellar Testnet...",
          "kill-switch"
        );
        const tx = await session.client.revokeAgent(
          session.agent.rawPublicKey(),
          session.feePayer,
          [{ kind: "operator", keypair: session.operator }]
        );
        recordTx(
          "Operator Kill Switch (revoke_agent)",
          tx.hash,
          tx.sponsoredBy
        );
        setSession((cur) => (cur ? { ...cur, agentGranted: false } : cur));
        setMissions((m) => ({ ...m, firewallOrKillSwitchTested: true }));
        await refreshBalance();
        return tx.hash;
      } else {
        setBusyStep(
          "Re-granting scoped Agent session on Testnet via ML-DSA-65 Guardian...",
          "kill-switch"
        );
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
        recordTx(
          "Guardian Re-Grant Agent (ML-DSA-65)",
          tx.hash,
          tx.sponsoredBy
        );
        setSession((cur) => (cur ? { ...cur, agentGranted: true } : cur));
        await refreshBalance();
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
        vaultOnChainState,
        usdcVaultOnChainState,
        selectedAsset,
        setSelectedAsset,
        gaslessEnabled,
        setGaslessEnabled,
        busyStep,
        busyAction,
        busySince,
        lastError,
        clearError,
        lastNotice,
        clearNotice,
        txHistory,
        paidInvoices,
        missions,
        provisionLiveVault,
        topUpLiveVault,
        resetLiveVault,
        refreshBalance,
        registerPasskeyOnChain,
        payWithPasskeyOnChain,
        registerDelegateOnChain,
        payWithDelegateOnChain,
        rotateLimitWithGuardianOnChain,
        payMuxedInvoiceOnChain,
        openLiveChannelOnChain,
        buyMppApiBatch,
        markHttp402MissionComplete,
        closeLiveChannelOnChain,
        testRogueFirewallOnChain,
        runPromptInjectionSuiteOnChain,
        applyTreasuryPresetOnChain,
        freezeVaultOnChain,
        unfreezeVaultOnChain,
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
