//! Reading and saving one person's rows (#36).
//!
//! This is the only place that writes SQL for user data. Every function takes a
//! [`UserId`], and every statement it makes is limited to that user, so a route
//! can't forget to. Rows come from devices, so nothing in them is trusted: a
//! `user_id` inside a row is ignored, and unknown fields and wrong types are refused.
//!
//! Nothing here talks to a database. It returns the SQL text and the values to bind,
//! which the Worker hands to D1 and the tests run on a real SQLite.

use serde_json::{Map, Value};

pub type Row = Map<String, Value>;

/// Who is asking. Make one only from a verified sign-in, never from anything
/// else in a request.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UserId(String);

impl UserId {
    pub fn from_verified_sign_in(id: impl Into<String>) -> Self {
        Self(id.into())
    }
}

/// What a column holds.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Text,
    Real,
    /// A whole number.
    Int,
    /// Stored as 0 or 1.
    Bool,
    /// A list or object, stored as JSON text.
    Json,
}
use Kind::{Bool, Int, Json, Real, Text};

#[derive(Debug, PartialEq, Eq)]
pub struct Column {
    pub name: &'static str,
    pub kind: Kind,
    pub required: bool,
}

const fn must(name: &'static str, kind: Kind) -> Column {
    Column {
        name,
        kind,
        required: true,
    }
}
const fn may(name: &'static str, kind: Kind) -> Column {
    Column {
        name,
        kind,
        required: false,
    }
}

/// The columns that every table has, next to `user_id`.
const BASE: [Column; 4] = [
    must("id", Text),
    must("created_at", Text),
    must("updated_at", Text),
    must("deleted", Bool),
];

/// A table of user data. Get one with [`table`], so its name is never text from a request.
#[derive(Debug, PartialEq, Eq)]
pub struct Table {
    pub name: &'static str,
    /// Its own columns, without the ones that every table has.
    fields: &'static [Column],
}

impl Table {
    pub fn columns(&self) -> impl Iterator<Item = &Column> {
        BASE.iter().chain(self.fields)
    }
}

/// Every table, in step with the newest migration in `crates/api/migrations`.
pub const TABLES: &[Table] = &[
    Table {
        name: "profile",
        fields: &[
            may("sex", Text),
            may("birth_date", Text),
            may("height_cm", Real),
            may("activity_level", Text),
            may("goal", Text),
            may("target_weight_kg", Real),
            may("units", Text),
            may("macro_targets", Json),
            may("targets_custom", Bool),
            may("meal_slots", Json),
        ],
    },
    Table {
        name: "weight_entry",
        fields: &[
            must("date", Text),
            must("weight_kg", Real),
            may("note", Text),
        ],
    },
    Table {
        name: "measurement",
        fields: &[must("date", Text), must("kind", Text), must("value", Real)],
    },
    Table {
        name: "workout_template",
        fields: &[must("name", Text), must("exercises", Json)],
    },
    Table {
        name: "workout_session",
        fields: &[
            must("started_at", Text),
            may("ended_at", Text),
            may("template_id", Text),
            may("notes", Text),
            may("exercise_ids", Json),
        ],
    },
    Table {
        name: "workout_set",
        fields: &[
            must("session_id", Text),
            must("exercise_id", Text),
            must("order", Int),
            must("weight_kg", Real),
            must("reps", Int),
            may("rpe", Real),
            must("is_warmup", Bool),
            may("rest_s", Real),
            may("set_type", Text),
        ],
    },
    Table {
        name: "food_log",
        fields: &[
            must("date", Text),
            must("meal", Text),
            must("food_id", Text),
            must("name", Text),
            must("nutrition", Json),
            must("grams", Real),
            may("portion_name", Text),
            may("portion_count", Real),
        ],
    },
    Table {
        name: "custom_food",
        fields: &[
            must("name", Text),
            must("per_100g", Json),
            may("portion", Json),
            may("per", Text),
        ],
    },
    Table {
        name: "custom_exercise",
        fields: &[
            must("name", Text),
            must("equipment", Json),
            may("level", Text),
            must("primary_muscles", Json),
            must("secondary_muscles", Json),
            must("instructions", Json),
        ],
    },
    Table {
        name: "custom_recipe",
        fields: &[
            must("name", Text),
            must("servings", Real),
            may("cooked_g", Real),
        ],
    },
    Table {
        name: "recipe_ingredient",
        fields: &[
            must("recipe_id", Text),
            must("food_id", Text),
            must("order", Int),
            must("grams", Real),
            may("portion_name", Text),
            may("portion_count", Real),
            must("name", Text),
            must("per_100g", Json),
        ],
    },
];

pub fn table(name: &str) -> Option<&'static Table> {
    TABLES.iter().find(|t| t.name == name)
}

/// SQL and the values for its `?1`, `?2`…
#[derive(Debug, PartialEq)]
pub struct Statement {
    pub sql: String,
    /// Only text, numbers and null: what SQLite can hold.
    pub params: Vec<Value>,
}

/// Why a row was refused. The text is safe to send back: it has no values in it.
#[derive(Debug, PartialEq, Eq)]
pub enum RowError {
    UnknownField,
    Missing(&'static str),
    WrongType(&'static str),
}

impl std::fmt::Display for RowError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::UnknownField => write!(f, "the row has a field this table doesn't"),
            Self::Missing(name) => write!(f, "{name} is missing"),
            Self::WrongType(name) => write!(f, "{name} has the wrong type"),
        }
    }
}
impl std::error::Error for RowError {}

/// `"id", "created_at", …`, quoted because `order` is an SQL word.
fn names(table: &Table) -> String {
    let quoted: Vec<_> = table.columns().map(|c| format!("\"{}\"", c.name)).collect();
    quoted.join(", ")
}

/// All of the user's rows in one table, deleted ones too, oldest first.
pub fn list(user: &UserId, table: &Table) -> Statement {
    Statement {
        sql: format!(
            "SELECT {} FROM {} WHERE user_id = ?1 ORDER BY id",
            names(table),
            table.name
        ),
        params: vec![user.0.clone().into()],
    }
}

/// One of the user's rows. Someone else's row looks the same as no row.
pub fn get(user: &UserId, table: &Table, id: &str) -> Statement {
    Statement {
        sql: format!(
            "SELECT {} FROM {} WHERE user_id = ?1 AND id = ?2",
            names(table),
            table.name
        ),
        params: vec![user.0.clone().into(), id.into()],
    }
}

/// Adds a row, or replaces the user's own row with the same id. Deleting is
/// saving with `deleted: true`.
pub fn save(user: &UserId, table: &Table, row: &Row) -> Result<Statement, RowError> {
    // The device sends its own user_id along; whose row it is comes from `user`.
    let known = |name: &str| name == "user_id" || table.columns().any(|c| c.name == name);
    if !row.keys().all(|name| known(name)) {
        return Err(RowError::UnknownField);
    }
    let mut params = vec![user.0.clone().into()];
    for column in table.columns() {
        params.push(to_sql(column, row.get(column.name))?);
    }
    let slots: Vec<_> = (1..=params.len()).map(|n| format!("?{n}")).collect();
    let updates: Vec<_> = table
        .columns()
        .filter(|c| c.name != "id")
        .map(|c| format!("\"{0}\" = excluded.\"{0}\"", c.name))
        .collect();
    Ok(Statement {
        sql: format!(
            "INSERT INTO {} (user_id, {}) VALUES ({}) ON CONFLICT (user_id, id) DO UPDATE SET {}",
            table.name,
            names(table),
            slots.join(", "),
            updates.join(", ")
        ),
        params,
    })
}

/// A value from a device, checked and in the form SQLite stores.
fn to_sql(column: &Column, value: Option<&Value>) -> Result<Value, RowError> {
    let value = match value {
        None | Some(Value::Null) if column.required => return Err(RowError::Missing(column.name)),
        None | Some(Value::Null) => return Ok(Value::Null),
        Some(value) => value,
    };
    let stored = match column.kind {
        Text => value.as_str().map(Value::from),
        Real => value.as_f64().map(Value::from),
        // JavaScript has one number type, so a whole number may arrive as 8.0.
        Int => value
            .as_f64()
            .filter(|n| n.fract() == 0.0 && n.abs() < 9e15)
            .map(|n| Value::from(n as i64)),
        Bool => value.as_bool().map(|b| Value::from(i64::from(b))),
        Json => (value.is_array() || value.is_object()).then(|| Value::from(value.to_string())),
    };
    stored.ok_or(RowError::WrongType(column.name))
}

/// A row from the database in the form the devices use: true/false and lists are
/// back, and empty columns are left out. `None` means the database holds something
/// that [`save`] could not have written.
pub fn to_device(table: &Table, mut stored: Row) -> Option<Row> {
    let mut row = Row::new();
    for column in table.columns() {
        let value = stored.remove(column.name)?;
        if value.is_null() {
            continue;
        }
        let value = match column.kind {
            Text | Real | Int => value,
            // D1 hands every number to the Worker as a float.
            Bool => Value::from(value.as_f64()? != 0.0),
            Json => serde_json::from_str(value.as_str()?).ok()?,
        };
        row.insert(column.name.into(), value);
    }
    Some(row)
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::{Connection, params_from_iter, types::ValueRef};
    use serde_json::json;
    use std::collections::BTreeSet;

    /// One full row for each table, the same file the app's own test checks.
    const SAMPLES: &str = include_str!("../fixtures/rows.json");

    /// A new database with every migration applied and two people in it.
    fn database() -> Connection {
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
        db.execute_batch("INSERT INTO user VALUES ('a', '2026'), ('b', '2026')")
            .unwrap();
        db
    }

    fn user(id: &str) -> UserId {
        UserId::from_verified_sign_in(id)
    }

    fn sample(table: &Table) -> Row {
        let mut all: Map<String, Value> = serde_json::from_str(SAMPLES).unwrap();
        match all.remove(table.name) {
            Some(Value::Object(row)) => row,
            _ => panic!("fixtures/rows.json has no row for {}", table.name),
        }
    }

    fn bind(params: &[Value]) -> impl rusqlite::Params {
        params_from_iter(params.iter().map(|p| match p {
            Value::Null => rusqlite::types::Value::Null,
            Value::String(s) => s.clone().into(),
            Value::Number(n) if n.is_i64() => n.as_i64().unwrap().into(),
            Value::Number(n) => n.as_f64().unwrap().into(),
            other => panic!("SQLite can't hold {other}"),
        }))
    }

    fn write(db: &Connection, s: &Statement) {
        db.execute(&s.sql, bind(&s.params)).unwrap();
    }

    fn read(db: &Connection, table: &Table, s: &Statement) -> Vec<Row> {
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
        rows.unwrap()
            .map(|r| to_device(table, r.unwrap()).unwrap())
            .collect()
    }

    #[test]
    fn the_tables_here_are_the_ones_in_the_database() {
        let db = database();
        let mut query = db
            .prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name <> 'user'")
            .unwrap();
        let real: BTreeSet<String> = query
            .query_map([], |r| r.get(0))
            .unwrap()
            .map(Result::unwrap)
            .collect();
        assert_eq!(real, TABLES.iter().map(|t| t.name.into()).collect());

        for table in TABLES {
            let mut query = db
                .prepare("SELECT name, type, \"notnull\" FROM pragma_table_info(?1)")
                .unwrap();
            let real: BTreeSet<(String, String, bool)> = query
                .query_map([table.name], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
                .unwrap()
                .map(Result::unwrap)
                .collect();
            let mut ours: BTreeSet<_> = table
                .columns()
                .map(|c| {
                    let kind = match c.kind {
                        Text | Json => "TEXT",
                        Real => "REAL",
                        Int | Bool => "INTEGER",
                    };
                    (c.name.into(), kind.into(), c.required)
                })
                .collect();
            ours.insert(("user_id".into(), "TEXT".into(), true));
            assert_eq!(real, ours, "{}", table.name);
        }
    }

    #[test]
    fn a_full_row_comes_back_the_same() {
        let db = database();
        for table in TABLES {
            let row = sample(table);
            for column in table.columns() {
                assert!(
                    row.contains_key(column.name),
                    "{} {}",
                    table.name,
                    column.name
                );
            }
            write(&db, &save(&user("a"), table, &row).unwrap());
            assert_eq!(read(&db, table, &list(&user("a"), table)), [row]);
        }
    }

    #[test]
    fn one_user_cannot_see_or_change_the_rows_of_another() {
        let db = database();
        for table in TABLES {
            let row = sample(table);
            let id = row["id"].as_str().unwrap();
            write(&db, &save(&user("a"), table, &row).unwrap());

            assert!(read(&db, table, &list(&user("b"), table)).is_empty());
            assert!(read(&db, table, &get(&user("b"), table, id)).is_empty());

            // B saves over the same id, and even claims to be A.
            let mut attack = row.clone();
            attack.insert("user_id".into(), json!("a"));
            attack.insert("deleted".into(), json!(true));
            write(&db, &save(&user("b"), table, &attack).unwrap());

            assert_eq!(read(&db, table, &get(&user("a"), table, id)), [row]);
            let theirs = read(&db, table, &list(&user("b"), table));
            assert_eq!(theirs.len(), 1);
            assert_eq!(theirs[0]["deleted"], json!(true));
        }
    }

    #[test]
    fn deleting_a_user_deletes_only_their_rows() {
        let db = database();
        for table in TABLES {
            for who in ["a", "b"] {
                write(&db, &save(&user(who), table, &sample(table)).unwrap());
            }
        }
        db.execute("DELETE FROM user WHERE id = 'a'", []).unwrap();
        for table in TABLES {
            assert!(read(&db, table, &list(&user("a"), table)).is_empty());
            assert_eq!(read(&db, table, &list(&user("b"), table)).len(), 1);
        }
    }

    #[test]
    fn saving_again_replaces_the_row_and_clears_what_was_left_out() {
        let db = database();
        let weights = table("weight_entry").unwrap();
        let mut row = sample(weights);
        write(&db, &save(&user("a"), weights, &row).unwrap());
        row.insert("weight_kg".into(), json!(75.5));
        row.remove("note");
        write(&db, &save(&user("a"), weights, &row).unwrap());
        assert_eq!(read(&db, weights, &list(&user("a"), weights)), [row]);
    }

    #[test]
    fn a_row_with_anything_wrong_is_refused() {
        let sets = table("workout_set").unwrap();
        let with = |name: &str, value: Value| {
            let mut row = sample(sets);
            row.insert(name.into(), value);
            save(&user("a"), sets, &row).map(|s| s.params)
        };
        assert_eq!(with("admin", json!(true)), Err(RowError::UnknownField));
        assert_eq!(with("reps", json!(null)), Err(RowError::Missing("reps")));
        assert_eq!(with("reps", json!(8.5)), Err(RowError::WrongType("reps")));
        assert_eq!(with("reps", json!("8")), Err(RowError::WrongType("reps")));
        assert_eq!(
            with("deleted", json!(1)),
            Err(RowError::WrongType("deleted"))
        );
        assert_eq!(with("id", json!(["x"])), Err(RowError::WrongType("id")));
        assert_eq!(with("reps", json!(8.0)), with("reps", json!(8)));

        let templates = table("workout_template").unwrap();
        let mut row = sample(templates);
        row.insert("exercises".into(), json!("[]"));
        let refused = save(&user("a"), templates, &row).unwrap_err();
        assert_eq!(refused.to_string(), "exercises has the wrong type");
        row.remove("exercises");
        let refused = save(&user("a"), templates, &row).unwrap_err();
        assert_eq!(refused.to_string(), "exercises is missing");
        assert!(RowError::UnknownField.to_string().contains("field"));
    }

    #[test]
    fn only_known_tables_can_be_named() {
        assert_eq!(table("food_log").unwrap().name, "food_log");
        assert_eq!(table("user"), None);
        assert_eq!(table("food_log; DROP TABLE user"), None);
    }

    #[test]
    fn damaged_rows_are_noticed() {
        let foods = table("custom_food").unwrap();
        assert_eq!(to_device(foods, Row::new()), None);
        let mut stored = sample(foods);
        stored.insert("deleted".into(), json!(0));
        stored.insert("per_100g".into(), json!("{broken"));
        assert_eq!(to_device(foods, stored), None);
    }
}
