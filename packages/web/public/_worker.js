/**
 * Quasar Edge Services Worker (`_worker.js`)
 *
 * 1. `GET /api/mpp` — Machine Payments Protocol (HTTP 402 Payment Required)
 *    - Verifies `quasar-channel-v2` Ed25519 cumulative vouchers via Web Crypto.
 *    - Channel contracts are strictly allowlisted server-side; client headers
 *      cannot substitute an arbitrary contract or downgrade `onchain` to `sandbox`.
 *    - In `onchain` mode (default), queries Soroban Testnet RPC (`getLedgerEntries`)
 *      to verify that `Channel(id)` actually exists on-chain, matches `commitment_key`,
 *      has `deposit >= cumulative`, and enforces monotonic voucher progression.
 *    - Replay durability: persists highest seen cumulative voucher per
 *      `(channelContract, channelId)` in Cloudflare KV (`env.MPP_KV`, 30-day TTL)
 *      across Worker cold starts and isolates, with an in-memory per-isolate
 *      mirror for sub-ms warm reads (automatic in-memory fallback offline).
 *    - Returns live Soroban Testnet ledger telemetry + Quantum-Risk Posture audit
 *      for any Stellar `G...`, `C...`, or `W...` address (`?target=...`).
 *
 * 2. `POST /api/sponsor` — Gasless Fee-Bump Relayer (TESTNET DEMO ONLY)
 *    - Wraps a signed Testnet Soroban `TransactionV1Envelope` inside an Ed25519-signed
 *      Stellar `FeeBumpTransaction` (`ENVELOPE_TYPE_TX_FEE_BUMP`), auto-funded via
 *      Friendbot so Passkey, Agent, and Delegated users transact with zero gas XLM.
 *    - Strict 10 XLM outer fee ceiling (`MAX_SPONSOR_CAP = 100_000_000` stroops).
 *      Not for mainnet use without auth, contract/method allowlists, and rate limiting.
 */

const DOMAIN = new TextEncoder().encode("quasar-channel-v2");
const TESTNET_PASSPHRASE = "Test SDF Network ; September 2015";
const SOROBAN_RPC_URL = "https://soroban-testnet.stellar.org";
const HORIZON_TESTNET_URL = "https://horizon-testnet.stellar.org";
const REFLECTOR_ORACLE_CONTRACT =
  "CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63";
const USDC_TESTNET_ISSUER =
  "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const B32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const DEFAULT_CHANNEL_CONTRACT =
  "CB7FAKHHYCCOV27BEPIB6ZHL25HP25R5S6P4H3T6FDGUG3XGJOTSASFM";
const LEGACY_V2_CHANNEL_CONTRACT =
  "CAMQJFFBJRS7D2DM3SOT7R7DJLSKPWWU7CSS6MX4F4WNGOQYXG6OHK6R";
const ALLOWED_MPP_MODES = new Set(["onchain", "sandbox"]);
const MAX_SPONSOR_CAP = 100_000_000n; // 10.0 XLM strict outer fee ceiling per tx
const MIN_SPONSOR_FEE = 10_000_000n; // 1.0 XLM minimum sponsored outer fee
const SPONSOR_FEE_BUFFER = 1_000_000n; // 0.1 XLM headroom above inner tx fee

function getAllowedChannelContracts(env) {
  const configured = env?.ALLOWED_CHANNEL_CONTRACTS;
  if (typeof configured === "string" && configured.trim().length > 0) {
    return new Set(
      configured
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    );
  }
  return new Set([DEFAULT_CHANNEL_CONTRACT, LEGACY_V2_CHANNEL_CONTRACT]);
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Expose-Headers":
    "WWW-Authenticate, Payment-Receipt, X-Quasar-Sponsor",
};

// Edge-local caches (per-isolate; KV `MPP_KV` provides cross-isolate replay persistence)
const channelEntryCache = new Map();
const highestCumulativeSeen = new Map();
let cachedLedgerTelemetry = { expires: 0, data: null };
let cachedReflectorFx = { expires: 0, data: null };
let cachedRelayer = null;

function bytesToBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64) {
  const bin = atob(String(b64 || "").trim());
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function bytesToHex(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function hexToBytes(hex) {
  const clean = String(hex || "").trim().replace(/^0x/i, "");
  if (clean.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(clean)) {
    throw new Error("Invalid hex encoding");
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function crc16Xmodem(bytes) {
  let crc = 0x0000;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i] << 8;
    for (let b = 0; b < 8; b++) {
      if (crc & 0x8000) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc;
}

function encodeBase32(bytes) {
  let bits = 0;
  let value = 0;
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      out += B32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += B32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

function encodeEd25519AccountStrkey(pubKey32) {
  const payload = new Uint8Array(35);
  payload[0] = 6 << 3; // 0x30 = 'G'
  payload.set(pubKey32, 1);
  const crc = crc16Xmodem(payload.subarray(0, 33));
  payload[33] = crc & 0xff; // Stellar StrKey CRC16 is little-endian!
  payload[34] = (crc >>> 8) & 0xff;
  return encodeBase32(payload);
}

function decodeContractStrkey(cAddr) {
  const clean = String(cAddr || "").trim().toUpperCase();
  if (clean.length !== 56 || clean[0] !== "C") {
    throw new Error("Invalid Soroban C... contract address");
  }
  let bits = 0;
  let value = 0;
  const out = new Uint8Array(35);
  let idx = 0;
  for (let i = 0; i < clean.length; i++) {
    const v = B32_ALPHABET.indexOf(clean[i]);
    if (v === -1) throw new Error("Invalid base32 character in contract address");
    value = (value << 5) | v;
    bits += 5;
    if (bits >= 8) {
      out[idx++] = (value >>> (bits - 8)) & 0xff;
      bits -= 8;
    }
  }
  if (out[0] !== 0x10) {
    throw new Error("Unexpected StrKey version byte for contract");
  }
  return out.subarray(1, 33);
}

function parsePaymentHeader(authHeader) {
  if (!authHeader || !authHeader.startsWith("Payment ")) return null;
  const rest = authHeader.slice("Payment ".length);
  const params = {};
  const regex = /([a-zA-Z0-9_]+)="([^"]*)"/g;
  let m;
  while ((m = regex.exec(rest)) !== null) {
    params[m[1]] = m[2];
  }
  return params;
}

async function buildChannelV2Message(channelContract, channelIdBig, cumulativeBig) {
  const networkId = new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(TESTNET_PASSPHRASE)
    )
  );
  const contractId32 = decodeContractStrkey(channelContract);

  const addrXdr = new Uint8Array(40);
  addrXdr[3] = 18; // SCV_ADDRESS
  addrXdr[7] = 1; // SC_ADDRESS_TYPE_CONTRACT
  addrXdr.set(contractId32, 8);

  const idBytes = new Uint8Array(8);
  new DataView(idBytes.buffer).setBigUint64(0, channelIdBig, false);

  const amtBytes = new Uint8Array(16);
  const amtView = new DataView(amtBytes.buffer);
  amtView.setBigInt64(0, cumulativeBig >> 64n, false);
  amtView.setBigUint64(8, BigInt.asUintN(64, cumulativeBig), false);

  const msg = new Uint8Array(DOMAIN.length + 32 + 40 + 8 + 16);
  let off = 0;
  msg.set(DOMAIN, off);
  off += DOMAIN.length;
  msg.set(networkId, off);
  off += 32;
  msg.set(addrXdr, off);
  off += 40;
  msg.set(idBytes, off);
  off += 8;
  msg.set(amtBytes, off);
  return msg;
}

/**
 * Builds the 80-byte `LedgerKey::ContractData` XDR for `DataKey::Channel(id)`
 * in persistent storage on `channelContract`.
 */
function buildChannelLedgerKeyBase64(channelContract, channelIdBig) {
  const contractId32 = decodeContractStrkey(channelContract);
  const buf = new Uint8Array(84);
  const view = new DataView(buf.buffer);
  let o = 0;

  view.setUint32(o, 6, false); // LedgerEntryType::CONTRACT_DATA = 6
  o += 4;
  view.setUint32(o, 1, false); // ScAddressType::SC_ADDRESS_TYPE_CONTRACT = 1
  o += 4;
  buf.set(contractId32, o);
  o += 32;

  // key = ScVal::Vec([ScVal::Symbol("Channel"), ScVal::U64(id)])
  view.setUint32(o, 16, false); // SCV_VEC = 16
  o += 4;
  view.setUint32(o, 1, false); // Some(ScVec) = 1
  o += 4;
  view.setUint32(o, 2, false); // Vec len = 2
  o += 4;

  view.setUint32(o, 15, false); // SCV_SYMBOL = 15
  o += 4;
  view.setUint32(o, 7, false); // "Channel".length = 7
  o += 4;
  buf.set(new TextEncoder().encode("Channel"), o);
  o += 8; // 7 bytes + 1 zero pad byte

  view.setUint32(o, 5, false); // SCV_U64 = 5
  o += 4;
  view.setBigUint64(o, channelIdBig, false);
  o += 8;

  view.setUint32(o, 1, false); // ContractDataDurability::PERSISTENT = 1
  return bytesToBase64(buf);
}

/** Minimal recursive XDR `ScVal` reader sufficient to decode `Channel` structs. */
function readScVal(bytes, view, state) {
  const disc = view.getUint32(state.o, false);
  state.o += 4;
  switch (disc) {
    case 0: {
      // SCV_BOOL
      const b = view.getUint32(state.o, false) !== 0;
      state.o += 4;
      return b;
    }
    case 1: // SCV_VOID
      return null;
    case 3: {
      // SCV_U32
      const v = view.getUint32(state.o, false);
      state.o += 4;
      return v;
    }
    case 4: {
      // SCV_I32
      const v = view.getInt32(state.o, false);
      state.o += 4;
      return v;
    }
    case 5: // SCV_U64
    case 7: // SCV_TIMEPOINT
    case 8: {
      // SCV_DURATION
      const v = view.getBigUint64(state.o, false);
      state.o += 8;
      return v;
    }
    case 6: {
      // SCV_I64
      const v = view.getBigInt64(state.o, false);
      state.o += 8;
      return v;
    }
    case 9: {
      // SCV_U128
      const hi = view.getBigUint64(state.o, false);
      const lo = view.getBigUint64(state.o + 8, false);
      state.o += 16;
      return (hi << 64n) | lo;
    }
    case 10: {
      // SCV_I128
      const hi = view.getBigInt64(state.o, false);
      const lo = view.getBigUint64(state.o + 8, false);
      state.o += 16;
      return (hi << 64n) | lo;
    }
    case 13: // SCV_BYTES
    case 14: // SCV_STRING
    case 15: {
      // SCV_SYMBOL
      const len = view.getUint32(state.o, false);
      state.o += 4;
      const slice = bytes.subarray(state.o, state.o + len);
      state.o += (len + 3) & ~3;
      if (disc === 13) return slice;
      return new TextDecoder().decode(slice);
    }
    case 16: {
      // SCV_VEC
      const present = view.getUint32(state.o, false);
      state.o += 4;
      if (!present) return [];
      const len = view.getUint32(state.o, false);
      state.o += 4;
      const arr = [];
      for (let i = 0; i < len; i++) arr.push(readScVal(bytes, view, state));
      return arr;
    }
    case 17: {
      // SCV_MAP
      const present = view.getUint32(state.o, false);
      state.o += 4;
      if (!present) return {};
      const len = view.getUint32(state.o, false);
      state.o += 4;
      const obj = {};
      for (let i = 0; i < len; i++) {
        const k = readScVal(bytes, view, state);
        const v = readScVal(bytes, view, state);
        obj[String(k)] = v;
      }
      return obj;
    }
    case 18: {
      // SCV_ADDRESS
      const addrType = view.getUint32(state.o, false);
      state.o += 4;
      if (addrType === 0) {
        // SC_ADDRESS_TYPE_ACCOUNT: PublicKeyType(4) + ed25519(32)
        state.o += 4;
        const pk = bytes.subarray(state.o, state.o + 32);
        state.o += 32;
        return encodeEd25519AccountStrkey(pk);
      } else if (addrType === 1) {
        // SC_ADDRESS_TYPE_CONTRACT: 32 bytes
        const cid = bytes.subarray(state.o, state.o + 32);
        state.o += 32;
        return bytesToHex(cid);
      } else {
        state.o += 40;
        return "muxed";
      }
    }
    default:
      throw new Error(`Unsupported ScVal discriminant ${disc}`);
  }
}

/**
 * Fetches and decodes `Channel(id)` directly from Stellar Testnet RPC via
 * `getLedgerEntries`, caching open channel specs briefly for sub-ms burst speed.
 */
async function fetchOnChainChannel(channelContract, channelIdBig) {
  const cacheKey = `${channelContract}:${channelIdBig.toString()}`;
  const nowMs = Date.now();
  const cached = channelEntryCache.get(cacheKey);
  if (cached && cached.cacheUntil > nowMs) {
    return cached.channel;
  }

  const keyB64 = buildChannelLedgerKeyBase64(channelContract, channelIdBig);
  const rpcRes = await fetch(SOROBAN_RPC_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getLedgerEntries",
      params: { keys: [keyB64] },
    }),
  });
  const rpcJson = await rpcRes.json();
  const entries = rpcJson?.result?.entries;
  if (!Array.isArray(entries) || entries.length === 0 || !entries[0]?.xdr) {
    return null;
  }

  // `entries[0].xdr` is `LedgerEntryData::ContractData`:
  // type(4: 6) + ext(4: 0) + contract(36) + key(40) + durability(4) + val(ScVal) = offset 88
  const raw = base64ToBytes(entries[0].xdr);
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const state = { o: 88 };
  const decoded = readScVal(raw, view, state);
  if (!decoded || typeof decoded !== "object" || !("deposit" in decoded)) {
    return null;
  }

  const channel = {
    deposit: BigInt(decoded.deposit),
    claimed: BigInt(decoded.claimed),
    closed: Boolean(decoded.closed),
    expiresAt: BigInt(decoded.expires_at),
    commitmentKeyHex: bytesToHex(decoded.commitment_key),
    liveUntilLedger: entries[0].liveUntilLedgerSeq ?? null,
  };

  if (!channel.closed) {
    channelEntryCache.set(cacheKey, {
      cacheUntil: nowMs + 12_000,
      channel,
    });
  }
  return channel;
}

function buildReflectorLastPriceTxBase64(oracleContract, symbol) {
  const oracleId32 = decodeContractStrkey(oracleContract);
  const symBytes = new TextEncoder().encode(symbol);
  const symPadded = (symBytes.length + 3) & ~3;
  const totalLen = 168 + symPadded + 12;
  const buf = new Uint8Array(totalLen);
  const v = new DataView(buf.buffer);
  let o = 0;

  v.setUint32(o, 2, false); o += 4; // ENVELOPE_TYPE_TX
  v.setUint32(o, 0, false); o += 4; // KEY_TYPE_ED25519
  o += 32; // dummy GAAA...WHF 32 zero bytes
  v.setUint32(o, 100, false); o += 4; // fee
  v.setBigInt64(o, 1n, false); o += 8; // seqNum
  v.setUint32(o, 0, false); o += 4; // PRECOND_NONE
  v.setUint32(o, 0, false); o += 4; // MEMO_NONE
  v.setUint32(o, 1, false); o += 4; // operations.len = 1
  v.setUint32(o, 0, false); o += 4; // op.sourceAccount = None
  v.setUint32(o, 24, false); o += 4; // INVOKE_HOST_FUNCTION
  v.setUint32(o, 0, false); o += 4; // HOST_FUNCTION_TYPE_INVOKE_CONTRACT
  v.setUint32(o, 1, false); o += 4; // SC_ADDRESS_TYPE_CONTRACT
  buf.set(oracleId32, o); o += 32;
  v.setUint32(o, 9, false); o += 4; // "lastprice".length
  buf.set(new TextEncoder().encode("lastprice"), o); o += 12;
  v.setUint32(o, 1, false); o += 4; // args.len = 1
  v.setUint32(o, 16, false); o += 4; // SCV_VEC
  v.setUint32(o, 1, false); o += 4; // present
  v.setUint32(o, 2, false); o += 4; // vec.len = 2
  v.setUint32(o, 15, false); o += 4; // SCV_SYMBOL
  v.setUint32(o, 5, false); o += 4; // "Other".length
  buf.set(new TextEncoder().encode("Other"), o); o += 8;
  v.setUint32(o, 15, false); o += 4; // SCV_SYMBOL
  v.setUint32(o, symBytes.length, false); o += 4;
  buf.set(symBytes, o); o += symPadded;
  v.setUint32(o, 0, false); o += 4; // auth.len = 0
  v.setUint32(o, 0, false); o += 4; // tx.ext = 0
  v.setUint32(o, 0, false); // signatures.len = 0
  return bytesToBase64(buf);
}

async function fetchReflectorFx() {
  const nowMs = Date.now();
  if (cachedReflectorFx.data && cachedReflectorFx.expires > nowMs) {
    return cachedReflectorFx.data;
  }
  const symbols = ["XLM", "USDC", "BTC", "ETH"];
  try {
    const entries = await Promise.all(
      symbols.map(async (sym) => {
        const txB64 = buildReflectorLastPriceTxBase64(REFLECTOR_ORACLE_CONTRACT, sym);
        const res = await fetch(SOROBAN_RPC_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 10,
            method: "simulateTransaction",
            params: { transaction: txB64 },
          }),
        });
        const j = await res.json();
        const xdrB64 = j?.result?.results?.[0]?.xdr;
        if (!xdrB64) return [sym, null];
        const raw = base64ToBytes(xdrB64);
        const decoded = readScVal(
          raw,
          new DataView(raw.buffer, raw.byteOffset, raw.byteLength),
          { o: 0 }
        );
        if (!decoded || typeof decoded !== "object" || !("price" in decoded)) {
          return [sym, null];
        }
        const usd = Number(decoded.price) / 1e14;
        return [
          sym,
          {
            usd: Number(usd.toFixed(usd >= 100 ? 2 : 4)),
            timestamp: Number(decoded.timestamp),
          },
        ];
      })
    );
    const rates = {};
    for (const [sym, val] of entries) {
      if (val) rates[sym] = val;
    }
    if (Object.keys(rates).length > 0) {
      const fx = {
        oracle: REFLECTOR_ORACLE_CONTRACT,
        standard: "SEP-40",
        decimals: 14,
        rates,
      };
      cachedReflectorFx = { expires: nowMs + 15_000, data: fx };
      return fx;
    }
  } catch {
    // Offline or RPC unavailable
  }
  return null;
}

async function fetchAccountRisk(cleanTarget) {
  if (!cleanTarget || !cleanTarget.startsWith("G") || cleanTarget.length !== 56) {
    return null;
  }
  try {
    const res = await fetch(`${HORIZON_TESTNET_URL}/accounts/${encodeURIComponent(cleanTarget)}`);
    if (!res.ok) return { existsOnTestnet: false };
    const acct = await res.json();
    const xlmBal =
      (acct.balances || []).find((b) => b.asset_type === "native")?.balance ?? "0";
    const usdcBal =
      (acct.balances || []).find(
        (b) => b.asset_code === "USDC" && b.asset_issuer === USDC_TESTNET_ISSUER
      )?.balance ?? "0";
    return {
      existsOnTestnet: true,
      xlmBalance: Number(xlmBal).toFixed(2),
      usdcBalance: Number(usdcBal).toFixed(2),
      signerCount: Array.isArray(acct.signers) ? acct.signers.length : 1,
      subentryCount: Number(acct.subentry_count ?? 0),
      riskLevel: "HIGH_QUANTUM_EXPOSURE",
    };
  } catch {
    return null;
  }
}

async function fetchStellarTelemetry(targetAddress) {
  const nowMs = Date.now();
  let ledgerInfo = cachedLedgerTelemetry.data;
  if (!ledgerInfo || cachedLedgerTelemetry.expires < nowMs) {
    try {
      const res = await fetch(SOROBAN_RPC_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          method: "getLatestLedger",
        }),
      });
      const j = await res.json();
      if (j?.result) {
        ledgerInfo = {
          sequence: j.result.sequence,
          protocolVersion: Number(j.result.protocolVersion ?? 30),
          closeTime: j.result.closeTime,
        };
        cachedLedgerTelemetry = { expires: nowMs + 4_000, data: ledgerInfo };
      }
    } catch {
      ledgerInfo = { sequence: null, protocolVersion: 30 };
    }
  }

  const cleanTarget = String(targetAddress || "").trim().toUpperCase();
  const [reflectorFx, accountRisk] = await Promise.all([
    fetchReflectorFx(),
    fetchAccountRisk(cleanTarget),
  ]);

  let quantumAudit = {
    target: cleanTarget || "default-treasury-scan",
    posture: "POST_QUANTUM_READY",
    scheme: "CAP-0087 NIST FIPS 204 ML-DSA-65",
    recommendation:
      "Soroban C... smart accounts verify 3,309-byte lattice signatures natively in Protocol 30.",
  };

  if (cleanTarget.startsWith("G") && cleanTarget.length === 56) {
    quantumAudit = {
      target: cleanTarget,
      posture: "QUANTUM_VULNERABLE_ED25519",
      scheme: "Classic Stellar Account (Ed25519)",
      recommendation:
        "Migrate treasury reserves to a CAP-0087 QuasarAccount (C...) or attach this G... key purely as a bounded Protocol 27 Delegate.",
    };
  } else if (cleanTarget.startsWith("W")) {
    quantumAudit = {
      target: cleanTarget,
      posture: "CAP_0084_MUXED_CONTRACT",
      scheme: "Protocol 30 Virtual Sub-Account (C... + u64)",
      recommendation:
        "De-muxes on-chain via MuxedAddress::address() for zero-deploy invoice reconciliation.",
    };
  }

  return { ledgerInfo, quantumAudit, reflectorFx, accountRisk };
}

export async function handleMppRequest(request, env) {
  const t0 = performance.now();
  const url = new URL(request.url);
  const allowedChannels = getAllowedChannelContracts(env);
  const defaultChannel =
    url.searchParams.get("channelContract") || DEFAULT_CHANNEL_CONTRACT;
  const requestedMode = url.searchParams.get("mode") || "onchain";
  const targetAddr = url.searchParams.get("target") || "";
  const rateStroops = "1000000"; // 0.1 XLM per API call

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (!ALLOWED_MPP_MODES.has(requestedMode)) {
    return new Response(
      JSON.stringify({
        status: 400,
        error: `Unsupported verification mode "${requestedMode}"`,
      }),
      {
        status: 400,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      }
    );
  }
  if (requestedMode === "sandbox" && env?.ALLOW_SANDBOX_MPP === "false") {
    return new Response(
      JSON.stringify({
        status: 403,
        error: "Sandbox verification mode is disabled on this server",
      }),
      {
        status: 403,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      }
    );
  }
  if (!allowedChannels.has(defaultChannel)) {
    return new Response(
      JSON.stringify({
        status: 403,
        error: `Channel contract "${defaultChannel}" is not allowlisted`,
      }),
      {
        status: 403,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      }
    );
  }

  const parsed = parsePaymentHeader(request.headers.get("Authorization"));
  if (!parsed) {
    const wwwAuth = `Payment realm="quasar-quantum-feed", method="stellar-channel-v2", network="testnet", verification="${requestedMode}", channelContract="${defaultChannel}", rateStroops="${rateStroops}", currency="XLM"`;
    return new Response(
      JSON.stringify(
        {
          status: 402,
          error: "Payment Required",
          protocol: "MPP/Stellar-Channel-v2",
          challenge: {
            realm: "quasar-quantum-feed",
            method: "stellar-channel-v2",
            verificationMode: requestedMode,
            networkPassphrase: TESTNET_PASSPHRASE,
            channelContract: defaultChannel,
            rateStroops,
          },
        },
        null,
        2
      ),
      {
        status: 402,
        headers: {
          ...CORS_HEADERS,
          "Content-Type": "application/json",
          "WWW-Authenticate": wwwAuth,
        },
      }
    );
  }

  try {
    // Never let the Authorization header substitute an unallowlisted contract
    // or downgrade the server's verification mode (e.g. onchain -> sandbox).
    if (parsed.channelContract && !allowedChannels.has(parsed.channelContract)) {
      return new Response(
        JSON.stringify({
          status: 403,
          error: `Channel contract "${parsed.channelContract}" is not allowlisted`,
        }),
        {
          status: 403,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        }
      );
    }
    if (parsed.channelContract && parsed.channelContract !== defaultChannel) {
      return new Response(
        JSON.stringify({
          status: 400,
          error: `Authorization channelContract "${parsed.channelContract}" does not match challenge contract "${defaultChannel}"`,
        }),
        {
          status: 400,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        }
      );
    }
    if (parsed.mode && parsed.mode !== requestedMode) {
      return new Response(
        JSON.stringify({
          status: 402,
          error: `Mode downgrade rejected: header mode "${parsed.mode}" does not match required mode "${requestedMode}"`,
        }),
        {
          status: 402,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        }
      );
    }

    const channelContract = defaultChannel;
    const mode = requestedMode;
    const channelId = BigInt(parsed.channelId ?? "0");
    const cumulative = BigInt(parsed.cumulative ?? "0");
    if (channelId < 0n) {
      throw new Error("channelId must be non-negative");
    }
    const pubKeyHex = String(parsed.publicKey || "").toLowerCase();
    const pubKeyBytes = hexToBytes(pubKeyHex);
    const sigBytes = hexToBytes(parsed.signature);

    if (pubKeyBytes.length !== 32 || sigBytes.length !== 64) {
      throw new Error("Expected 32-byte Ed25519 publicKey and 64-byte signature");
    }
    if (cumulative < BigInt(rateStroops)) {
      throw new Error("Cumulative commitment is below minimum single-call rate");
    }

    // 1. Cryptographic Ed25519 verification of network-bound `quasar-channel-v2` payload
    const msg = await buildChannelV2Message(channelContract, channelId, cumulative);
    const key = await crypto.subtle.importKey(
      "raw",
      pubKeyBytes,
      { name: "Ed25519" },
      false,
      ["verify"]
    );
    const valid = await crypto.subtle.verify("Ed25519", key, sigBytes, msg);
    if (!valid) {
      return new Response(
        JSON.stringify({
          status: 402,
          error: "Invalid Ed25519 commitment signature for quasar-channel-v2",
        }),
        {
          status: 402,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        }
      );
    }

    // 2. On-Chain Soroban RPC Escrow Verification (`mode !== "sandbox"`)
    const hasKv = Boolean(
      env?.MPP_KV &&
        typeof env.MPP_KV.get === "function" &&
        typeof env.MPP_KV.put === "function"
    );
    let escrowProof = {
      escrowVerifiedOnChain: false,
      mode: "sandbox",
      replayStore: "none",
      kvBound: hasKv,
      depositStroops: null,
      expiresAt: null,
    };

    if (mode !== "sandbox") {
      const onChain = await fetchOnChainChannel(channelContract, channelId);
      if (!onChain) {
        return new Response(
          JSON.stringify({
            status: 402,
            error: `Channel #${channelId} not found in persistent storage on ${channelContract}`,
          }),
          {
            status: 402,
            headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
          }
        );
      }
      if (onChain.closed) {
        return new Response(
          JSON.stringify({
            status: 402,
            error: `Channel #${channelId} is already closed on-chain`,
          }),
          {
            status: 402,
            headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
          }
        );
      }
      const nowSec = BigInt(Math.floor(Date.now() / 1000));
      if (nowSec >= onChain.expiresAt) {
        return new Response(
          JSON.stringify({
            status: 402,
            error: `Channel #${channelId} expired at unix ${onChain.expiresAt}`,
          }),
          {
            status: 402,
            headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
          }
        );
      }
      if (onChain.commitmentKeyHex !== pubKeyHex) {
        return new Response(
          JSON.stringify({
            status: 402,
            error: `Voucher signer does not match on-chain Channel #${channelId} commitment_key`,
          }),
          {
            status: 402,
            headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
          }
        );
      }
      if (cumulative > onChain.deposit) {
        return new Response(
          JSON.stringify({
            status: 402,
            error: `Cumulative ${cumulative} exceeds on-chain channel deposit ${onChain.deposit}`,
          }),
          {
            status: 402,
            headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
          }
        );
      }
      const monoKey = `mpp:mono:${channelContract}:${channelId}`;
      const replayStore = hasKv ? "cloudflare-kv" : "isolate-memory";
      let kvPrev = 0n;
      if (hasKv) {
        const stored = await env.MPP_KV.get(monoKey);
        if (stored !== null && stored !== undefined && /^[0-9]+$/.test(String(stored))) {
          kvPrev = BigInt(String(stored));
        }
      }
      const memPrev = highestCumulativeSeen.get(monoKey) ?? 0n;
      let prev = onChain.claimed;
      if (memPrev > prev) prev = memPrev;
      if (kvPrev > prev) prev = kvPrev;
      if (cumulative <= prev) {
        return new Response(
          JSON.stringify({
            status: 402,
            error: `Non-monotonic voucher: cumulative ${cumulative} must exceed ${prev} (store=${replayStore})`,
          }),
          {
            status: 402,
            headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
          }
        );
      }
      highestCumulativeSeen.set(monoKey, cumulative);
      if (hasKv) {
        await env.MPP_KV.put(monoKey, cumulative.toString(), {
          expirationTtl: 60 * 60 * 24 * 30,
        });
      }
      escrowProof = {
        escrowVerifiedOnChain: true,
        mode: "onchain",
        replayStore,
        kvBound: hasKv,
        depositStroops: onChain.deposit.toString(),
        expiresAt: Number(onChain.expiresAt),
      };
    }

    const telemetry = await fetchStellarTelemetry(targetAddr);
    const verifyMs = +(performance.now() - t0).toFixed(2);
    const callIndex = Number(cumulative / BigInt(rateStroops));

    const receiptHeader = `verified="true", method="stellar-channel-v2", escrow="${escrowProof.mode}", replayStore="${escrowProof.replayStore}", channelId="${channelId}", cumulative="${cumulative}", verifyMs="${verifyMs}"`;

    return new Response(
      JSON.stringify(
        {
          status: 200,
          protocol: "MPP/Stellar-Channel-v2",
          receipt: {
            verified: true,
            channelContract,
            channelId: channelId.toString(),
            cumulativeStroops: cumulative.toString(),
            cumulativeXlm: (Number(cumulative) / 1e7).toFixed(2),
            callSequence: callIndex,
            verifyMs,
            ...escrowProof,
          },
          data: {
            service: "Quasar Reflector SEP-40 FX & Stellar Account Risk Feed",
            nistLevel: "FIPS-204-ML-DSA-65",
            reflectorFx: telemetry.reflectorFx,
            accountRisk: telemetry.accountRisk,
            stellarTestnet: telemetry.ledgerInfo,
            quantumAudit: telemetry.quantumAudit,
            timestamp: new Date().toISOString(),
          },
        },
        null,
        2
      ),
      {
        status: 200,
        headers: {
          ...CORS_HEADERS,
          "Content-Type": "application/json",
          "Payment-Receipt": receiptHeader,
        },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        status: 400,
        error: err instanceof Error ? err.message : String(err),
      }),
      {
        status: 400,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      }
    );
  }
}

async function getOrInitRelayer() {
  if (cachedRelayer) return cachedRelayer;
  const kp = await crypto.subtle.generateKey("Ed25519", true, [
    "sign",
    "verify",
  ]);
  const pubKey32 = new Uint8Array(
    await crypto.subtle.exportKey("raw", kp.publicKey)
  );
  const address = encodeEd25519AccountStrkey(pubKey32);
  const fb = await fetch(
    `https://friendbot.stellar.org/?addr=${encodeURIComponent(address)}`
  );
  if (!fb.ok) {
    const txt = await fb.text();
    if (!txt.includes("createAccountAlreadyExist")) {
      throw new Error(`Relayer Friendbot init failed (${fb.status})`);
    }
  }
  cachedRelayer = { privateKey: kp.privateKey, pubKey32, address };
  return cachedRelayer;
}

/**
 * Gasless Fee-Bump Relayer (`POST /api/sponsor`)
 * Wraps a signed Testnet `TransactionV1Envelope` inside an Ed25519-signed
 * `FeeBumpTransactionEnvelope` (`ENVELOPE_TYPE_TX_FEE_BUMP = 5`).
 */
export async function handleSponsorRequest(request, _env) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (request.method === "GET") {
    const relayer = await getOrInitRelayer();
    return new Response(
      JSON.stringify({
        status: "online",
        service: "Quasar Gasless Fee-Bump Relayer (Testnet Demo Only)",
        network: "testnet",
        testnetOnly: true,
        sponsorAddress: relayer.address,
        maxFeeStroops: MAX_SPONSOR_CAP.toString(),
      }),
      {
        status: 200,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      }
    );
  }
  if (request.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  try {
    const body = await request.json();
    const innerEnv = base64ToBytes(body?.txXdr);
    if (innerEnv.length < 64 || innerEnv.length > 40_000) {
      throw new Error("Invalid transaction envelope size");
    }
    const innerDisc = new DataView(
      innerEnv.buffer,
      innerEnv.byteOffset,
      4
    ).getUint32(0, false);
    if (innerDisc !== 2) {
      throw new Error(
        `Expected ENVELOPE_TYPE_TX (2), got discriminant ${innerDisc}`
      );
    }

    // Parse inner tx fee (TransactionV1Envelope: disc[4] + MuxedAccount + fee[u32])
    // so high-rent Soroban txs (like creating a persistent channel entry) never fail with txMalformed.
    const innerView = new DataView(
      innerEnv.buffer,
      innerEnv.byteOffset,
      innerEnv.byteLength
    );
    const srcType = innerView.getUint32(4, false);
    if (srcType !== 0 && srcType !== 256) {
      throw new Error(`Unsupported source account MuxedAccount type: ${srcType}`);
    }
    const feeOffset = srcType === 256 ? 48 : 40;
    if (innerEnv.length < feeOffset + 4) {
      throw new Error("Truncated TransactionV1Envelope");
    }
    const innerFee = BigInt(innerView.getUint32(feeOffset, false));
    const bufferedFee = innerFee + SPONSOR_FEE_BUFFER;
    const maxFee = bufferedFee > MIN_SPONSOR_FEE ? bufferedFee : MIN_SPONSOR_FEE;
    if (maxFee > MAX_SPONSOR_CAP) {
      throw new Error(
        `Sponsored outer fee ${maxFee} stroops exceeds cap ${MAX_SPONSOR_CAP}`
      );
    }
    const relayer = await getOrInitRelayer();

    // Build FeeBumpTransaction XDR:
    // feeSource: MuxedAccount(KEY_TYPE_ED25519=0 [4B] + pubKey32 [32B]) = 36B
    // fee: int64 [8B]
    // innerTx: TaggedTransaction(ENVELOPE_TYPE_TX=2 + v1) = innerEnv
    // ext: 0 [4B]
    const feeBumpTx = new Uint8Array(36 + 8 + innerEnv.length + 4);
    const fbView = new DataView(feeBumpTx.buffer);
    let o = 0;
    fbView.setUint32(o, 0, false); // KEY_TYPE_ED25519
    o += 4;
    feeBumpTx.set(relayer.pubKey32, o);
    o += 32;
    fbView.setBigInt64(o, maxFee, false);
    o += 8;
    feeBumpTx.set(innerEnv, o);
    o += innerEnv.length;
    fbView.setUint32(o, 0, false); // ext = 0

    // TransactionSignaturePayload = networkId(32B) + ENVELOPE_TYPE_TX_FEE_BUMP(5)[4B] + feeBumpTx
    const networkId = new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(TESTNET_PASSPHRASE)
      )
    );
    const sigPreimage = new Uint8Array(32 + 4 + feeBumpTx.length);
    sigPreimage.set(networkId, 0);
    new DataView(sigPreimage.buffer).setUint32(32, 5, false); // ENVELOPE_TYPE_TX_FEE_BUMP = 5
    sigPreimage.set(feeBumpTx, 36);

    const txHash = new Uint8Array(
      await crypto.subtle.digest("SHA-256", sigPreimage)
    );
    const sig64 = new Uint8Array(
      await crypto.subtle.sign("Ed25519", relayer.privateKey, txHash)
    );

    // TransactionEnvelope(ENVELOPE_TYPE_TX_FEE_BUMP = 5):
    // disc(4B: 5) + feeBumpTx + sigsLen(4B: 1) + hint(4B) + sigLen(4B: 64) + sig64(64B)
    const outerEnv = new Uint8Array(4 + feeBumpTx.length + 4 + 4 + 4 + 64);
    const outView = new DataView(outerEnv.buffer);
    let p = 0;
    outView.setUint32(p, 5, false); // ENVELOPE_TYPE_TX_FEE_BUMP
    p += 4;
    outerEnv.set(feeBumpTx, p);
    p += feeBumpTx.length;
    outView.setUint32(p, 1, false); // 1 DecoratedSignature
    p += 4;
    outerEnv.set(relayer.pubKey32.subarray(28, 32), p); // 4-byte signature hint
    p += 4;
    outView.setUint32(p, 64, false); // 64-byte signature
    p += 4;
    outerEnv.set(sig64, p);

    return new Response(
      JSON.stringify({
        sponsored: true,
        sponsorAddress: relayer.address,
        feeBumpXdr: bytesToBase64(outerEnv),
      }),
      {
        status: 200,
        headers: {
          ...CORS_HEADERS,
          "Content-Type": "application/json",
          "X-Quasar-Sponsor": relayer.address,
        },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        sponsored: false,
        error: err instanceof Error ? err.message : String(err),
      }),
      {
        status: 400,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      }
    );
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/mpp") {
      return handleMppRequest(request, env);
    }
    if (url.pathname === "/api/sponsor") {
      return handleSponsorRequest(request, env);
    }
    const res = await env.ASSETS.fetch(request);
    if (
      res.status === 404 &&
      request.method === "GET" &&
      !url.pathname.includes(".")
    ) {
      return env.ASSETS.fetch(new Request(new URL("/index.html", url), request));
    }
    return res;
  },
};
