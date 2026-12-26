import {
  Account,
  Asset,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk";

export type QuasarAssetCode = "XLM" | "USDC";

export const HORIZON_TESTNET_URL = "https://horizon-testnet.stellar.org";

/** Official Circle Testnet USDC issuer on Stellar Testnet. */
export const USDC_TESTNET_ISSUER =
  "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";

export const XLM_TESTNET_ASSET = Asset.native();
export const USDC_TESTNET_ASSET = new Asset("USDC", USDC_TESTNET_ISSUER);

export const XLM_TESTNET_SAC = XLM_TESTNET_ASSET.contractId(Networks.TESTNET);
export const USDC_TESTNET_SAC = USDC_TESTNET_ASSET.contractId(Networks.TESTNET);

export interface TreasuryAssetInfo {
  code: QuasarAssetCode;
  name: string;
  contractId: string;
  decimals: number;
  oracleSymbol: string;
  issuer?: string;
}

export const TREASURY_ASSETS: Record<QuasarAssetCode, TreasuryAssetInfo> = {
  XLM: {
    code: "XLM",
    name: "Stellar Lumens (XLM)",
    contractId: XLM_TESTNET_SAC,
    decimals: 7,
    oracleSymbol: "XLM",
  },
  USDC: {
    code: "USDC",
    name: "Circle Testnet USDC",
    contractId: USDC_TESTNET_SAC,
    decimals: 7,
    oracleSymbol: "USDC",
    issuer: USDC_TESTNET_ISSUER,
  },
};

export function getAssetSac(code: QuasarAssetCode): string {
  return TREASURY_ASSETS[code].contractId;
}

interface HorizonAccountResponse {
  sequence: string;
  balances?: Array<{
    asset_type: string;
    asset_code?: string;
    asset_issuer?: string;
    balance: string;
  }>;
}

async function fetchHorizonAccount(
  publicKey: string,
  horizonUrl = HORIZON_TESTNET_URL
): Promise<HorizonAccountResponse> {
  const res = await fetch(`${horizonUrl}/accounts/${encodeURIComponent(publicKey)}`);
  if (!res.ok) {
    throw new Error(`Horizon account lookup failed (${res.status}) for ${publicKey}`);
  }
  return (await res.json()) as HorizonAccountResponse;
}

async function submitHorizonTx(
  txXdr: string,
  horizonUrl = HORIZON_TESTNET_URL
): Promise<{ hash: string; ledger: number }> {
  const res = await fetch(`${horizonUrl}/transactions`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ tx: txXdr }),
  });
  const body = (await res.json()) as {
    hash?: string;
    ledger?: number;
    title?: string;
    extras?: { result_codes?: unknown };
  };
  if (!res.ok || !body.hash) {
    throw new Error(
      `Horizon transaction failed (${res.status}): ${body.title ?? ""} ${JSON.stringify(body.extras?.result_codes ?? body)}`
    );
  }
  return { hash: body.hash, ledger: Number(body.ledger ?? 0) };
}

/**
 * Ensures a classic `G...` Stellar Testnet account has a trustline to official
 * Circle Testnet USDC (`USDC:GBBD47IF...ZLLFLA5`). Note: Soroban `C...` / `W...`
 * contracts hold SAC USDC natively without classic trustlines.
 */
export async function ensureUsdcTrustline(
  account: Keypair,
  horizonUrl = HORIZON_TESTNET_URL,
  networkPassphrase = Networks.TESTNET
): Promise<{ hash: string; ledger: number } | null> {
  const acctInfo = await fetchHorizonAccount(account.publicKey(), horizonUrl);
  const alreadyTrusted = (acctInfo.balances ?? []).some(
    (b) =>
      b.asset_code === "USDC" && b.asset_issuer === USDC_TESTNET_ISSUER
  );
  if (alreadyTrusted) return null;

  const source = new Account(account.publicKey(), acctInfo.sequence);
  const tx = new TransactionBuilder(source, {
    fee: "100000",
    networkPassphrase,
  })
    .addOperation(Operation.changeTrust({ asset: USDC_TESTNET_ASSET }))
    .setTimeout(60)
    .build();
  tx.sign(account);
  return submitHorizonTx(tx.toXDR(), horizonUrl);
}

/**
 * Acquires real Circle Testnet USDC (`CBIELTK6...DAMA`) directly from Stellar
 * Testnet's native SDEX / AMM liquidity pools in one atomic transaction
 * (`changeTrust` + `pathPaymentStrictReceive`), requiring zero external faucet.
 */
export async function acquireTestnetUsdcViaDex(
  account: Keypair,
  usdcAmount = "25",
  maxXlmIn = "150",
  horizonUrl = HORIZON_TESTNET_URL,
  networkPassphrase = Networks.TESTNET
): Promise<{ hash: string; ledger: number }> {
  const acctInfo = await fetchHorizonAccount(account.publicKey(), horizonUrl);
  const hasTrust = (acctInfo.balances ?? []).some(
    (b) =>
      b.asset_code === "USDC" && b.asset_issuer === USDC_TESTNET_ISSUER
  );

  const source = new Account(account.publicKey(), acctInfo.sequence);
  const builder = new TransactionBuilder(source, {
    fee: "200000",
    networkPassphrase,
  });
  if (!hasTrust) {
    builder.addOperation(Operation.changeTrust({ asset: USDC_TESTNET_ASSET }));
  }
  builder.addOperation(
    Operation.pathPaymentStrictReceive({
      sendAsset: XLM_TESTNET_ASSET,
      sendMax: maxXlmIn,
      destination: account.publicKey(),
      destAsset: USDC_TESTNET_ASSET,
      destAmount: usdcAmount,
      path: [],
    })
  );
  const tx = builder.setTimeout(60).build();
  tx.sign(account);
  return submitHorizonTx(tx.toXDR(), horizonUrl);
}
