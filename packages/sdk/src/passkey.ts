/**
 * WebAuthn (Passkey, secp256r1 / ES256) utilities for both real browser
 * hardware/platform authenticators (TouchID, FaceID, Windows Hello, YubiKey)
 * and Web Crypto P-256 software passkeys (Node 22+ & headless environments).
 */

const P256_N =
  0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const P256_HALF_N = P256_N >> 1n;

export interface RegisteredPasskey {
  keyId: Uint8Array;
  publicKey65: Uint8Array; // 0x04 || X(32) || Y(32)
  rpId: string;
  rpIdHash: Uint8Array; // SHA-256(rpId), 32 bytes
  origin: string;
  requireUv: boolean;
  mode: "hardware" | "software";
  privateKey?: CryptoKey;
}

export async function computeRpIdHash(rpId: string): Promise<Uint8Array> {
  return new Uint8Array(
    await globalThis.crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(rpId)
    )
  );
}

export interface WebAuthnAssertionResult {
  authenticatorData: Uint8Array;
  clientDataJSON: Uint8Array;
  signature64: Uint8Array;
}

export function base64urlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function bytesToBigInt(bytes: Uint8Array): bigint {
  let res = 0n;
  for (let i = 0; i < bytes.length; i++) {
    res = (res << 8n) | BigInt(bytes[i]);
  }
  return res;
}

function bigIntTo32Bytes(n: bigint): Uint8Array {
  const out = new Uint8Array(32);
  let v = n;
  for (let i = 31; i >= 0; i--) {
    out[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  return out;
}

/**
 * Normalizes a 64-byte raw ECDSA signature `r(32) || s(32)` to low-S,
 * as required by Soroban's `env.crypto().secp256r1_verify`.
 */
export function normalizeP256LowS(raw64: Uint8Array): Uint8Array {
  if (raw64.length !== 64) {
    throw new Error(`Expected 64-byte raw P-256 signature, got ${raw64.length}`);
  }
  const r = raw64.subarray(0, 32);
  let s = bytesToBigInt(raw64.subarray(32, 64));
  if (s > P256_HALF_N) {
    s = P256_N - s;
  }
  const out = new Uint8Array(64);
  out.set(r, 0);
  out.set(bigIntTo32Bytes(s), 32);
  return out;
}

/**
 * Converts an ASN.1 DER-encoded ECDSA signature returned by browser WebAuthn
 * (`AuthenticatorAssertionResponse.signature`) into a low-S normalized 64-byte
 * `r || s` signature.
 */
export function derEcdsaToLowSRaw64(der: Uint8Array): Uint8Array {
  let pos = 0;
  if (der[pos++] !== 0x30) {
    throw new Error("Invalid DER ECDSA signature: expected SEQUENCE (0x30)");
  }
  const seqLen = der[pos++];
  if (seqLen & 0x80) {
    pos += seqLen & 0x7f;
  }

  const readInt32 = (): Uint8Array => {
    if (der[pos++] !== 0x02) {
      throw new Error("Invalid DER ECDSA signature: expected INTEGER (0x02)");
    }
    const len = der[pos++];
    let slice = der.subarray(pos, pos + len);
    pos += len;
    while (slice.length > 32 && slice[0] === 0x00) {
      slice = slice.subarray(1);
    }
    if (slice.length > 32) {
      throw new Error(`ECDSA integer too large: ${slice.length} bytes`);
    }
    const padded = new Uint8Array(32);
    padded.set(slice, 32 - slice.length);
    return padded;
  };

  const r = readInt32();
  const s = readInt32();
  const raw = new Uint8Array(64);
  raw.set(r, 0);
  raw.set(s, 32);
  return normalizeP256LowS(raw);
}

/**
 * Registers a real platform/hardware WebAuthn Passkey in the browser
 * (TouchID, FaceID, Windows Hello, or security key).
 */
export async function createBrowserPasskey(
  userName = "operator@quasar.treasury",
  requireUv = false
): Promise<RegisteredPasskey> {
  if (
    typeof window === "undefined" ||
    !window.PublicKeyCredential ||
    !navigator.credentials
  ) {
    throw new Error("WebAuthn is not available in this environment.");
  }

  const rpId = window.location.hostname;
  const origin = window.location.origin;
  const rpIdHash = await computeRpIdHash(rpId);
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const userId = crypto.getRandomValues(new Uint8Array(16));

  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { id: rpId, name: "Quasar Quantum Treasury" },
      user: {
        id: userId,
        name: userName,
        displayName: "Quasar Treasury Operator",
      },
      pubKeyCredParams: [{ alg: -7, type: "public-key" }], // ES256 (secp256r1)
      authenticatorSelection: {
        userVerification: requireUv ? "required" : "preferred",
        residentKey: "preferred",
      },
      timeout: 60_000,
      attestation: "none",
    },
  })) as PublicKeyCredential | null;

  if (!cred) {
    throw new Error("Passkey creation was cancelled.");
  }

  const resp = cred.response as AuthenticatorAttestationResponse;
  const spkiBuf = resp.getPublicKey?.();
  if (!spkiBuf) {
    throw new Error("Browser did not expose ES256 SPKI public key.");
  }
  const spki = new Uint8Array(spkiBuf);
  // ES256 SPKI ends with 0x04 || X(32) || Y(32) (65 bytes)
  const publicKey65 = spki.slice(spki.length - 65);
  if (publicKey65[0] !== 0x04 || publicKey65.length !== 65) {
    throw new Error("Unexpected SPKI format: expected uncompressed P-256 point.");
  }

  return {
    keyId: new Uint8Array(cred.rawId),
    publicKey65,
    rpId,
    rpIdHash,
    origin,
    requireUv,
    mode: "hardware",
  };
}

/**
 * Signs a 32-byte Soroban authorization payload using a registered browser
 * hardware/platform WebAuthn Passkey.
 */
export async function signWithBrowserPasskey(
  keyId: Uint8Array,
  payload32: Uint8Array
): Promise<WebAuthnAssertionResult> {
  if (payload32.length !== 32) {
    throw new Error(`Expected 32-byte payload, got ${payload32.length}`);
  }
  const cred = (await navigator.credentials.get({
    publicKey: {
      challenge: payload32.slice().buffer,
      allowCredentials: [{ id: keyId.slice().buffer, type: "public-key" }],
      userVerification: "preferred",
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;

  if (!cred) {
    throw new Error("Passkey assertion was cancelled.");
  }
  const resp = cred.response as AuthenticatorAssertionResponse;
  const signature64 = derEcdsaToLowSRaw64(new Uint8Array(resp.signature));

  return {
    authenticatorData: new Uint8Array(resp.authenticatorData),
    clientDataJSON: new Uint8Array(resp.clientDataJSON),
    signature64,
  };
}

/**
 * Generates a real Web Crypto P-256 (secp256r1) software passkey that produces
 * standard WebAuthn assertions verified identically by `QuasarAccount` on-chain.
 * Works in Node 22+ and all browsers.
 */
export async function createSoftwarePasskey(
  label = "quasar-passkey-v1",
  rpId = "usequasar.pages.dev",
  origin = "https://usequasar.pages.dev",
  requireUv = true
): Promise<RegisteredPasskey> {
  const kp = await globalThis.crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"]
  );
  const rawPub = new Uint8Array(
    await globalThis.crypto.subtle.exportKey("raw", kp.publicKey)
  );
  const suffix = globalThis.crypto.getRandomValues(new Uint8Array(4));
  const suffixHex = Array.from(suffix)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const keyId = new TextEncoder().encode(`${label}-${suffixHex}`);
  const rpIdHash = await computeRpIdHash(rpId);

  return {
    keyId,
    publicKey65: rawPub,
    rpId,
    rpIdHash,
    origin,
    requireUv,
    mode: "software",
    privateKey: kp.privateKey,
  };
}

/**
 * Produces a valid WebAuthn assertion over `payload32` using a Web Crypto P-256
 * software passkey (useful for CLI e2e tests and fallback environments without
 * platform biometrics).
 */
export async function signWithSoftwarePasskey(
  passkey: RegisteredPasskey,
  payload32: Uint8Array,
  originOverride?: string
): Promise<WebAuthnAssertionResult> {
  if (!passkey.privateKey) {
    throw new Error("Software passkey missing privateKey");
  }
  const effectiveOrigin =
    originOverride ?? passkey.origin ?? "https://usequasar.pages.dev";
  const challengeB64 = base64urlEncode(payload32);
  const clientDataStr = JSON.stringify({
    type: "webauthn.get",
    challenge: challengeB64,
    origin: effectiveOrigin,
    crossOrigin: false,
  });
  const clientDataJSON = new TextEncoder().encode(clientDataStr);

  // 37-byte authenticatorData: rpIdHash(32) || flags(1: UP|UV = 0x05) || signCount(4)
  const rpHash =
    passkey.rpIdHash && passkey.rpIdHash.length === 32
      ? passkey.rpIdHash
      : await computeRpIdHash(passkey.rpId ?? "usequasar.pages.dev");
  const authenticatorData = new Uint8Array(37);
  authenticatorData.set(rpHash, 0);
  authenticatorData[32] = 0x05; // UP (0x01) | UV (0x04)
  authenticatorData[36] = 0x01; // signCount = 1

  const clientDataHash = new Uint8Array(
    await globalThis.crypto.subtle.digest("SHA-256", clientDataJSON)
  );
  const signedMessage = new Uint8Array(37 + 32);
  signedMessage.set(authenticatorData, 0);
  signedMessage.set(clientDataHash, 37);

  // Web Crypto ECDSA signs `signedMessage` after hashing with SHA-256 and returns raw r(32)||s(32)
  const rawSig = new Uint8Array(
    await globalThis.crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      passkey.privateKey,
      signedMessage
    )
  );
  return {
    authenticatorData,
    clientDataJSON,
    signature64: normalizeP256LowS(rawSig),
  };
}
