//! Runs the statements that `getfit-core` makes on D1.

use getfit_core::store::{Row, Statement};
use serde_json::Value;
use worker::{D1Database, D1PreparedStatement, Result, wasm_bindgen::JsValue};

fn prepare(db: &D1Database, s: &Statement) -> Result<D1PreparedStatement> {
    let params: Vec<JsValue> = s
        .params
        .iter()
        .map(|p| match p {
            Value::String(text) => JsValue::from_str(text),
            Value::Number(n) => n.as_f64().map_or(JsValue::NULL, JsValue::from_f64),
            // Statements hold only text, numbers and null.
            _ => JsValue::NULL,
        })
        .collect();
    db.prepare(&s.sql).bind(&params)
}

/// Runs one statement and returns its rows.
pub async fn run(db: &D1Database, s: &Statement) -> Result<Vec<Row>> {
    prepare(db, s)?.all().await?.results()
}

/// Runs all of them, or none if one fails, with nobody else's writes in between.
/// Returns the rows of each.
pub async fn run_all(db: &D1Database, statements: &[Statement]) -> Result<Vec<Vec<Row>>> {
    let prepared = statements
        .iter()
        .map(|s| prepare(db, s))
        .collect::<Result<_>>()?;
    db.batch(prepared)
        .await?
        .iter()
        .map(|done| done.results())
        .collect()
}
