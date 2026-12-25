//! GetFit API — a Cloudflare Worker written with `workers-rs`.
//!
//! Each request goes through `fetch` below: find the handler, turn any error into
//! JSON, add the common headers and write one log line.

mod error;
mod health;

use error::ApiError;
use serde::Serialize;
use worker::{Context, Date, Env, Method, Request, Response, Result, console_log, event};

/// Every route of the API.
async fn route(req: &Request, env: &Env) -> std::result::Result<Response, ApiError> {
    match (req.method(), req.path().as_str()) {
        (Method::Get, "/health") => health::get(env).await,
        // A known path with the wrong method. Keep in step with the lines above.
        (_, "/health") => Err(ApiError::MethodNotAllowed),
        _ => Err(ApiError::NotFound),
    }
}

/// One line of JSON per request, which Cloudflare's log search can filter on.
/// No query, headers or body: they can hold personal data.
#[derive(Serialize)]
struct LogLine {
    method: String,
    path: String,
    status: u16,
    ms: u64,
}

#[event(fetch)]
async fn fetch(req: Request, env: Env, _ctx: Context) -> Result<Response> {
    let started = Date::now().as_millis();
    let mut res = match route(&req, &env).await {
        Ok(res) => res,
        Err(err) => err.into_response()?,
    };

    let headers = res.headers_mut();
    // Answers are per person or change at any time, so nothing may keep a copy.
    headers.set("cache-control", "no-store")?;
    headers.set("x-content-type-options", "nosniff")?;

    let line = LogLine {
        method: req.method().to_string(),
        path: req.path(),
        status: res.status_code(),
        ms: Date::now().as_millis().saturating_sub(started),
    };
    console_log!("{}", serde_json::to_string(&line)?);
    Ok(res)
}
