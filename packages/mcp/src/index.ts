#!/usr/bin/env node
/**
 * Quasar MCP Server (`@quasar/mcp`)
 *
 * Model Context Protocol (JSON-RPC 2.0 over stdio) server giving AI agents
 * (Claude, Cursor, Antigravity) safe, firewall-policed treasury & HTTP 402
 * payment capabilities on Stellar Protocol 30.
 *
 * Security Principle: The MCP server holds ONLY a scoped `QUASAR_AGENT_SECRET`
 * (never the ML-DSA-65 Guardian root key). Any prompt-injected transfer outside
 * the grant's allowlist, token, expiry, or rolling spend cap is rejected
 * on-chain by `QuasarAccount::__check_auth`.
 */

import readline from "node:readline";
import { Asset, Keypair, Networks, StrKey } from "@stellar/stellar-sdk";
import {
  QuasarAssetCode,
  QuasarClient,
  USDC_TESTNET_SAC,
  XLM_TESTNET_SAC,
  decodeMuxedContract,
  encodeMuxedContract,
  getAssetSac,
  signChannelCommitment,
} from "../../sdk/src/index.js";
// @ts-expect-error plain JS Cloudflare Worker module for offline/local HTTP 402 fallback
import { handleMppRequest } from "../../web/public/_worker.js";

const DEFAULT_ACCOUNT =
  process.env.QUASAR_ACCOUNT_ID ||
  "CDND5M3GKDYZCCCYS7NTGGPP5PTAIPXGL5BNJLYQY5CO4B7KV6BDCXRD";
const DEFAULT_CHANNEL =
  process.env.QUASAR_CHANNEL_ID ||
  "CB7FAKHHYCCOV27BEPIB6ZHL25HP25R5S6P4H3T6FDGUG3XGJOTSASFM";
const DEFAULT_RPC =
  process.env.STELLAR_RPC_URL || "https://soroban-testnet.stellar.org";
const DEFAULT_MPP_URL =
  process.env.QUASAR_MPP_URL || "https://usequasar.pages.dev/api/mpp";
const DEFAULT_SPONSOR_URL = process.env.QUASAR_SPONSOR_URL || undefined;
const XLM_SAC = XLM_TESTNET_SAC;
const USDC_SAC = USDC_TESTNET_SAC;

const TOOLS = [
  {
    name: "quasar_vault_status",
    description:
      "Read live Stellar Testnet state of a Quasar post-quantum smart treasury (C...): XLM & real Circle Testnet USDC balances, CAP-0087 ML-DSA-65 Guardian fingerprint, live Reflector SEP-40 USD caps, freeze state, and active Agent session limits.",
    inputSchema: {
      type: "object",
      properties: {
        accountContractId: {
          type: "string",
          description: "QuasarAccount C... contract ID (optional; defaults to configured vault).",
        },
      },
    },
  },
  {
    name: "quasar_encode_muxed_invoice",
    description:
      "Encode a Soroban C... contract ID + 64-bit virtual invoice ID into a Protocol 30 CAP-0084 W... muxed contract address, or decode an existing W... address.",
    inputSchema: {
      type: "object",
      properties: {
        contractId: {
          type: "string",
          description: "Base C... contract ID (when encoding) or W... address (when decoding).",
        },
        virtualId: {
          type: "string",
          description: "Unsigned 64-bit virtual invoice/sub-account ID (required when encoding).",
        },
      },
      required: ["contractId"],
    },
  },
  {
    name: "quasar_pay_muxed_invoice",
    description:
      "Pay a CAP-0084 W... virtual invoice in USDC or XLM from the Quasar treasury using the scoped Agent session key and reconcile the on-chain to_muxed_id SAC event.",
    inputSchema: {
      type: "object",
      properties: {
        vendorContractId: {
          type: "string",
          description: "Allowlisted vendor C... contract ID.",
        },
        invoiceId: {
          type: "string",
          description: "64-bit virtual invoice number (e.g. '42').",
        },
        asset: {
          type: "string",
          enum: ["USDC", "XLM"],
          description: "Asset to pay in ('USDC' for Circle Testnet USDC SAC or 'XLM' for native SAC; default 'XLM').",
        },
        amount: {
          type: "string",
          description: "Amount in asset units (e.g. '2.50' USDC or '0.5' XLM).",
        },
        amountXlm: {
          type: "string",
          description: "Deprecated alias for amount when paying in XLM.",
        },
      },
      required: ["vendorContractId", "invoiceId"],
    },
  },
  {
    name: "quasar_fetch_http402_intelligence",
    description:
      "Negotiate an HTTP 402 Payment Required challenge against Quasar's /api/mpp endpoint, sign a network-bound quasar-channel-v2 Ed25519 voucher, and return paid Stellar Protocol 30 & Quantum-Risk Posture intelligence.",
    inputSchema: {
      type: "object",
      properties: {
        targetAddress: {
          type: "string",
          description: "Optional Stellar G..., C..., or W... address to scan for post-quantum readiness.",
        },
        channelId: {
          type: "string",
          description: "On-chain channel ID (omit to use sandbox mode for instant zero-escrow query).",
        },
        cumulativeStroops: {
          type: "string",
          description: "Cumulative voucher commitment in stroops (default '1000000' = 0.1 XLM).",
        },
      },
    },
  },
  {
    name: "quasar_reconcile_tx",
    description:
      "Inspect a Stellar Testnet transaction hash via Soroban RPC and extract any CAP-0084 to_muxed_id payment receipt.",
    inputSchema: {
      type: "object",
      properties: {
        txHash: {
          type: "string",
          description: "64-char hex Stellar Testnet transaction hash.",
        },
      },
      required: ["txHash"],
    },
  },
];

function serializeBigInts(obj: unknown): unknown {
  return JSON.parse(
    JSON.stringify(obj, (_, v) => (typeof v === "bigint" ? v.toString() : v))
  );
}

async function executeTool(
  name: string,
  args: Record<string, unknown> = {}
): Promise<unknown> {
  const agentSecret = process.env.QUASAR_AGENT_SECRET;
  const agentKp = agentSecret ? Keypair.fromSecret(agentSecret) : null;
  const feePayerSecret = process.env.QUASAR_FEE_PAYER_SECRET || agentSecret;
  const feePayerKp = feePayerSecret ? Keypair.fromSecret(feePayerSecret) : null;

  const accountContractId = String(args.accountContractId || DEFAULT_ACCOUNT);
  const client = new QuasarClient({
    rpcUrl: DEFAULT_RPC,
    accountContractId,
    channelContractId: DEFAULT_CHANNEL,
    sponsorEndpoint: DEFAULT_SPONSOR_URL,
  });

  if (name === "quasar_vault_status") {
    const [state, usdcStroops] = await Promise.all([
      client.inspectVaultState(
        XLM_SAC,
        agentKp ? agentKp.rawPublicKey() : undefined
      ),
      client.getBalance(USDC_SAC, accountContractId),
    ]);
    return serializeBigInts({
      ...state,
      balanceXlm: (Number(state.balanceStroops) / 1e7).toFixed(2),
      balanceUsdc: (Number(usdcStroops) / 1e7).toFixed(2),
      usdcSac: USDC_SAC,
      configuredAgentPublicKey: agentKp ? agentKp.publicKey() : null,
    });
  }

  if (name === "quasar_encode_muxed_invoice") {
    const target = String(args.contractId || "").trim();
    if (StrKey.isValidMuxedContract(target)) {
      const dec = decodeMuxedContract(target);
      return {
        direction: "decoded",
        wAddress: target,
        baseContractId: dec.contractId,
        virtualId: dec.virtualId.toString(),
      };
    }
    const vid = BigInt(String(args.virtualId ?? "0"));
    const wAddress = encodeMuxedContract(target, vid);
    return {
      direction: "encoded",
      baseContractId: target,
      virtualId: vid.toString(),
      wAddress,
    };
  }

  if (name === "quasar_pay_muxed_invoice") {
    if (!agentKp || !feePayerKp) {
      throw new Error(
        "QUASAR_AGENT_SECRET is required to submit on-chain agent payments."
      );
    }
    const vendor = String(args.vendorContractId);
    const invoiceId = BigInt(String(args.invoiceId));
    const asset: QuasarAssetCode =
      String(args.asset || "XLM").toUpperCase() === "USDC" ? "USDC" : "XLM";
    const rawAmount = args.amount ?? args.amountXlm ?? "0.5";
    const stroops = BigInt(Math.round(Number(rawAmount) * 1e7));
    const tokenSac = getAssetSac(asset);
    const wAddress = encodeMuxedContract(vendor, invoiceId);

    const tx = await client.transferFromAccount(
      tokenSac,
      wAddress,
      stroops,
      feePayerKp,
      [{ kind: "agent", keypair: agentKp }]
    );
    const receipt = await client.reconcileMuxedTransfer(tx.hash);
    return serializeBigInts({
      txHash: tx.hash,
      asset,
      tokenSac,
      sponsoredBy: tx.sponsoredBy ?? null,
      wAddress,
      reconciledReceipt: receipt,
    });
  }

  if (name === "quasar_fetch_http402_intelligence") {
    const signer = agentKp ?? Keypair.random();
    const hasChannel = args.channelId !== undefined && args.channelId !== "";
    const mode = hasChannel ? "onchain" : "sandbox";
    const channelId = BigInt(hasChannel ? String(args.channelId) : "0");
    const cumulative = BigInt(String(args.cumulativeStroops || "1000000"));
    const target = String(args.targetAddress || accountContractId);

    const q = `?channelContract=${encodeURIComponent(DEFAULT_CHANNEL)}&mode=${mode}&target=${encodeURIComponent(target)}`;
    const useLocalWorker = process.env.QUASAR_MPP_LOCAL === "1";
    const sendReq = (r: Request): Promise<Response> =>
      useLocalWorker ? handleMppRequest(r) : fetch(r);

    // Step 1: Receive HTTP 402 Challenge
    const challengeRes = await sendReq(new Request(`${DEFAULT_MPP_URL}${q}`));
    const wwwAuthenticate = challengeRes.headers.get("WWW-Authenticate");

    // Step 2: Sign `quasar-channel-v2` voucher & retry
    const sig = signChannelCommitment(
      DEFAULT_CHANNEL,
      channelId,
      cumulative,
      signer,
      Networks.TESTNET
    );
    const authHeader = `Payment mode="${mode}", channelContract="${DEFAULT_CHANNEL}", channelId="${channelId}", cumulative="${cumulative}", publicKey="${Buffer.from(
      signer.rawPublicKey()
    ).toString("hex")}", signature="${Buffer.from(sig).toString("hex")}"`;

    const paidRes = await sendReq(
      new Request(`${DEFAULT_MPP_URL}${q}`, {
        headers: { Authorization: authHeader },
      })
    );
    const body = await paidRes.json();
    return {
      http402Challenge: wwwAuthenticate,
      httpStatus: paidRes.status,
      paymentReceiptHeader: paidRes.headers.get("Payment-Receipt"),
      payload: body,
    };
  }

  if (name === "quasar_reconcile_tx") {
    const receipt = await client.reconcileMuxedTransfer(String(args.txHash));
    return serializeBigInts({
      found: Boolean(receipt),
      receipt,
    });
  }

  throw new Error(`Unknown MCP tool: ${name}`);
}

async function handleJsonRpc(msg: {
  jsonrpc?: string;
  id?: number | string | null;
  method?: string;
  params?: Record<string, unknown>;
}): Promise<Record<string, unknown> | null> {
  const { id, method, params } = msg;
  if (method === "notifications/initialized") {
    return null;
  }
  if (id === undefined) {
    return null;
  }
  try {
    if (method === "initialize") {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: {
            name: "quasar-quantum-treasury-mcp",
            version: "0.1.0",
          },
        },
      };
    }
    if (method === "tools/list") {
      return {
        jsonrpc: "2.0",
        id,
        result: { tools: TOOLS },
      };
    }
    if (method === "tools/call") {
      const toolName = String(params?.name || "");
      const toolArgs = (params?.arguments as Record<string, unknown>) || {};
      const output = await executeTool(toolName, toolArgs);
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [
            {
              type: "text",
              text: JSON.stringify(output, null, 2),
            },
          ],
        },
      };
    }
    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    };
  } catch (err) {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        isError: true,
        content: [
          {
            type: "text",
            text: err instanceof Error ? err.message : String(err),
          },
        ],
      },
    };
  }
}

async function runSelfTest() {
  process.env.QUASAR_MPP_LOCAL = "1";
  console.log("=== Quasar MCP Server JSON-RPC 2.0 Self-Test ===");

  const init = await handleJsonRpc({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
  });
  console.log("[1/5] initialize ->", JSON.stringify((init?.result as { serverInfo: unknown })?.serverInfo));

  const list = await handleJsonRpc({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/list",
  });
  const toolCount = ((list?.result as { tools: unknown[] })?.tools ?? []).length;
  console.log(`[2/5] tools/list -> ${toolCount} MCP tools registered`);
  if (toolCount !== 5) throw new Error(`Expected 5 MCP tools, got ${toolCount}`);

  const muxRes = await executeTool("quasar_encode_muxed_invoice", {
    contractId: "CAZG2LQ5XFMA6DFLXZ6AMKH34B4UK2RVURHN6BASMB5U6ELIFCY7PJXD",
    virtualId: "42",
  });
  console.log("[3/5] quasar_encode_muxed_invoice ->", (muxRes as { wAddress: string }).wAddress);

  const vaultRes = (await executeTool("quasar_vault_status", {})) as {
    balanceXlm: string;
    balanceUsdc: string;
    guardianBytes: number;
    guardianSha256Hex: string;
  };
  console.log(
    `[4/5] quasar_vault_status (live Testnet RPC) -> Balance: ${vaultRes.balanceXlm} XLM / ${vaultRes.balanceUsdc} USDC | ML-DSA-65 Guardian: ${vaultRes.guardianBytes}B (${vaultRes.guardianSha256Hex.slice(0, 14)}...)`
  );
  if (vaultRes.guardianBytes !== 1952) {
    throw new Error("Expected 1952-byte ML-DSA-65 Guardian key from live Testnet vault");
  }

  const mppRes = (await executeTool("quasar_fetch_http402_intelligence", {
    targetAddress: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
  })) as {
    httpStatus: number;
    payload: { data: { quantumAudit: { posture: string } } };
  };
  console.log(
    `[5/5] quasar_fetch_http402_intelligence -> HTTP ${mppRes.httpStatus} | Posture: ${mppRes.payload?.data?.quantumAudit?.posture}`
  );
  if (mppRes.httpStatus !== 200) {
    throw new Error("Expected HTTP 200 from MPP intelligence tool");
  }

  console.log("✅ Quasar MCP Server self-test passed!");
}

if (process.argv.includes("--self-test")) {
  runSelfTest().catch((e) => {
    console.error(e);
    process.exit(1);
  });
} else {
  const rl = readline.createInterface({
    input: process.stdin,
    terminal: false,
  });
  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const parsed = JSON.parse(trimmed);
      const res = await handleJsonRpc(parsed);
      if (res) {
        process.stdout.write(JSON.stringify(res) + "\n");
      }
    } catch {
      // Ignore malformed lines on stdio stream
    }
  });
}
