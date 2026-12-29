//! The app's own pages, like `/gym`: they're all the same file, index.html, and the app
//! shows the right one. Files that exist never get here (see `[assets]` in wrangler.toml).

use worker::{Env, Method, Request, Response, Result};

/// A page has no dot in its last part, unlike a file. A file that's gone, such as the last
/// version's script, must be a 404: a web page in its place could be kept for a year.
pub fn is_page(req: &Request) -> bool {
    let path = req.path();
    let last = path.rsplit('/').next().unwrap_or_default();
    matches!(req.method(), Method::Get | Method::Head)
        && path != "/health"
        && path != "/api"
        && !path.starts_with("/api/")
        && !last.contains('.')
}

pub async fn serve(req: &Request, env: &Env) -> Result<Response> {
    // "/" is index.html, sent with the headers from the app's `_headers` file.
    let home = req.url()?.join("/")?;
    env.assets("ASSETS")?.fetch(home.as_str(), None).await
}
