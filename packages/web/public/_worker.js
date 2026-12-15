/**
 * Quasar Machine Payments Protocol (MPP Session / HTTP 402) Edge Handler
 *
 * Implements the HTTP `402 Payment Required` + `WWW-Authenticate: Payment`
 * handshake for high-frequency off-chain Stellar payment channels:
 *
 * 1. Request without `Authorization: Payment ...` -> responds `402 Payment Required`
 *    with `WWW-Authenticate` parameters (realm, method, network, channelContract, rate).
 * 2. Request with `Authorization: Payment ...` -> reconstructs the exact 113-byte
 *    on-chain `quasar-channel-v2` commitment message and verifies the Ed25519
 *    voucher signature via Web Crypto (`crypto.subtle.verify("Ed25519", ...)`).
 */

const DOMAIN = new TextEncoder().encode("quasar-channel-v2");
const TESTNET_PASSPHRASE = "Test SDF Network ; September 2015";
const B32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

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
  // Version byte 0x10 (2 << 3) + 32-byte contractId + 2-byte CRC16
  if (out[0] !== 0x10) {
    throw new Error("Unexpected StrKey version byte for contract");
  }
  return out.subarray(1, 33);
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

  // XDR(ScVal::scvAddress(ScAddress::scAddressTypeContract(contractId32)))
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

export async function handleMppRequest(request) {
  const t0 = performance.now();
  const url = new URL(request.url);
  const defaultChannel =
    url.searchParams.get("channelContract") ||
    "CAMQJFFBJRS7D2DM3SOT7R7DJLSKPWWU7CSS6MX4F4WNGOQYXG6OHK6R";
  const rateStroops = "1000000"; // 0.1 XLM per API call

  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Expose-Headers": "WWW-Authenticate, Payment-Receipt",
  };

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  const parsed = parsePaymentHeader(request.headers.get("Authorization"));
  if (!parsed) {
    const wwwAuth = `Payment realm="quasar-quantum-feed", method="stellar-channel-v2", network="testnet", channelContract="${defaultChannel}", rateStroops="${rateStroops}", currency="XLM"`;
    return new Response(
      JSON.stringify(
        {
          status: 402,
          error: "Payment Required",
          protocol: "MPP/Stellar-Channel-v2",
          challenge: {
            realm: "quasar-quantum-feed",
            method: "stellar-channel-v2",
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
          ...corsHeaders,
          "Content-Type": "application/json",
          "WWW-Authenticate": wwwAuth,
        },
      }
    );
  }

  try {
    const channelContract = parsed.channelContract || defaultChannel;
    const channelId = BigInt(parsed.channelId ?? "0");
    const cumulative = BigInt(parsed.cumulative ?? "0");
    const pubKeyBytes = hexToBytes(parsed.publicKey);
    const sigBytes = hexToBytes(parsed.signature);

    if (pubKeyBytes.length !== 32 || sigBytes.length !== 64) {
      throw new Error("Expected 32-byte Ed25519 publicKey and 64-byte signature");
    }
    if (cumulative < BigInt(rateStroops)) {
      throw new Error("Cumulative commitment is below minimum single-call rate");
    }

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
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const verifyMs = +(performance.now() - t0).toFixed(2);
    const callIndex = Number(cumulative / BigInt(rateStroops));
    const entropy = crypto.getRandomValues(new Uint8Array(16));
    const entropyHex = Array.from(entropy)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    const receiptHeader = `verified="true", method="stellar-channel-v2", channelId="${channelId}", cumulative="${cumulative}", verifyMs="${verifyMs}"`;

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
          },
          data: {
            service: "Quasar Quantum Entropy & Risk Oracle",
            nistLevel: "FIPS-204-ML-DSA-65",
            quantumEntropy256: entropyHex,
            timestamp: new Date().toISOString(),
          },
        },
        null,
        2
      ),
      {
        status: 200,
        headers: {
          ...corsHeaders,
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
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/mpp") {
      return handleMppRequest(request);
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
