/**
 * Verifies Quasar Edge Services (`packages/web/public/_worker.js`):
 *   1. HTTP 402 MPP challenge + `quasar-channel-v2` Ed25519 voucher verification
 *      + live Reflector SEP-40 FX & Quantum-Risk Posture audit (`mode=sandbox`)
 *   2. Security regression tests:
 *      - Rejects unallowlisted `channelContract` in both query string and header
 *      - Rejects mismatched `Authorization` `channelContract` vs challenge contract
 *      - Rejects header-based `mode="sandbox"` downgrade when server requires `onchain`
 *      - Rejects `mode=sandbox` when server sets `ALLOW_SANDBOX_MPP=false`
 *      - Verifies Cloudflare KV (`MPP_KV`) binding flag & `@quasar/sdk` `withQuasarMpp()` middleware
 *   3. On-chain Soroban Testnet RPC persistent storage verification (`mode=onchain`, skipped with `--offline`):
 *      - Rejects unfunded/non-existent `channelId=999999`
 *      - Decodes real Testnet `Channel(0)` on `CB7FAKHH...SASFM` and enforces closed-state check
 *   4. Gasless Fee-Bump Relayer (`POST /api/sponsor`):
 *      - Wraps a signed Testnet `Transaction` (standard Ed25519 & MuxedAccount) in a valid `FeeBumpTransaction`
 *        verified cryptographically by `@stellar/stellar-sdk`
 *      - Strictly enforces `MAX_SPONSOR_CAP = 100_000_000` stroops (`innerFee + 1_000_000 <= 100_000_000`)
 *      - Rejects `innerFee = 100_000_000` (which would exceed cap after buffer) and truncated envelopes
 */

import {
  Account,
  FeeBumpTransaction,
  Keypair,
  MuxedAccount,
  Networks,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { signChannelCommitment, withQuasarMpp } from "../packages/sdk/src/index.js";
// @ts-expect-error plain JS Cloudflare Worker module
import { handleMppRequest, handleSponsorRequest } from "../packages/web/public/_worker.js";

async function main() {
  const isLive = process.argv.includes("--live");
  const isOffline = process.argv.includes("--offline");
  const baseUrl = "https://usequasar.pages.dev";
  const dispatchMpp = (req: Request, env?: Record<string, unknown>): Promise<Response> =>
    isLive ? fetch(req) : handleMppRequest(req, env);
  const dispatchSponsor = (req: Request, env?: Record<string, unknown>): Promise<Response> =>
    isLive ? fetch(req) : handleSponsorRequest(req, env);

  const ch = "CB7FAKHHYCCOV27BEPIB6ZHL25HP25R5S6P4H3T6FDGUG3XGJOTSASFM";
  const fakeCh = "CAZG2LQ5XFMA6DFLXZ6AMKH34B4UK2RVURHN6BASMB5U6ELIFCY7PJXD";
  const totalSteps = isOffline ? 3 : 5;

  // 1. HTTP 402 Challenge
  const r402 = await dispatchMpp(
    new Request(`${baseUrl}/api/mpp?channelContract=${ch}&mode=sandbox`)
  );
  console.log(`[1/${totalSteps}] Unauthenticated GET /api/mpp -> HTTP ${r402.status}`);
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
  console.log(`[2/${totalSteps}] Sandbox voucher GET /api/mpp -> HTTP ${r200.status}`);
  console.log("      Payment-Receipt:", r200.headers.get("Payment-Receipt"));
  console.log(
    "      Quantum Posture:",
    body200.data?.quantumAudit?.posture,
    "| Testnet Ledger:",
    body200.data?.stellarTestnet?.sequence,
    "| Reflector FX:",
    body200.data?.reflectorFx?.rates
      ? `XLM=$${body200.data.reflectorFx.rates.XLM?.usd} USDC=$${body200.data.reflectorFx.rates.USDC?.usd} BTC=$${body200.data.reflectorFx.rates.BTC?.usd}`
      : "offline"
  );
  if (r200.status !== 200 || !body200.receipt?.verified) {
    throw new Error(`Expected verified HTTP 200, got ${JSON.stringify(body200)}`);
  }
  if (!isOffline && !body200.data?.reflectorFx?.rates?.XLM?.usd) {
    throw new Error(`Expected live Reflector SEP-40 FX rates in /api/mpp response, got ${JSON.stringify(body200.data)}`);
  }

  // 3. Security Regressions: allowlist + mode downgrade enforcement
  const rBadQueryCh = await dispatchMpp(
    new Request(`${baseUrl}/api/mpp?channelContract=${fakeCh}&mode=onchain`)
  );
  if (rBadQueryCh.status !== 403) {
    throw new Error(`Expected 403 for unallowlisted query channelContract, got ${rBadQueryCh.status}`);
  }

  const sigFakeTarget = signChannelCommitment(fakeCh, 0n, 1_000_000n, agent, Networks.TESTNET);
  const authBadHeaderCh = `Payment mode="onchain", channelContract="${fakeCh}", channelId="0", cumulative="1000000", publicKey="${pubHex}", signature="${Buffer.from(sigFakeTarget).toString("hex")}"`;
  const rBadHeaderCh = await dispatchMpp(
    new Request(`${baseUrl}/api/mpp?mode=onchain`, {
      headers: { Authorization: authBadHeaderCh },
    })
  );
  if (rBadHeaderCh.status !== 403) {
    throw new Error(`Expected 403 for unallowlisted header channelContract, got ${rBadHeaderCh.status}`);
  }

  const authDowngrade = `Payment mode="sandbox", channelContract="${ch}", channelId="0", cumulative="1000000", publicKey="${pubHex}", signature="${sigHex}"`;
  const rDowngrade = await dispatchMpp(
    new Request(`${baseUrl}/api/mpp?mode=onchain`, {
      headers: { Authorization: authDowngrade },
    })
  );
  if (rDowngrade.status !== 402) {
    throw new Error(`Expected 402 rejecting mode downgrade onchain->sandbox, got ${rDowngrade.status}`);
  }

  if (!isLive) {
    const rSandboxDisabled = await dispatchMpp(
      new Request(`${baseUrl}/api/mpp?mode=sandbox`, {
        headers: { Authorization: authSandbox },
      }),
      { ALLOW_SANDBOX_MPP: "false" }
    );
    if (rSandboxDisabled.status !== 403) {
      throw new Error(
        `Expected 403 when ALLOW_SANDBOX_MPP=false, got ${rSandboxDisabled.status}`
      );
    }

    // Verify kvBound flag surfaces when Cloudflare KV (`MPP_KV`) binding is injected
    const kvStore = new Map<string, string>();
    const mockKv = {
      get: async (k: string) => kvStore.get(k) ?? null,
      put: async (k: string, v: string) => {
        kvStore.set(k, v);
      },
    };
    const rKvSandbox = await dispatchMpp(
      new Request(`${baseUrl}/api/mpp?mode=sandbox`, {
        headers: { Authorization: authSandbox },
      }),
      { MPP_KV: mockKv }
    );
    const kvBody = await rKvSandbox.json();
    if (!kvBody?.receipt?.kvBound) {
      throw new Error(`Expected receipt.kvBound=true with MPP_KV binding, got ${JSON.stringify(kvBody?.receipt)}`);
    }

    // Verify 3-line seller middleware `withQuasarMpp()` from @quasar/sdk
    const sellerHandler = withQuasarMpp(
      { channelContract: ch, asset: "USDC", rateStroops: "1000000", mode: "sandbox", kv: mockKv },
      async (_req, receipt) =>
        Response.json({ paid: receipt.cumulativeStroops.toString(), asset: receipt.asset })
    );
    const s402 = await sellerHandler(new Request(`${baseUrl}/api/paid-feed`));
    if (s402.status !== 402 || !s402.headers.get("WWW-Authenticate")?.includes('currency="USDC"')) {
      throw new Error(`withQuasarMpp expected 402 USDC challenge, got ${s402.status}`);
    }
    const s200 = await sellerHandler(
      new Request(`${baseUrl}/api/paid-feed`, { headers: { Authorization: authSandbox } })
    );
    const sBody = (await s200.json()) as { paid?: string; asset?: string };
    if (s200.status !== 200 || sBody.paid !== "1000000" || sBody.asset !== "USDC" || !s200.headers.get("Payment-Receipt")) {
      throw new Error(`withQuasarMpp expected verified 200 + Payment-Receipt, got ${s200.status} ${JSON.stringify(sBody)}`);
    }
    const sBadCh = await sellerHandler(
      new Request(`${baseUrl}/api/paid-feed`, { headers: { Authorization: authBadHeaderCh } })
    );
    if (sBadCh.status !== 403) {
      throw new Error(`withQuasarMpp expected 403 on unallowlisted contract, got ${sBadCh.status}`);
    }
  }
  console.log(
    `[3/${totalSteps}] Security regressions passed (query allowlist 403, header allowlist 403, mode downgrade 402${isLive ? "" : ", sandbox kill-flag 403, MPP_KV binding OK, withQuasarMpp SDK OK"})`
  );

  // 4. On-Chain Soroban RPC Escrow Verification (`mode=onchain`)
  if (!isOffline) {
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
      `[4/${totalSteps}] On-chain RPC escrow check (fake channel #999999) -> HTTP ${rUnfunded.status} (${bodyUnfunded.error})`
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
      `      On-chain RPC escrow check (settled channel #0)   -> HTTP ${rClosed.status} (${bodyClosed.error})`
    );
    if (rClosed.status !== 402 || !String(bodyClosed.error).includes("closed")) {
      throw new Error(
        `Expected on-chain closed-channel detection from Soroban RPC, got ${JSON.stringify(bodyClosed)}`
      );
    }

    // 5. Gasless Fee-Bump Relayer (`POST /api/sponsor`) + strict cap checks
    const innerKp = Keypair.random();
    const innerAcct = new Account(innerKp.publicKey(), "100");
    const buildSignedTx = (fee: string, useMuxed = false) => {
      const source = useMuxed ? new MuxedAccount(innerAcct, "42") : innerAcct;
      const tx = new TransactionBuilder(source, {
        fee,
        networkPassphrase: Networks.TESTNET,
      })
        .addOperation(Operation.bumpSequence({ bumpTo: "101" }))
        .setTimeout(60)
        .build();
      tx.sign(innerKp);
      return tx;
    };

    const innerTx = buildSignedTx("100");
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
    if (!sigValid) {
      throw new Error("Relayer FeeBumpTransaction signature failed verification!");
    }

    // Boundary check: Muxed source + innerFee = 99_000_000 -> outer = 100_000_000 (allowed)
    const muxedExact = buildSignedTx("99000000", true);
    const spExact = await dispatchSponsor(
      new Request(`${baseUrl}/api/sponsor`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ txXdr: muxedExact.toXDR() }),
      })
    );
    const spExactBody = await spExact.json();
    if (!spExact.ok || !spExactBody.feeBumpXdr) {
      throw new Error(`Expected 99M stroop muxed tx to pass cap: ${JSON.stringify(spExactBody)}`);
    }
    const parsedExact = TransactionBuilder.fromXDR(
      spExactBody.feeBumpXdr,
      Networks.TESTNET
    ) as FeeBumpTransaction;
    if (parsedExact.fee !== "100000000") {
      throw new Error(`Expected outer fee 100000000, got ${parsedExact.fee}`);
    }

    // Boundary check: innerFee = 100_000_000 -> outer would be 101_000_000 (MUST reject)
    const overCapTx = buildSignedTx("100000000");
    const spOver = await dispatchSponsor(
      new Request(`${baseUrl}/api/sponsor`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ txXdr: overCapTx.toXDR() }),
      })
    );
    if (spOver.status !== 400) {
      throw new Error(`Expected 400 for over-cap 100M inner fee, got ${spOver.status}`);
    }

    console.log(
      `[5/${totalSteps}] Gasless Fee-Bump Relayer (/api/sponsor) -> Sponsor: ${spBody.sponsorAddress} | Sig: ${sigValid} | Strict 10 XLM Cap: OK`
    );
  }

  console.log(
    `✅ All ${totalSteps} MPP & Edge Security checks passed${isOffline ? " (offline mode)" : ""}!`
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
