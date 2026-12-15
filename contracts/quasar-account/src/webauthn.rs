//! WebAuthn (passkey) assertion verification for Soroban.
//!
//! A WebAuthn assertion signs `authenticatorData || SHA-256(clientDataJSON)`
//! with an ES256 (secp256r1) key. The Soroban auth payload is bound to the
//! assertion by requiring `clientDataJSON.challenge == base64url(payload)`.

use soroban_sdk::{crypto::Hash, Bytes, BytesN, Env};

use crate::types::{QuasarError, WebAuthnSignature};

const MAX_CLIENT_DATA_LEN: usize = 1024;
const CHALLENGE_PREFIX: &[u8] = b"\"challenge\":\"";
const TYPE_GET: &[u8] = b"\"type\":\"webauthn.get\"";
/// base64url (no padding) of 32 bytes is always 43 characters.
const CHALLENGE_B64_LEN: usize = 43;
const FLAG_USER_PRESENT: u8 = 0x01;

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
    if needle.len() > haystack.len() {
        return None;
    }
    (0..=haystack.len() - needle.len()).find(|&i| &haystack[i..i + needle.len()] == needle)
}

/// Verifies `sig` as a passkey assertion over `payload` by `public_key`
/// (65-byte SEC-1 uncompressed). Panics inside the host if the ECDSA
/// signature is invalid; returns an error for structural problems.
pub fn verify(
    env: &Env,
    payload: &Hash<32>,
    public_key: &BytesN<65>,
    sig: &WebAuthnSignature,
) -> Result<(), QuasarError> {
    let cd_len = sig.client_data_json.len() as usize;
    if cd_len == 0 || cd_len > MAX_CLIENT_DATA_LEN {
        return Err(QuasarError::InvalidWebAuthn);
    }
    let mut buf = [0u8; MAX_CLIENT_DATA_LEN];
    let client_data = &mut buf[..cd_len];
    sig.client_data_json.copy_into_slice(client_data);

    if find(client_data, TYPE_GET).is_none() {
        return Err(QuasarError::InvalidWebAuthn);
    }
    let start = find(client_data, CHALLENGE_PREFIX).ok_or(QuasarError::InvalidWebAuthn)?
        + CHALLENGE_PREFIX.len();
    let end = start + CHALLENGE_B64_LEN;
    if end >= cd_len || client_data[end] != b'"' {
        return Err(QuasarError::InvalidWebAuthn);
    }
    let expected = base64url_32(&payload.to_array());
    if client_data[start..end] != expected {
        return Err(QuasarError::InvalidWebAuthn);
    }

    // authenticatorData = rpIdHash(32) | flags(1) | signCount(4) | ...
    if sig.authenticator_data.len() < 37 {
        return Err(QuasarError::InvalidWebAuthn);
    }
    let flags = sig.authenticator_data.get(32).unwrap_or(0);
    if flags & FLAG_USER_PRESENT == 0 {
        return Err(QuasarError::InvalidWebAuthn);
    }

    let client_data_hash = env.crypto().sha256(&sig.client_data_json);
    let mut signed = sig.authenticator_data.clone();
    signed.append(&Bytes::from_array(env, &client_data_hash.to_array()));
    let digest = env.crypto().sha256(&signed);
    env.crypto().secp256r1_verify(public_key, &digest, &sig.signature);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base64url_matches_reference() {
        // Reference: base64url(0x00..0x1f) without padding.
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
