//! Numbers from Apple Health (#44).
//!
//! No website can read Apple Health, but Apple's Shortcuts app can, and it can send what it
//! reads. A shortcut on the person's iPhone sends the totals of the last few days, with a key
//! that works for this only: it can add numbers, and can't read anything.
//!
//! What a shortcut sends for one kind of number is a text with dates and values, because a
//! shortcut puts a list into a text as lines:
//!
//! ```text
//! 2026-12-29
//! 2026-12-30
//! 10234
//! 1500
//! ```
//!
//! `fixtures/apple-health.json` has real ones, from iOS 27.3.

use crate::session::random_text;
use crate::store::{Statement, UserId};
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;

/// More than a year in one request would be a mistake.
const MAX_DAYS: usize = 400;

/// One text for each kind of number. Someone without an Apple Watch has no resting heart
/// rate, so each may be missing or empty.
#[derive(Debug, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Sent {
    #[serde(default)]
    steps: String,
    /// In kcal.
    #[serde(default)]
    active_energy: String,
    /// In minutes.
    #[serde(default)]
    exercise: String,
    /// In beats per minute.
    #[serde(default)]
    resting_heart_rate: String,
}

/// The numbers of one day, in the order of [`COLUMNS`].
type Numbers = [Option<f64>; 4];
const COLUMNS: [&str; 4] = ["steps", "active_kcal", "exercise_min", "resting_hr"];
/// The least and most that a day can have. Anything else is a mistake and is left out.
/// The least is above 0, because a shortcut sends 0 for a day without data.
const LIMITS: [(f64, f64); 4] = [
    (1.0, 200_000.0),
    (1.0, 20_000.0),
    (1.0, 1440.0),
    (20.0, 250.0),
];

/// What was understood, by date.
#[derive(Debug, PartialEq)]
pub struct Days(BTreeMap<String, Numbers>);

/// The text isn't a list of dates and as many values.
#[derive(Debug, PartialEq, Eq)]
pub struct NotAList;

impl Days {
    /// `last_day` is the date where the day starts first; later ones can't be real.
    pub fn read(sent: &Sent, last_day: &str) -> Result<Self, NotAList> {
        let texts = [
            &sent.steps,
            &sent.active_energy,
            &sent.exercise,
            &sent.resting_heart_rate,
        ];
        let mut days: BTreeMap<String, Numbers> = BTreeMap::new();
        for (i, text) in texts.into_iter().enumerate() {
            for (date, value) in read_list(text)? {
                let (least, most) = LIMITS[i];
                let value = value.filter(|v| (least..=most).contains(v));
                if let Some(value) = value.filter(|_| date <= last_day) {
                    // A step count is a whole number; the others keep one decimal.
                    let value = if i == 0 {
                        value.round()
                    } else {
                        (value * 10.0).round() / 10.0
                    };
                    days.entry(date.into()).or_default()[i] = Some(value);
                }
            }
        }
        Ok(Self(days))
    }

    pub fn len(&self) -> usize {
        self.0.len()
    }

    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }
}

/// The dates and their values, without the oldest day if there are more.
///
/// "The last 7 days" starts at this time of day a week ago, so the oldest day is only counted
/// from then on. Its full number came with an earlier request, and must stay.
fn read_list(text: &str) -> Result<Vec<(&str, Option<f64>)>, NotAList> {
    // `|` lets the person see where the dates end.
    let words = text.split(|c: char| c.is_whitespace() || c == '|');
    let (mut dates, mut values) = (vec![], vec![]);
    for word in words.filter(|w| !w.is_empty()) {
        match date_of(word) {
            Some(date) => dates.push(date),
            None => values.push(number(word)),
        }
    }
    if dates.len() != values.len() || dates.len() > MAX_DAYS {
        return Err(NotAList);
    }
    let mut list: Vec<_> = dates.into_iter().zip(values).collect();
    list.sort_by_key(|(date, _)| *date);
    if list.len() > 1 {
        list.remove(0);
    }
    Ok(list)
}

/// The date of `2026-12-30` or `2026-12-30T00:00:00+05:30`.
fn date_of(word: &str) -> Option<&str> {
    let (date, rest) = word.split_at_checked(10)?;
    let form = date.bytes().enumerate().all(|(i, c)| match i {
        4 | 7 => c == b'-',
        _ => c.is_ascii_digit(),
    });
    let real = form && ("01"..="12").contains(&&date[5..7]) && ("01"..="31").contains(&&date[8..]);
    (real && (rest.is_empty() || rest.starts_with('T'))).then_some(date)
}

/// `824.4699999999999`, or with a comma where the iPhone's region writes it so. `8,000` could
/// be 8 or 8000, so it's no number at all: a missing number is better than a wrong one.
fn number(word: &str) -> Option<f64> {
    let plain = match word.split_once(',') {
        Some((_, decimals)) if decimals.len() == 3 => return None,
        Some((whole, decimals)) => format!("{whole}.{decimals}"),
        None => word.into(),
    };
    plain.parse().ok().filter(|n: &f64| n.is_finite())
}

// ---------------------------------------------------------------------------
// The key
// ---------------------------------------------------------------------------

/// What the shortcut sends to say whose numbers these are.
pub struct HealthKey(String);

/// So that a person can tell what it is, and a scanner can find one that got out.
const KEY_START: &str = "gritleaf_health_";

impl HealthKey {
    /// `random` must be random.
    pub fn new(random: &[u8; 32]) -> Self {
        Self(format!("{KEY_START}{}", random_text(random)))
    }

    /// None if it can't be one, which saves asking the database.
    pub fn parse(text: &str) -> Option<Self> {
        let text = text.trim();
        (text.starts_with(KEY_START) && text.len() < 100).then(|| Self(text.into()))
    }

    pub fn text(&self) -> &str {
        &self.0
    }

    /// The key is long and random, so one round of hashing is enough.
    fn hash(&self) -> String {
        random_text(&Sha256::digest(&self.0))
    }
}

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------

fn statement(sql: &str, params: Vec<Value>) -> Statement {
    Statement {
        sql: sql.into(),
        params,
    }
}

/// Saves a person's key. The one before it stops working.
pub fn save_key(user: &UserId, key: &HealthKey, now: &str) -> Statement {
    statement(
        "INSERT INTO health_key (user_id, key_hash, created_at) VALUES (?1, ?2, ?3) \
         ON CONFLICT (user_id) DO UPDATE SET key_hash = excluded.key_hash, \
         created_at = excluded.created_at, received_at = NULL",
        vec![user.as_str().into(), key.hash().into(), now.into()],
    )
}

pub fn remove_key(user: &UserId) -> Statement {
    statement(
        "DELETE FROM health_key WHERE user_id = ?1",
        vec![user.as_str().into()],
    )
}

/// A row with `created_at` and `received_at`, if there's a key.
pub fn read_key(user: &UserId) -> Statement {
    statement(
        "SELECT created_at, received_at FROM health_key WHERE user_id = ?1",
        vec![user.as_str().into()],
    )
}

/// Whose key it is: a row with `id`, `email` and `invited_at`.
pub fn owner(key: &HealthKey) -> Statement {
    statement(
        "SELECT user.id, user.email, user.invited_at FROM health_key JOIN user ON user.id = health_key.user_id \
         WHERE key_hash = ?1",
        vec![key.hash().into()],
    )
}

/// Saves the days, and that something came. Run these in one transaction.
///
/// A number that wasn't sent stays as it was. A day where nothing is new isn't touched, so
/// the person's devices don't fetch the same week again after every request.
pub fn save(user: &UserId, days: &Days, now: &str) -> Vec<Statement> {
    let id = || Value::from(user.as_str());
    let received = statement(
        "UPDATE health_key SET received_at = ?2 WHERE user_id = ?1",
        vec![id(), now.into()],
    );
    if days.is_empty() {
        return vec![received];
    }
    // [[date, steps, active_kcal, …], …]
    let packed: Vec<Value> = days
        .0
        .iter()
        .map(|(date, [a, b, c, d])| json!([date, a, b, c, d]))
        .collect();
    let either = |c: &str| format!("COALESCE(excluded.{c}, health_day.{c})");
    let updates = COLUMNS.map(|c| format!("{c} = {}", either(c))).join(", ");
    let is_new = COLUMNS
        .map(|c| format!("{} IS NOT health_day.{c}", either(c)))
        .join(" OR ");
    let picks: Vec<_> = (0..=COLUMNS.len())
        .map(|i| format!("r.value ->> {i}"))
        .collect();
    let save = format!(
        // `r.key` counts the days from 0. "WHERE true" is there for SQLite's parser.
        "INSERT INTO health_day \
         (user_id, id, date, {}, created_at, updated_at, deleted, version) \
         SELECT ?1, r.value ->> 0, {}, ?3, ?3, 0, \
         (SELECT version FROM user WHERE id = ?1) - ?4 + r.key + 1 \
         FROM json_each(?2) AS r WHERE true \
         ON CONFLICT (user_id, id) DO UPDATE SET {updates}, \
         updated_at = excluded.updated_at, deleted = 0, version = excluded.version \
         WHERE health_day.deleted = 1 OR {is_new}",
        COLUMNS.join(", "),
        picks.join(", "),
    );
    vec![
        crate::store::reserve_versions(user, days.len()),
        statement(
            &save,
            vec![
                id(),
                Value::from(packed).to_string().into(),
                now.into(),
                days.len().into(),
            ],
        ),
        received,
    ]
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::{Row, changed_since, table};
    use crate::test_db::{database, read, read_raw, user, write};
    use rusqlite::Connection;

    const NOW: &str = "2026-12-30T10:00:00.000Z";
    const LATER: &str = "2026-12-30T16:00:00.000Z";
    const LAST_DAY: &str = "2026-12-31";
    /// What iOS sent, with made-up numbers on the phone.
    const FIXTURES: &str = include_str!("../fixtures/apple-health.json");

    fn fixture(name: &str) -> Sent {
        let all: Value = serde_json::from_str(FIXTURES).unwrap();
        serde_json::from_value(all[name].clone()).unwrap()
    }

    fn steps(text: &str) -> Result<Vec<(String, f64)>, NotAList> {
        let sent = Sent {
            steps: text.into(),
            ..Sent::default()
        };
        let days = Days::read(&sent, LAST_DAY)?;
        Ok(days
            .0
            .into_iter()
            .map(|(d, n)| (d, n[0].unwrap()))
            .collect())
    }

    fn day(date: &str, count: f64) -> (String, f64) {
        (date.into(), count)
    }

    #[test]
    fn reads_what_an_iphone_sends() {
        let days = Days::read(&fixture("week"), LAST_DAY).unwrap();
        let got: Vec<_> = days.0.iter().map(|(d, n)| (d.as_str(), *n)).collect();
        // The 23rd was counted in part, and the 27th has no data.
        assert_eq!(
            got,
            [
                ("2026-12-24", [Some(8000.0), Some(400.4), None, None]),
                ("2026-12-25", [Some(950.0), Some(47.9), None, None]),
                ("2026-12-26", [Some(12345.0), Some(617.6), None, None]),
                ("2026-12-28", [Some(4321.0), Some(216.4), None, None]),
                ("2026-12-29", [Some(10234.0), Some(824.5), None, None]),
                ("2026-12-30", [Some(1500.0), Some(1377.0), None, None]),
            ]
        );
    }

    #[test]
    fn a_phone_without_data_sends_nothing() {
        assert!(Days::read(&fixture("empty"), LAST_DAY).unwrap().is_empty());
        assert!(Days::read(&Sent::default(), LAST_DAY).unwrap().is_empty());
    }

    #[test]
    fn takes_other_ways_to_write_the_same() {
        let same = Ok(vec![day("2026-12-30", 1500.0)]);
        for text in [
            "2026-12-30\n1500",
            "1500 2026-12-30",
            "2026-12-30T00:00:00+05:30 | 1500",
            "2026-12-30 1499,99",
            // Out of order: the oldest one is still the one that goes.
            "2026-12-30 2026-12-29 1500 7",
        ] {
            assert_eq!(steps(text), same, "{text}");
        }
    }

    #[test]
    fn leaves_out_numbers_that_cant_be() {
        for value in ["0", "-5", "200001", "8,000", "NaN", "inf", "many"] {
            assert_eq!(steps(&format!("2026-12-30 {value}")), Ok(vec![]), "{value}");
        }
        assert_eq!(steps("2027-01-01 5"), Ok(vec![]), "a day that hasn't begun");
    }

    #[test]
    fn refuses_what_isnt_a_list() {
        let long = "2026-12-30 1 ".repeat(MAX_DAYS + 1);
        for text in [
            "2026-12-30",
            "1500",
            "2026-13-30 1500",
            "2026-12-32 1500",
            "2026-12-30x 1500",
            "30 Dec 2026 1500",
            "éééééééééé 1500",
            &long,
        ] {
            assert_eq!(steps(text), Err(NotAList), "{text}");
        }
    }

    fn days(who: &str, db: &Connection, since: i64) -> Vec<Row> {
        let t = table("health_day").unwrap();
        read(db, t, &changed_since(&user(who), t, since, 100))
    }

    fn send(db: &Connection, who: &str, now: &str, sent: Value) {
        let sent = serde_json::from_value(sent).unwrap();
        for s in save(&user(who), &Days::read(&sent, LAST_DAY).unwrap(), now) {
            write(db, &s);
        }
    }

    fn version(db: &Connection) -> i64 {
        db.query_row("SELECT max(version) FROM health_day", [], |r| r.get(0))
            .unwrap()
    }

    #[test]
    fn a_day_grows_and_keeps_what_isnt_sent_again() {
        let db = database();
        send(
            &db,
            "a",
            NOW,
            json!({"steps": "2026-12-30 1500", "resting_heart_rate": "2026-12-30 61"}),
        );
        send(&db, "a", LATER, json!({"steps": "2026-12-30 9000"}));
        assert_eq!(
            Value::from(days("a", &db, 0)),
            json!([{
                "id": "2026-12-30", "date": "2026-12-30", "steps": 9000, "resting_hr": 61.0,
                "created_at": NOW, "updated_at": LATER, "deleted": false
            }])
        );
        assert!(days("b", &db, 0).is_empty());
    }

    #[test]
    fn devices_fetch_only_days_with_something_new() {
        let db = database();
        let week =
            |today| json!({"steps": format!("2026-12-28 2026-12-29 2026-12-30 5 6 {today}")});
        send(&db, "a", NOW, week(7));
        let seen = version(&db);
        send(&db, "a", LATER, week(7));
        assert!(days("a", &db, seen).is_empty());
        send(&db, "a", LATER, week(8));
        let new = days("a", &db, seen);
        assert_eq!(new.len(), 1);
        assert_eq!(new[0]["steps"], 8);
    }

    #[test]
    fn a_removed_day_comes_back_when_its_sent_again() {
        let db = database();
        send(&db, "a", NOW, json!({"steps": "2026-12-30 5"}));
        db.execute("UPDATE health_day SET deleted = 1", []).unwrap();
        send(&db, "a", LATER, json!({"steps": "2026-12-30 5"}));
        assert_eq!(days("a", &db, 0)[0]["deleted"], false);
    }

    fn key(n: u8) -> HealthKey {
        HealthKey::new(&[n; 32])
    }

    #[test]
    fn a_key_belongs_to_one_person_until_the_next_one() {
        let db = database();
        let whose = |k: &HealthKey| -> Vec<Value> {
            let rows = read_raw(&db, &owner(k));
            rows.into_iter().map(|r| r["id"].clone()).collect()
        };
        write(&db, &save_key(&user("a"), &key(1), NOW));
        write(&db, &save_key(&user("b"), &key(2), NOW));
        assert_eq!(whose(&key(1)), ["a"]);
        write(&db, &save_key(&user("a"), &key(3), NOW));
        assert!(whose(&key(1)).is_empty());
        assert_eq!(whose(&key(3)), ["a"]);
        write(&db, &remove_key(&user("a")));
        assert!(whose(&key(3)).is_empty());
        assert_eq!(whose(&key(2)), ["b"]);
    }

    #[test]
    fn the_key_says_when_it_last_sent_something() {
        let db = database();
        let read = || read_raw(&db, &read_key(&user("a")));
        assert!(read().is_empty());
        write(&db, &save_key(&user("a"), &key(1), NOW));
        assert_eq!(read()[0]["received_at"], Value::Null);
        // Even when there was nothing in it: the shortcut works.
        send(&db, "a", LATER, json!({}));
        assert_eq!(read()[0]["received_at"], LATER);
        write(&db, &save_key(&user("a"), &key(2), LATER));
        assert_eq!(read()[0]["received_at"], Value::Null);
    }

    #[test]
    fn the_database_never_holds_the_key_itself() {
        let db = database();
        let saved = save_key(&user("a"), &key(1), NOW);
        assert!(!format!("{saved:?}").contains(key(1).text()));
        write(&db, &saved);
        // It goes with the account.
        write(&db, &crate::session::delete_person(&user("a")));
        assert!(read_raw(&db, &owner(&key(1))).is_empty());
    }

    #[test]
    fn tells_a_key_from_other_text() {
        let text = key(1).text().to_string();
        assert_eq!(
            HealthKey::parse(&format!(" {text}\n")).unwrap().text(),
            text
        );
        for bad in ["", "abc", &format!("{text}{}", "a".repeat(100))] {
            assert!(HealthKey::parse(bad).is_none(), "{bad}");
        }
    }
}
