/**
 * Verifies Quasar Edge Services (`packages/web/public/_worker.js`):
 *   1. HTTP 402 MPP challenge + `quasar-channel-v2` Ed25519 voucher verification
 *      + Quantum-Risk Posture audit (`mode=sandbox`)
 *   2. Live Soroban Testnet RPC persistent storage verification (`mode=onchain`):
 *      - Rejects unfunded/non-existent `channelId=999999`
 *      - Decodes real Testnet `Channel(0)` on `CAMQ...HK6R` and enforces closed-state check
 *   3. Gasless Fee-Bump Relayer (`POST /api/sponsor`):
 *      - Wraps a signed Testnet `Transaction` in a valid `FeeBumpTransaction`
 *        verified cryptographically by `@stellar/stellar-sdk`
 */

import {
  Account,
  FeeBumpTransaction,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { signChannelCommitment } from "../packages/sdk/src/index.js";
// @ts-expect-error plain JS Cloudflare Worker module
import { handleMppRequest, handleSponsorRequest } from "../packages/web/public/_worker.js";

async function main() {
  const isLive = process.argv.includes("--live");
  const baseUrl = "https://quasar-stellar.pages.dev";
  const dispatchMpp = (req: Request): Promise<Response> =>
    isLive ? fetch(req) : handleMppRequest(req);
  const dispatchSponsor = (req: Request): Promise<Response> =>
    isLive ? fetch(req) : handleSponsorRequest(req);

  const ch = "CAMQJFFBJRS7D2DM3SOT7R7DJLSKPWWU7CSS6MX4F4WNGOQYXG6OHK6R";

  // 1. HTTP 402 Challenge
  const r402 = await dispatchMpp(
    new Request(`${baseUrl}/api/mpp?channelContract=${ch}&mode=sandbox`)
  );
  console.log("[1/4] Unauthenticated GET /api/mpp -> HTTP", r402.status);
  console.log("      WWW-Authenticate:", r402.headers.get("WWW-Authenticate"));
  if (r402.status !== 402) {
    throw new Error(`Expected HTTP 402, got ${r402.status}`);
  }

  // 2. Sandbox Voucher + Quantum Risk Audit
  const agent = Keypair.random();
  const sig = signChannelCommitment(ch, 0n, 1_000_000n, agent, Networks.TESTNET);
  const pubHex = Buffer.from(agent.rawPublicKey()).toString("hex");
  const sigHex = Buffer.from(sig).toString("hex");

  const authSandbox = `Payment mode="sandbox", channelContract="${ch}", channelId="0", cumulative="1000000", publicKey="${pubHex}", signature="${sigHex}"`;
  const r200 = await dispatchMpp(
    new Request(`${baseUrl}/api/mpp?mode=sandbox&target=${agent.publicKey()}`, {
      headers: { Authorization: authSandbox },
    })
  );
  const body200 = await r200.json();
  console.log("[2/4] Sandbox voucher GET /api/mpp -> HTTP", r200.status);
  console.log("      Payment-Receipt:", r200.headers.get("Payment-Receipt"));
  console.log(
    "      Quantum Posture:",
    body200.data?.quantumAudit?.posture,
    "| Testnet Ledger:",
    body200.data?.stellarTestnet?.sequence
  );
  if (r200.status !== 200 || !body200.receipt?.verified) {
    throw new Error(`Expected verified HTTP 200, got ${JSON.stringify(body200)}`);
  }

  // 3. On-Chain Soroban RPC Escrow Verification (`mode=onchain`)
  const sigFakeCh = signChannelCommitment(
    ch,
    999999n,
    1_000_000n,
    agent,
    Networks.TESTNET
  );
  const authUnfunded = `Payment mode="onchain", channelContract="${ch}", channelId="999999", cumulative="1000000", publicKey="${pubHex}", signature="${Buffer.from(sigFakeCh).toString("hex")}"`;
  const rUnfunded = await dispatchMpp(
    new Request(`${baseUrl}/api/mpp?mode=onchain`, {
      headers: { Authorization: authUnfunded },
    })
  );
  const bodyUnfunded = await rUnfunded.json();
  console.log(
    "[3/4] On-chain RPC escrow check (fake channel #999999) -> HTTP",
    rUnfunded.status,
    `(${bodyUnfunded.error})`
  );
  if (rUnfunded.status !== 402 || !String(bodyUnfunded.error).includes("not found")) {
    throw new Error(`Expected on-chain not-found rejection, got ${JSON.stringify(bodyUnfunded)}`);
  }

  // Also check real deployed Channel #0 on Testnet (which was settled & closed in demo-e2e)
  const authClosedCh0 = `Payment mode="onchain", channelContract="${ch}", channelId="0", cumulative="1000000", publicKey="${pubHex}", signature="${sigHex}"`;
  const rClosed = await dispatchMpp(
    new Request(`${baseUrl}/api/mpp?mode=onchain`, {
      headers: { Authorization: authClosedCh0 },
    })
  );
  const bodyClosed = await rClosed.json();
  console.log(
    "      On-chain RPC escrow check (settled channel #0)   -> HTTP",
    rClosed.status,
    `(${bodyClosed.error})`
  );
  if (rClosed.status !== 402 || !String(bodyClosed.error).includes("closed")) {
    throw new Error(
      `Expected on-chain closed-channel detection from Soroban RPC, got ${JSON.stringify(bodyClosed)}`
    );
  }

  // 4. Gasless Fee-Bump Relayer (`POST /api/sponsor`)
  const innerKp = Keypair.random();
  const innerAcct = new Account(innerKp.publicKey(), "100");
  const innerTx = new TransactionBuilder(innerAcct, {
    fee: "100",
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(Operation.bumpSequence({ bumpTo: "101" }))
    .setTimeout(60)
    .build();
  innerTx.sign(innerKp);

  const spRes = await dispatchSponsor(
    new Request(`${baseUrl}/api/sponsor`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ txXdr: innerTx.toXDR() }),
    })
  );
  const spBody = await spRes.json();
  if (!spRes.ok || !spBody.feeBumpXdr) {
    throw new Error(`Sponsor relayer failed: ${JSON.stringify(spBody)}`);
  }
  const parsedBump = TransactionBuilder.fromXDR(
    spBody.feeBumpXdr,
    Networks.TESTNET
  ) as FeeBumpTransaction;
  const sponsorKp = Keypair.fromPublicKey(spBody.sponsorAddress);
  const sigBytes = (
    parsedBump.signatures[0] as unknown as {
      toXdrObject: () => { signature: Uint8Array };
    }
  ).toXdrObject().signature;
  const sigValid = sponsorKp.verify(parsedBump.hash(), Buffer.from(sigBytes));
  console.log(
    "[4/4] Gasless Fee-Bump Relayer (/api/sponsor) -> Sponsor:",
    spBody.sponsorAddress,
    "| Signature Verified:",
    sigValid
  );
  if (!sigValid) {
    throw new Error("Relayer FeeBumpTransaction signature failed verification!");
  }

  console.log("✅ All 4 MPP & Gasless Fee-Bump Edge Service checks passed!");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
