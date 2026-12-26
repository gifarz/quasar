//! WebAuthn (passkey) assertion verification for Soroban.
//!
//! A WebAuthn assertion signs `authenticatorData || SHA-256(clientDataJSON)`
//! with an ES256 (secp256r1) key. Verification enforces:
//!   1. `"type":"webauthn.get"` (exactly one `"type"` key — blocks JSON injection)
//!   2. `"challenge":"<base64url(payload)>"` (exactly one `"challenge"` key)
//!   3. `"origin":"<registered_origin>"` (exactly one `"origin"` key, exact match)
//!   4. `authenticatorData[0..32] == registered.rp_id_hash`
//!   5. `flags & UP != 0` (and `UV` when `require_uv == true`)
//!   6. Native host `secp256r1_verify` over `SHA-256(authenticatorData || SHA-256(clientDataJSON))`

use soroban_sdk::{crypto::Hash, Bytes, Env};

use crate::types::{PasskeyRecord, QuasarError, WebAuthnSignature};

const MAX_CLIENT_DATA_LEN: usize = 1024;
const MAX_ORIGIN_LEN: usize = 256;
const TYPE_KEY: &[u8] = b"\"type\":";
const TYPE_GET: &[u8] = b"\"type\":\"webauthn.get\"";
const CHALLENGE_KEY: &[u8] = b"\"challenge\":";
const CHALLENGE_PREFIX: &[u8] = b"\"challenge\":\"";
const ORIGIN_KEY: &[u8] = b"\"origin\":";
const ORIGIN_PREFIX: &[u8] = b"\"origin\":\"";
/// base64url (no padding) of 32 bytes is always 43 characters.
const CHALLENGE_B64_LEN: usize = 43;
const FLAG_USER_PRESENT: u8 = 0x01;
const FLAG_USER_VERIFIED: u8 = 0x04;

const B64URL: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/// Encodes 32 bytes as unpadded base64url.
pub fn base64url_32(input: &[u8; 32]) -> [u8; CHALLENGE_B64_LEN] {
    let mut out = [0u8; CHALLENGE_B64_LEN];
    let mut o = 0;
    let mut i = 0;
    while i + 3 <= 32 {
        let n = ((input[i] as u32) << 16) | ((input[i + 1] as u32) << 8) | input[i + 2] as u32;
        out[o] = B64URL[((n >> 18) & 63) as usize];
        out[o + 1] = B64URL[((n >> 12) & 63) as usize];
        out[o + 2] = B64URL[((n >> 6) & 63) as usize];
        out[o + 3] = B64URL[(n & 63) as usize];
        o += 4;
        i += 3;
    }
    // 32 = 10*3 + 2 remaining bytes -> 3 output chars.
    let n = ((input[30] as u32) << 16) | ((input[31] as u32) << 8);
    out[o] = B64URL[((n >> 18) & 63) as usize];
    out[o + 1] = B64URL[((n >> 12) & 63) as usize];
    out[o + 2] = B64URL[((n >> 6) & 63) as usize];
    out
}

fn find(haystack: &[u8], needle: &[u8]) -> Option<usize> {
    if needle.is_empty() || needle.len() > haystack.len() {
        return None;
    }
    (0..=haystack.len() - needle.len()).find(|&i| &haystack[i..i + needle.len()] == needle)
}

fn count_occurrences(haystack: &[u8], needle: &[u8]) -> usize {
    if needle.is_empty() || needle.len() > haystack.len() {
        return 0;
    }
    let mut count = 0;
    let mut i = 0;
    while i + needle.len() <= haystack.len() {
        if &haystack[i..i + needle.len()] == needle {
            count += 1;
            i += needle.len();
        } else {
            i += 1;
        }
    }
    count
}

/// Verifies `sig` as a passkey assertion over `payload` bound to `record`.
/// Panics inside the host if the ECDSA signature is invalid; returns an error
/// for structural, RP-ID, origin, flag, or JSON-injection problems.
pub fn verify(
    env: &Env,
    payload: &Hash<32>,
    record: &PasskeyRecord,
    sig: &WebAuthnSignature,
) -> Result<(), QuasarError> {
    let cd_len = sig.client_data_json.len() as usize;
    if cd_len == 0 || cd_len > MAX_CLIENT_DATA_LEN {
        return Err(QuasarError::InvalidWebAuthn);
    }
    let origin_len = record.origin.len() as usize;
    if origin_len == 0 || origin_len > MAX_ORIGIN_LEN {
        return Err(QuasarError::InvalidWebAuthn);
    }

    let mut buf = [0u8; MAX_CLIENT_DATA_LEN];
    let client_data = &mut buf[..cd_len];
    sig.client_data_json.copy_into_slice(client_data);

    // Reject duplicate keys in clientDataJSON (JSON key-injection hardening)
    if count_occurrences(client_data, TYPE_KEY) != 1
        || count_occurrences(client_data, CHALLENGE_KEY) != 1
        || count_occurrences(client_data, ORIGIN_KEY) != 1
    {
        return Err(QuasarError::InvalidWebAuthn);
    }

    // 1. Type check
    if find(client_data, TYPE_GET).is_none() {
        return Err(QuasarError::InvalidWebAuthn);
    }

    // 2. Exact challenge match
    let ch_start = find(client_data, CHALLENGE_PREFIX).ok_or(QuasarError::InvalidWebAuthn)?
        + CHALLENGE_PREFIX.len();
    let ch_end = ch_start + CHALLENGE_B64_LEN;
    if ch_end >= cd_len || client_data[ch_end] != b'"' {
        return Err(QuasarError::InvalidWebAuthn);
    }
    let expected = base64url_32(&payload.to_array());
    if client_data[ch_start..ch_end] != expected {
        return Err(QuasarError::InvalidWebAuthn);
    }

    // 3. Exact origin binding (prevents suffix/subdomain spoofing)
    let mut origin_buf = [0u8; MAX_ORIGIN_LEN];
    let expected_origin = &mut origin_buf[..origin_len];
    record.origin.copy_into_slice(expected_origin);

    let orig_start = find(client_data, ORIGIN_PREFIX).ok_or(QuasarError::InvalidWebAuthn)?
        + ORIGIN_PREFIX.len();
    let orig_end = orig_start + origin_len;
    if orig_end >= cd_len
        || &client_data[orig_start..orig_end] != expected_origin
        || client_data[orig_end] != b'"'
    {
        return Err(QuasarError::InvalidWebAuthn);
    }

    // 4. authenticatorData = rpIdHash(32) | flags(1) | signCount(4) | ...
    if sig.authenticator_data.len() < 37 {
        return Err(QuasarError::InvalidWebAuthn);
    }
    let mut rp_bytes = [0u8; 32];
    sig.authenticator_data.slice(0..32).copy_into_slice(&mut rp_bytes);
    if rp_bytes != record.rp_id_hash.to_array() {
        return Err(QuasarError::InvalidWebAuthn);
    }

    let flags = sig.authenticator_data.get(32).unwrap_or(0);
    if flags & FLAG_USER_PRESENT == 0 {
        return Err(QuasarError::InvalidWebAuthn);
    }
    if record.require_uv && (flags & FLAG_USER_VERIFIED == 0) {
        return Err(QuasarError::InvalidWebAuthn);
    }

    // 5. Native secp256r1 ES256 signature verification
    let client_data_hash = env.crypto().sha256(&sig.client_data_json);
    let mut signed = sig.authenticator_data.clone();
    signed.append(&Bytes::from_array(env, &client_data_hash.to_array()));
    let digest = env.crypto().sha256(&signed);
    env.crypto().secp256r1_verify(&record.public_key, &digest, &sig.signature);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base64url_matches_reference() {
        let mut input = [0u8; 32];
        for (i, b) in input.iter_mut().enumerate() {
            *b = i as u8;
        }
        assert_eq!(
            &base64url_32(&input),
            b"AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8"
        );
        assert_eq!(
            &base64url_32(&[0xff; 32]),
            b"__________________________________________8"
        );
    }
}
