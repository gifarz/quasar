import { Networks, StrKey } from "@stellar/stellar-sdk";
import { QuasarAssetCode } from "./assets.js";
import { buildCommitmentMessage } from "./crypto.js";

export interface MppKvStore {
  get(key: string): Promise<string | null>;
  put(
    key: string,
    value: string,
    options?: { expirationTtl?: number }
  ): Promise<void>;
}

export interface QuasarMppConfig {
  /** Primary `QuasarChannel` (`C...`) contract ID. */
  channelContract: string;
  /** Optional allowlist override (defaults to `[channelContract]`). */
  allowedChannelContracts?: string[];
  /** Minimum increment per API call in 7-decimal stroops (default `1_000_000n` = 0.1). */
  rateStroops?: bigint | string;
  /** Display asset code advertised in `WWW-Authenticate` (default `"USDC"`). */
  asset?: QuasarAssetCode;
  /** HTTP 402 realm identifier. */
  realm?: string;
  /** Verification mode: `"onchain"` queries Soroban persistent storage (default). */
  mode?: "onchain" | "sandbox";
  /** Soroban RPC endpoint (defaults to Stellar Testnet). */
  rpcUrl?: string;
  /** Stellar network passphrase (defaults to Testnet). */
  networkPassphrase?: string;
  /** Optional durable replay store (e.g. Cloudflare KV `env.MPP_KV`). */
  kv?: MppKvStore;
}

export interface QuasarMppReceipt {
  verified: true;
  channelContract: string;
  channelId: bigint;
  cumulativeStroops: bigint;
  asset: QuasarAssetCode;
  mode: "onchain" | "sandbox";
  replayStore: "cloudflare-kv" | "isolate-memory" | "none";
  escrowVerifiedOnChain: boolean;
  verifyMs: number;
  receiptHeader: string;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = String(hex || "").trim().replace(/^0x/i, "");
  if (clean.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(clean)) {
    throw new Error("Invalid hex string");
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function parsePaymentHeader(authHeader: string | null): Record<string, string> | null {
  if (!authHeader || !authHeader.startsWith("Payment ")) return null;
  const rest = authHeader.slice("Payment ".length);
  const params: Record<string, string> = {};
  const re = /([a-zA-Z0-9_]+)="([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(rest)) !== null) {
    params[m[1]] = m[2];
  }
  return params;
}

function buildChannelLedgerKeyBase64(channelContract: string, channelId: bigint): string {
  const contractId32 = StrKey.decodeContract(channelContract);
  const buf = new Uint8Array(84);
  const view = new DataView(buf.buffer);
  let o = 0;
  view.setUint32(o, 6, false); // LedgerEntryType::CONTRACT_DATA
  o += 4;
  view.setUint32(o, 1, false); // SC_ADDRESS_TYPE_CONTRACT
  o += 4;
  buf.set(contractId32, o);
  o += 32;
  view.setUint32(o, 16, false); // SCV_VEC
  o += 4;
  view.setUint32(o, 1, false);
  o += 4;
  view.setUint32(o, 2, false);
  o += 4;
  view.setUint32(o, 15, false); // SCV_SYMBOL
  o += 4;
  view.setUint32(o, 7, false);
  o += 4;
  buf.set(new TextEncoder().encode("Channel"), o);
  o += 8;
  view.setUint32(o, 5, false); // SCV_U64
  o += 4;
  view.setBigUint64(o, channelId, false);
  o += 8;
  view.setUint32(o, 1, false); // PERSISTENT
  let bin = "";
  for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
  return btoa(bin);
}

function readMinimalScVal(
  bytes: Uint8Array,
  view: DataView,
  state: { o: number }
): unknown {
  const disc = view.getUint32(state.o, false);
  state.o += 4;
  switch (disc) {
    case 0: {
      const b = view.getUint32(state.o, false) !== 0;
      state.o += 4;
      return b;
    }
    case 1:
      return null;
    case 3: {
      const v = view.getUint32(state.o, false);
      state.o += 4;
      return v;
    }
    case 5:
    case 7:
    case 8: {
      const v = view.getBigUint64(state.o, false);
      state.o += 8;
      return v;
    }
    case 10: {
      const hi = view.getBigInt64(state.o, false);
      const lo = view.getBigUint64(state.o + 8, false);
      state.o += 16;
      return (hi << 64n) | lo;
    }
    case 13:
    case 14:
    case 15: {
      const len = view.getUint32(state.o, false);
      state.o += 4;
      const slice = bytes.subarray(state.o, state.o + len);
      state.o += (len + 3) & ~3;
      return disc === 13 ? slice : new TextDecoder().decode(slice);
    }
    case 16: {
      const present = view.getUint32(state.o, false);
      state.o += 4;
      if (!present) return [];
      const len = view.getUint32(state.o, false);
      state.o += 4;
      const out = [];
      for (let i = 0; i < len; i++) out.push(readMinimalScVal(bytes, view, state));
      return out;
    }
    case 17: {
      const present = view.getUint32(state.o, false);
      state.o += 4;
      if (!present) return {};
      const len = view.getUint32(state.o, false);
      state.o += 4;
      const obj: Record<string, unknown> = {};
      for (let i = 0; i < len; i++) {
        const k = String(readMinimalScVal(bytes, view, state));
        obj[k] = readMinimalScVal(bytes, view, state);
      }
      return obj;
    }
    case 18: {
      const addrType = view.getUint32(state.o, false);
      state.o += 4;
      state.o += addrType === 0 ? 36 : addrType === 1 ? 32 : 40;
      return "address";
    }
    default:
      throw new Error(`Unsupported ScVal discriminant ${disc}`);
  }
}

async function fetchChannelEscrow(
  rpcUrl: string,
  channelContract: string,
  channelId: bigint
): Promise<{
  deposit: bigint;
  claimed: bigint;
  closed: boolean;
  expiresAt: bigint;
  commitmentKeyHex: string;
} | null> {
  const keyB64 = buildChannelLedgerKeyBase64(channelContract, channelId);
  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getLedgerEntries",
      params: { keys: [keyB64] },
    }),
  });
  const json = (await res.json()) as { result?: { entries?: Array<{ xdr?: string }> } };
  const xdrB64 = json?.result?.entries?.[0]?.xdr;
  if (!xdrB64) return null;
  const bin = atob(xdrB64);
  const raw = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) raw[i] = bin.charCodeAt(i);
  const decoded = readMinimalScVal(
    raw,
    new DataView(raw.buffer, raw.byteOffset, raw.byteLength),
    { o: 88 }
  ) as Record<string, unknown>;
  if (!decoded || typeof decoded !== "object" || !("deposit" in decoded)) {
    return null;
  }
  return {
    deposit: BigInt(decoded.deposit as bigint),
    claimed: BigInt(decoded.claimed as bigint),
    closed: Boolean(decoded.closed),
    expiresAt: BigInt(decoded.expires_at as bigint),
    commitmentKeyHex: bytesToHex(decoded.commitment_key as Uint8Array),
  };
}

/**
 * Drop-in 3-line HTTP 402 Machine Payments Protocol (MPP) seller middleware
 * for Cloudflare Workers, Next.js Route Handlers, Deno, Bun, and Node 22+.
 *
 * ```ts
 * export const GET = withQuasarMpp(
 *   { channelContract: "CB7F...ASFM", asset: "USDC", rateStroops: "1000000" },
 *   async (req, receipt) => Response.json({ paid: receipt.cumulativeStroops.toString() })
 * );
 * ```
 */
export function withQuasarMpp(
  config: QuasarMppConfig,
  handler: (req: Request, receipt: QuasarMppReceipt) => Promise<Response> | Response
): (req: Request) => Promise<Response> {
  const allowed = new Set(
    config.allowedChannelContracts && config.allowedChannelContracts.length > 0
      ? config.allowedChannelContracts
      : [config.channelContract]
  );
  const rate = BigInt(config.rateStroops ?? 1_000_000n);
  const asset: QuasarAssetCode = config.asset ?? "USDC";
  const realm = config.realm ?? "quasar-mpp-api";
  const requiredMode = config.mode ?? "onchain";
  const rpcUrl = config.rpcUrl ?? "https://soroban-testnet.stellar.org";
  const networkPassphrase = config.networkPassphrase ?? Networks.TESTNET;
  const seenInMemory = new Map<string, bigint>();

  return async (req: Request): Promise<Response> => {
    const t0 = performance.now();
    const parsed = parsePaymentHeader(req.headers.get("Authorization"));
    if (!parsed) {
      const wwwAuth = `Payment realm="${realm}", method="stellar-channel-v2", verification="${requiredMode}", channelContract="${config.channelContract}", rateStroops="${rate}", currency="${asset}"`;
      return new Response(
        JSON.stringify({
          status: 402,
          error: "Payment Required",
          protocol: "MPP/Stellar-Channel-v2",
          challenge: {
            realm,
            method: "stellar-channel-v2",
            verificationMode: requiredMode,
            channelContract: config.channelContract,
            rateStroops: rate.toString(),
            currency: asset,
          },
        }),
        {
          status: 402,
          headers: {
            "Content-Type": "application/json",
            "WWW-Authenticate": wwwAuth,
          },
        }
      );
    }

    const headerContract = parsed.channelContract || config.channelContract;
    if (!allowed.has(headerContract)) {
      return new Response(
        JSON.stringify({ status: 403, error: `Channel contract "${headerContract}" not allowlisted` }),
        { status: 403, headers: { "Content-Type": "application/json" } }
      );
    }
    if (parsed.mode && parsed.mode !== requiredMode) {
      return new Response(
        JSON.stringify({
          status: 402,
          error: `Mode downgrade rejected: "${parsed.mode}" != "${requiredMode}"`,
        }),
        { status: 402, headers: { "Content-Type": "application/json" } }
      );
    }

    const channelId = BigInt(parsed.channelId ?? "0");
    const cumulative = BigInt(parsed.cumulative ?? "0");
    if (channelId < 0n || cumulative < rate) {
      return new Response(
        JSON.stringify({ status: 402, error: "Invalid channelId or cumulative below rate" }),
        { status: 402, headers: { "Content-Type": "application/json" } }
      );
    }

    const pubHex = String(parsed.publicKey || "").toLowerCase();
    const pubBytes = hexToBytes(pubHex);
    const sigBytes = hexToBytes(parsed.signature || "");
    if (pubBytes.length !== 32 || sigBytes.length !== 64) {
      return new Response(
        JSON.stringify({ status: 400, error: "Expected 32-byte publicKey & 64-byte signature" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const msg = buildCommitmentMessage(
      headerContract,
      channelId,
      cumulative,
      networkPassphrase
    );
    const key = await globalThis.crypto.subtle.importKey(
      "raw",
      pubBytes.slice().buffer,
      { name: "Ed25519" },
      false,
      ["verify"]
    );
    const valid = await globalThis.crypto.subtle.verify(
      "Ed25519",
      key,
      sigBytes.slice().buffer,
      msg.slice().buffer
    );
    if (!valid) {
      return new Response(
        JSON.stringify({ status: 402, error: "Invalid Ed25519 voucher signature" }),
        { status: 402, headers: { "Content-Type": "application/json" } }
      );
    }

    let replayStore: QuasarMppReceipt["replayStore"] = "none";
    if (requiredMode === "onchain") {
      const escrow = await fetchChannelEscrow(rpcUrl, headerContract, channelId);
      if (!escrow) {
        return new Response(
          JSON.stringify({ status: 402, error: `Channel #${channelId} not found on-chain` }),
          { status: 402, headers: { "Content-Type": "application/json" } }
        );
      }
      if (escrow.closed) {
        return new Response(
          JSON.stringify({ status: 402, error: `Channel #${channelId} is closed` }),
          { status: 402, headers: { "Content-Type": "application/json" } }
        );
      }
      if (BigInt(Math.floor(Date.now() / 1000)) >= escrow.expiresAt) {
        return new Response(
          JSON.stringify({ status: 402, error: `Channel #${channelId} expired` }),
          { status: 402, headers: { "Content-Type": "application/json" } }
        );
      }
      if (escrow.commitmentKeyHex !== pubHex || cumulative > escrow.deposit) {
        return new Response(
          JSON.stringify({ status: 402, error: "Signer mismatch or cumulative exceeds escrow deposit" }),
          { status: 402, headers: { "Content-Type": "application/json" } }
        );
      }
      const monoKey = `mpp:mono:${headerContract}:${channelId}`;
      replayStore = config.kv ? "cloudflare-kv" : "isolate-memory";
      let prev = escrow.claimed;
      const memPrev = seenInMemory.get(monoKey) ?? 0n;
      if (memPrev > prev) prev = memPrev;
      if (config.kv) {
        const stored = await config.kv.get(monoKey);
        if (stored && /^[0-9]+$/.test(stored) && BigInt(stored) > prev) {
          prev = BigInt(stored);
        }
      }
      if (cumulative <= prev) {
        return new Response(
          JSON.stringify({ status: 402, error: `Non-monotonic voucher: ${cumulative} <= ${prev}` }),
          { status: 402, headers: { "Content-Type": "application/json" } }
        );
      }
      seenInMemory.set(monoKey, cumulative);
      if (config.kv) {
        await config.kv.put(monoKey, cumulative.toString(), {
          expirationTtl: 60 * 60 * 24 * 30,
        });
      }
    }

    const verifyMs = +(performance.now() - t0).toFixed(2);
    const receiptHeader = `verified="true", method="stellar-channel-v2", escrow="${requiredMode}", replayStore="${replayStore}", channelId="${channelId}", cumulative="${cumulative}", currency="${asset}", verifyMs="${verifyMs}"`;
    const receipt: QuasarMppReceipt = {
      verified: true,
      channelContract: headerContract,
      channelId,
      cumulativeStroops: cumulative,
      asset,
      mode: requiredMode,
      replayStore,
      escrowVerifiedOnChain: requiredMode === "onchain",
      verifyMs,
      receiptHeader,
    };

    const innerRes = await handler(req, receipt);
    const headers = new Headers(innerRes.headers);
    headers.set("Payment-Receipt", receiptHeader);
    return new Response(innerRes.body, {
      status: innerRes.status,
      statusText: innerRes.statusText,
      headers,
    });
  };
}
