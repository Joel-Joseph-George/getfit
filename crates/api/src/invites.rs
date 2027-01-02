//! Invite links (#43), for the people in the `ALLOWED_EMAILS` setting only.
//! The rules are in `crates/core/src/invite.rs`; joining with a link is in `auth.rs`.

use getfit_core::{
    invite::{self, InviteCode},
    session::read_person,
    store::UserId,
};
use serde::Deserialize;
use serde_json::json;
use worker::{D1Database, Env, Request, Response};

use crate::{auth, db, error::ApiError, google_keys};

type Answer = Result<Response, ApiError>;

/// An id is 22 letters.
const MAX_BODY: usize = 200;

#[derive(Deserialize)]
struct RemoveBody {
    id: String,
}

/// Every route here starts with this.
async fn host(req: &Request, env: &Env, database: &D1Database) -> Result<UserId, ApiError> {
    let user = auth::signed_in_user(req, env)?;
    let rows = db::run(database, &read_person(user.as_str())).await?;
    let person = rows.first().ok_or(ApiError::SignedOut)?;
    if !auth::is_host(env, person) {
        return Err(ApiError::NotAllowed);
    }
    Ok(user)
}

/// The link, if there's one that works, and who joined.
pub async fn list(req: &Request, env: &Env) -> Answer {
    let database = env.d1("DB")?;
    let user = host(req, env, &database).await?;
    let now = auth::now();
    let rows = db::run_all(
        &database,
        &[
            invite::read_link(user.as_str(), now),
            invite::read_friends(),
        ],
    )
    .await?;
    let link = rows.first().and_then(|found| found.first());
    Ok(Response::from_json(
        &json!({"link": link, "friends": rows.get(1)}),
    )?)
}

/// Makes a link. This is the only time its code can be read.
pub async fn new_link(req: &Request, env: &Env) -> Answer {
    let database = env.d1("DB")?;
    let user = host(req, env, &database).await?;
    let code = InviteCode::new(&google_keys::random::<16>()?);
    let now = auth::now();
    db::run(&database, &invite::save_link(user.as_str(), &code, now)).await?;
    Ok(Response::from_json(&json!({
        "code": code.text(),
        "expires_at": now + invite::LINK_SECONDS,
        "places_left": invite::PLACES,
    }))?)
}

/// Stops the link. Whoever joined stays.
pub async fn stop_link(req: &Request, env: &Env) -> Answer {
    let database = env.d1("DB")?;
    let user = host(req, env, &database).await?;
    db::run(&database, &invite::stop_link(user.as_str())).await?;
    Ok(Response::from_json(&json!({}))?)
}

/// Takes a friend's invite back. Their data stays, for if they're invited again.
pub async fn remove(req: &mut Request, env: &Env) -> Answer {
    let database = env.d1("DB")?;
    host(req, env, &database).await?;
    let text = req.text().await?;
    if text.len() > MAX_BODY {
        return Err(ApiError::BadRequest);
    }
    let body: RemoveBody = serde_json::from_str(&text).map_err(|_| ApiError::BadRequest)?;
    db::run_all(&database, &invite::remove_friend(&body.id)).await?;
    Ok(Response::from_json(&json!({}))?)
}
