/**
 * Quasar End-to-End Testnet Proof Script (v3 — Protocol 30 "Bell" + Protocol 27 "Zipper" + SEP-40 Reflector)
 *
 * Exercises every core primitive live on Stellar Testnet:
 *   1. CAP-0087 ML-DSA-65 Guardian authorization (set_channel, set_operator_limit,
 *      set_oracle [Reflector SEP-40], set_operator_usd_cap, set_passkey [RP-ID + origin bound],
 *      set_delegate [P27], grant_agent, set_agent_usd_cap)
 *   2. WebAuthn secp256r1 (ES256 Passkey) Operator transfer with rpIdHash + origin + UV binding
 *      AND live SEP-40 Reflector USD cap verification (+ spoofed-origin rejection)
 *   3. Protocol 27 Native Delegated Auth (SOROBAN_CREDENTIALS_ADDRESS_WITH_DELEGATES)
 *   4. CAP-0084 W... Muxed Contract payment + live on-chain `to_muxed_id` event reconciliation
 *   5. On-chain Spend Firewall rejection (rogue recipient)
 *   6. Network-bound off-chain payment channel streaming (25 vouchers -> 1 close + refund)
 *   7. Emergency Circuit Breaker: Operator `freeze()` -> Agent blocked -> ML-DSA-65 Guardian `unfreeze()`
 *   8. Operator-tier emergency kill switch (`revoke_agent`)
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import {
  Asset,
  Keypair,
  Networks,
  nativeToScVal,
  xdr,
} from "@stellar/stellar-sdk";
import {
  QuasarClient,
  REFLECTOR_TESTNET_ORACLE,
  createSoftwarePasskey,
  encodeMuxedContract,
  generateGuardianKeypair,
  signChannelCommitment,
  signGuardianPayload,
  signWithSoftwarePasskey,
  verifyGuardianPayload,
} from "../packages/sdk/src/index.js";

const STELLAR_BIN =
  process.env.STELLAR_BIN ||
  (process.platform === "win32" &&
  fs.existsSync(
    path.join(process.env.USERPROFILE || "", ".local", "stellar", "stellar.exe")
  )
    ? path.join(process.env.USERPROFILE || "", ".local", "stellar", "stellar.exe")
    : "stellar");

const RPC_URL =
  process.env.STELLAR_RPC_URL || "https://soroban-testnet.stellar.org";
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
  const lines = out
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  return lines[lines.length - 1];
}

async function main() {
  console.log("=== Quasar v3 Protocol 30 + P27 + SEP-40 End-to-End Testnet Proof ===");
  console.log(`RPC:      ${RPC_URL}`);
  console.log(`XLM SAC:  ${XLM_SAC}`);
  console.log(`Reflector SEP-40 Oracle: ${REFLECTOR_TESTNET_ORACLE}`);

  const accountWasm = path.resolve(
    "target/wasm32v1-none/release/quasar_account.wasm"
  );
  const channelWasm = path.resolve(
    "target/wasm32v1-none/release/quasar_channel.wasm"
  );
  if (!fs.existsSync(accountWasm) || !fs.existsSync(channelWasm)) {
    throw new Error(
      "WASM artifacts not found. Run `stellar contract build --optimize` first."
    );
  }

  const accountWasmHash = crypto
    .createHash("sha256")
    .update(fs.readFileSync(accountWasm))
    .digest("hex");
  const channelWasmHash = crypto
    .createHash("sha256")
    .update(fs.readFileSync(channelWasm))
    .digest("hex");

  // 1. Generate actors
  const feePayer = Keypair.random();
  const payee = Keypair.random();
  const operator = Keypair.random();
  const delegateAccount = Keypair.random();
  const agent = Keypair.random();
  const rogue = Keypair.random();
  const guardian = generateGuardianKeypair();
  const passkey = await createSoftwarePasskey(
    "quasar-webauthn-op",
    "usequasar.pages.dev",
    "https://usequasar.pages.dev",
    true
  );

  console.log("\n[1/10] Funding fee payer, payee & delegated signer via Friendbot...");
  await Promise.all([
    fundFriendbot(feePayer.publicKey()),
    fundFriendbot(payee.publicKey()),
    fundFriendbot(delegateAccount.publicKey()),
  ]);
  console.log(`  FeePayer:        ${feePayer.publicKey()}`);
  console.log(`  Payee:           ${payee.publicKey()}`);
  console.log(`  DelegatedSigner: ${delegateAccount.publicKey()}`);
  console.log(`  Guardian ML-DSA-65 pubkey: ${guardian.publicKey.length} bytes`);
  console.log(`  Passkey secp256r1 pubkey:  ${passkey.publicKey65.length} bytes (rpId=${passkey.rpId}, uv=${passkey.requireUv})`);

  const probePayload = new Uint8Array(32).fill(7);
  const probeSig = signGuardianPayload(probePayload, guardian.secretKey);
  if (!verifyGuardianPayload(probeSig, probePayload, guardian.publicKey)) {
    throw new Error("Local ML-DSA-65 self-test failed");
  }

  // 2. Deploy v3 contracts
  console.log("\n[2/10] Deploying hardened v3 quasar-account & quasar-channel to Testnet...");
  const guardianHex = Buffer.from(guardian.publicKey).toString("hex");
  const operatorHex = Buffer.from(operator.rawPublicKey()).toString("hex");

  const accountId = deployWasm(accountWasm, feePayer.secret(), [
    "--guardian",
    guardianHex,
    "--operator",
    operatorHex,
  ]);
  const channelId = deployWasm(channelWasm, feePayer.secret());
  const vendorContractId = deployWasm(channelWasm, feePayer.secret());

  console.log(`  QuasarAccount:  ${accountId} (wasm ${accountWasmHash.slice(0, 12)}...)`);
  console.log(`  QuasarChannel:  ${channelId} (wasm ${channelWasmHash.slice(0, 12)}...)`);
  console.log(`  VendorContract: ${vendorContractId}`);

  const client = new QuasarClient({
    rpcUrl: RPC_URL,
    accountContractId: accountId,
    channelContractId: channelId,
  });

  // 3. Fund QuasarAccount with 50 XLM
  console.log("\n[3/10] Funding QuasarAccount treasury with 50 XLM...");
  const fundTx = await client.invoke(
    XLM_SAC,
    "transfer",
    [
      xdr.ScVal.scvAddress(
        xdr.ScAddress.scAddressTypeAccount(
          xdr.PublicKey.publicKeyTypeEd25519(feePayer.rawPublicKey())
        )
      ),
      nativeToScVal(accountId, { type: "address" }),
      nativeToScVal(500_000_000n, { type: "i128" }),
    ],
    feePayer
  );
  console.log(`  Funded 50 XLM: ${fundTx.hash}`);

  // 4. CAP-0087 ML-DSA-65 Guardian admin actions (incl. Reflector SEP-40 + RP-bound Passkey)
  console.log("\n[4/10] Executing CAP-0087 ML-DSA-65 Guardian admin actions...");
  const guardianSigner = [
    { kind: "guardian" as const, secretKey: guardian.secretKey },
  ];

  const setChTx = await client.setChannel(channelId, feePayer, guardianSigner);
  console.log(`  set_channel (ML-DSA-65):          ${setChTx.hash}`);

  const setLimTx = await client.setOperatorLimit(
    XLM_SAC,
    { maxPerTx: 50_000_000n, maxPerWindow: 150_000_000n, windowSecs: 3600n },
    feePayer,
    guardianSigner
  );
  console.log(`  set_operator_limit (ML-DSA-65):   ${setLimTx.hash}`);

  const setOracleTx = await client.setOracle(
    XLM_SAC,
    {
      oracle: REFLECTOR_TESTNET_ORACLE,
      asset: { kind: "other", symbol: "XLM" },
      tokenDecimals: 7,
      oracleDecimals: 14,
      maxAgeSecs: 3600n,
    },
    feePayer,
    guardianSigner
  );
  console.log(`  set_oracle SEP-40 (ML-DSA-65):    ${setOracleTx.hash}`);

  const setOpUsdTx = await client.setOperatorUsdCap(
    XLM_SAC,
    500_000_000n, // $50.00 / hr in 7-decimal USD
    feePayer,
    guardianSigner
  );
  console.log(`  set_operator_usd_cap (ML-DSA-65): ${setOpUsdTx.hash}`);

  const setPkTx = await client.setPasskey(
    passkey.keyId,
    {
      publicKey65: passkey.publicKey65,
      rpIdHash: passkey.rpIdHash,
      origin: passkey.origin,
      requireUv: passkey.requireUv,
    },
    feePayer,
    guardianSigner
  );
  console.log(`  set_passkey RP-bound (ML-DSA-65): ${setPkTx.hash}`);

  const setDelTx = await client.setDelegate(
    delegateAccount.publicKey(),
    true,
    feePayer,
    guardianSigner
  );
  console.log(`  set_delegate P27 (ML-DSA-65):     ${setDelTx.hash}`);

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
  console.log(`  grant_agent (ML-DSA-65):          ${grantTx.hash}`);

  const setAgentUsdTx = await client.setAgentUsdCap(
    agent.rawPublicKey(),
    50_000_000n, // $5.00 / hr in 7-decimal USD
    feePayer,
    guardianSigner
  );
  console.log(`  set_agent_usd_cap (ML-DSA-65):    ${setAgentUsdTx.hash}`);

  // 5. WebAuthn Passkey (secp256r1 ES256) with rpIdHash + origin + UV + live Reflector SEP-40 USD guard
  console.log("\n[5/10] Executing RP-bound WebAuthn Passkey transfer (with live SEP-40 USD guard)...");
  // First verify spoofed origin is rejected live by Soroban RPC
  let spoofedOriginRejected = false;
  try {
    await client.transferFromAccount(
      XLM_SAC,
      payee.publicKey(),
      1_000_000n,
      feePayer,
      [
        {
          kind: "passkey",
          keyId: passkey.keyId,
          sign: (payload32) =>
            signWithSoftwarePasskey(
              passkey,
              payload32,
              "https://usequasar.pages.dev.evil.com"
            ),
        },
      ]
    );
  } catch (err) {
    spoofedOriginRejected = true;
    console.log(
      `  Spoofed WebAuthn origin rejected: OK (${String(err).slice(0, 88)}...)`
    );
  }
  if (!spoofedOriginRejected) {
    throw new Error("Expected spoofed WebAuthn origin to be rejected!");
  }

  const passkeyPayTx = await client.transferFromAccount(
    XLM_SAC,
    payee.publicKey(),
    2_500_000n, // 0.25 XLM
    feePayer,
    [
      {
        kind: "passkey",
        keyId: passkey.keyId,
        sign: (payload32) => signWithSoftwarePasskey(passkey, payload32),
      },
    ]
  );
  console.log(`  WebAuthn Passkey payment:         ${passkeyPayTx.hash}`);

  // 6. Protocol 27 Native Delegated Auth (SOROBAN_CREDENTIALS_ADDRESS_WITH_DELEGATES)
  console.log("\n[6/10] Executing Protocol 27 Native Delegated Auth transfer...");
  const delegatedPayTx = await client.transferFromAccount(
    XLM_SAC,
    payee.publicKey(),
    2_500_000n, // 0.25 XLM
    feePayer,
    [
      {
        kind: "delegated",
        address: delegateAccount.publicKey(),
        keypair: delegateAccount,
      },
    ]
  );
  console.log(`  Protocol 27 Delegated payment:    ${delegatedPayTx.hash}`);

  // 7. CAP-0084 W... Muxed Contract payment + live SAC `to_muxed_id` reconciliation
  console.log("\n[7/10] Agent paying CAP-0084 W... muxed invoice & reconciling on-chain event...");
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
  console.log(`  Muxed W... payment (0.5 XLM):     ${muxedPayTx.hash}`);

  const receipt = await client.reconcileMuxedTransfer(muxedPayTx.hash);
  if (!receipt || receipt.toMuxedId !== 42n) {
    throw new Error(
      `Expected on-chain SAC event with to_muxed_id=42, got ${JSON.stringify(receipt)}`
    );
  }
  console.log(
    `  Reconciled SAC event on-chain:    Invoice #${receipt.toMuxedId} PAID (${Number(receipt.amount) / 1e7} XLM at ledger #${receipt.ledger})`
  );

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
    console.log(
      `  Firewall blocked rogue transfer:  OK (${String(err).slice(0, 88)}...)`
    );
  }
  if (!firewallBlocked) {
    throw new Error("Expected firewall to reject rogue transfer!");
  }

  // 8. Network-bound off-chain payment channel streaming (25 calls -> 1 close tx)
  console.log("\n[8/10] Agent opening payment channel & streaming 25 network-bound vouchers...");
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
  console.log(`  Channel #${chId} opened (5 XLM):   ${openTx.hash}`);

  const t0 = performance.now();
  let lastSig = new Uint8Array(64);
  let cumulative = 0n;
  for (let i = 1; i <= 25; i++) {
    cumulative += 1_000_000n; // 0.1 XLM per API call
    lastSig = signChannelCommitment(
      channelId,
      chId,
      cumulative,
      agent,
      Networks.TESTNET
    );
  }
  const elapsedMs = (performance.now() - t0).toFixed(2);
  console.log(
    `  Signed 25 network-bound vouchers (2.5 XLM cumulative) in ${elapsedMs} ms`
  );

  const closeTx = await client.closeChannel(chId, cumulative, lastSig, payee);
  console.log(
    `  Channel #${chId} closed (2.5 XLM paid, 2.5 XLM refunded): ${closeTx.hash}`
  );

  // 9. Emergency circuit breaker: Operator freeze -> blocked Agent -> ML-DSA-65 Guardian unfreeze
  console.log("\n[9/10] Testing emergency circuit breaker (Operator freeze -> ML-DSA-65 unfreeze)...");
  const opSigner = [{ kind: "operator" as const, keypair: operator }];
  const freezeTx = await client.freeze(feePayer, opSigner);
  console.log(`  freeze (Operator):                ${freezeTx.hash}`);

  let frozenBlocked = false;
  try {
    await client.transferFromAccount(
      XLM_SAC,
      payee.publicKey(),
      1_000_000n,
      feePayer,
      agentSigner
    );
  } catch (err) {
    frozenBlocked = true;
    console.log(
      `  Agent blocked while frozen:       OK (${String(err).slice(0, 88)}...)`
    );
  }
  if (!frozenBlocked) {
    throw new Error("Expected Agent transfer to be rejected while vault is frozen!");
  }

  let opUnfreezeRejected = false;
  try {
    await client.unfreeze(feePayer, opSigner);
  } catch {
    opUnfreezeRejected = true;
    console.log("  Operator unfreeze blocked:        OK (GuardianRequired)");
  }
  if (!opUnfreezeRejected) {
    throw new Error("Expected Operator unfreeze to be rejected!");
  }

  const unfreezeTx = await client.unfreeze(feePayer, guardianSigner);
  console.log(`  unfreeze (ML-DSA-65 Guardian):    ${unfreezeTx.hash}`);

  // 10. Operator kill switch
  console.log("\n[10/10] Operator triggering kill switch (revoke_agent)...");
  const revokeTx = await client.revokeAgent(
    agent.rawPublicKey(),
    feePayer,
    opSigner
  );
  console.log(`  revoke_agent (Operator):          ${revokeTx.hash}`);

  const vaultState = await client.inspectVaultState(XLM_SAC);
  console.log(
    `  Final Treasury On-Chain Balance:  ${(Number(vaultState.balanceStroops) / 1e7).toFixed(2)} XLM`
  );
  console.log(
    `  Operator USD spent (Reflector):   $${(Number(vaultState.operatorUsdWindow.spent) / 1e7).toFixed(4)} / $${(Number(vaultState.operatorUsdCap ?? 0n) / 1e7).toFixed(2)}`
  );

  // Persist public deployment manifest (zero secrets!)
  const deployment = {
    network: "testnet",
    rpcUrl: RPC_URL,
    deployedAt: new Date().toISOString(),
    wasmHashes: {
      quasarAccount: accountWasmHash,
      quasarChannel: channelWasmHash,
    },
    contracts: {
      quasarAccount: accountId,
      quasarChannel: channelId,
      vendorContract: vendorContractId,
      xlmSac: XLM_SAC,
      reflectorOracle: REFLECTOR_TESTNET_ORACLE,
    },
    muxedExample: {
      invoice42: muxedInvoice42,
      baseContract: vendorContractId,
      virtualId: "42",
      reconciledLedger: receipt.ledger,
      reconciledAmountStroops: receipt.amount.toString(),
    },
    transactions: {
      fundTreasury: fundTx.hash,
      setChannelMlDsa65: setChTx.hash,
      setOperatorLimitMlDsa65: setLimTx.hash,
      setOracleReflectorSep40MlDsa65: setOracleTx.hash,
      setOperatorUsdCapMlDsa65: setOpUsdTx.hash,
      setPasskeyRpBoundMlDsa65: setPkTx.hash,
      setDelegateP27MlDsa65: setDelTx.hash,
      grantAgentMlDsa65: grantTx.hash,
      setAgentUsdCapMlDsa65: setAgentUsdTx.hash,
      webauthnPasskeyPayment: passkeyPayTx.hash,
      protocol27DelegatedPayment: delegatedPayTx.hash,
      agentMuxedPayment: muxedPayTx.hash,
      channelOpen: openTx.hash,
      channelClose: closeTx.hash,
      operatorEmergencyFreeze: freezeTx.hash,
      guardianMlDsa65Unfreeze: unfreezeTx.hash,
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
  console.log(
    "\nSaved v3 public deployment proof (17 live txs) to deployments/testnet.json & packages/web/public/testnet.json"
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
