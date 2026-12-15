/**
 * Verifies byte-for-byte interoperability between `@quasar/sdk`'s
 * `signChannelCommitment` and the `/api/mpp` HTTP 402 Payment Required
 * edge handler (`packages/web/public/_worker.js`).
 */

import { Keypair, Networks } from "@stellar/stellar-sdk";
import { signChannelCommitment } from "../packages/sdk/src/index.js";
// @ts-expect-error plain JS Cloudflare Worker module
import { handleMppRequest } from "../packages/web/public/_worker.js";

async function main() {
  const isLive = process.argv.includes("--live");
  const dispatch = (req: Request): Promise<Response> =>
    isLive ? fetch(req) : handleMppRequest(req);
  const ch = "CAMQJFFBJRS7D2DM3SOT7R7DJLSKPWWU7CSS6OHK6R".length === 56
    ? "CAMQJFFBJRS7D2DM3SOT7R7DJLSKPWWU7CSS6MX4F4WNGOQYXG6OHK6R"
    : "CAMQJFFBJRS7D2DM3SOT7R7DJLSKPWWU7CSS6MX4F4WNGOQYXG6OHK6R";
  const r402: Response = await dispatch(
    new Request(`https://quasar-stellar.pages.dev/api/mpp?channelContract=${ch}`)
  );
  console.log("[1/2] Unauthenticated GET /api/mpp -> HTTP", r402.status);
  console.log("      WWW-Authenticate:", r402.headers.get("WWW-Authenticate"));
  if (r402.status !== 402) {
    throw new Error(`Expected HTTP 402, got ${r402.status}`);
  }

  const agent = Keypair.random();
  const sig = signChannelCommitment(ch, 0n, 1_000_000n, agent, Networks.TESTNET);
  const pubHex = Buffer.from(agent.rawPublicKey()).toString("hex");
  const sigHex = Buffer.from(sig).toString("hex");

  const auth = `Payment channelContract="${ch}", channelId="0", cumulative="1000000", publicKey="${pubHex}", signature="${sigHex}"`;
  const r200: Response = await dispatch(
    new Request("https://quasar-stellar.pages.dev/api/mpp", {
      headers: { Authorization: auth },
    })
  );
  const body = await r200.json();
  console.log("[2/2] Voucher-authenticated GET /api/mpp -> HTTP", r200.status);
  console.log("      Payment-Receipt:", r200.headers.get("Payment-Receipt"));
  console.log("      Oracle Entropy:", body.data?.quantumEntropy256);

  if (r200.status !== 200 || !body.receipt?.verified) {
    throw new Error(`Expected verified HTTP 200, got ${JSON.stringify(body)}`);
  }
  console.log("✅ HTTP 402 MPP challenge & Ed25519 voucher verification passed!");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
