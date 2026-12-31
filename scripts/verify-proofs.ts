/**
 * Read-only proof verifier for Quasar's submitted Stellar Testnet deployment.
 * Zero secrets, zero new transactions, never modifies `deployments/testnet.json`.
 *
 *   npm run verify:proofs
 */
import fs from "node:fs";
import path from "node:path";
import { Contract, StrKey, rpc } from "@stellar/stellar-sdk";
import { QuasarClient } from "../packages/sdk/src/index.js";

const HORIZON = "https://horizon-testnet.stellar.org";
const RPC_URL = "https://soroban-testnet.stellar.org";

interface Manifest {
  network: string;
  rpcUrl?: string;
  wasmHashes: { quasarAccount: string; quasarChannel: string };
  contracts: {
    quasarAccount: string;
    quasarChannel: string;
    vendorContract: string;
    xlmSac: string;
    reflectorOracle?: string;
  };
  muxedExample: {
    invoice42: string;
    baseContract: string;
    virtualId: string;
    reconciledLedger: number;
    reconciledAmountStroops: string;
  };
  transactions: Record<string, string>;
}

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`);
  process.exit(1);
}

async function fetchContractWasmHash(server: rpc.Server, contractId: string): Promise<string> {
  const res = await server.getLedgerEntries(new Contract(contractId).getFootprint());
  const entry = res.entries?.[0];
  if (!entry) {
    throw new Error(`Contract instance not found on-chain: ${contractId}`);
  }
  // Parse LedgerEntryData(contractData).val.instance.executable.wasmHash from raw XDR
  const val = entry.val as unknown as {
    toXDR: (fmt: "raw") => Buffer;
    contractData?: () => { val: () => { instance: () => { executable: () => { wasmHash?: () => Uint8Array } } } };
  };
  if (typeof val.contractData === "function") {
    const exe = val.contractData().val().instance().executable();
    if (typeof exe.wasmHash === "function") {
      return Buffer.from(exe.wasmHash()).toString("hex");
    }
  }
  // @stellar/stellar-sdk v17 struct shape
  const raw = val as unknown as {
    value?: {
      val?: {
        value?: {
          executable?: {
            type?: string;
            value?: Uint8Array;
          };
        };
      };
    };
  };
  const exe = raw.value?.val?.value?.executable;
  if (exe?.type === "contractExecutableWasm" && exe.value) {
    const v = exe.value as unknown as Uint8Array | { bytes?: Uint8Array; toHex?: () => string; toString?: () => string };
    if (v instanceof Uint8Array) return Buffer.from(v).toString("hex");
    if (typeof v.toHex === "function") return v.toHex();
    if (v.bytes instanceof Uint8Array) return Buffer.from(v.bytes).toString("hex");
    if (typeof v.toString === "function") {
      const s = v.toString();
      if (/^[0-9a-f]{64}$/i.test(s)) return s.toLowerCase();
    }
    return Buffer.from(Object.values(v as Record<string, number>)).toString("hex");
  }
  throw new Error(`Unable to read WASM hash for ${contractId}`);
}

async function main() {
  const writeProof = process.argv.includes("--write-proof");
  const manifestPath = path.resolve("deployments/testnet.json");
  const m: Manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const server = new rpc.Server(m.rpcUrl || RPC_URL);

  console.log("=== Quasar Read-Only Stellar Testnet Proof Verifier ===");
  let passed = 0;
  let failed = 0;
  const checks: { id: string; ok: boolean; detail?: string }[] = [];

  // 1. Verify contract instances & exact WASM hashes
  const contractChecks: [string, string, string | null][] = [
    ["quasarAccount", m.contracts.quasarAccount, m.wasmHashes.quasarAccount],
    ["quasarChannel", m.contracts.quasarChannel, m.wasmHashes.quasarChannel],
    ["vendorContract", m.contracts.vendorContract, null],
  ];
  console.log("\n[1/4] Deployed Contracts & WASM Hashes");
  for (const [label, id, expectedHash] of contractChecks) {
    try {
      const actualHash = await fetchContractWasmHash(server, id);
      if (expectedHash && actualHash !== expectedHash) {
        console.log(`  FAIL  ${label} (${id}) wasm mismatch: got ${actualHash}, expected ${expectedHash}`);
        failed++;
        checks.push({ id: `contract.${label}`, ok: false, detail: `wasm mismatch: got ${actualHash}, expected ${expectedHash}` });
      } else {
        console.log(`  PASS  ${label} (${id}) wasm=${actualHash.slice(0, 12)}...${actualHash.slice(-6)}`);
        passed++;
        checks.push({ id: `contract.${label}`, ok: true, detail: `on-chain wasm hash ${actualHash}` });
      }
    } catch (e) {
      console.log(`  FAIL  ${label} (${id}): ${e instanceof Error ? e.message : String(e)}`);
      failed++;
      checks.push({ id: `contract.${label}`, ok: false, detail: e instanceof Error ? e.message : String(e) });
    }
  }

  // 2. Verify live v3 on-chain vault state (ML-DSA-65 guardian, SEP-40 Reflector oracle, unfrozen)
  console.log("\n[2/4] Live On-Chain Vault State (v3)");
  try {
    const client = new QuasarClient({
      rpcUrl: m.rpcUrl || RPC_URL,
      accountContractId: m.contracts.quasarAccount,
      channelContractId: m.contracts.quasarChannel,
    });
    const state = await client.inspectVaultState(m.contracts.xlmSac);
    if (state.guardianBytes !== 1952) {
      throw new Error(`Expected 1952-byte ML-DSA-65 guardian, got ${state.guardianBytes}`);
    }
    if (state.isFrozen) {
      throw new Error("Vault is unexpectedly frozen");
    }
    if (m.contracts.reflectorOracle && state.oracle?.oracle !== m.contracts.reflectorOracle) {
      throw new Error(`Expected SEP-40 oracle ${m.contracts.reflectorOracle}, got ${state.oracle?.oracle ?? "null"}`);
    }
    console.log(
      `  PASS  ML-DSA-65 guardian=${state.guardianBytes}B, frozen=${state.isFrozen}, oracle=${state.oracle ? state.oracle.oracle.slice(0, 12) + "..." : "none"}, opUsdSpent=$${(Number(state.operatorUsdWindow.spent) / 1e7).toFixed(4)}`
    );
    passed++;
    checks.push({
      id: "vault.liveState",
      ok: true,
      detail: `guardian=${state.guardianBytes}B frozen=${state.isFrozen} oracle=${state.oracle ? state.oracle.oracle : "none"}`,
    });
  } catch (e) {
    console.log(`  FAIL  vaultState: ${e instanceof Error ? e.message : String(e)}`);
    failed++;
    checks.push({ id: "vault.liveState", ok: false, detail: e instanceof Error ? e.message : String(e) });
  }

  // 3. Verify CAP-0084 W... invoice StrKey round-trip
  console.log("\n[3/4] CAP-0084 Muxed Invoice Example");
  try {
    const raw = StrKey.decodeMuxedContract(m.muxedExample.invoice42);
    const decodedBase = StrKey.encodeContract(raw.subarray(0, 32));
    const decodedId = new DataView(raw.buffer, raw.byteOffset + 32, 8)
      .getBigUint64(0, false)
      .toString();
    if (decodedBase !== m.muxedExample.baseContract || decodedId !== m.muxedExample.virtualId) {
      throw new Error(`Decoded ${decodedBase} / #${decodedId}, expected ${m.muxedExample.baseContract} / #${m.muxedExample.virtualId}`);
    }
    console.log(
      `  PASS  ${m.muxedExample.invoice42.slice(0, 16)}... -> ${decodedBase.slice(0, 12)}... (virtualId=#${decodedId}, ledger=${m.muxedExample.reconciledLedger})`
    );
    passed++;
    checks.push({
      id: "invoice.cap0084",
      ok: true,
      detail: `${m.muxedExample.invoice42} -> ${decodedBase} #${decodedId} (reconciled ledger ${m.muxedExample.reconciledLedger})`,
    });
  } catch (e) {
    console.log(`  FAIL  muxedExample: ${e instanceof Error ? e.message : String(e)}`);
    failed++;
    checks.push({ id: "invoice.cap0084", ok: false, detail: e instanceof Error ? e.message : String(e) });
  }

  // 4. Verify all transaction hashes on Horizon Testnet
  const txEntries = Object.entries(m.transactions);
  console.log(`\n[4/4] Submitted Transactions (${txEntries.length} total)`);
  for (const [name, hash] of txEntries) {
    try {
      const res = await fetch(`${HORIZON}/transactions/${hash}`);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const tx = (await res.json()) as { successful?: boolean; ledger?: number };
      if (!tx.successful) {
        throw new Error(`Transaction exists but successful=${tx.successful}`);
      }
      console.log(`  PASS  ${name.padEnd(28)} ${hash.slice(0, 10)}...${hash.slice(-6)}  (ledger #${tx.ledger})`);
      passed++;
      checks.push({ id: `tx.${name}`, ok: true, detail: `hash=${hash} ledger=${tx.ledger} successful=true` });
    } catch (e) {
      console.log(`  FAIL  ${name.padEnd(28)} ${hash.slice(0, 10)}...  (${e instanceof Error ? e.message : String(e)})`);
      failed++;
      checks.push({ id: `tx.${name}`, ok: false, detail: `${hash} ${e instanceof Error ? e.message : String(e)}` });
    }
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed (read-only, 0 txs sent).`);
  if (failed > 0) {
    fail(`${failed} proof check(s) failed`);
  }
  console.log("PASS: All submitted Quasar Testnet proofs verified on-chain.");

  if (writeProof) {
    const proofPath = path.resolve("docs/PROOF.json");
    const proof = {
      schema: "quasar-proof-v1",
      generatedAt: new Date().toISOString(),
      command: "npm run verify:proofs:export",
      network: m.network,
      manifest: "deployments/testnet.json",
      summary: { passed, failed, readOnly: true, transactionsSent: 0 },
      contracts: {
        quasarAccount: { id: m.contracts.quasarAccount, wasmHash: m.wasmHashes.quasarAccount },
        quasarChannel: { id: m.contracts.quasarChannel, wasmHash: m.wasmHashes.quasarChannel },
        vendorContract: { id: m.contracts.vendorContract },
        reflectorOracle: m.contracts.reflectorOracle ?? null,
        xlmSac: m.contracts.xlmSac,
      },
      muxedExample: m.muxedExample,
      transactions: m.transactions,
      checks,
    };
    fs.writeFileSync(proofPath, JSON.stringify(proof, null, 2) + "\n");
    console.log(`Wrote ${proofPath} (${passed} passing checks).`);
  }
}

main().catch((e) => fail(String(e)));
