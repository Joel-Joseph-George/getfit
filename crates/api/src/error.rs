//! Every way a request can fail, and what the client sees for each.

use serde::Serialize;
use worker::{Response, console_error};

pub enum ApiError {
    NotFound,
    MethodNotAllowed,
    BadRequest,
    /// No sign-in, or one that has ended. The app then shows the sign-in button.
    SignedOut,
    /// Google's token isn't good. The reason is logged.
    SignInFailed(&'static str),
    NotInvited,
    /// The invite link is too old, used up, stopped or damaged.
    InviteOver,
    /// Only the people who run Gritleaf can do this.
    NotAllowed,
    /// The shortcut's key was replaced or removed, or was copied wrong.
    UnknownKey,
    /// The shortcut sent something that isn't dates and values.
    BadHealthData,
    UnconfirmedEmail,
    TooManyRequests,
    /// Google's keys can't be fetched, so nobody can be checked.
    GoogleUnavailable(worker::Error),
    /// The database can't be reached or has no tables yet.
    DatabaseUnavailable(worker::Error),
    /// Anything unexpected. The cause is logged, never sent to the client.
    Internal(worker::Error),
}

/// Lets handlers use `?` on calls into the `worker` crate.
impl From<worker::Error> for ApiError {
    fn from(cause: worker::Error) -> Self {
        Self::Internal(cause)
    }
}

/// `{"error":{"code":"not_found","message":"…"}}`. Clients act on `code`; `message` is for people.
#[derive(Serialize)]
struct Body {
    error: Detail,
}

#[derive(Serialize)]
struct Detail {
    code: &'static str,
    message: &'static str,
}

impl ApiError {
    pub fn into_response(self) -> worker::Result<Response> {
        let (status, code, message) = match self {
            Self::NotFound => (404, "not_found", "There's nothing at this address."),
            Self::MethodNotAllowed => (
                405,
                "method_not_allowed",
                "This address doesn't take that method.",
            ),
            Self::BadRequest => (400, "bad_request", "That request isn't right."),
            Self::SignedOut => (401, "signed_out", "Sign in first."),
            Self::SignInFailed(why) => {
                console_error!("sign-in refused: {why}");
                (401, "sign_in_failed", "Google sign-in didn't work.")
            }
            Self::NotInvited => (403, "not_invited", "This account isn't invited."),
            Self::InviteOver => (403, "invite_over", "This invite doesn't work any more."),
            Self::NotAllowed => (403, "not_allowed", "This account can't do that."),
            // A person sees these two in the Shortcuts app.
            Self::UnknownKey => (
                401,
                "unknown_key",
                "This key doesn't work. Make a new one in Gritleaf and put it in the shortcut.",
            ),
            Self::BadHealthData => (
                400,
                "bad_health_data",
                "The shortcut sent something Gritleaf can't read. Set it up again from the app.",
            ),
            Self::UnconfirmedEmail => (
                403,
                "unconfirmed_email",
                "Sign in with a Gmail or Google Workspace address.",
            ),
            Self::TooManyRequests => (429, "too_many_requests", "Wait a minute, then try again."),
            Self::GoogleUnavailable(cause) => {
                console_error!("google unavailable: {cause}");
                (503, "google_unavailable", "Google can't be reached.")
            }
            Self::DatabaseUnavailable(cause) => {
                console_error!("database unavailable: {cause}");
                (503, "database_unavailable", "The database isn't ready.")
            }
            Self::Internal(cause) => {
                console_error!("internal error: {cause}");
                (500, "internal", "Something went wrong.")
            }
        };
        let body = Body {
            error: Detail { code, message },
        };
        Ok(Response::from_json(&body)?.with_status(status))
    }
}
