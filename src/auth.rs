use anyhow::{bail, Context, Result};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use chrono::Utc;
use ring::{hmac, pbkdf2, rand::{SecureRandom, SystemRandom}};
use serde::{Deserialize, Serialize};
use std::num::NonZeroU32;

const PBKDF2_ITERATIONS: u32 = 100_000;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JwtClaims {
    pub sub: String,
    pub uid: i32,
    pub full_name: String,
    pub email: Option<String>,
    pub ma_nv: Option<String>,
    pub role: String,
    pub department: Option<String>,
    pub department_code: Option<String>,
    pub group_code: Option<String>,
    pub group_leader: bool,
    pub exp: i64,
}

pub fn hash_password(password: &str) -> Result<String> {
    let rng = SystemRandom::new();
    let mut salt = [0u8; 16];
    rng.fill(&mut salt)
        .map_err(|_| anyhow::anyhow!("Failed to generate random salt"))?;

    let mut out = [0u8; 32];
    pbkdf2::derive(
        pbkdf2::PBKDF2_HMAC_SHA256,
        NonZeroU32::new(PBKDF2_ITERATIONS).unwrap(),
        &salt,
        password.as_bytes(),
        &mut out,
    );

    Ok(format!(
        "pbkdf2_sha256${PBKDF2_ITERATIONS}${}${}",
        hex::encode(salt),
        hex::encode(out)
    ))
}

pub fn verify_password(password: &str, stored: &str) -> bool {
    let parts: Vec<&str> = stored.split('$').collect();
    if parts.len() != 4 || parts[0] != "pbkdf2_sha256" {
        return false;
    }
    let Ok(iters) = parts[1].parse::<u32>() else {
        return false;
    };
    let Some(nz_iters) = NonZeroU32::new(iters) else {
        return false;
    };
    let Ok(salt) = hex::decode(parts[2]) else {
        return false;
    };
    let Ok(expected) = hex::decode(parts[3]) else {
        return false;
    };

    pbkdf2::verify(
        pbkdf2::PBKDF2_HMAC_SHA256,
        nz_iters,
        &salt,
        password.as_bytes(),
        &expected,
    )
    .is_ok()
}

/// Verifies password against `Ezequotepersonalmanagement.dbo.Account.Password`:
/// - If hash starts with `$2a$`, `$2b$`, or `$2y$`, verify using bcrypt.
/// - Otherwise compare plain text directly (legacy unhashed accounts).
pub fn verify_account_password(plain: &str, stored: &str) -> bool {
    if stored.starts_with("$2a$") || stored.starts_with("$2b$") || stored.starts_with("$2y$") {
        bcrypt::verify(plain, stored).unwrap_or(false)
    } else {
        plain == stored
    }
}

pub fn sign_jwt(claims: &JwtClaims, secret: &str) -> Result<String> {
    let header = URL_SAFE_NO_PAD.encode(br#"{"alg":"HS256","typ":"JWT"}"#);
    let payload_json = serde_json::to_vec(claims)?;
    let payload = URL_SAFE_NO_PAD.encode(payload_json);
    let signing_input = format!("{header}.{payload}");

    let key = hmac::Key::new(hmac::HMAC_SHA256, secret.as_bytes());
    let sig = hmac::sign(&key, signing_input.as_bytes());
    let sig_b64 = URL_SAFE_NO_PAD.encode(sig.as_ref());

    Ok(format!("{signing_input}.{sig_b64}"))
}

pub fn verify_jwt(token: &str, secret: &str) -> Result<JwtClaims> {
    let parts: Vec<&str> = token.split('.').collect();
    if parts.len() != 3 {
        bail!("Invalid JWT format");
    }
    let signing_input = format!("{}.{}", parts[0], parts[1]);
    let sig = URL_SAFE_NO_PAD
        .decode(parts[2])
        .context("Invalid JWT signature encoding")?;

    let key = hmac::Key::new(hmac::HMAC_SHA256, secret.as_bytes());
    hmac::verify(&key, signing_input.as_bytes(), &sig)
        .map_err(|_| anyhow::anyhow!("Invalid JWT signature"))?;

    let payload_bytes = URL_SAFE_NO_PAD
        .decode(parts[1])
        .context("Invalid JWT payload encoding")?;
    let claims: JwtClaims =
        serde_json::from_slice(&payload_bytes).context("Invalid JWT claims")?;

    if claims.exp < Utc::now().timestamp() {
        bail!("JWT token expired");
    }

    Ok(claims)
}
