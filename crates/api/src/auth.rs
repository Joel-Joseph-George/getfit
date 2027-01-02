//! Signing in with Google and staying signed in (#35).
//!
//! 1. `nonce`: the browser gets a secret in a cookie, and a nonce made from it to give to Google.
//! 2. `google`: the browser sends Google's token. If it's good and the person is invited (by
//!    the `ALLOWED_EMAILS` setting, or with a link, see `invites.rs`), they
//!    get an access token, and a refresh token in a cookie.
//! 3. `refresh`: the cookie gets the next access token, and is replaced.
//! 4. `sign_out`: ends this browser's session.
//!
//! The rules are in `getfit-core` (`google.rs` and `session.rs`).
//!
//! Other websites can't call these for a visitor: the cookies are `SameSite=Strict`, and a
//! request must be JSON, which a browser lets another site send only if we allow it. We don't.

use getfit_core::{
    google::{IdToken, Refusal, is_invited, nonce_for},
    invite::{self, InviteCode},
    session::{self, ACCESS_SECONDS, AccessKey, RefreshToken, SESSION_SECONDS, random_text},
    store::{Row, UserId},
};
use serde::Deserialize;
use serde_json::json;
use worker::{D1Database, Date, Env, Error, Request, Response, js_sys};

use crate::{body, db, error::ApiError, google_keys};

type Answer = Result<Response, ApiError>;

const NONCE_COOKIE: &str = "gritleaf_nonce";
const REFRESH_COOKIE: &str = "gritleaf_refresh";
/// Time to choose a Google account.
const NONCE_SECONDS: i64 = 10 * 60;
/// Google's tokens are about 1 KB.
const MAX_BODY: usize = 8 * 1024;

#[derive(Deserialize)]
struct GoogleBody {
    credential: String,
    /// The code from an invite link, when they came with one.
    invite: Option<String>,
}

pub async fn nonce(req: &Request, env: &Env) -> Answer {
    guard(req, env).await?;
    let secret = random_text(&google_keys::random::<32>()?);
    let mut res = Response::from_json(&json!({
        "client_id": env.var("GOOGLE_CLIENT_ID")?.to_string(),
        "nonce": nonce_for(&secret),
    }))?;
    set_cookie(req, &mut res, NONCE_COOKIE, &secret, NONCE_SECONDS)?;
    Ok(res)
}

pub async fn google(req: &mut Request, env: &Env) -> Answer {
    guard(req, env).await?;
    let body: GoogleBody = body::read(req, MAX_BODY).await?;
    let token = IdToken::parse(&body.credential).ok_or(ApiError::SignInFailed("not a token"))?;
    let secret = cookie(req, NONCE_COOKIE)?.ok_or(ApiError::SignInFailed("no nonce cookie"))?;
    if !google_keys::is_signed_by_google(env, &token).await? {
        return Err(ApiError::SignInFailed("signature"));
    }
    let client_id = env.var("GOOGLE_CLIENT_ID")?.to_string();
    let person = token
        .person(&client_id, &nonce_for(&secret), now())
        .map_err(|refusal| match refusal {
            Refusal::BadToken(why) => ApiError::SignInFailed(why),
            Refusal::UnconfirmedEmail => ApiError::UnconfirmedEmail,
        })?;
    let database = env.d1("DB")?;
    let on_list = is_invited(&invite_list(env), &person.email);
    let known = on_list
        || !db::run(&database, &invite::find_friend(&person.google_sub))
            .await?
            .is_empty();
    if !known {
        let code = body.invite.as_deref().ok_or(ApiError::NotInvited)?;
        let code = InviteCode::parse(code).ok_or(ApiError::InviteOver)?;
        if db::run(&database, &invite::take_place(&code, now()))
            .await?
            .is_empty()
        {
            return Err(ApiError::InviteOver);
        }
    }

    let new_id = random_text(&google_keys::random::<16>()?);
    let created_at = String::from(js_sys::Date::new_0().to_iso_string());
    let saved = db::run(
        &database,
        &session::save_person(&person, &new_id, &created_at),
    )
    .await?;
    let user_id = text_of(&saved, "id")?;
    if !known {
        db::run(&database, &invite::let_in(&user_id, &created_at)).await?;
    }
    let token = RefreshToken::new(random_text(&google_keys::random::<16>()?), new_secret()?);
    db::run_all(&database, &session::start(&token, &user_id, now())).await?;

    let rows = db::run(&database, &session::read_person(&user_id)).await?;
    let user = rows.first().ok_or(ApiError::SignedOut)?;
    let mut res = signed_in(req, env, &user_id, user, &token)?;
    // Used once.
    set_cookie(req, &mut res, NONCE_COOKIE, "", 0)?;
    Ok(res)
}

pub async fn refresh(req: &Request, env: &Env) -> Answer {
    guard(req, env).await?;
    let Some(token) = cookie(req, REFRESH_COOKIE)?.and_then(|c| RefreshToken::parse(&c)) else {
        return Err(ApiError::SignedOut);
    };
    let database = env.d1("DB")?;
    let next = token.next(new_secret()?);
    let rows = db::run(&database, &session::rotate(&token, &next, now())).await?;
    if rows.is_empty() {
        // Expired, or an old token that someone may have copied.
        db::run(&database, &session::end(&token)).await?;
        return without_session(req, ApiError::SignedOut);
    }
    let user_id = text_of(&rows, "user_id")?;
    let rows = db::run(&database, &session::read_person(&user_id)).await?;
    // The invite may have been taken back since.
    let person = rows.first().ok_or(ApiError::SignedOut)?;
    if !may_use(env, person) {
        db::run(&database, &session::end_all(&user_id)).await?;
        return without_session(req, ApiError::NotInvited);
    }
    signed_in(req, env, &user_id, person, &next)
}

pub async fn sign_out(req: &Request, env: &Env) -> Answer {
    guard(req, env).await?;
    if let Some(token) = cookie(req, REFRESH_COOKIE)?.and_then(|c| RefreshToken::parse(&c)) {
        db::run(&env.d1("DB")?, &session::end(&token)).await?;
    }
    let mut res = Response::from_json(&json!({}))?;
    set_cookie(req, &mut res, REFRESH_COOKIE, "", 0)?;
    Ok(res)
}

/// Who is signed in.
pub async fn me(req: &Request, env: &Env) -> Answer {
    let user = signed_in_user(req, env)?;
    let rows = db::run(&env.d1("DB")?, &session::read_person(user.as_str())).await?;
    // The account may have been deleted within the last 15 minutes.
    let person = rows.first().ok_or(ApiError::SignedOut)?;
    Ok(Response::from_json(&who(person))?)
}

/// Deletes the account and everything the server has of this person.
pub async fn delete_me(req: &Request, env: &Env) -> Answer {
    let user = signed_in_user(req, env)?;
    db::run(&env.d1("DB")?, &session::delete_person(&user)).await?;
    let mut res = Response::from_json(&json!({}))?;
    set_cookie(req, &mut res, REFRESH_COOKIE, "", 0)?;
    Ok(res)
}

/// Every route that reads or writes someone's data starts with this.
pub fn signed_in_user(req: &Request, env: &Env) -> Result<UserId, ApiError> {
    let header = req.headers().get("authorization")?.unwrap_or_default();
    let token = header.strip_prefix("Bearer ").ok_or(ApiError::SignedOut)?;
    access_key(env)?
        .check(token, now())
        .ok_or(ApiError::SignedOut)
}

/// What every sign-in request must pass: JSON, and not too many from one address.
async fn guard(req: &Request, env: &Env) -> Result<(), ApiError> {
    let kind = req.headers().get("content-type")?.unwrap_or_default();
    if kind != "application/json" {
        return Err(ApiError::BadRequest);
    }
    limit(req, env).await
}

/// Not too many requests from one address.
pub async fn limit(req: &Request, env: &Env) -> Result<(), ApiError> {
    // Cloudflare sets this itself, so a visitor can't make it up.
    let address = req
        .headers()
        .get("cf-connecting-ip")?
        .unwrap_or_else(|| "unknown".into());
    if !env
        .rate_limiter("AUTH_LIMIT")?
        .limit(address)
        .await?
        .success
    {
        return Err(ApiError::TooManyRequests);
    }
    Ok(())
}

/// The answer to a sign-in or refresh.
fn signed_in(
    req: &Request,
    env: &Env,
    user_id: &str,
    person: &Row,
    token: &RefreshToken,
) -> Answer {
    let mut res = Response::from_json(&json!({
        "access_token": access_key(env)?.issue(user_id, now()),
        "expires_in": ACCESS_SECONDS,
        "user": who(person),
        "can_invite": is_host(env, person),
    }))?;
    set_cookie(
        req,
        &mut res,
        REFRESH_COOKIE,
        &token.text(),
        SESSION_SECONDS,
    )?;
    Ok(res)
}

/// An error that also takes the cookie away.
fn without_session(req: &Request, error: ApiError) -> Answer {
    let mut res = error.into_response()?;
    set_cookie(req, &mut res, REFRESH_COOKIE, "", 0)?;
    Ok(res)
}

/// What the app may know of a person's row.
fn who(person: &Row) -> serde_json::Value {
    json!({"id": person.get("id"), "email": person.get("email"), "name": person.get("name")})
}

/// Who is signed in, if their account is still there: an access token outlives a deleted
/// account by a few minutes. For a route that saves something without `/api/sync`.
pub async fn signed_in_person(
    req: &Request,
    env: &Env,
    database: &D1Database,
) -> Result<(UserId, Row), ApiError> {
    let user = signed_in_user(req, env)?;
    let rows = db::run(database, &session::read_person(user.as_str())).await?;
    let person = rows.into_iter().next().ok_or(ApiError::SignedOut)?;
    Ok((user, person))
}

/// Who is signed in, for a route that's only for the people who run Gritleaf.
pub async fn signed_in_host(
    req: &Request,
    env: &Env,
    database: &D1Database,
) -> Result<UserId, ApiError> {
    let (user, person) = signed_in_person(req, env, database).await?;
    if !is_host(env, &person) {
        return Err(ApiError::NotAllowed);
    }
    Ok(user)
}

/// Is this person in the `ALLOWED_EMAILS` setting? They run Gritleaf, and can invite others.
fn is_host(env: &Env, person: &Row) -> bool {
    let email = person.get("email").and_then(|email| email.as_str());
    email.is_some_and(|email| is_invited(&invite_list(env), email))
}

/// May this person use Gritleaf? Asked again on each refresh: an invite can be taken back.
pub fn may_use(env: &Env, person: &Row) -> bool {
    let joined = person.get("invited_at").is_some_and(|at| at.is_string());
    joined || is_host(env, person)
}

/// Seconds since 1970.
pub fn now() -> i64 {
    (Date::now().as_millis() / 1000) as i64
}

fn new_secret() -> worker::Result<String> {
    Ok(random_text(&google_keys::random::<32>()?))
}

fn access_key(env: &Env) -> worker::Result<AccessKey> {
    AccessKey::new(&env.secret("SESSION_SECRET")?.to_string())
        .ok_or_else(|| Error::RustError("SESSION_SECRET is too short".into()))
}

/// Without a list, nobody is on it.
fn invite_list(env: &Env) -> String {
    env.secret("ALLOWED_EMAILS")
        .map(|list| list.to_string())
        .unwrap_or_default()
}

fn text_of(rows: &[Row], column: &str) -> worker::Result<String> {
    rows.first()
        .and_then(|row| row.get(column)?.as_str())
        .map(String::from)
        .ok_or_else(|| Error::RustError(format!("no {column} in the answer")))
}

fn cookie(req: &Request, name: &str) -> worker::Result<Option<String>> {
    let all = req.headers().get("cookie")?.unwrap_or_default();
    Ok(all
        .split(';')
        .filter_map(|c| c.trim().split_once('='))
        .find(|(n, _)| *n == name)
        .map(|(_, value)| value.to_string()))
}

fn set_cookie(
    req: &Request,
    res: &mut Response,
    name: &str,
    value: &str,
    seconds: i64,
) -> worker::Result<()> {
    // Safari doesn't take Secure cookies from http://localhost.
    let host = req.url()?.host_str().unwrap_or_default().to_string();
    let secure = if host == "localhost" || host == "127.0.0.1" {
        ""
    } else {
        "; Secure"
    };
    res.headers_mut().append(
        "set-cookie",
        &format!(
            "{name}={value}; Path=/api/auth; Max-Age={seconds}; HttpOnly; SameSite=Strict{secure}"
        ),
    )
}
