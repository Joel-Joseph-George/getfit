//! For tests: a real SQLite with the real migrations, used the way the Worker uses D1.

use crate::store::{Row, Statement, Table, UserId, to_device};
use rusqlite::{Connection, params_from_iter, types::ValueRef};
use serde_json::{Map, Value};

/// One full row for each table, the same file the app's own test checks.
const SAMPLES: &str = include_str!("../fixtures/rows.json");

/// A new database with every migration applied and two people in it.
pub fn database() -> Connection {
    let db = Connection::open_in_memory().unwrap();
    // D1 always enforces foreign keys.
    db.pragma_update(None, "foreign_keys", true).unwrap();
    let folder = concat!(env!("CARGO_MANIFEST_DIR"), "/../api/migrations");
    let mut files: Vec<_> = std::fs::read_dir(folder)
        .unwrap()
        .map(|f| f.unwrap().path())
        .collect();
    files.sort();
    for file in files {
        db.execute_batch(&std::fs::read_to_string(file).unwrap())
            .unwrap();
    }
    db.execute_batch("INSERT INTO user (id, created_at) VALUES ('a', '2026'), ('b', '2026')")
        .unwrap();
    db
}

/// 64 random letters and digits, for keys and nonces: tests hold no fixed ones.
pub fn random_secret() -> String {
    use std::hash::{BuildHasher, RandomState};
    (0..4)
        .map(|i| format!("{:016x}", RandomState::new().hash_one(i)))
        .collect()
}

pub fn user(id: &str) -> UserId {
    UserId::from_verified_sign_in(id)
}

pub fn sample(table: &Table) -> Row {
    let mut all: Map<String, Value> = serde_json::from_str(SAMPLES).unwrap();
    match all.remove(table.name) {
        Some(Value::Object(row)) => row,
        _ => panic!("fixtures/rows.json has no row for {}", table.name),
    }
}

pub fn bind(params: &[Value]) -> impl rusqlite::Params {
    params_from_iter(params.iter().map(|p| match p {
        Value::Null => rusqlite::types::Value::Null,
        Value::String(s) => s.clone().into(),
        Value::Number(n) if n.is_i64() => n.as_i64().unwrap().into(),
        Value::Number(n) => n.as_f64().unwrap().into(),
        other => panic!("SQLite can't hold {other}"),
    }))
}

pub fn write(db: &Connection, s: &Statement) {
    db.execute(&s.sql, bind(&s.params)).unwrap();
}

/// The rows as the database returns them, by column name.
pub fn read_raw(db: &Connection, s: &Statement) -> Vec<Row> {
    let mut query = db.prepare(&s.sql).unwrap();
    let names: Vec<String> = query.column_names().map(String::from).collect();
    let rows = query.query_map(bind(&s.params), |r| {
        let value = |i| match r.get_ref_unwrap(i) {
            ValueRef::Null => Value::Null,
            ValueRef::Integer(n) => n.into(),
            ValueRef::Real(n) => n.into(),
            ValueRef::Text(t) => String::from_utf8_lossy(t).into(),
            ValueRef::Blob(_) => panic!("no table has blobs"),
        };
        Ok(names
            .iter()
            .enumerate()
            .map(|(i, n)| (n.clone(), value(i)))
            .collect())
    });
    rows.unwrap().map(Result::unwrap).collect()
}

/// The rows as a device gets them.
pub fn read(db: &Connection, table: &Table, s: &Statement) -> Vec<Row> {
    read_raw(db, s)
        .into_iter()
        .map(|r| to_device(table, r).unwrap())
        .collect()
}
