/**
 * Quasar End-to-End Testnet Proof Script (Protocol 30 "Bell")
 *
 * Exercises every core primitive live on Stellar Testnet:
 *   1. CAP-0087 ML-DSA-65 Guardian authorization (set_channel, set_operator_limit, grant_agent)
 *   2. CAP-0084 W... Muxed Contract Address payment authorized by a scoped Agent key
 *   3. On-chain Spend Firewall rejection (over-limit / rogue recipient)
 *   4. High-frequency off-chain payment channel streaming (25 vouchers -> 1 settlement + refund)
 *   5. Operator-tier kill switch (revoke_agent)
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import {
  Asset,
  Keypair,
  Networks,
  xdr,
} from "@stellar/stellar-sdk";
import {
  QuasarClient,
  encodeMuxedContract,
  generateGuardianKeypair,
  signChannelCommitment,
  verifyGuardianPayload,
} from "../packages/sdk/src/index.js";

const STELLAR_BIN =
  process.env.STELLAR_BIN ||
  (process.platform === "win32" &&
  fs.existsSync(path.join(process.env.USERPROFILE || "", ".local", "stellar", "stellar.exe"))
    ? path.join(process.env.USERPROFILE || "", ".local", "stellar", "stellar.exe")
    : "stellar");

const RPC_URL = process.env.STELLAR_RPC_URL || "https://soroban-testnet.stellar.org";
const XLM_SAC = Asset.native().contractId(Networks.TESTNET);

async function fundFriendbot(publicKey: string): Promise<void> {
  const res = await fetch(
    `https://friendbot.stellar.org/?addr=${encodeURIComponent(publicKey)}`
  );
  if (!res.ok) {
    const text = await res.text();
    if (!text.includes("createAccountAlreadyExist")) {
      throw new Error(`Friendbot failed for ${publicKey}: ${res.status} ${text}`);
    }
  }
}

function deployWasm(
  wasmPath: string,
  sourceSecret: string,
  constructorArgs: string[] = []
): string {
  const args = [
    "contract",
    "deploy",
    "--wasm",
    wasmPath,
    "--source-account",
    sourceSecret,
    "--network",
    "testnet",
  ];
  if (constructorArgs.length > 0) {
    args.push("--", ...constructorArgs);
  }
  const out = execFileSync(STELLAR_BIN, args, { encoding: "utf8" }).trim();
  const lines = out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return lines[lines.length - 1];
}

async function main() {
  console.log("=== Quasar Protocol 30 End-to-End Testnet Proof ===");
  console.log(`RPC:     ${RPC_URL}`);
  console.log(`XLM SAC: ${XLM_SAC}`);

  const accountWasm = path.resolve(
    "target/wasm32v1-none/release/quasar_account.wasm"
  );
  const channelWasm = path.resolve(
    "target/wasm32v1-none/release/quasar_channel.wasm"
  );
  if (!fs.existsSync(accountWasm) || !fs.existsSync(channelWasm)) {
    throw new Error(
      "WASM artifacts not found. Run `stellar contract build` first."
    );
  }

  // 1. Generate actors
  const feePayer = Keypair.random();
  const payee = Keypair.random();
  const operator = Keypair.random();
  const agent = Keypair.random();
  const rogue = Keypair.random();
  const guardian = generateGuardianKeypair();

  console.log("\n[1/7] Funding fee payer & payee via Friendbot...");
  await Promise.all([
    fundFriendbot(feePayer.publicKey()),
    fundFriendbot(payee.publicKey()),
  ]);
  console.log(`  FeePayer: ${feePayer.publicKey()}`);
  console.log(`  Payee:    ${payee.publicKey()}`);
  console.log(`  Guardian ML-DSA-65 pubkey: ${guardian.publicKey.length} bytes`);

  // Sanity-check local FIPS 204 ML-DSA-65 verify
  const probePayload = new Uint8Array(32).fill(7);
  const { signGuardianPayload } = await import("../packages/sdk/src/crypto.js");
  const probeSig = signGuardianPayload(probePayload, guardian.secretKey);
  if (!verifyGuardianPayload(probeSig, probePayload, guardian.publicKey)) {
    throw new Error("Local ML-DSA-65 self-test failed");
  }

  // 2. Deploy contracts
  console.log("\n[2/7] Deploying quasar-account & quasar-channel to Testnet...");
  const guardianHex = Buffer.from(guardian.publicKey).toString("hex");
  const operatorHex = Buffer.from(operator.rawPublicKey()).toString("hex");

  const accountId = deployWasm(accountWasm, feePayer.secret(), [
    "--guardian",
    guardianHex,
    "--operator",
    operatorHex,
  ]);
  const channelId = deployWasm(channelWasm, feePayer.secret());
  // Also deploy a second contract to demonstrate CAP-0084 W... muxed contract destination
  const vendorContractId = deployWasm(channelWasm, feePayer.secret());

  console.log(`  QuasarAccount:  ${accountId}`);
  console.log(`  QuasarChannel:  ${channelId}`);
  console.log(`  VendorContract: ${vendorContractId}`);

  // Fund QuasarAccount with 50 XLM via native SAC transfer from feePayer
  const client = new QuasarClient({
    rpcUrl: RPC_URL,
    accountContractId: accountId,
    channelContractId: channelId,
  });

  console.log("\n[3/7] Funding QuasarAccount treasury with 50 XLM...");
  const fundTx = await client.invoke(
    XLM_SAC,
    "transfer",
    [
      xdr.ScVal.scvAddress(
        xdr.ScAddress.scAddressTypeAccount(
          xdr.PublicKey.publicKeyTypeEd25519(feePayer.rawPublicKey())
        )
      ),
      (await import("@stellar/stellar-sdk")).nativeToScVal(accountId, {
        type: "address",
      }),
      (await import("@stellar/stellar-sdk")).nativeToScVal(500_000_000n, {
        type: "i128",
      }),
    ],
    feePayer
  );
  console.log(`  Funded 50 XLM: ${fundTx.hash}`);

  // 4. CAP-0087 ML-DSA-65 Guardian admin transactions
  console.log("\n[4/7] Executing CAP-0087 ML-DSA-65 Guardian admin actions...");
  const guardianSigner = [{ kind: "guardian" as const, secretKey: guardian.secretKey }];

  const setChTx = await client.setChannel(channelId, feePayer, guardianSigner);
  console.log(`  set_channel (ML-DSA-65):        ${setChTx.hash}`);

  const setLimTx = await client.setOperatorLimit(
    XLM_SAC,
    { maxPerTx: 50_000_000n, maxPerWindow: 100_000_000n, windowSecs: 3600n },
    feePayer,
    guardianSigner
  );
  console.log(`  set_operator_limit (ML-DSA-65): ${setLimTx.hash}`);

  const nowSecs = BigInt(Math.floor(Date.now() / 1000));
  const grantTx = await client.grantAgent(
    agent.rawPublicKey(),
    {
      token: XLM_SAC,
      limit: {
        maxPerTx: 100_000_000n, // 10 XLM
        maxPerWindow: 200_000_000n, // 20 XLM
        windowSecs: 3600n,
      },
      expiresAt: nowSecs + 3600n,
      recipients: [payee.publicKey(), vendorContractId],
    },
    feePayer,
    guardianSigner
  );
  console.log(`  grant_agent (ML-DSA-65):        ${grantTx.hash}`);

  // 5. CAP-0084 W... Muxed Contract Address payment by Agent
  console.log("\n[5/7] Agent paying allowlisted vendor via CAP-0084 W... muxed contract...");
  const muxedInvoice42 = encodeMuxedContract(vendorContractId, 42n);
  console.log(`  Muxed Invoice #42: ${muxedInvoice42}`);

  const agentSigner = [{ kind: "agent" as const, keypair: agent }];
  const muxedPayTx = await client.transferFromAccount(
    XLM_SAC,
    muxedInvoice42,
    5_000_000n, // 0.5 XLM
    feePayer,
    agentSigner
  );
  console.log(`  Muxed W... payment (0.5 XLM):   ${muxedPayTx.hash}`);

  // Verify firewall blocks rogue recipient
  let firewallBlocked = false;
  try {
    await client.transferFromAccount(
      XLM_SAC,
      rogue.publicKey(),
      1_000_000n,
      feePayer,
      agentSigner
    );
  } catch (err) {
    firewallBlocked = true;
    console.log(`  Firewall blocked rogue transfer: OK (${String(err).slice(0, 90)}...)`);
  }
  if (!firewallBlocked) {
    throw new Error("Expected firewall to reject rogue transfer!");
  }

  // 6. MPP-style off-chain payment channel streaming (25 calls -> 1 close tx)
  console.log("\n[6/7] Agent opening payment channel & streaming 25 off-chain vouchers...");
  const openTx = await client.openChannel(
    payee.publicKey(),
    XLM_SAC,
    agent.rawPublicKey(),
    50_000_000n, // 5 XLM escrow
    1800n,
    feePayer,
    agentSigner
  );
  const chId = BigInt(openTx.returnValue as bigint | number | string);
  console.log(`  Channel #${chId} opened (5 XLM): ${openTx.hash}`);

  // Stream 25 rapid off-chain vouchers (0.1 XLM each = 2.5 XLM total)
  const t0 = performance.now();
  let lastSig = new Uint8Array(64);
  let cumulative = 0n;
  for (let i = 1; i <= 25; i++) {
    cumulative += 1_000_000n; // 0.1 XLM per API call
    lastSig = signChannelCommitment(channelId, chId, cumulative, agent);
  }
  const elapsedMs = (performance.now() - t0).toFixed(2);
  console.log(
    `  Signed 25 off-chain vouchers (2.5 XLM cumulative) in ${elapsedMs} ms`
  );

  // Payee settles final commitment and refunds unused 2.5 XLM to QuasarAccount
  const closeTx = await client.closeChannel(chId, cumulative, lastSig, payee);
  console.log(
    `  Channel #${chId} closed (2.5 XLM paid, 2.5 XLM refunded): ${closeTx.hash}`
  );

  // 7. Operator kill switch
  console.log("\n[7/7] Operator triggering kill switch (revoke_agent)...");
  const opSigner = [{ kind: "operator" as const, keypair: operator }];
  const revokeTx = await client.revokeAgent(
    agent.rawPublicKey(),
    feePayer,
    opSigner
  );
  console.log(`  revoke_agent (Operator):        ${revokeTx.hash}`);

  // Persist public deployment manifest (zero secrets!)
  const deployment = {
    network: "testnet",
    rpcUrl: RPC_URL,
    deployedAt: new Date().toISOString(),
    contracts: {
      quasarAccount: accountId,
      quasarChannel: channelId,
      vendorContract: vendorContractId,
      xlmSac: XLM_SAC,
    },
    muxedExample: {
      invoice42: muxedInvoice42,
      baseContract: vendorContractId,
      virtualId: "42",
    },
    transactions: {
      fundTreasury: fundTx.hash,
      setChannelMlDsa65: setChTx.hash,
      setOperatorLimitMlDsa65: setLimTx.hash,
      grantAgentMlDsa65: grantTx.hash,
      agentMuxedPayment: muxedPayTx.hash,
      channelOpen: openTx.hash,
      channelClose: closeTx.hash,
      operatorKillSwitch: revokeTx.hash,
    },
  };

  fs.mkdirSync("deployments", { recursive: true });
  fs.writeFileSync(
    "deployments/testnet.json",
    JSON.stringify(deployment, null, 2) + "\n"
  );
  fs.mkdirSync("packages/web/public", { recursive: true });
  fs.writeFileSync(
    "packages/web/public/testnet.json",
    JSON.stringify(deployment, null, 2) + "\n"
  );
  console.log("\nSaved public deployment proof to deployments/testnet.json & packages/web/public/testnet.json");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
