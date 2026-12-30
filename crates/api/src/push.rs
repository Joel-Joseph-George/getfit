//! Reminders (#48): devices say when to nudge them, and a timer sends the nudges.
//! The rules are in `crates/core/src/push.rs`.
//!
//! Push services know us by a key pair (VAPID). The browser gets the public half, and each
//! message carries a pass signed with the private half, the secret `PUSH_KEY`.

use getfit_core::{
    push::{self, Times},
    store::Row,
};
use serde::Deserialize;
use serde_json::{Value, json};
use worker::{
    D1Database, Date, Env, Error, Fetch, Headers, Method, Request, RequestInit, Response, Result,
    console_error, console_log,
};

use crate::{auth, db, error::ApiError, google_keys};

type Answer = std::result::Result<Response, ApiError>;

/// Room for an address and 100 times.
const MAX_BODY: usize = 4 * 1024;
/// How long a push service keeps trying a phone that's off. Later than this, the
/// reminder would be about the wrong meal.
const KEEP_TRYING_SECONDS: &str = "3600";

#[derive(Deserialize)]
struct Device {
    endpoint: String,
    #[serde(default)]
    minutes: Vec<i64>,
}

/// The public key, which the browser needs to allow us.
pub fn key(req: &Request, env: &Env) -> Answer {
    auth::signed_in_user(req, env)?;
    Ok(Response::from_json(
        &json!({"key": key_pair(env)?["public"]}),
    )?)
}

/// Saves the times of this device.
pub async fn save(req: &mut Request, env: &Env) -> Answer {
    let user = auth::signed_in_user(req, env)?;
    let device = read(req).await?;
    let times = Times::new(device.minutes).ok_or(ApiError::BadRequest)?;
    let known = env.var("PUSH_SERVICES")?.to_string();
    push::audience(&device.endpoint, &known).ok_or(ApiError::BadRequest)?;
    let database = env.d1("DB")?;
    // An access token outlives a deleted account by a few minutes.
    let person = getfit_core::session::read_person(user.as_str());
    if db::run(&database, &person).await?.is_empty() {
        return Err(ApiError::SignedOut);
    }
    let save = push::save(&user, &device.endpoint, &times, now());
    db::run(&database, &save).await?;
    Ok(Response::from_json(&json!({}))?)
}

/// Stops the reminders of this device.
pub async fn remove(req: &mut Request, env: &Env) -> Answer {
    let user = auth::signed_in_user(req, env)?;
    let device = read(req).await?;
    db::run(&env.d1("DB")?, &push::remove(&user, &device.endpoint)).await?;
    Ok(Response::from_json(&json!({}))?)
}

async fn read(req: &mut Request) -> std::result::Result<Device, ApiError> {
    let text = req.text().await?;
    if text.len() > MAX_BODY {
        return Err(ApiError::BadRequest);
    }
    serde_json::from_str(&text).map_err(|_| ApiError::BadRequest)
}

/// Nudges every device whose time has come. Runs every few minutes (`crons` in wrangler.toml).
pub async fn send_due(env: &Env) -> Result<()> {
    let database = env.d1("DB")?;
    let now = now();
    let rows = db::run(&database, &push::due(now)).await?;
    if rows.is_empty() {
        return Ok(());
    }
    // First to their next time: a failure further on must not nudge anyone twice.
    let moves: Vec<_> = rows
        .iter()
        .filter_map(|row| {
            let times = Times::parse(row.get("minutes")?.as_str()?)?;
            Some(push::move_on(endpoint(row)?, &times, now))
        })
        .collect();
    db::run_all(&database, &moves).await?;

    let known = env.var("PUSH_SERVICES")?.to_string();
    let (mut sent, mut failed, mut gone) = (0, 0, vec![]);
    for row in &rows {
        let at = row.get("next_at").and_then(Value::as_f64).unwrap_or(0.0) as i64;
        let Some(endpoint) = endpoint(row).filter(|_| now - at <= push::MAX_LATE_SECONDS) else {
            continue;
        };
        let Some(audience) = push::audience(endpoint, &known) else {
            continue;
        };
        // One device that fails doesn't stop the others.
        match send(env, &database, endpoint, audience, now).await {
            Ok(200..=299) => sent += 1,
            Ok(404 | 410) => gone.push(push::forget(endpoint)),
            Ok(status) => {
                failed += 1;
                console_error!("push refused by {audience}: {status}");
            }
            Err(cause) => {
                failed += 1;
                console_error!("push to {audience} failed: {cause}");
            }
        }
    }
    if !gone.is_empty() {
        db::run_all(&database, &gone).await?;
    }
    console_log!(
        "{}",
        json!({"push": {"sent": sent, "gone": gone.len(), "failed": failed}})
    );
    Ok(())
}

fn endpoint(row: &Row) -> Option<&str> {
    row.get("endpoint")?.as_str()
}

/// Sends an empty message; returns the push service's status.
async fn send(
    env: &Env,
    database: &D1Database,
    endpoint: &str,
    audience: &str,
    now: i64,
) -> Result<u16> {
    let pair = key_pair(env)?;
    let pass = pass_for(env, database, &pair, audience, now).await?;
    let headers = Headers::new();
    let public = pair["public"].as_str().unwrap_or_default();
    headers.set("authorization", &format!("vapid t={pass}, k={public}"))?;
    headers.set("ttl", KEEP_TRYING_SECONDS)?;
    headers.set("urgency", "normal")?;
    let mut init = RequestInit::new();
    init.with_method(Method::Post).with_headers(headers);
    let request = Request::new_with_init(endpoint, &init)?;
    Ok(Fetch::Request(request).send().await?.status_code())
}

/// A signed pass for this push service: the saved one, or a new one.
async fn pass_for(
    env: &Env,
    database: &D1Database,
    pair: &Value,
    audience: &str,
    now: i64,
) -> Result<String> {
    let saved = db::run(database, &push::read_pass(audience, now)).await?;
    if let Some(pass) = saved.first().and_then(|row| row.get("pass")?.as_str()) {
        return Ok(pass.into());
    }
    let contact = env.var("PUSH_CONTACT")?.to_string();
    let (text, expires_at) = push::pass_to_sign(audience, &contact, now);
    let signature = google_keys::sign_es256(&pair["private"], &text).await?;
    let pass = format!(
        "{text}.{}",
        getfit_core::session::random_text(signature.as_slice())
    );
    db::run(database, &push::save_pass(audience, &pass, expires_at)).await?;
    Ok(pass)
}

/// `PUSH_KEY`: `{"public": "B…", "private": {a JWK}}`, made by `crates/api/scripts/push-key.mjs`.
fn key_pair(env: &Env) -> Result<Value> {
    let text = env.secret("PUSH_KEY")?.to_string();
    // The error must not show any of the key.
    serde_json::from_str(&text).map_err(|_| Error::RustError("PUSH_KEY isn't JSON".into()))
}

fn now() -> i64 {
    (Date::now().as_millis() / 1000) as i64
}
