import {
  Account,
  Address,
  Contract,
  FeeBumpTransaction,
  Keypair,
  Networks,
  Operation,
  StrKey,
  Transaction,
  TransactionBuilder,
  hash,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import {
  AgentGrantInput,
  QuasarSignerInput,
  SpendLimitInput,
  agentGrantToScVal,
  signQuasarAuthEntry,
  spendLimitToScVal,
} from "./auth.js";
import { muxedAddressToScVal } from "./crypto.js";

export interface QuasarClientConfig {
  rpcUrl?: string;
  networkPassphrase?: string;
  accountContractId: string;
  channelContractId?: string;
  sponsorEndpoint?: string;
}

export interface TxResult {
  hash: string;
  status: string;
  ledger?: number;
  returnValue?: unknown;
  sponsoredBy?: string;
}

export interface PasskeyRecordInput {
  publicKey65: Uint8Array;
  rpIdHash: Uint8Array;
  origin: string;
  requireUv: boolean;
}

export type OracleAssetInput =
  | { kind: "stellar"; address: string }
  | { kind: "other"; symbol: string };

export interface OracleConfigInput {
  oracle: string;
  asset: OracleAssetInput;
  tokenDecimals: number;
  oracleDecimals: number;
  maxAgeSecs: bigint;
}

/** Live Reflector CEX/DEX SEP-40 price oracle on Stellar Testnet. */
export const REFLECTOR_TESTNET_ORACLE =
  "CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63";

export function passkeyRecordToScVal(r: PasskeyRecordInput): xdr.ScVal {
  // Keys MUST be sorted alphabetically for Soroban ScMap
  return xdr.ScVal.scvMap([
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("origin"),
      val: xdr.ScVal.scvBytes(Buffer.from(new TextEncoder().encode(r.origin))),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("public_key"),
      val: xdr.ScVal.scvBytes(Buffer.from(r.publicKey65)),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("require_uv"),
      val: xdr.ScVal.scvBool(r.requireUv),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("rp_id_hash"),
      val: xdr.ScVal.scvBytes(Buffer.from(r.rpIdHash)),
    }),
  ]);
}

export function oracleAssetToScVal(a: OracleAssetInput): xdr.ScVal {
  if (a.kind === "stellar") {
    return xdr.ScVal.scvVec([
      xdr.ScVal.scvSymbol("Stellar"),
      nativeToScVal(a.address, { type: "address" }),
    ]);
  }
  return xdr.ScVal.scvVec([
    xdr.ScVal.scvSymbol("Other"),
    xdr.ScVal.scvSymbol(a.symbol),
  ]);
}

export function oracleConfigToScVal(c: OracleConfigInput): xdr.ScVal {
  // Keys MUST be sorted alphabetically for Soroban ScMap
  return xdr.ScVal.scvMap([
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("asset"),
      val: oracleAssetToScVal(c.asset),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("max_age_secs"),
      val: nativeToScVal(c.maxAgeSecs, { type: "u64" }),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("oracle"),
      val: nativeToScVal(c.oracle, { type: "address" }),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("oracle_decimals"),
      val: nativeToScVal(c.oracleDecimals, { type: "u32" }),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("token_decimals"),
      val: nativeToScVal(c.tokenDecimals, { type: "u32" }),
    }),
  ]);
}

export interface OnChainVaultState {
  accountContractId: string;
  tokenContractId: string;
  balanceStroops: bigint;
  guardianBytes: number;
  guardianSha256Hex: string;
  isFrozen: boolean;
  channelContractId: string | null;
  oracle: {
    oracle: string;
    tokenDecimals: number;
    oracleDecimals: number;
    maxAgeSecs: bigint;
  } | null;
  operatorLimit: {
    maxPerTx: bigint;
    maxPerWindow: bigint;
    windowSecs: bigint;
  } | null;
  operatorWindow: {
    start: bigint;
    spent: bigint;
  };
  operatorUsdCap: bigint | null;
  operatorUsdWindow: {
    start: bigint;
    spent: bigint;
  };
  agentUsdCap?: bigint | null;
  agentUsdWindow?: {
    start: bigint;
    spent: bigint;
  };
  agentSession?: {
    token: string;
    expiresAt: bigint;
    recipients: string[];
    limit: {
      maxPerTx: bigint;
      maxPerWindow: bigint;
      windowSecs: bigint;
    };
    window: {
      start: bigint;
      spent: bigint;
    };
  } | null;
}

export interface OnChainChannelState {
  id: bigint;
  funder: string;
  payee: string;
  token: string;
  commitmentKeyHex: string;
  deposit: bigint;
  claimed: bigint;
  expiresAt: bigint;
  closed: boolean;
}

export interface VaultEventSummary {
  id: string;
  ledger: number;
  txHash: string;
  topics: string[];
  summary: string;
}

export interface MuxedTransferReceipt {
  txHash: string;
  ledger: number;
  tokenContract: string;
  from: string;
  toBaseContract: string;
  toMuxedId: bigint;
  amount: bigint;
}

export class QuasarClient {
  readonly server: rpc.Server;
  readonly networkPassphrase: string;
  readonly accountContractId: string;
  readonly channelContractId?: string;
  sponsorEndpoint?: string;

  constructor(cfg: QuasarClientConfig) {
    this.server = new rpc.Server(
      cfg.rpcUrl ?? "https://soroban-testnet.stellar.org"
    );
    this.networkPassphrase = cfg.networkPassphrase ?? Networks.TESTNET;
    this.accountContractId = cfg.accountContractId;
    this.channelContractId = cfg.channelContractId;
    this.sponsorEndpoint = cfg.sponsorEndpoint;
  }

  /**
   * Simulates, signs any `accountContractId` auth entries with `quasarSigners`,
   * signs the outer fee-payer transaction with `feePayer`, submits, and polls.
   */
  async invoke(
    contractId: string,
    method: string,
    args: xdr.ScVal[],
    feePayer: Keypair,
    quasarSigners: QuasarSignerInput[] = []
  ): Promise<TxResult> {
    const source = await this.server.getAccount(feePayer.publicKey());
    const contract = new Contract(contractId);
    const tx = new TransactionBuilder(source, {
      fee: "1000000",
      networkPassphrase: this.networkPassphrase,
    })
      .addOperation(contract.call(method, ...args))
      .setTimeout(60)
      .build();

    const sim = await this.server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) {
      throw new Error(`Simulation failed for ${method}: ${sim.error}`);
    }

    const latestLedger = sim.latestLedger;
    const validUntil = latestLedger + 100;

    let finalSim = sim;
    // Sign custom-account auth entries, then RE-SIMULATE so Soroban RPC
    // executes `__check_auth`, computes the storage footprint (Guardian /
    // Operator / Agent keys), and prices CPU + 3,309-byte ML-DSA-65 tx fees.
    const simResult = sim.result;
    if (simResult && simResult.auth && simResult.auth.length > 0 && quasarSigners.length > 0) {
      const signedAuth: xdr.SorobanAuthorizationEntry[] = [];
      for (const entry of simResult.auth) {
        signedAuth.push(
          await signQuasarAuthEntry(
            entry,
            validUntil,
            this.networkPassphrase,
            quasarSigners
          )
        );
      }
      simResult.auth = signedAuth;

      const withSignedAuth = rpc.assembleTransaction(tx, sim).build();
      const sim2 = await this.server.simulateTransaction(withSignedAuth);
      if (rpc.Api.isSimulationError(sim2)) {
        throw new Error(
          `Post-sign simulation failed for ${method}: ${sim2.error}`
        );
      }
      finalSim = sim2;
    }

    const assembled = rpc.assembleTransaction(tx, finalSim).build();
    assembled.sign(feePayer);

    let toSubmit: Transaction | FeeBumpTransaction = assembled;
    let sponsoredBy: string | undefined;

    if (this.sponsorEndpoint) {
      const spRes = await fetch(this.sponsorEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ txXdr: assembled.toXDR() }),
      });
      const spBody = (await spRes.json()) as {
        sponsored?: boolean;
        sponsorAddress?: string;
        feeBumpXdr?: string;
        error?: string;
      };
      if (!spRes.ok || !spBody.feeBumpXdr) {
        throw new Error(
          `Gasless relayer failed: ${spBody.error || spRes.status}`
        );
      }
      toSubmit = TransactionBuilder.fromXDR(
        spBody.feeBumpXdr,
        this.networkPassphrase
      );
      sponsoredBy = spBody.sponsorAddress;
    }

    const sent = await this.server.sendTransaction(toSubmit);
    if (sent.status === "ERROR") {
      throw new Error(
        `sendTransaction failed for ${method}: ${JSON.stringify(sent.errorResult?.toXDR("base64"))}`
      );
    }

    for (let i = 0; i < 40; i++) {
      const got = await this.server.getTransaction(sent.hash);
      if (got.status === rpc.Api.GetTransactionStatus.SUCCESS) {
        const rv = got.returnValue ? scValToNative(got.returnValue) : undefined;
        return {
          hash: sent.hash,
          status: got.status,
          ledger: got.ledger,
          returnValue: rv,
          sponsoredBy,
        };
      }
      if (got.status === rpc.Api.GetTransactionStatus.FAILED) {
        throw new Error(
          `Transaction ${sent.hash} failed on-chain: ${got.resultXdr?.toXDR("base64") ?? ""}`
        );
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
    throw new Error(`Transaction ${sent.hash} timed out`);
  }

  /**
   * Deploys a brand-new `QuasarAccount` (`C...`) directly from an already-uploaded
   * 32-byte WASM hash on Stellar (works natively in both browsers and Node!).
   */
  static async deployAccountFromWasmHash(opts: {
    wasmHashHex: string;
    guardianPublicKey1952: Uint8Array;
    operatorPublicKey32: Uint8Array;
    feePayer: Keypair;
    rpcUrl?: string;
    networkPassphrase?: string;
  }): Promise<{ contractId: string; txHash: string }> {
    const server = new rpc.Server(
      opts.rpcUrl ?? "https://soroban-testnet.stellar.org"
    );
    const networkPassphrase = opts.networkPassphrase ?? Networks.TESTNET;
    const source = await server.getAccount(opts.feePayer.publicKey());

    const wasmHash = new Uint8Array(32);
    const cleanHex = opts.wasmHashHex.trim();
    for (let i = 0; i < 32; i++) {
      wasmHash[i] = parseInt(cleanHex.slice(i * 2, i * 2 + 2), 16);
    }
    const salt = globalThis.crypto.getRandomValues(new Uint8Array(32));

    const op = Operation.createCustomContract({
      address: new Address(opts.feePayer.publicKey()),
      wasmHash,
      salt,
      constructorArgs: [
        xdr.ScVal.scvBytes(Buffer.from(opts.guardianPublicKey1952)),
        xdr.ScVal.scvBytes(Buffer.from(opts.operatorPublicKey32)),
      ],
    });

    const tx = new TransactionBuilder(source, {
      fee: "2000000",
      networkPassphrase,
    })
      .addOperation(op)
      .setTimeout(60)
      .build();

    const sim = await server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) {
      throw new Error(`Account deploy simulation failed: ${sim.error}`);
    }
    const assembled = rpc.assembleTransaction(tx, sim).build();
    assembled.sign(opts.feePayer);

    const sent = await server.sendTransaction(assembled);
    if (sent.status === "ERROR") {
      throw new Error("sendTransaction failed for deployAccountFromWasmHash");
    }

    for (let i = 0; i < 40; i++) {
      const got = await server.getTransaction(sent.hash);
      if (got.status === rpc.Api.GetTransactionStatus.SUCCESS) {
        const contractId = String(
          got.returnValue ? scValToNative(got.returnValue) : ""
        );
        return { contractId, txHash: sent.hash };
      }
      if (got.status === rpc.Api.GetTransactionStatus.FAILED) {
        throw new Error(`Deploy transaction ${sent.hash} failed on-chain`);
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
    throw new Error(`Deploy transaction ${sent.hash} timed out`);
  }

  /** Zero-fee read simulation against any Soroban contract view function. */
  async simulateRead(
    contractId: string,
    method: string,
    args: xdr.ScVal[] = []
  ): Promise<unknown> {
    const dummy = new Account(
      "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
      "0"
    );
    const contract = new Contract(contractId);
    const tx = new TransactionBuilder(dummy, {
      fee: "100",
      networkPassphrase: this.networkPassphrase,
    })
      .addOperation(contract.call(method, ...args))
      .setTimeout(30)
      .build();

    const sim = await this.server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim) || !sim.result?.retval) {
      return undefined;
    }
    return scValToNative(sim.result.retval);
  }

  /**
   * Reads the complete live on-chain governance, spend-window, balance, and
   * optional agent session state of any deployed `QuasarAccount` (`C...`).
   */
  async inspectVaultState(
    tokenContractId: string,
    agentPublicKey32?: Uint8Array
  ): Promise<OnChainVaultState> {
    const tokenArg = [nativeToScVal(tokenContractId, { type: "address" })];
    const agentArg = agentPublicKey32
      ? [xdr.ScVal.scvBytes(Buffer.from(agentPublicKey32))]
      : null;
    const [
      balanceStroops,
      rawGuardian,
      rawFrozen,
      rawChannel,
      rawOracle,
      rawOpLimit,
      rawOpWindow,
      rawOpUsdCap,
      rawOpUsdWin,
      rawAgent,
      rawAgentUsdCap,
      rawAgentUsdWin,
    ] = await Promise.all([
      this.getBalance(tokenContractId, this.accountContractId),
      this.simulateRead(this.accountContractId, "guardian"),
      this.simulateRead(this.accountContractId, "is_frozen"),
      this.simulateRead(this.accountContractId, "channel"),
      this.simulateRead(this.accountContractId, "oracle", tokenArg),
      this.simulateRead(this.accountContractId, "operator_limit", tokenArg),
      this.simulateRead(this.accountContractId, "operator_window", tokenArg),
      this.simulateRead(this.accountContractId, "operator_usd_cap", tokenArg),
      this.simulateRead(this.accountContractId, "operator_usd_window", tokenArg),
      agentArg
        ? this.simulateRead(this.accountContractId, "agent", agentArg)
        : Promise.resolve(undefined),
      agentArg
        ? this.simulateRead(this.accountContractId, "agent_usd_cap", agentArg)
        : Promise.resolve(undefined),
      agentArg
        ? this.simulateRead(this.accountContractId, "agent_usd_window", agentArg)
        : Promise.resolve(undefined),
    ]);

    const guardianBuf =
      rawGuardian instanceof Uint8Array || Buffer.isBuffer(rawGuardian)
        ? new Uint8Array(rawGuardian)
        : new Uint8Array(0);
    const guardianSha256Hex =
      guardianBuf.length > 0
        ? Buffer.from(hash(Buffer.from(guardianBuf))).toString("hex")
        : "";

    const opLimObj = rawOpLimit as
      | { max_per_tx: bigint; max_per_window: bigint; window_secs: bigint }
      | null
      | undefined;
    const opWinObj = (rawOpWindow as
      | { start: bigint; spent: bigint }
      | undefined) ?? { start: 0n, spent: 0n };
    const opUsdWinObj = (rawOpUsdWin as
      | { start: bigint; spent: bigint }
      | undefined) ?? { start: 0n, spent: 0n };
    const oracleObj = rawOracle as
      | {
          oracle: string;
          token_decimals: number;
          oracle_decimals: number;
          max_age_secs: bigint;
        }
      | null
      | undefined;

    let agentSession: OnChainVaultState["agentSession"] = undefined;
    if (agentPublicKey32) {
      if (rawAgent && typeof rawAgent === "object" && "grant" in rawAgent) {
        const a = rawAgent as {
          grant: {
            token: string;
            expires_at: bigint;
            recipients: string[];
            limit: {
              max_per_tx: bigint;
              max_per_window: bigint;
              window_secs: bigint;
            };
          };
          window: { start: bigint; spent: bigint };
        };
        agentSession = {
          token: String(a.grant.token),
          expiresAt: BigInt(a.grant.expires_at),
          recipients: (a.grant.recipients ?? []).map(String),
          limit: {
            maxPerTx: BigInt(a.grant.limit.max_per_tx),
            maxPerWindow: BigInt(a.grant.limit.max_per_window),
            windowSecs: BigInt(a.grant.limit.window_secs),
          },
          window: {
            start: BigInt(a.window.start),
            spent: BigInt(a.window.spent),
          },
        };
      } else {
        agentSession = null;
      }
    }

    const agentUsdWinObj = rawAgentUsdWin as
      | { start: bigint; spent: bigint }
      | undefined;

    return {
      accountContractId: this.accountContractId,
      tokenContractId,
      balanceStroops,
      guardianBytes: guardianBuf.length,
      guardianSha256Hex,
      isFrozen: Boolean(rawFrozen),
      channelContractId: rawChannel ? String(rawChannel) : null,
      oracle: oracleObj
        ? {
            oracle: String(oracleObj.oracle),
            tokenDecimals: Number(oracleObj.token_decimals),
            oracleDecimals: Number(oracleObj.oracle_decimals),
            maxAgeSecs: BigInt(oracleObj.max_age_secs),
          }
        : null,
      operatorLimit: opLimObj
        ? {
            maxPerTx: BigInt(opLimObj.max_per_tx),
            maxPerWindow: BigInt(opLimObj.max_per_window),
            windowSecs: BigInt(opLimObj.window_secs),
          }
        : null,
      operatorWindow: {
        start: BigInt(opWinObj.start ?? 0n),
        spent: BigInt(opWinObj.spent ?? 0n),
      },
      operatorUsdCap:
        rawOpUsdCap !== undefined && rawOpUsdCap !== null
          ? BigInt(rawOpUsdCap as bigint | number | string)
          : null,
      operatorUsdWindow: {
        start: BigInt(opUsdWinObj.start ?? 0n),
        spent: BigInt(opUsdWinObj.spent ?? 0n),
      },
      agentUsdCap: agentPublicKey32
        ? rawAgentUsdCap !== undefined && rawAgentUsdCap !== null
          ? BigInt(rawAgentUsdCap as bigint | number | string)
          : null
        : undefined,
      agentUsdWindow: agentUsdWinObj
        ? {
            start: BigInt(agentUsdWinObj.start ?? 0n),
            spent: BigInt(agentUsdWinObj.spent ?? 0n),
          }
        : undefined,
      agentSession,
    };
  }

  /** Reads live `Channel(id)` escrow state directly from `QuasarChannel`. */
  async inspectChannelOnChain(
    channelId: bigint,
    channelContractOverride?: string
  ): Promise<OnChainChannelState | null> {
    const target = channelContractOverride ?? this.channelContractId;
    if (!target) return null;
    const raw = await this.simulateRead(target, "channel", [
      nativeToScVal(channelId, { type: "u64" }),
    ]);
    if (!raw || typeof raw !== "object" || !("deposit" in raw)) {
      return null;
    }
    const ch = raw as {
      funder: string;
      payee: string;
      token: string;
      commitment_key: Uint8Array;
      deposit: bigint;
      claimed: bigint;
      expires_at: bigint;
      closed: boolean;
    };
    return {
      id: channelId,
      funder: String(ch.funder),
      payee: String(ch.payee),
      token: String(ch.token),
      commitmentKeyHex: Buffer.from(ch.commitment_key).toString("hex"),
      deposit: BigInt(ch.deposit),
      claimed: BigInt(ch.claimed),
      expiresAt: BigInt(ch.expires_at),
      closed: Boolean(ch.closed),
    };
  }

  /** Fetches recent contract events emitted by this `QuasarAccount` via Soroban RPC. */
  async getRecentVaultEvents(limit = 8): Promise<VaultEventSummary[]> {
    try {
      const latest = await this.server.getLatestLedger();
      const startLedger = Math.max(1, latest.sequence - 15_000);
      const res = await this.server.getEvents({
        startLedger,
        filters: [
          {
            type: "contract",
            contractIds: [this.accountContractId],
          },
        ],
        limit,
      });
      return (res.events ?? []).map((ev) => {
        const topics = (ev.topic ?? []).map((t) => String(scValToNative(t)));
        let summary = "";
        try {
          const val = ev.value ? scValToNative(ev.value) : null;
          summary =
            typeof val === "object" && val !== null
              ? JSON.stringify(val, (_, v) =>
                  typeof v === "bigint" ? v.toString() : v
                )
              : String(val ?? "");
        } catch {
          summary = "";
        }
        return {
          id: ev.id,
          ledger: ev.ledger,
          txHash: ev.txHash,
          topics,
          summary: summary.slice(0, 140),
        };
      });
    } catch {
      return [];
    }
  }

  /** Read-only token balance query via Soroban RPC simulation (zero fee). */
  async getBalance(tokenContractId: string, address: string): Promise<bigint> {
    const dummy = new Account(
      "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
      "0"
    );
    const contract = new Contract(tokenContractId);
    const tx = new TransactionBuilder(dummy, {
      fee: "100",
      networkPassphrase: this.networkPassphrase,
    })
      .addOperation(
        contract.call("balance", nativeToScVal(address, { type: "address" }))
      )
      .setTimeout(30)
      .build();

    const sim = await this.server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim) || !sim.result?.retval) {
      return 0n;
    }
    return BigInt(scValToNative(sim.result.retval));
  }

  /**
   * Fetches an executed transaction from Soroban RPC and extracts any CAP-0084
   * muxed `transfer` event (`to_muxed_id`) emitted by a Stellar Asset Contract.
   */
  async reconcileMuxedTransfer(
    txHash: string
  ): Promise<MuxedTransferReceipt | null> {
    const got = await this.server.getTransaction(txHash);
    if (got.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
      return null;
    }
    const groups = got.events?.contractEventsXdr ?? [];
    for (const group of groups) {
      for (const ev of group) {
        const rawCid = ev.toXdrObject().contractId;
        const tokenContract = rawCid ? StrKey.encodeContract(rawCid) : "";
        const v0 = (
          ev.body as unknown as {
            v0: { topics: xdr.ScVal[]; data: xdr.ScVal };
          }
        ).v0;
        const topics = v0.topics.map((t: xdr.ScVal) => scValToNative(t));
        if (topics[0] === "transfer" && topics.length >= 3) {
          const data = scValToNative(v0.data);
          if (
            data &&
            typeof data === "object" &&
            "to_muxed_id" in data &&
            "amount" in data
          ) {
            const rec = data as { to_muxed_id: bigint | number; amount: bigint | number };
            return {
              txHash,
              ledger: got.ledger,
              tokenContract,
              from: String(topics[1]),
              toBaseContract: String(topics[2]),
              toMuxedId: BigInt(rec.to_muxed_id),
              amount: BigInt(rec.amount),
            };
          }
        }
      }
    }
    return null;
  }

  async setPasskey(
    keyId: Uint8Array,
    record: PasskeyRecordInput | null,
    feePayer: Keypair,
    guardianSigners: QuasarSignerInput[]
  ): Promise<TxResult> {
    const recVal = record ? passkeyRecordToScVal(record) : xdr.ScVal.scvVoid();
    return this.invoke(
      this.accountContractId,
      "set_passkey",
      [xdr.ScVal.scvBytes(Buffer.from(keyId)), recVal],
      feePayer,
      guardianSigners
    );
  }

  async freeze(
    feePayer: Keypair,
    signers: QuasarSignerInput[]
  ): Promise<TxResult> {
    return this.invoke(
      this.accountContractId,
      "freeze",
      [],
      feePayer,
      signers
    );
  }

  async unfreeze(
    feePayer: Keypair,
    guardianSigners: QuasarSignerInput[]
  ): Promise<TxResult> {
    return this.invoke(
      this.accountContractId,
      "unfreeze",
      [],
      feePayer,
      guardianSigners
    );
  }

  async setOracle(
    token: string,
    config: OracleConfigInput | null,
    feePayer: Keypair,
    guardianSigners: QuasarSignerInput[]
  ): Promise<TxResult> {
    const val = config ? oracleConfigToScVal(config) : xdr.ScVal.scvVoid();
    return this.invoke(
      this.accountContractId,
      "set_oracle",
      [nativeToScVal(token, { type: "address" }), val],
      feePayer,
      guardianSigners
    );
  }

  async setOperatorUsdCap(
    token: string,
    maxUsd7Dec: bigint | null,
    feePayer: Keypair,
    guardianSigners: QuasarSignerInput[]
  ): Promise<TxResult> {
    const val =
      maxUsd7Dec !== null
        ? nativeToScVal(maxUsd7Dec, { type: "i128" })
        : xdr.ScVal.scvVoid();
    return this.invoke(
      this.accountContractId,
      "set_operator_usd_cap",
      [nativeToScVal(token, { type: "address" }), val],
      feePayer,
      guardianSigners
    );
  }

  async setAgentUsdCap(
    agentPublicKey32: Uint8Array,
    maxUsd7Dec: bigint | null,
    feePayer: Keypair,
    guardianSigners: QuasarSignerInput[]
  ): Promise<TxResult> {
    const val =
      maxUsd7Dec !== null
        ? nativeToScVal(maxUsd7Dec, { type: "i128" })
        : xdr.ScVal.scvVoid();
    return this.invoke(
      this.accountContractId,
      "set_agent_usd_cap",
      [xdr.ScVal.scvBytes(Buffer.from(agentPublicKey32)), val],
      feePayer,
      guardianSigners
    );
  }

  async setDelegate(
    delegateAddress: string,
    enabled: boolean,
    feePayer: Keypair,
    guardianSigners: QuasarSignerInput[]
  ): Promise<TxResult> {
    return this.invoke(
      this.accountContractId,
      "set_delegate",
      [
        nativeToScVal(delegateAddress, { type: "address" }),
        xdr.ScVal.scvBool(enabled),
      ],
      feePayer,
      guardianSigners
    );
  }

  async setOperatorLimit(
    token: string,
    limit: SpendLimitInput | null,
    feePayer: Keypair,
    guardianSigners: QuasarSignerInput[]
  ): Promise<TxResult> {
    const limitVal = limit ? spendLimitToScVal(limit) : xdr.ScVal.scvVoid();
    return this.invoke(
      this.accountContractId,
      "set_operator_limit",
      [nativeToScVal(token, { type: "address" }), limitVal],
      feePayer,
      guardianSigners
    );
  }

  async grantAgent(
    agentPublicKey32: Uint8Array,
    grant: AgentGrantInput,
    feePayer: Keypair,
    guardianSigners: QuasarSignerInput[]
  ): Promise<TxResult> {
    return this.invoke(
      this.accountContractId,
      "grant_agent",
      [xdr.ScVal.scvBytes(Buffer.from(agentPublicKey32)), agentGrantToScVal(grant)],
      feePayer,
      guardianSigners
    );
  }

  async revokeAgent(
    agentPublicKey32: Uint8Array,
    feePayer: Keypair,
    signers: QuasarSignerInput[]
  ): Promise<TxResult> {
    return this.invoke(
      this.accountContractId,
      "revoke_agent",
      [xdr.ScVal.scvBytes(Buffer.from(agentPublicKey32))],
      feePayer,
      signers
    );
  }

  async setChannel(
    channelId: string | null,
    feePayer: Keypair,
    guardianSigners: QuasarSignerInput[]
  ): Promise<TxResult> {
    const val = channelId
      ? nativeToScVal(channelId, { type: "address" })
      : xdr.ScVal.scvVoid();
    return this.invoke(
      this.accountContractId,
      "set_channel",
      [val],
      feePayer,
      guardianSigners
    );
  }

  async transferFromAccount(
    tokenContractId: string,
    toAddressOrMuxed: string,
    amount: bigint,
    feePayer: Keypair,
    signers: QuasarSignerInput[]
  ): Promise<TxResult> {
    return this.invoke(
      tokenContractId,
      "transfer",
      [
        nativeToScVal(this.accountContractId, { type: "address" }),
        muxedAddressToScVal(toAddressOrMuxed),
        nativeToScVal(amount, { type: "i128" }),
      ],
      feePayer,
      signers
    );
  }

  async openChannel(
    payee: string,
    token: string,
    commitmentKey32: Uint8Array,
    deposit: bigint,
    ttlSecs: bigint,
    feePayer: Keypair,
    signers: QuasarSignerInput[]
  ): Promise<TxResult> {
    if (!this.channelContractId) {
      throw new Error("channelContractId not configured");
    }
    return this.invoke(
      this.channelContractId,
      "open",
      [
        nativeToScVal(this.accountContractId, { type: "address" }),
        nativeToScVal(payee, { type: "address" }),
        nativeToScVal(token, { type: "address" }),
        xdr.ScVal.scvBytes(Buffer.from(commitmentKey32)),
        nativeToScVal(deposit, { type: "i128" }),
        nativeToScVal(ttlSecs, { type: "u64" }),
      ],
      feePayer,
      signers
    );
  }

  async claimChannel(
    channelId: bigint,
    cumulative: bigint,
    signature64: Uint8Array,
    feePayer: Keypair
  ): Promise<TxResult> {
    if (!this.channelContractId) {
      throw new Error("channelContractId not configured");
    }
    return this.invoke(
      this.channelContractId,
      "claim",
      [
        nativeToScVal(channelId, { type: "u64" }),
        nativeToScVal(cumulative, { type: "i128" }),
        xdr.ScVal.scvBytes(Buffer.from(signature64)),
      ],
      feePayer
    );
  }

  async closeChannel(
    channelId: bigint,
    cumulative: bigint,
    signature64: Uint8Array,
    payeeFeePayer: Keypair
  ): Promise<TxResult> {
    if (!this.channelContractId) {
      throw new Error("channelContractId not configured");
    }
    return this.invoke(
      this.channelContractId,
      "close",
      [
        nativeToScVal(channelId, { type: "u64" }),
        nativeToScVal(cumulative, { type: "i128" }),
        xdr.ScVal.scvBytes(Buffer.from(signature64)),
      ],
      payeeFeePayer
    );
  }
}
