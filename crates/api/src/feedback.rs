//! Notes about the app (#164). The rules are in `crates/core/src/feedback.rs`.

use getfit_core::feedback::{self, Note};
use serde::Deserialize;
use serde_json::json;
use worker::{Env, Request, Response};

use crate::{auth, body, db, error::ApiError};

type Answer = Result<Response, ApiError>;

/// The longest note, when every letter takes as much room as it can.
const MAX_BODY: usize = 16_000;

#[derive(Deserialize)]
struct RemoveBody {
    id: String,
}

/// Saves a note from anyone who is signed in.
pub async fn send(req: &mut Request, env: &Env) -> Answer {
    let database = env.d1("DB")?;
    let (user, _) = auth::signed_in_person(req, env, &database).await?;
    let sent: Note = body::read(req, MAX_BODY).await?;
    let note = sent.checked().ok_or(ApiError::BadRequest)?;
    let save = feedback::save(user.as_str(), &note, auth::now());
    if db::run(&database, &save).await?.is_empty() {
        return Err(ApiError::TooManyRequests);
    }
    Ok(Response::from_json(&json!({}))?)
}

/// Everyone's notes, for the people who run Gritleaf.
pub async fn list(req: &Request, env: &Env) -> Answer {
    let database = env.d1("DB")?;
    auth::signed_in_host(req, env, &database).await?;
    let notes = db::run(&database, &feedback::read_all()).await?;
    Ok(Response::from_json(&json!({"notes": notes}))?)
}

/// Removes a note that's dealt with.
pub async fn remove(req: &mut Request, env: &Env) -> Answer {
    let database = env.d1("DB")?;
    auth::signed_in_host(req, env, &database).await?;
    let sent: RemoveBody = body::read(req, MAX_BODY).await?;
    db::run(&database, &feedback::remove(&sent.id)).await?;
    Ok(Response::from_json(&json!({}))?)
}
