//! Google's public keys, and Cloudflare's built-in crypto: to check a signature with one, to
//! sign with our own key, and for random bytes.

use getfit_core::google::IdToken;
use serde::Deserialize;
use serde_json::Value;
use web_sys::{Crypto, CryptoKey};
use worker::{
    CfProperties, Env, Error, Fetch, Request, RequestInit, Result,
    js_sys::{Array, JSON, Object, Reflect, Uint8Array, global},
    wasm_bindgen::{JsCast, JsValue},
    wasm_bindgen_futures::JsFuture,
};

use crate::error::ApiError;

#[derive(Deserialize)]
struct Keys {
    keys: Vec<Value>,
}

fn crypto() -> Result<Crypto> {
    Ok(Reflect::get(&global(), &JsValue::from_str("crypto"))?.unchecked_into())
}

/// Random bytes that nobody can guess.
pub fn random<const N: usize>() -> Result<[u8; N]> {
    let mut bytes = [0; N];
    crypto()?.get_random_values_with_u8_array(&mut bytes)?;
    Ok(bytes)
}

/// The keys change every few days. Cloudflare keeps the answer for as long as Google allows.
async fn fetch_keys(env: &Env) -> Result<Vec<Value>> {
    let mut init = RequestInit::new();
    init.with_cf_properties(CfProperties {
        cache_everything: Some(true),
        ..CfProperties::new()
    });
    let url = env.var("GOOGLE_KEYS_URL")?.to_string();
    let mut res = Fetch::Request(Request::new_with_init(&url, &init)?)
        .send()
        .await?;
    if res.status_code() != 200 {
        return Err(Error::RustError(format!("status {}", res.status_code())));
    }
    Ok(res.json::<Keys>().await?.keys)
}

/// Did Google sign this token?
pub async fn is_signed_by_google(env: &Env, token: &IdToken<'_>) -> Result<bool, ApiError> {
    let keys = fetch_keys(env).await.map_err(ApiError::GoogleUnavailable)?;
    match keys.iter().find(|k| k["kid"] == token.key_id.as_str()) {
        Some(key) => Ok(verify(key, token).await?),
        None => Ok(false),
    }
}

async fn verify(key: &Value, token: &IdToken<'_>) -> Result<bool> {
    let subtle = crypto()?.subtle();
    // Always RS256, whatever the key or the token say.
    let algorithm: Object =
        JSON::parse(r#"{"name":"RSASSA-PKCS1-v1_5","hash":"SHA-256"}"#)?.unchecked_into();
    let key: Object = JSON::parse(&key.to_string())?.unchecked_into();
    let uses = Array::of1(&JsValue::from_str("verify"));
    let key: CryptoKey =
        JsFuture::from(subtle.import_key_with_object("jwk", &key, &algorithm, false, &uses)?)
            .await?
            .unchecked_into();
    let ok = JsFuture::from(
        subtle.verify_with_object_and_buffer_source_and_buffer_source(
            &algorithm,
            &key,
            &Uint8Array::from(token.signature.as_slice()),
            &Uint8Array::from(token.signed.as_bytes()),
        )?,
    )
    .await?;
    Ok(ok.is_truthy())
}

/// Signs with our own private key (P-256, as a JWK).
pub async fn sign_es256(key: &Value, text: &str) -> Result<Vec<u8>> {
    let subtle = crypto()?.subtle();
    let algorithm: Object =
        JSON::parse(r#"{"name":"ECDSA","namedCurve":"P-256","hash":"SHA-256"}"#)?.unchecked_into();
    let key: Object = JSON::parse(&key.to_string())?.unchecked_into();
    let uses = Array::of1(&JsValue::from_str("sign"));
    let key: CryptoKey =
        JsFuture::from(subtle.import_key_with_object("jwk", &key, &algorithm, false, &uses)?)
            .await?
            .unchecked_into();
    let signature = JsFuture::from(subtle.sign_with_object_and_buffer_source(
        &algorithm,
        &key,
        &Uint8Array::from(text.as_bytes()),
    )?)
    .await?;
    Ok(Uint8Array::new(&signature).to_vec())
}
