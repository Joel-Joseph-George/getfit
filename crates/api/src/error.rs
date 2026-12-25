//! Every way a request can fail, and what the client sees for each.

use serde::Serialize;
use worker::{Response, console_error};

pub enum ApiError {
    NotFound,
    MethodNotAllowed,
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
