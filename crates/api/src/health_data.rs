//! Numbers from Apple Health (#44), which a shortcut on the person's iPhone sends.
//! The rules are in `crates/core/src/health.rs`.
//!
//! The app makes a key and shows it once. The shortcut sends with that key, which can't
//! read anything or do anything else.

use getfit_core::{
    google::is_invited,
    health::{self, Days, HealthKey, Sent},
    session::read_person,
    store::UserId,
};
use serde_json::{Value, json};
use worker::{Env, Error, Request, Response, js_sys};

use crate::{auth, db, error::ApiError, google_keys};

type Answer = Result<Response, ApiError>;

/// Room for a year of days, four times.
const MAX_BODY: usize = 64 * 1024;
/// A day begins 14 hours earlier than in UTC on some islands.
const FIRST_DAY_START_MS: f64 = 14.0 * 60.0 * 60.0 * 1000.0;

/// Whether there's a key, and when it last sent something.
pub async fn status(req: &Request, env: &Env) -> Answer {
    let user = auth::signed_in_user(req, env)?;
    let rows = db::run(&env.d1("DB")?, &health::read_key(&user)).await?;
    let received_at = rows.first().and_then(|row| row.get("received_at"));
    Ok(Response::from_json(&json!({
        "connected": !rows.is_empty(),
        "received_at": received_at,
    }))?)
}

/// Makes a key. This is the only time it can be read.
pub async fn new_key(req: &Request, env: &Env) -> Answer {
    let user = auth::signed_in_user(req, env)?;
    let database = env.d1("DB")?;
    // An access token outlives a deleted account by a few minutes.
    if db::run(&database, &read_person(user.as_str()))
        .await?
        .is_empty()
    {
        return Err(ApiError::SignedOut);
    }
    let key = HealthKey::new(&google_keys::random::<32>()?);
    let now = String::from(js_sys::Date::new_0().to_iso_string());
    db::run(&database, &health::save_key(&user, &key, &now)).await?;
    Ok(Response::from_json(&json!({"key": key.text()}))?)
}

/// Stops the key. Days that already came stay.
pub async fn remove_key(req: &Request, env: &Env) -> Answer {
    let user = auth::signed_in_user(req, env)?;
    db::run(&env.d1("DB")?, &health::remove_key(&user)).await?;
    Ok(Response::from_json(&json!({}))?)
}

/// From the shortcut: saves the days in it. Sending the same again does no harm.
pub async fn receive(req: &mut Request, env: &Env) -> Answer {
    auth::limit(req, env).await?;
    let header = req.headers().get("authorization")?.unwrap_or_default();
    // Without "Bearer" too: it's one thing less to get wrong when typing the shortcut.
    let key = HealthKey::parse(header.trim_start_matches("Bearer ")).ok_or(ApiError::UnknownKey)?;
    let database = env.d1("DB")?;
    let rows = db::run(&database, &health::owner(&key)).await?;
    let owner = rows.first().ok_or(ApiError::UnknownKey)?;
    let text_of = |column| {
        owner
            .get(column)
            .and_then(Value::as_str)
            .unwrap_or_default()
    };
    // The invite may have been taken back since.
    if !is_invited(&auth::invite_list(env), text_of("email")) {
        return Err(ApiError::NotInvited);
    }
    let user = UserId::from_verified_sign_in(text_of("id"));

    let text = req.text().await?;
    if text.len() > MAX_BODY {
        return Err(ApiError::BadHealthData);
    }
    let sent: Sent = serde_json::from_str(&text).map_err(|_| ApiError::BadHealthData)?;
    let now = js_sys::Date::new_0();
    let last = js_sys::Date::new(&(now.get_time() + FIRST_DAY_START_MS).into());
    let last_day = String::from(last.to_iso_string());
    let last_day = last_day
        .get(..10)
        .ok_or_else(|| Error::RustError("a date without a day".into()))?;
    let days = Days::read(&sent, last_day).map_err(|_| ApiError::BadHealthData)?;
    let now = String::from(now.to_iso_string());
    db::run_all(&database, &health::save(&user, &days, &now)).await?;
    // The shortcut shows this when it's run by hand.
    Ok(Response::from_json(&json!({"days": days.len()}))?)
}
