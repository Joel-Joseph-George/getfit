//! Keeping a person's devices the same (#38), in one request:
//!
//! 1. The device sends its changes and the last version it has seen.
//! 2. The server saves them. When two devices changed the same row, the one with
//!    the later `updated_at` stays; a deletion counts as a change like any other.
//! 3. The server answers with every row that changed after that version.
//!
//! Sending the same changes again (after a lost answer) does no harm: they are the
//! same rows, or older than what another device has saved since.
//!
//! Like `store`, this only prepares SQL. The caller runs all the statements of a
//! [`Plan`] in one transaction (a D1 batch), so two devices never see half a sync.

use crate::store::{
    CheckedRow, Row, Statement, TABLES, UserId, changed_since, check, reserve_versions, save_all,
    table, to_device,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;

/// The most changes in one request. A device with more sends them in turns.
pub const MAX_PUSH: usize = 200;
/// The most rows in one answer. `more` tells the device to ask again.
pub const MAX_PULL: usize = 200;

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Request {
    /// The `cursor` of the last answer; 0 on a new device.
    pub cursor: i64,
    /// Oldest first, as in the device's outbox.
    pub changes: Vec<Change>,
}

/// One row as it is now.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Change {
    pub table: String,
    pub row: Row,
}

/// A change that was not saved. Trying again won't help, so the device can stop.
#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct Refused {
    /// Its place in `changes`, from 0.
    pub index: usize,
    pub reason: String,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Answer {
    pub cursor: i64,
    pub changes: Vec<Change>,
    /// There is more to fetch: ask again with the new cursor.
    pub more: bool,
    pub refused: Vec<Refused>,
}

#[derive(Debug, PartialEq, Eq)]
pub enum SyncError {
    TooManyChanges,
    BadCursor,
    /// The database returned something this code didn't write.
    BadStoredRow,
}

/// What to run, in this order and in one transaction. The results of the last
/// `TABLES.len()` statements go to [`Plan::answer`].
#[derive(Debug)]
pub struct Plan {
    pub statements: Vec<Statement>,
    cursor: i64,
    refused: Vec<Refused>,
}

/// `now` is the server's time, in the form of `Date.toISOString()`.
pub fn plan(user: &UserId, now: &str, request: &Request) -> Result<Plan, SyncError> {
    if request.changes.len() > MAX_PUSH {
        return Err(SyncError::TooManyChanges);
    }
    if request.cursor < 0 {
        return Err(SyncError::BadCursor);
    }

    // The last change of each row wins, so a row changed twice is saved once.
    let mut latest: HashMap<(&str, &str), (usize, CheckedRow)> = HashMap::new();
    let mut refused = Vec::new();
    for (index, change) in request.changes.iter().enumerate() {
        match check_change(change, now) {
            Ok((name, id, row)) => {
                latest.insert((name, id), (index, row));
            }
            Err(reason) => refused.push(Refused { index, reason }),
        }
    }

    let mut statements = Vec::new();
    if !latest.is_empty() {
        // Versions follow the order of the changes, by their place in the request.
        let count = request.changes.len();
        statements.push(reserve_versions(user, count));
        for t in TABLES {
            let mut rows: Vec<_> = latest
                .iter()
                .filter(|((name, _), _)| *name == t.name)
                .map(|(_, (index, row))| (index + 1, row.clone()))
                .collect();
            if !rows.is_empty() {
                rows.sort_by_key(|(place, _)| *place);
                statements.push(save_all(user, t, count, &rows));
            }
        }
    }
    // One extra row tells whether there is more.
    let pulls = TABLES
        .iter()
        .map(|t| changed_since(user, t, request.cursor, MAX_PULL + 1));
    statements.extend(pulls);
    Ok(Plan {
        statements,
        cursor: request.cursor,
        refused,
    })
}

/// The change's table, row id and checked row, or why it's refused.
fn check_change<'a>(
    change: &'a Change,
    now: &str,
) -> Result<(&'static str, &'a str, CheckedRow), String> {
    let table = table(&change.table).ok_or("there is no such table")?;
    let mut row = check(table, &change.row).map_err(|e| e.to_string())?;
    // A clock that runs ahead must not win against every later change.
    if change.row["updated_at"].as_str() > Some(now) {
        let mut fixed = change.row.clone();
        fixed.insert("updated_at".into(), now.into());
        row = check(table, &fixed).map_err(|e| e.to_string())?;
    }
    let id = change.row["id"].as_str().unwrap_or_default();
    Ok((table.name, id, row))
}

impl Plan {
    /// `pulled` has the rows of the last `TABLES.len()` statements, in order.
    pub fn answer(self, pulled: Vec<Vec<Row>>) -> Result<Answer, SyncError> {
        let mut rows: Vec<(i64, Change)> = Vec::new();
        for (table, stored) in TABLES.iter().zip(pulled) {
            for row in stored {
                // D1 hands every number to the Worker as a float.
                let version = row.get("version").and_then(Value::as_f64);
                let version = version.ok_or(SyncError::BadStoredRow)? as i64;
                let row = to_device(table, row).ok_or(SyncError::BadStoredRow)?;
                let table = table.name.into();
                rows.push((version, Change { table, row }));
            }
        }
        rows.sort_by_key(|(version, _)| *version);
        let more = rows.len() > MAX_PULL;
        rows.truncate(MAX_PULL);
        Ok(Answer {
            cursor: rows.last().map_or(self.cursor, |(version, _)| *version),
            changes: rows.into_iter().map(|(_, change)| change).collect(),
            more,
            refused: self.refused,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_db::{database, read_raw, sample, user, write};
    use rusqlite::Connection;
    use serde_json::json;
    use std::collections::BTreeMap;

    const NOON: &str = "2026-12-25T12:00:00.000Z";

    /// What the Worker will do with a request.
    fn sync(db: &mut Connection, who: &str, now: &str, request: &Request) -> Answer {
        let plan = plan(&user(who), now, request).unwrap();
        let all = db.transaction().unwrap();
        let (writes, pulls) = plan
            .statements
            .split_at(plan.statements.len() - TABLES.len());
        for s in writes {
            write(&all, s);
        }
        let pulled = pulls.iter().map(|s| read_raw(&all, s)).collect();
        all.commit().unwrap();
        plan.answer(pulled).unwrap()
    }

    fn change(table: &str, id: &str, at: &str, fields: Value) -> Change {
        let mut row = sample(crate::store::table(table).unwrap());
        row.insert("id".into(), json!(id));
        row.insert("updated_at".into(), json!(at));
        if let Value::Object(fields) = fields {
            row.extend(fields);
        }
        Change {
            table: table.into(),
            row,
        }
    }

    /// A phone or laptop, as the app will behave (#39): its own rows, an outbox
    /// and the cursor. A pulled row is skipped while the device still has its own
    /// change to that row waiting.
    #[derive(Default)]
    struct Device {
        rows: BTreeMap<(String, String), Row>,
        outbox: Vec<Change>,
        cursor: i64,
    }

    impl Device {
        fn put(&mut self, change: Change) {
            self.store(&change);
            self.outbox.push(change);
        }

        fn store(&mut self, change: &Change) {
            let id = change.row["id"].as_str().unwrap().to_string();
            self.rows
                .insert((change.table.clone(), id), change.row.clone());
        }

        /// Until nothing is left. `lost`: the first answer never arrives.
        fn sync(&mut self, db: &mut Connection, now: &str, mut lost: bool) {
            loop {
                let count = self.outbox.len().min(MAX_PUSH);
                let request = Request {
                    cursor: self.cursor,
                    changes: self.outbox[..count].to_vec(),
                };
                let answer = sync(db, "a", now, &request);
                if std::mem::take(&mut lost) {
                    return;
                }
                assert_eq!(answer.refused, []);
                self.outbox.drain(..count);
                for change in &answer.changes {
                    let waiting =
                        |c: &Change| c.table == change.table && c.row["id"] == change.row["id"];
                    if !self.outbox.iter().any(waiting) {
                        self.store(change);
                    }
                }
                self.cursor = answer.cursor;
                if self.outbox.is_empty() && !answer.more {
                    return;
                }
            }
        }
    }

    /// Small made-up random numbers, the same on every run.
    struct Dice(u64);
    impl Dice {
        fn roll(&mut self, sides: u64) -> u64 {
            self.0 ^= self.0 << 13;
            self.0 ^= self.0 >> 7;
            self.0 ^= self.0 << 17;
            self.0 % sides
        }
    }

    #[test]
    fn devices_end_up_the_same_whatever_happens() {
        for seed in 1..=40 {
            let mut dice = Dice(seed * 7919);
            let mut db = database();
            let mut devices: [Device; 3] = Default::default();
            // The newest change of each row: what everyone should have in the end.
            let mut newest: BTreeMap<(String, String), Row> = BTreeMap::new();
            let time = |step: u64| format!("2026-12-25T06:{:02}:{:02}.000Z", step / 60, step % 60);
            for step in 0..200 {
                let device = &mut devices[dice.roll(3) as usize];
                if dice.roll(4) == 0 {
                    device.sync(&mut db, &time(step), dice.roll(3) == 0);
                    continue;
                }
                let table = ["weight_entry", "workout_set", "food_log"][dice.roll(3) as usize];
                let id = dice.roll(8).to_string();
                let fields = json!({ "deleted": dice.roll(5) == 0, "created_at": time(step) });
                let change = change(table, &id, &time(step), fields);
                newest.insert((table.into(), id), change.row.clone());
                device.put(change);
            }
            for round in 0..2 {
                for device in &mut devices {
                    device.sync(&mut db, &time(300 + round), false);
                }
            }
            for device in &devices {
                assert_eq!(device.rows, newest, "seed {seed}");
            }
        }
    }

    #[test]
    fn a_new_device_gets_everything_in_pages() {
        let mut db = database();
        let mut phone = Device::default();
        for n in 0..(2 * MAX_PULL + 50) {
            let table = TABLES[n % TABLES.len()].name;
            phone.put(change(table, &format!("{n:04}"), NOON, json!({})));
        }
        phone.sync(&mut db, NOON, false);

        let request = |cursor| Request {
            cursor,
            changes: vec![],
        };
        let first = sync(&mut db, "a", NOON, &request(0));
        assert_eq!((first.changes.len(), first.more), (MAX_PULL, true));
        let mut laptop = Device::default();
        laptop.sync(&mut db, NOON, false);
        assert_eq!(laptop.rows, phone.rows);
        // And after that, nothing new.
        let again = sync(&mut db, "a", NOON, &request(laptop.cursor));
        assert_eq!(again.changes, []);
        assert_eq!((again.cursor, again.more), (laptop.cursor, false));
    }

    #[test]
    fn exactly_a_full_page_is_the_last_one() {
        let mut db = database();
        let changes = (0..MAX_PULL).map(|n| change("measurement", &n.to_string(), NOON, json!({})));
        let request = Request {
            cursor: 0,
            changes: changes.collect(),
        };
        let answer = sync(&mut db, "a", NOON, &request);
        assert_eq!((answer.changes.len(), answer.more), (MAX_PULL, false));
    }

    #[test]
    fn a_late_retry_does_not_undo_a_newer_change() {
        let mut db = database();
        let (mut phone, mut laptop) = (Device::default(), Device::default());
        let weight = |at, kg| change("weight_entry", "w", at, json!({ "weight_kg": kg }));
        phone.put(weight("2026-12-25T08:00:00.000Z", 70.5));
        phone.sync(&mut db, NOON, true); // saved, but the phone never hears of it
        laptop.sync(&mut db, NOON, false);
        laptop.put(weight("2026-12-25T09:00:00.000Z", 71.5));
        laptop.sync(&mut db, NOON, false);
        phone.sync(&mut db, NOON, false);
        let key = ("weight_entry".to_string(), "w".to_string());
        assert_eq!(phone.rows[&key]["weight_kg"], json!(71.5));
    }

    #[test]
    fn two_changes_to_a_row_in_the_same_millisecond_keep_the_last() {
        let mut db = database();
        let weight = |kg| change("weight_entry", "w", NOON, json!({ "weight_kg": kg }));
        let request = Request {
            cursor: 0,
            changes: vec![weight(70.5), weight(71.5)],
        };
        let answer = sync(&mut db, "a", NOON, &request);
        assert_eq!(answer.changes, [weight(71.5)]);
    }

    #[test]
    fn a_clock_that_runs_ahead_does_not_win_forever() {
        let mut db = database();
        let weight = |at, kg| change("weight_entry", "w", at, json!({ "weight_kg": kg }));
        let push = |c| Request {
            cursor: 0,
            changes: vec![c],
        };
        let wrong = weight("2031-01-01T00:00:00.000Z", 70.5);
        let answer = sync(&mut db, "a", NOON, &push(wrong));
        assert_eq!(answer.changes[0].row["updated_at"], json!(NOON));
        let later = "2026-12-25T13:00:00.000Z";
        let answer = sync(&mut db, "a", later, &push(weight(later, 71.5)));
        assert_eq!(answer.changes[0].row["weight_kg"], json!(71.5));
    }

    #[test]
    fn people_never_get_each_others_changes() {
        let mut db = database();
        let request = Request {
            cursor: 0,
            changes: TABLES
                .iter()
                .map(|t| change(t.name, "same-id", NOON, json!({ "user_id": "b" })))
                .collect(),
        };
        assert_eq!(
            sync(&mut db, "a", NOON, &request).changes.len(),
            TABLES.len()
        );
        let nothing = Request {
            cursor: 0,
            changes: vec![],
        };
        assert_eq!(sync(&mut db, "b", NOON, &nothing).changes, []);
    }

    #[test]
    fn bad_changes_are_named_and_the_rest_is_saved() {
        let mut db = database();
        let request = Request {
            cursor: 0,
            changes: vec![
                change("weight_entry", "bad", NOON, json!({ "weight_kg": "heavy" })),
                change("weight_entry", "good", NOON, json!({})),
                Change {
                    table: "user".into(),
                    row: Row::new(),
                },
            ],
        };
        let answer = sync(&mut db, "a", NOON, &request);
        assert_eq!(answer.changes, [request.changes[1].clone()]);
        let refused = json!([
            { "index": 0, "reason": "weight_kg has the wrong type" },
            { "index": 2, "reason": "there is no such table" },
        ]);
        assert_eq!(serde_json::to_value(answer.refused).unwrap(), refused);
    }

    /// The app's own test uses the same example.
    #[test]
    fn requests_and_answers_look_the_way_the_app_expects() {
        let example: Value = serde_json::from_str(include_str!("../fixtures/sync.json")).unwrap();
        let request: Request = serde_json::from_value(example["request"].clone()).unwrap();
        let answer = sync(&mut database(), "a", NOON, &request);
        assert_eq!(serde_json::to_value(answer).unwrap(), example["answer"]);
    }

    #[test]
    fn a_request_has_limits() {
        let many = |cursor, n| Request {
            cursor,
            changes: vec![change("measurement", "m", NOON, json!({})); n],
        };
        let refuse = |r| plan(&user("a"), NOON, &r).unwrap_err();
        assert_eq!(refuse(many(0, MAX_PUSH + 1)), SyncError::TooManyChanges);
        assert_eq!(refuse(many(-1, 0)), SyncError::BadCursor);

        // D1's free plan allows 50 statements in a request.
        let all = TABLES.iter().map(|t| change(t.name, "x", NOON, json!({})));
        let request = Request {
            cursor: 0,
            changes: all.collect(),
        };
        let plan = plan(&user("a"), NOON, &request).unwrap();
        assert_eq!(plan.statements.len(), 1 + 2 * TABLES.len());

        let stored = vec![vec![Row::new()]];
        assert_eq!(plan.answer(stored), Err(SyncError::BadStoredRow));
    }
}
