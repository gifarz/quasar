//! Optional SEP-40 USD policy guard (compatible with Reflector & Pyth on Stellar).
//!
//! Enforces real-time USD spending caps inside `__check_auth`, failing closed
//! whenever a price quote is missing, non-positive, stale, or overflows.

use soroban_sdk::{contractclient, contracttype, Env};

use crate::types::{OracleAsset, OracleConfig, QuasarError, SpendWindow};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PriceData {
    pub price: i128,
    pub timestamp: u64,
}

#[contractclient(name = "Sep40OracleClient")]
#[allow(dead_code)]
pub trait Sep40Oracle {
    fn lastprice(env: Env, asset: OracleAsset) -> Option<PriceData>;
    fn decimals(env: Env) -> u32;
}

pub fn config_is_valid(cfg: &OracleConfig) -> bool {
    cfg.token_decimals <= 18 && cfg.oracle_decimals <= 18 && cfg.max_age_secs > 0
}

fn pow10(exp: u32) -> Result<i128, QuasarError> {
    let mut acc: i128 = 1;
    for _ in 0..exp {
        acc = acc.checked_mul(10).ok_or(QuasarError::UsdLimitExceeded)?;
    }
    Ok(acc)
}

/// Converts `token_amount` into 7-decimal USD (`10_000_000` = `$1.00`), rounding
/// UP so tiny dust transfers cannot bypass a USD spending cap.
pub fn amount_to_usd_7dec(
    amount: i128,
    token_decimals: u32,
    price: i128,
    oracle_decimals: u32,
) -> Result<i128, QuasarError> {
    if amount < 0 {
        return Err(QuasarError::InvalidAmount);
    }
    if price <= 0 {
        return Err(QuasarError::OraclePriceUnavailable);
    }
    if amount == 0 {
        return Ok(0);
    }
    let total_dec = token_decimals + oracle_decimals;
    let prod = amount.checked_mul(price).ok_or(QuasarError::UsdLimitExceeded)?;
    if total_dec >= 7 {
        let div = pow10(total_dec - 7)?;
        // Ceiling division: (prod + div - 1) / div without overflow
        let q = prod / div;
        let r = prod % div;
        if r > 0 {
            q.checked_add(1).ok_or(QuasarError::UsdLimitExceeded)
        } else {
            Ok(q)
        }
    } else {
        let mul = pow10(7 - total_dec)?;
        prod.checked_mul(mul).ok_or(QuasarError::UsdLimitExceeded)
    }
}

/// Fetches the latest SEP-40 price, enforces freshness, converts `amount` to
/// 7-decimal USD, and charges it against `window` under `max_usd_per_window`.
pub fn check_and_charge_usd(
    env: &Env,
    oracle_cfg: Option<OracleConfig>,
    window: &mut SpendWindow,
    max_usd_per_window: i128,
    window_secs: u64,
    token_amount: i128,
    now: u64,
) -> Result<i128, QuasarError> {
    let cfg = oracle_cfg.ok_or(QuasarError::OraclePriceUnavailable)?;
    let client = Sep40OracleClient::new(env, &cfg.oracle);
    let quote = client
        .try_lastprice(&cfg.asset)
        .map_err(|_| QuasarError::OraclePriceUnavailable)?
        .map_err(|_| QuasarError::OraclePriceUnavailable)?
        .ok_or(QuasarError::OraclePriceUnavailable)?;

    if quote.price <= 0 {
        return Err(QuasarError::OraclePriceUnavailable);
    }
    // Reject stale prices AND future timestamps beyond small clock skew (60s)
    if quote.timestamp > now.saturating_add(60) {
        return Err(QuasarError::OraclePriceStale);
    }
    if now.saturating_sub(quote.timestamp) > cfg.max_age_secs {
        return Err(QuasarError::OraclePriceStale);
    }

    let usd = amount_to_usd_7dec(
        token_amount,
        cfg.token_decimals,
        quote.price,
        cfg.oracle_decimals,
    )?;

    if now >= window.start.saturating_add(window_secs) {
        window.start = now;
        window.spent = 0;
    }
    let total = window.spent.checked_add(usd).ok_or(QuasarError::UsdLimitExceeded)?;
    if total > max_usd_per_window {
        return Err(QuasarError::UsdLimitExceeded);
    }
    window.spent = total;
    Ok(usd)
}
