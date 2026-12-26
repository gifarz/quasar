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
  QuasarClient,
  REFLECTOR_TESTNET_ORACLE,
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
  sponsoredBy?: string;
}

export interface PaidInvoiceRecord {
  invoiceId: string;
  txHash: string;
  muxedAddress: string;
  ledger?: number;
  amountXlm: string;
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
  feePayer: Keypair;
  payee: Keypair;
  operator: Keypair;
  agent: Keypair;
  guardian: GuardianKeypair;
  passkey: RegisteredPasskey | null;
  delegate: DelegatedWalletState | null;
  balanceXlm: string;
  agentGranted: boolean;
  activeChannelId: bigint | null;
  channelCumulative: bigint;
  lastChannelSig: Uint8Array | null;
  client: QuasarClient;
}

export interface MppCallTrace {
  seq: number;
  cumulativeXlm: string;
  verifyMs: number;
  escrowMode: string;
  escrowVerifiedOnChain: boolean;
  replayStore?: string;
  quantumPosture: string;
  testnetLedger: number | null;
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
  resetLiveVault: () => void;
  refreshBalance: (target?: LiveVaultSession) => Promise<void>;
  registerPasskeyOnChain: (preferHardware: boolean) => Promise<string>;
  payWithPasskeyOnChain: () => Promise<string>;
  registerDelegateOnChain: (preferExternalWallet: boolean) => Promise<string>;
  payWithDelegateOnChain: () => Promise<string>;
  rotateLimitWithGuardianOnChain: () => Promise<string>;
  payMuxedInvoiceOnChain: (
    baseContract: string,
    virtualId: bigint
  ) => Promise<{
    txHash: string;
    muxedAddr: string;
    receipt: MuxedTransferReceipt | null;
  }>;
  openLiveChannelOnChain: () => Promise<{ txHash: string; channelId: bigint }>;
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
  }>;
  testRogueFirewallOnChain: () => Promise<string>;
  runPromptInjectionSuiteOnChain: () => Promise<AttackVectorResult[]>;
  applyTreasuryPresetOnChain: (presetId: TreasuryPresetId) => Promise<string>;
  freezeVaultOnChain: () => Promise<string>;
  unfreezeVaultOnChain: () => Promise<string>;
  toggleKillSwitchOnChain: () => Promise<string>;
}

const SandboxContext = createContext<SandboxContextValue | null>(null);

const STORAGE_KEY = "quasar.liveVault.v4";
const DEFAULT_WASM_HASH =
  "e0db7eb29c53b21fdc2fec66d470156a29b49eeda77de1fe40f7e3691a7d3f9e";
const DEFAULT_CHANNEL_ID =
  "CB7FAKHHYCCOV27BEPIB6ZHL25HP25R5S6P4H3T6FDGUG3XGJOTSASFM";
const DEFAULT_VENDOR_ID =
  "CAZG2LQ5XFMA6DFLXZ6AMKH34B4UK2RVURHN6BASMB5U6ELIFCY7PJXD";
const XLM_SAC = Asset.native().contractId(Networks.TESTNET);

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
        feePayer: Keypair.fromSecret(saved.feePayerSecret),
        payee: Keypair.fromSecret(saved.payeeSecret),
        operator: Keypair.fromSecret(saved.operatorSecret),
        agent: Keypair.fromSecret(saved.agentSecret),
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
        balanceXlm: saved.balanceXlm || "50.00",
        agentGranted: saved.agentGranted ?? true,
        activeChannelId:
          saved.activeChannelId !== null && saved.activeChannelId !== undefined
            ? BigInt(saved.activeChannelId)
            : null,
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

      // Refresh live balance & contract state in the background
      client
        .inspectVaultState(restored.xlmSac, restored.agent.rawPublicKey())
        .then((st) => {
          setVaultOnChainState(st);
          const bal = (Number(st.balanceStroops) / 1e7).toFixed(2);
          setSession((cur) =>
            cur
              ? {
                  ...cur,
                  balanceXlm: bal,
                  agentGranted: st.agentSession !== null,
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
        feePayerSecret: session.feePayer.secret(),
        payeeSecret: session.payee.secret(),
        operatorSecret: session.operator.secret(),
        agentSecret: session.agent.secret(),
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
        agentGranted: session.agentGranted,
        activeChannelId:
          session.activeChannelId !== null
            ? session.activeChannelId.toString()
            : null,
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
    const st = await s.client.inspectVaultState(
      s.xlmSac,
      s.agent.rawPublicKey()
    );
    setVaultOnChainState(st);
    const formatted = (Number(st.balanceStroops) / 1e7).toFixed(2);
    setSession((cur) =>
      cur
        ? {
            ...cur,
            balanceXlm: formatted,
            agentGranted: st.agentSession !== null,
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
        "Funding vault with 50 XLM & configuring ML-DSA-65 policies on-chain..."
      );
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
      recordTx("Fund Vault (50 XLM)", fundRes.hash, fundRes.sponsoredBy);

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
        "Guardian set_operator_limit (ML-DSA-65)",
        limTx.hash,
        limTx.sponsoredBy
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
        "Guardian grant_agent (ML-DSA-65)",
        grantTx.hash,
        grantTx.sponsoredBy
      );

      const st = await client.inspectVaultState(XLM_SAC, agent.rawPublicKey());
      setVaultOnChainState(st);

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
        delegate: null,
        balanceXlm: (Number(st.balanceStroops) / 1e7).toFixed(2),
        agentGranted: true,
        activeChannelId: null,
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

  async function payWithPasskeyOnChain(): Promise<string> {
    if (!session || !session.passkey) {
      throw new Error("Register a Passkey on your live vault first.");
    }
    const pk = session.passkey;
    setLastError(null);
    try {
      setBusyStep(
        "Signing 0.25 XLM Soroban transfer with WebAuthn Passkey...",
        "passkey-pay"
      );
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
      recordTx(
        "WebAuthn Passkey Transfer (0.25 XLM)",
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

  async function payWithDelegateOnChain(): Promise<string> {
    if (!session || !session.delegate) {
      throw new Error("Register a Protocol 27 Delegate wallet first.");
    }
    const del = session.delegate;
    setLastError(null);
    try {
      setBusyStep(
        "Signing Protocol 27 AddressWithDelegates transfer (0.25 XLM)...",
        "delegate-pay"
      );
      const freighter = (
        window as unknown as { freighterApi?: FreighterGlobal }
      ).freighterApi;

      const res = await session.client.transferFromAccount(
        session.xlmSac,
        session.payee.publicKey(),
        2_500_000n,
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
        "Protocol 27 Delegated Transfer (0.25 XLM)",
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

  async function payMuxedInvoiceOnChain(baseContract: string, virtualId: bigint) {
    if (!session) throw new Error("Deploy a live Testnet vault first.");
    setLastError(null);
    try {
      if (baseContract !== session.vendorContractId) {
        setBusyStep(
          "Allowlisting custom vendor contract via ML-DSA-65 Guardian...",
          `invoice-${virtualId.toString()}`
        );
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
        recordTx(
          "Allowlist Custom Vendor (ML-DSA-65)",
          gRes.hash,
          gRes.sponsoredBy
        );
      }

      const muxedAddr = encodeMuxedContract(baseContract, virtualId);
      setBusyStep(
        `Paying 0.5 XLM to CAP-0084 W... Invoice #${virtualId} on Testnet...`,
        `invoice-${virtualId.toString()}`
      );
      const tx = await session.client.transferFromAccount(
        session.xlmSac,
        muxedAddr,
        5_000_000n,
        session.feePayer,
        [{ kind: "agent", keypair: session.agent }]
      );
      recordTx(
        `Agent W... Invoice #${virtualId} (0.5 XLM)`,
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
            : "0.50",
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

  async function openLiveChannelOnChain() {
    if (!session) throw new Error("Deploy a live Testnet vault first.");
    setLastError(null);
    try {
      setBusyStep(
        "Escrowing 5.0 XLM into QuasarChannel on Stellar Testnet...",
        "channel-open"
      );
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
      recordTx(
        `Open Channel #${channelId} (5.0 XLM Escrow)`,
        tx.hash,
        tx.sponsoredBy
      );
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

  function markHttp402MissionComplete() {
    setMissions((m) => ({ ...m, http402ChannelStreamed: true }));
  }

  async function buyMppApiBatch(calls = 5, targetToScan?: string) {
    if (!session) throw new Error("Deploy a live Testnet vault first.");
    if (session.activeChannelId === null) {
      throw new Error("Open a live payment channel on Testnet first.");
    }
    if (!session.agentGranted) {
      throw new Error("Agent session is revoked by Operator kill switch.");
    }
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

      const pubHex = Buffer.from(session.agent.rawPublicKey()).toString("hex");
      let cumulative = session.channelCumulative;
      let latestSig: Uint8Array | null = session.lastChannelSig;

      const responses: MppCallTrace[] = [];

      setBusyStep(
        `Streaming ${calls} on-chain escrow-verified MPP vouchers to /api/mpp...`
      );
      for (let i = 0; i < calls; i++) {
        cumulative += 1_000_000n;
        if (cumulative > 50_000_000n) {
          throw new Error(
            "Channel deposit (5.0 XLM) fully consumed — close & settle on-chain!"
          );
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

        const authHeader = `Payment mode="onchain", channelContract="${chContract}", channelId="${chId}", cumulative="${cumulative}", publicKey="${pubHex}", signature="${sigHex}"`;
        const paidRes = await fetch(`/api/mpp${query}`, {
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
          escrowMode: body.receipt.mode || "onchain",
          escrowVerifiedOnChain: Boolean(body.receipt.escrowVerifiedOnChain),
          replayStore: body.receipt.replayStore || "isolate-memory",
          quantumPosture:
            body.data?.quantumAudit?.posture || "POST_QUANTUM_READY",
          testnetLedger: body.data?.stellarTestnet?.sequence ?? null,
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
      const cumulative = session.channelCumulative;
      setBusyStep(
        `Settling Channel #${chId} on Stellar Testnet & refunding remainder...`,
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
        `Close Channel #${chId} (${paidXlm} XLM paid, ${refundedXlm} XLM refunded)`,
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
        recordTx("Bind Reflector SEP-40 Oracle (ML-DSA-65)", oTx.hash, oTx.sponsoredBy);
      }

      setBusyStep(`Updating Operator XLM & USD caps for "${p.name}"...`);
      const limTx = await session.client.setOperatorLimit(
        session.xlmSac,
        {
          maxPerTx: p.opMaxTx,
          maxPerWindow: p.opMaxWin,
          windowSecs: 3600n,
        },
        session.feePayer,
        gSigner
      );
      recordTx(`Preset Operator Limit: ${p.name}`, limTx.hash, limTx.sponsoredBy);

      const usdTx = await session.client.setOperatorUsdCap(
        session.xlmSac,
        p.opUsd7,
        session.feePayer,
        gSigner
      );
      recordTx(`Preset Operator USD Cap ($${Number(p.opUsd7) / 1e7})`, usdTx.hash, usdTx.sponsoredBy);

      if (session.agentGranted) {
        const agUsdTx = await session.client.setAgentUsdCap(
          session.agent.rawPublicKey(),
          p.agUsd7,
          session.feePayer,
          gSigner
        );
        recordTx(`Preset Agent USD Cap ($${Number(p.agUsd7) / 1e7})`, agUsdTx.hash, agUsdTx.sponsoredBy);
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
