//! Reading what a request sent.

use serde::de::DeserializeOwned;
use worker::Request;

use crate::error::ApiError;

/// The request's JSON, if it's no longer than `max` bytes and has the right shape.
pub async fn read<T: DeserializeOwned>(req: &mut Request, max: usize) -> Result<T, ApiError> {
    let text = req.text().await?;
    if text.len() > max {
        return Err(ApiError::BadRequest);
    }
    serde_json::from_str(&text).map_err(|_| ApiError::BadRequest)
}
