import {
  Contract,
  Keypair,
  Networks,
  TransactionBuilder,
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
}

export interface TxResult {
  hash: string;
  status: string;
  returnValue?: unknown;
}

export class QuasarClient {
  readonly server: rpc.Server;
  readonly networkPassphrase: string;
  readonly accountContractId: string;
  readonly channelContractId?: string;

  constructor(cfg: QuasarClientConfig) {
    this.server = new rpc.Server(
      cfg.rpcUrl ?? "https://soroban-testnet.stellar.org"
    );
    this.networkPassphrase = cfg.networkPassphrase ?? Networks.TESTNET;
    this.accountContractId = cfg.accountContractId;
    this.channelContractId = cfg.channelContractId;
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

    const sent = await this.server.sendTransaction(assembled);
    if (sent.status === "ERROR") {
      throw new Error(
        `sendTransaction failed for ${method}: ${JSON.stringify(sent.errorResult?.toXDR("base64"))}`
      );
    }

    for (let i = 0; i < 40; i++) {
      const got = await this.server.getTransaction(sent.hash);
      if (got.status === rpc.Api.GetTransactionStatus.SUCCESS) {
        const rv = got.returnValue ? scValToNative(got.returnValue) : undefined;
        return { hash: sent.hash, status: got.status, returnValue: rv };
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
