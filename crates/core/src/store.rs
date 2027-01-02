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

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// What a column holds.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Text,
    /// `2026-12-25T06:00:00.000Z`, exactly as JavaScript writes it. With one form only,
    /// comparing the text compares the times.
    Time,
    Real,
    /// A whole number.
    Int,
    /// Stored as 0 or 1.
    Bool,
    /// A list or object, stored as JSON text.
    Json,
}
use Kind::{Bool, Int, Json, Real, Text, Time};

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
    must("created_at", Time),
    must("updated_at", Time),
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
            may("target_weight_on", Text),
            may("units", Text),
            may("macro_targets", Json),
            may("targets_custom", Bool),
            may("meal_slots", Json),
            may("water_goal_ml", Real),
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
            may("barcode", Text),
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
    Table {
        name: "saved_meal",
        fields: &[must("name", Text), must("items", Json)],
    },
    Table {
        name: "skipped_meal",
        fields: &[must("date", Text), must("meal", Text), must("kcal", Real)],
    },
    Table {
        name: "water_log",
        fields: &[must("date", Text), must("ml", Real)],
    },
    Table {
        name: "exercise_note",
        fields: &[must("exercise_id", Text), must("note", Text)],
    },
    // The server writes these (`health.rs`); a device only reads and removes them.
    Table {
        name: "health_day",
        fields: &[
            must("date", Text),
            may("steps", Int),
            may("active_kcal", Real),
            may("exercise_min", Real),
            may("resting_hr", Real),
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

/// The user's rows that changed after `version`, deleted ones too, in the order
/// they were saved. The last column is the row's own version.
pub fn changed_since(user: &UserId, table: &Table, version: i64, limit: usize) -> Statement {
    Statement {
        sql: format!(
            "SELECT {}, version FROM {} WHERE user_id = ?1 AND version > ?2 \
             ORDER BY version LIMIT ?3",
            names(table),
            table.name
        ),
        params: vec![user.0.clone().into(), version.into(), limit.into()],
    }
}

/// A row from a device that passed every check, as the values of `Table::columns`.
#[derive(Debug, Clone, PartialEq)]
pub struct CheckedRow(Vec<Value>);

pub fn check(table: &Table, row: &Row) -> Result<CheckedRow, RowError> {
    // The device sends its own user_id along; whose row it is comes from the sign-in.
    let known = |name: &str| name == "user_id" || table.columns().any(|c| c.name == name);
    if !row.keys().all(|name| known(name)) {
        return Err(RowError::UnknownField);
    }
    let values: Result<_, _> = table
        .columns()
        .map(|column| to_sql(column, row.get(column.name)))
        .collect();
    values.map(CheckedRow)
}

/// Reserves the next `count` versions. Run it before the `save_all`s that use
/// them, in the same transaction.
pub fn reserve_versions(user: &UserId, count: usize) -> Statement {
    Statement {
        sql: "UPDATE user SET version = version + ?2 WHERE id = ?1".into(),
        params: vec![user.0.clone().into(), count.into()],
    }
}

/// Saves rows of one table, each with its place (1, 2…) among the `count` versions
/// just reserved. A row that's older than the one already stored is skipped.
///
/// It's one statement however many rows there are, because D1 limits how many a
/// request may run: the rows go in as one JSON text, which SQLite unpacks.
pub fn save_all(
    user: &UserId,
    table: &Table,
    count: usize,
    rows: &[(usize, CheckedRow)],
) -> Statement {
    // [[place, id, created_at, …], …]
    let packed: Vec<Value> = rows
        .iter()
        .map(|(place, row)| {
            let mut values = vec![Value::from(*place)];
            values.extend(row.0.iter().cloned());
            Value::from(values)
        })
        .collect();
    let picks: Vec<_> = (1..=table.columns().count())
        .map(|i| format!("r.value ->> {i}"))
        .collect();
    let updates: Vec<_> = table
        .columns()
        .map(|c| c.name)
        .filter(|name| *name != "id")
        .chain(["version"])
        .map(|name| format!("\"{name}\" = excluded.\"{name}\""))
        .collect();
    Statement {
        // "WHERE true" is there for SQLite's parser: without it, ON reads as part of a join.
        sql: format!(
            "INSERT INTO {0} (user_id, {1}, version) \
             SELECT ?1, {2}, (SELECT version FROM user WHERE id = ?1) - ?3 + (r.value ->> 0) \
             FROM json_each(?2) AS r WHERE true \
             ON CONFLICT (user_id, id) DO UPDATE SET {3} \
             WHERE excluded.updated_at >= {0}.updated_at",
            table.name,
            names(table),
            picks.join(", "),
            updates.join(", ")
        ),
        params: vec![
            user.0.clone().into(),
            Value::from(packed).to_string().into(),
            count.into(),
        ],
    }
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
        Time => value.as_str().filter(|t| is_time(t)).map(Value::from),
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

/// Whether the text has the form of `Date.toISOString()`. The digits aren't checked
/// further: a 99th month would sort wrongly, and only in that person's own data.
pub fn is_time(text: &str) -> bool {
    const FORM: &[u8] = b"0000-00-00T00:00:00.000Z";
    text.len() == FORM.len()
        && text.bytes().zip(FORM).all(|(c, form)| match form {
            b'0' => c.is_ascii_digit(),
            _ => c == *form,
        })
}

/// A row from the database in the form the devices use: true/false and lists are
/// back, and empty columns are left out. `None` means the database holds something
/// that [`save_all`] could not have written.
pub fn to_device(table: &Table, mut stored: Row) -> Option<Row> {
    let mut row = Row::new();
    for column in table.columns() {
        let value = stored.remove(column.name)?;
        if value.is_null() {
            continue;
        }
        let value = match column.kind {
            Text | Time | Real | Int => value,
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
    use crate::test_db::{database, read, sample, user, write};
    use rusqlite::Connection;
    use serde_json::json;
    use std::collections::BTreeSet;

    fn save(db: &Connection, who: &str, table: &Table, row: &Row) {
        let row = check(table, row).unwrap();
        write(db, &reserve_versions(&user(who), 1));
        write(db, &save_all(&user(who), table, 1, &[(1, row)]));
    }

    /// All of a person's rows in a table.
    fn rows(db: &Connection, who: &str, table: &Table) -> Vec<Row> {
        read(db, table, &changed_since(&user(who), table, 0, 1000))
    }

    #[test]
    fn the_tables_here_are_the_ones_in_the_database() {
        let db = database();
        let mut query = db
            .prepare(
                "SELECT name FROM sqlite_schema WHERE type = 'table' \
                 AND name NOT IN ('user', 'auth_session', 'push_device', 'push_pass', \
                 'health_key', 'invite', 'feedback')",
            )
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
                        Text | Time | Json => "TEXT",
                        Real => "REAL",
                        Int | Bool => "INTEGER",
                    };
                    (c.name.into(), kind.into(), c.required)
                })
                .collect();
            ours.insert(("user_id".into(), "TEXT".into(), true));
            ours.insert(("version".into(), "INTEGER".into(), true));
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
            save(&db, "a", table, &row);
            assert_eq!(rows(&db, "a", table), [row]);
        }
    }

    #[test]
    fn one_user_cannot_see_or_change_the_rows_of_another() {
        let db = database();
        for table in TABLES {
            let row = sample(table);
            save(&db, "a", table, &row);

            assert!(rows(&db, "b", table).is_empty());

            // B saves over the same id, and even claims to be A.
            let mut attack = row.clone();
            attack.insert("user_id".into(), json!("a"));
            attack.insert("deleted".into(), json!(true));
            save(&db, "b", table, &attack);

            assert_eq!(rows(&db, "a", table), [row]);
            let theirs = rows(&db, "b", table);
            assert_eq!(theirs.len(), 1);
            assert_eq!(theirs[0]["deleted"], json!(true));
        }
    }

    #[test]
    fn deleting_a_user_deletes_only_their_rows() {
        let db = database();
        for table in TABLES {
            for who in ["a", "b"] {
                save(&db, who, table, &sample(table));
            }
        }
        db.execute("DELETE FROM user WHERE id = 'a'", []).unwrap();
        for table in TABLES {
            assert!(rows(&db, "a", table).is_empty());
            assert_eq!(rows(&db, "b", table).len(), 1);
        }
    }

    #[test]
    fn saving_again_replaces_the_row_and_clears_what_was_left_out() {
        let db = database();
        let weights = table("weight_entry").unwrap();
        let mut row = sample(weights);
        save(&db, "a", weights, &row);
        row.insert("weight_kg".into(), json!(75.5));
        row.remove("note");
        save(&db, "a", weights, &row);
        assert_eq!(rows(&db, "a", weights), [row]);
    }

    #[test]
    fn a_row_with_anything_wrong_is_refused() {
        let sets = table("workout_set").unwrap();
        let with = |name: &str, value: Value| {
            let mut row = sample(sets);
            row.insert(name.into(), value);
            check(sets, &row)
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
        let bad_time = Err(RowError::WrongType("updated_at"));
        assert_eq!(with("updated_at", json!("2026-12-25")), bad_time);
        assert_eq!(
            with("updated_at", json!("2026-12-25T06:00:00.000+")),
            bad_time
        );
        assert_eq!(with("reps", json!(8.0)), with("reps", json!(8)));

        let templates = table("workout_template").unwrap();
        let mut row = sample(templates);
        row.insert("exercises".into(), json!("[]"));
        let refused = check(templates, &row).unwrap_err();
        assert_eq!(refused.to_string(), "exercises has the wrong type");
        row.remove("exercises");
        let refused = check(templates, &row).unwrap_err();
        assert_eq!(refused.to_string(), "exercises is missing");
        assert!(RowError::UnknownField.to_string().contains("field"));
    }

    #[test]
    fn an_older_row_does_not_replace_a_newer_one() {
        let db = database();
        let weights = table("weight_entry").unwrap();
        let new = sample(weights);
        let mut old = new.clone();
        old.insert("updated_at".into(), json!("2026-12-24T00:00:00.000Z"));
        old.insert("weight_kg".into(), json!(1.5));
        save(&db, "a", weights, &new);
        save(&db, "a", weights, &old);
        assert_eq!(rows(&db, "a", weights), [new]);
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
