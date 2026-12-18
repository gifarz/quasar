import {
  Keypair,
  authorizeEntry,
  buildWithDelegatesEntry,
  nativeToScVal,
  xdr,
} from "@stellar/stellar-sdk";
import { signGuardianPayload } from "./crypto.js";

export type QuasarSignerInput =
  | { kind: "guardian"; secretKey: Uint8Array }
  | { kind: "operator"; keypair: Keypair }
  | { kind: "agent"; keypair: Keypair }
  | {
      kind: "delegated";
      address: string;
      keypair?: Keypair;
      signCallback?: (
        preimage: xdr.HashIdPreimage,
        payload32: Uint8Array
      ) => Promise<Uint8Array>;
    }
  | {
      kind: "passkey";
      keyId: Uint8Array;
      sign: (payload32: Uint8Array) => Promise<{
        authenticatorData: Uint8Array;
        clientDataJSON: Uint8Array;
        signature64: Uint8Array;
      }>;
    };

function ed25519StructScVal(publicKey: Uint8Array, signature: Uint8Array): xdr.ScVal {
  return xdr.ScVal.scvMap([
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("public_key"),
      val: xdr.ScVal.scvBytes(Buffer.from(publicKey)),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("signature"),
      val: xdr.ScVal.scvBytes(Buffer.from(signature)),
    }),
  ]);
}

function webauthnStructScVal(
  keyId: Uint8Array,
  authenticatorData: Uint8Array,
  clientDataJSON: Uint8Array,
  signature64: Uint8Array
): xdr.ScVal {
  // Keys MUST be sorted alphabetically for Soroban ScMap!
  return xdr.ScVal.scvMap([
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("authenticator_data"),
      val: xdr.ScVal.scvBytes(Buffer.from(authenticatorData)),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("client_data_json"),
      val: xdr.ScVal.scvBytes(Buffer.from(clientDataJSON)),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("key_id"),
      val: xdr.ScVal.scvBytes(Buffer.from(keyId)),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("signature"),
      val: xdr.ScVal.scvBytes(Buffer.from(signature64)),
    }),
  ]);
}

/**
 * Computes the exact 32-byte `signature_payload` passed by the Soroban host
 * to `CustomAccountInterface::__check_auth`, then signs it with one or more
 * Quasar signers and returns the updated `SorobanAuthorizationEntry`.
 */
export async function signQuasarAuthEntry(
  entry: xdr.SorobanAuthorizationEntry,
  validUntilLedgerSeq: number,
  networkPassphrase: string,
  signers: QuasarSignerInput[]
): Promise<xdr.SorobanAuthorizationEntry> {
  if (entry.credentials.type === "sorobanCredentialsSourceAccount") {
    return entry;
  }

  // Protocol 27 native delegated auth (`SOROBAN_CREDENTIALS_ADDRESS_WITH_DELEGATES`)
  const delegatedSigners = signers.filter(
    (s): s is Extract<QuasarSignerInput, { kind: "delegated" }> =>
      s.kind === "delegated"
  );
  if (delegatedSigners.length > 0) {
    const sorted = [...delegatedSigners].sort((a, b) =>
      a.address.localeCompare(b.address)
    );
    let wrapped = buildWithDelegatesEntry({
      entry,
      validUntilLedgerSeq,
      delegates: sorted.map((d) => ({ address: d.address })),
      signature: xdr.ScVal.scvVec([]),
    });
    for (const d of sorted) {
      const signer = d.keypair
        ? d.keypair
        : d.signCallback
        ? async (preimage: xdr.HashIdPreimage, payload: Uint8Array) =>
            d.signCallback!(preimage, new Uint8Array(payload))
        : null;
      if (!signer) {
        throw new Error(
          `Delegated signer ${d.address} requires either keypair or signCallback`
        );
      }
      wrapped = await authorizeEntry(
        wrapped,
        signer,
        validUntilLedgerSeq,
        networkPassphrase,
        d.address
      );
    }
    return wrapped;
  }

  return authorizeEntry(
    entry,
    async (_preimage, payload) => {
      const payload32 = new Uint8Array(payload);
      const signerScVals: xdr.ScVal[] = [];
      for (const s of signers) {
        if (s.kind === "guardian") {
          const sig = signGuardianPayload(payload32, s.secretKey);
          signerScVals.push(
            xdr.ScVal.scvVec([
              xdr.ScVal.scvSymbol("Guardian"),
              xdr.ScVal.scvBytes(Buffer.from(sig)),
            ])
          );
        } else if (s.kind === "operator") {
          const sig = new Uint8Array(s.keypair.sign(Buffer.from(payload32)));
          signerScVals.push(
            xdr.ScVal.scvVec([
              xdr.ScVal.scvSymbol("Operator"),
              ed25519StructScVal(s.keypair.rawPublicKey(), sig),
            ])
          );
        } else if (s.kind === "agent") {
          const sig = new Uint8Array(s.keypair.sign(Buffer.from(payload32)));
          signerScVals.push(
            xdr.ScVal.scvVec([
              xdr.ScVal.scvSymbol("Agent"),
              ed25519StructScVal(s.keypair.rawPublicKey(), sig),
            ])
          );
        } else if (s.kind === "passkey") {
          const res = await s.sign(payload32);
          signerScVals.push(
            xdr.ScVal.scvVec([
              xdr.ScVal.scvSymbol("Passkey"),
              webauthnStructScVal(
                s.keyId,
                res.authenticatorData,
                res.clientDataJSON,
                res.signature64
              ),
            ])
          );
        }
      }
      return { signatureScVal: xdr.ScVal.scvVec(signerScVals) };
    },
    validUntilLedgerSeq,
    networkPassphrase
  );
}

export interface SpendLimitInput {
  maxPerTx: bigint;
  maxPerWindow: bigint;
  windowSecs: bigint;
}

export function spendLimitToScVal(l: SpendLimitInput): xdr.ScVal {
  return xdr.ScVal.scvMap([
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("max_per_tx"),
      val: nativeToScVal(l.maxPerTx, { type: "i128" }),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("max_per_window"),
      val: nativeToScVal(l.maxPerWindow, { type: "i128" }),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("window_secs"),
      val: nativeToScVal(l.windowSecs, { type: "u64" }),
    }),
  ]);
}

export interface AgentGrantInput {
  token: string;
  limit: SpendLimitInput;
  expiresAt: bigint;
  recipients: string[];
}

export function agentGrantToScVal(g: AgentGrantInput): xdr.ScVal {
  return xdr.ScVal.scvMap([
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("expires_at"),
      val: nativeToScVal(g.expiresAt, { type: "u64" }),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("limit"),
      val: spendLimitToScVal(g.limit),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("recipients"),
      val: xdr.ScVal.scvVec(
        g.recipients.map((r) => nativeToScVal(r, { type: "address" }))
      ),
    }),
    new xdr.ScMapEntry({
      key: xdr.ScVal.scvSymbol("token"),
      val: nativeToScVal(g.token, { type: "address" }),
    }),
  ]);
}
