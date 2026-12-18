//! GetFit API — a Cloudflare Worker written with `workers-rs`.

use serde::Serialize;
use worker::{Context, Env, Request, Response, Result, Router, event};

#[derive(Serialize)]
struct Health {
    status: &'static str,
    version: &'static str,
}

#[event(fetch)]
async fn fetch(req: Request, env: Env, _ctx: Context) -> Result<Response> {
    Router::new()
        .get("/health", |_, _| {
            Response::from_json(&Health {
                status: "ok",
                version: env!("CARGO_PKG_VERSION"),
            })
        })
        .run(req, env)
        .await
}
