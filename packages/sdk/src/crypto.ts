import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import {
  Address,
  Keypair,
  Networks,
  StrKey,
  encodeMuxedContractAddress,
  hash,
  xdr,
} from "@stellar/stellar-sdk";

/** FIPS 204 domain-separation context matching `contracts/quasar-account/src/types.rs`. */
export const GUARDIAN_CONTEXT = new TextEncoder().encode("quasar:guardian:v1");
export const COMMITMENT_DOMAIN = new TextEncoder().encode("quasar-channel-v2");

export interface GuardianKeypair {
  publicKey: Uint8Array; // 1952 bytes (ML-DSA-65)
  secretKey: Uint8Array; // 4032 bytes
}

export function generateGuardianKeypair(seed?: Uint8Array): GuardianKeypair {
  const kp = ml_dsa65.keygen(seed);
  return { publicKey: kp.publicKey, secretKey: kp.secretKey };
}

export function signGuardianPayload(
  payload32: Uint8Array,
  secretKey: Uint8Array
): Uint8Array {
  if (payload32.length !== 32) {
    throw new Error(`Expected 32-byte payload, got ${payload32.length}`);
  }
  return ml_dsa65.sign(payload32, secretKey, { context: GUARDIAN_CONTEXT });
}

export function verifyGuardianPayload(
  signature: Uint8Array,
  payload32: Uint8Array,
  publicKey: Uint8Array
): boolean {
  return ml_dsa65.verify(signature, payload32, publicKey, {
    context: GUARDIAN_CONTEXT,
  });
}

/**
 * Encodes a CAP-0084 muxed contract address (`W...`) from a `C...` contract ID
 * and a 64-bit virtual sub-account / invoice ID.
 */
export function encodeMuxedContract(contractId: string, virtualId: bigint): string {
  return encodeMuxedContractAddress(contractId, virtualId.toString());
}

/**
 * Decodes a CAP-0084 `W...` muxed contract address back into its base `C...`
 * contract ID and 64-bit virtual ID.
 */
export function decodeMuxedContract(wAddress: string): {
  contractId: string;
  virtualId: bigint;
} {
  if (!StrKey.isValidMuxedContract(wAddress)) {
    throw new Error(`Invalid W... muxed contract address: ${wAddress}`);
  }
  const raw = StrKey.decodeMuxedContract(wAddress);
  // 32-byte contract ID + 8-byte big-endian u64 virtual ID
  const contractId = StrKey.encodeContract(raw.subarray(0, 32));
  const view = new DataView(raw.buffer, raw.byteOffset + 32, 8);
  const virtualId = view.getBigUint64(0, false);
  return { contractId, virtualId };
}

/**
 * Builds the exact network-bound byte string signed by a channel's `commitment_key`,
 * matching `quasar-channel::commitment_message`:
 * `"quasar-channel-v2" || SHA256(networkPassphrase) || XDR(ScVal::Address(channel)) || id:u64 || amount:i128`
 */
export function buildCommitmentMessage(
  channelContractId: string,
  channelId: bigint,
  cumulativeAmount: bigint,
  networkPassphrase: string = Networks.TESTNET
): Uint8Array {
  const networkId = new Uint8Array(
    hash(Buffer.from(networkPassphrase, "utf8"))
  );
  const addrXdr = new Uint8Array(new Address(channelContractId).toScVal().toXDR());
  const idBytes = new Uint8Array(8);
  new DataView(idBytes.buffer).setBigUint64(0, channelId, false);

  const amtBytes = new Uint8Array(16);
  const amtView = new DataView(amtBytes.buffer);
  amtView.setBigInt64(0, cumulativeAmount >> 64n, false);
  amtView.setBigUint64(8, BigInt.asUintN(64, cumulativeAmount), false);

  const out = new Uint8Array(
    COMMITMENT_DOMAIN.length + 32 + addrXdr.length + 8 + 16
  );
  let off = 0;
  out.set(COMMITMENT_DOMAIN, off);
  off += COMMITMENT_DOMAIN.length;
  out.set(networkId, off);
  off += 32;
  out.set(addrXdr, off);
  off += addrXdr.length;
  out.set(idBytes, off);
  off += 8;
  out.set(amtBytes, off);
  return out;
}

export function signChannelCommitment(
  channelContractId: string,
  channelId: bigint,
  cumulativeAmount: bigint,
  agentKeypair: Keypair,
  networkPassphrase: string = Networks.TESTNET
): Uint8Array {
  const msg = buildCommitmentMessage(
    channelContractId,
    channelId,
    cumulativeAmount,
    networkPassphrase
  );
  return new Uint8Array(agentKeypair.sign(Buffer.from(msg)));
}

/** Converts a `W...`, `M...`, `C...`, or `G...` address into an `xdr.ScVal`. */
export function muxedAddressToScVal(addr: string): xdr.ScVal {
  if (StrKey.isValidMuxedContract(addr)) {
    const raw = StrKey.decodeMuxedContract(addr);
    const contractId = xdr.ContractId.fromXDR(Buffer.from(raw.subarray(0, 32)));
    const id = xdr.Uint64.fromString(
      new DataView(raw.buffer, raw.byteOffset + 32, 8)
        .getBigUint64(0, false)
        .toString()
    );
    return xdr.ScVal.scvAddress(
      xdr.ScAddress.scAddressTypeMuxedContract(
        new xdr.MuxedContract({ contractId, id })
      )
    );
  }
  return new Address(addr).toScVal();
}
