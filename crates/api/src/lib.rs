//! GetFit API — a Cloudflare Worker written with `workers-rs`.
//!
//! Each request goes through `fetch` below: find the handler, turn any error into
//! JSON, add the common headers and write one log line.

mod app_page;
mod auth;
mod body;
mod db;
mod error;
mod feedback;
mod google_keys;
mod health;
mod health_data;
mod invites;
mod push;
mod sync;

use error::ApiError;
use serde::Serialize;
use worker::{
    Context, Date, Env, Method, Request, Response, Result, ScheduleContext, ScheduledEvent,
    console_error, console_log, event,
};

/// Every route of the API.
async fn route(req: &mut Request, env: &Env) -> std::result::Result<Response, ApiError> {
    match (req.method(), req.path().as_str()) {
        (Method::Get, "/health") => health::get(env).await,
        (Method::Post, "/api/auth/nonce") => auth::nonce(req, env).await,
        (Method::Post, "/api/auth/google") => auth::google(req, env).await,
        (Method::Post, "/api/auth/refresh") => auth::refresh(req, env).await,
        (Method::Post, "/api/auth/sign-out") => auth::sign_out(req, env).await,
        (Method::Get, "/api/me") => auth::me(req, env).await,
        (Method::Delete, "/api/me") => auth::delete_me(req, env).await,
        (Method::Post, "/api/sync") => sync::post(req, env).await,
        (Method::Get, "/api/push") => push::key(req, env),
        (Method::Put, "/api/push") => push::save(req, env).await,
        (Method::Delete, "/api/push") => push::remove(req, env).await,
        (Method::Get, "/api/health-data") => health_data::status(req, env).await,
        (Method::Put, "/api/health-data") => health_data::new_key(req, env).await,
        (Method::Delete, "/api/health-data") => health_data::remove_key(req, env).await,
        (Method::Post, "/api/health-data") => health_data::receive(req, env).await,
        (Method::Get, "/api/invites") => invites::list(req, env).await,
        (Method::Post, "/api/invites") => invites::new_link(req, env).await,
        (Method::Delete, "/api/invites") => invites::stop_link(req, env).await,
        (Method::Post, "/api/invites/remove") => invites::remove(req, env).await,
        (Method::Get, "/api/feedback") => feedback::list(req, env).await,
        (Method::Post, "/api/feedback") => feedback::send(req, env).await,
        (Method::Post, "/api/feedback/remove") => feedback::remove(req, env).await,
        // A known path with the wrong method. Keep in step with the lines above.
        (
            _,
            "/health"
            | "/api/auth/nonce"
            | "/api/auth/google"
            | "/api/auth/refresh"
            | "/api/auth/sign-out"
            | "/api/me"
            | "/api/sync"
            | "/api/push"
            | "/api/health-data"
            | "/api/invites"
            | "/api/invites/remove"
            | "/api/feedback"
            | "/api/feedback/remove",
        ) => Err(ApiError::MethodNotAllowed),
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
async fn fetch(mut req: Request, env: Env, _ctx: Context) -> Result<Response> {
    if app_page::is_page(&req) {
        return app_page::serve(&req, &env).await;
    }
    let started = Date::now().as_millis();
    let mut res = match route(&mut req, &env).await {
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

/// The timer (`crons` in wrangler.toml).
#[event(scheduled)]
async fn scheduled(_event: ScheduledEvent, env: Env, _ctx: ScheduleContext) {
    if let Err(cause) = push::send_due(&env).await {
        console_error!("sending reminders failed: {cause}");
    }
}
