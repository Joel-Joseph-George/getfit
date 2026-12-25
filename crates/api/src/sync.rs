//! `POST /api/sync` (#38): saves a device's changes and returns what changed elsewhere.
//! The rules are in `crates/core/src/sync.rs`.

use getfit_core::{
    store::TABLES,
    sync::{self, SyncError},
};
use worker::{Env, Error, Request, Response, js_sys};

use crate::{auth, db, error::ApiError};

/// Room for 200 large rows.
const MAX_BODY: usize = 1024 * 1024;

pub async fn post(req: &mut Request, env: &Env) -> Result<Response, ApiError> {
    let user = auth::signed_in_user(req, env)?;
    let text = req.text().await?;
    if text.len() > MAX_BODY {
        return Err(ApiError::BadRequest);
    }
    let request: sync::Request = serde_json::from_str(&text).map_err(|_| ApiError::BadRequest)?;

    let now = String::from(js_sys::Date::new_0().to_iso_string());
    let plan = sync::plan(&user, &now, &request)?;
    let mut results = db::run_all(&env.d1("DB")?, &plan.statements).await?;
    // The last ones are the reads, one for each table.
    let pulled = results.split_off(results.len() - TABLES.len());
    Ok(Response::from_json(&plan.answer(pulled)?)?)
}

impl From<SyncError> for ApiError {
    fn from(error: SyncError) -> Self {
        match error {
            SyncError::TooManyChanges | SyncError::BadCursor => Self::BadRequest,
            SyncError::BadStoredRow => Self::Internal(Error::RustError("bad stored row".into())),
        }
    }
}
