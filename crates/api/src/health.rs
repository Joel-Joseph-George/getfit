//! `GET /health`: is the API up, and is its database reachable and migrated?

use serde::Serialize;
use worker::{Env, Response};

use crate::error::ApiError;

#[derive(Serialize)]
struct Health {
    status: &'static str,
    version: &'static str,
    /// The latest applied migration, so a deploy can be checked against the code.
    schema: String,
}

pub async fn get(env: &Env) -> Result<Response, ApiError> {
    let schema = latest_migration(env)
        .await
        .map_err(ApiError::DatabaseUnavailable)?;
    Ok(Response::from_json(&Health {
        status: "ok",
        version: env!("CARGO_PKG_VERSION"),
        schema,
    })?)
}

/// Wrangler records each migration it applies in `d1_migrations`.
async fn latest_migration(env: &Env) -> worker::Result<String> {
    env.d1("DB")?
        .prepare("SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1")
        .first::<String>(Some("name"))
        .await?
        .ok_or_else(|| worker::Error::RustError("no migrations applied".into()))
}
