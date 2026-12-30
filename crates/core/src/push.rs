//! Reminders (#48): when to nudge which device.
//!
//! A device sends the times of its reminders as minutes of the week in UTC. Every few
//! minutes the Worker asks for the devices that are due, moves each one to its next time,
//! and sends it an empty push message. What the reminder says stays on the device.

use crate::store::{Statement, UserId};
use base64::{Engine, prelude::BASE64_URL_SAFE_NO_PAD};
use serde_json::json;

const WEEK_MINUTES: i64 = 7 * 24 * 60;
/// 1 January 1970 was a Thursday, three days after a Monday.
const EPOCH_MINUTE: i64 = 3 * 24 * 60;
/// More than one for each hour of a week would be a mistake.
const MAX_TIMES: usize = 100;
/// A push address is about 200 letters.
const MAX_ENDPOINT: usize = 1000;
/// Devices for one run. Cloudflare's free plan allows 50 requests to other servers.
pub const MAX_DEVICES: i64 = 40;
/// A nudge that is later than this is skipped.
pub const MAX_LATE_SECONDS: i64 = 60 * 60;
/// A pass works for 12 hours; push services allow up to 24.
const PASS_SECONDS: i64 = 12 * 60 * 60;

/// The times of a device's reminders, in order and without repeats.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Times(Vec<i64>);

impl Times {
    /// None if there are none, too many, or one that isn't in a week.
    pub fn new(mut minutes: Vec<i64>) -> Option<Self> {
        minutes.sort_unstable();
        minutes.dedup();
        let ok = (1..=MAX_TIMES).contains(&minutes.len())
            && minutes.iter().all(|m| (0..WEEK_MINUTES).contains(m));
        ok.then_some(Self(minutes))
    }

    /// As stored in the database.
    pub fn parse(text: &str) -> Option<Self> {
        Self::new(serde_json::from_str(text).ok()?)
    }

    /// The first of these times after `now`, in Unix seconds.
    pub fn next_after(&self, now: i64) -> i64 {
        let minute = now.div_euclid(60);
        let of_week = (minute + EPOCH_MINUTE).rem_euclid(WEEK_MINUTES);
        let wait = match self.0.iter().find(|m| **m > of_week) {
            Some(later) => later - of_week,
            // Nothing left this week: the first one of the next.
            None => self.0[0] + WEEK_MINUTES - of_week,
        };
        (minute + wait) * 60
    }
}

/// The push service of an address ("https://fcm.googleapis.com"), if it's one we know.
/// Without this check, anyone signed in could make the server call any address.
///
/// `known` is a list with commas. `*.` at the start of a host stands for any name.
pub fn audience<'a>(endpoint: &'a str, known: &str) -> Option<&'a str> {
    if endpoint.len() > MAX_ENDPOINT || !endpoint.is_ascii() {
        return None;
    }
    let host_start = endpoint.find("://")? + 3;
    let host_end = host_start + endpoint[host_start..].find('/')?;
    let origin = &endpoint[..host_end];
    let host = &endpoint[host_start..host_end];
    let plain = |c: char| c.is_ascii_lowercase() || c.is_ascii_digit() || ".-:".contains(c);
    if host.is_empty() || !host.chars().all(plain) {
        return None;
    }
    known
        .split(',')
        .map(str::trim)
        .any(|k| match k.split_once("*.") {
            Some((scheme, rest)) => origin
                .strip_prefix(scheme)
                .and_then(|h| h.strip_suffix(rest))
                .is_some_and(|name| name.len() > 1 && name.ends_with('.')),
            None => origin == k,
        })
        .then_some(origin)
}

/// The part of a pass (a JWT) that gets signed, and when the pass expires.
pub fn pass_to_sign(audience: &str, contact: &str, now: i64) -> (String, i64) {
    let expires_at = now + PASS_SECONDS;
    let part = |v: serde_json::Value| BASE64_URL_SAFE_NO_PAD.encode(v.to_string());
    let text = format!(
        "{}.{}",
        part(json!({"typ": "JWT", "alg": "ES256"})),
        part(json!({"aud": audience, "exp": expires_at, "sub": contact})),
    );
    (text, expires_at)
}

fn statement(sql: &str, params: Vec<serde_json::Value>) -> Statement {
    Statement {
        sql: sql.into(),
        params,
    }
}

/// Saves a device's times. A browser has one address, so a new person on it takes it over.
pub fn save(user: &UserId, endpoint: &str, times: &Times, now: i64) -> Statement {
    statement(
        "INSERT INTO push_device (endpoint, user_id, minutes, next_at) VALUES (?1, ?2, ?3, ?4) \
         ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, \
         minutes = excluded.minutes, next_at = excluded.next_at",
        vec![
            endpoint.into(),
            user.as_str().into(),
            json!(times.0).to_string().into(),
            times.next_after(now).into(),
        ],
    )
}

/// Stops a device's reminders, if it is this person's.
pub fn remove(user: &UserId, endpoint: &str) -> Statement {
    statement(
        "DELETE FROM push_device WHERE endpoint = ?1 AND user_id = ?2",
        vec![endpoint.into(), user.as_str().into()],
    )
}

/// Devices whose time has come, the longest waiting first.
pub fn due(now: i64) -> Statement {
    statement(
        "SELECT endpoint, minutes, next_at FROM push_device WHERE next_at <= ?1 \
         ORDER BY next_at LIMIT ?2",
        vec![now.into(), MAX_DEVICES.into()],
    )
}

/// Moves a device to its next time. Runs before sending, so a failure can't nudge twice.
pub fn move_on(endpoint: &str, times: &Times, now: i64) -> Statement {
    statement(
        "UPDATE push_device SET next_at = ?2 WHERE endpoint = ?1",
        vec![endpoint.into(), times.next_after(now).into()],
    )
}

/// For an address that no longer exists: the app was removed, or notifications turned off.
pub fn forget(endpoint: &str) -> Statement {
    statement(
        "DELETE FROM push_device WHERE endpoint = ?1",
        vec![endpoint.into()],
    )
}

/// A row with `pass`, if there's one that still works for an hour.
pub fn read_pass(audience: &str, now: i64) -> Statement {
    statement(
        "SELECT pass FROM push_pass WHERE audience = ?1 AND expires_at > ?2",
        vec![audience.into(), (now + 60 * 60).into()],
    )
}

pub fn save_pass(audience: &str, pass: &str, expires_at: i64) -> Statement {
    statement(
        "INSERT INTO push_pass (audience, pass, expires_at) VALUES (?1, ?2, ?3) \
         ON CONFLICT (audience) DO UPDATE SET pass = excluded.pass, expires_at = excluded.expires_at",
        vec![audience.into(), pass.into(), expires_at.into()],
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_db::{database, read_raw, user, write};

    /// Monday 28 December 2026, 00:00 UTC.
    const MONDAY: i64 = 1_798_416_000;
    const HOUR: i64 = 3600;
    const DAY: i64 = 24 * HOUR;

    fn times(minutes: &[i64]) -> Times {
        Times::new(minutes.to_vec()).unwrap()
    }

    #[test]
    fn finds_the_next_time_in_the_week() {
        // Monday 09:00 and Wednesday 18:30.
        let t = times(&[2 * 1440 + 18 * 60 + 30, 9 * 60]);
        assert_eq!(t.next_after(MONDAY), MONDAY + 9 * HOUR);
        assert_eq!(
            t.next_after(MONDAY + 9 * HOUR),
            MONDAY + 2 * DAY + 18 * HOUR + HOUR / 2
        );
        // After the last one it's next Monday.
        assert_eq!(t.next_after(MONDAY + 5 * DAY), MONDAY + 7 * DAY + 9 * HOUR);
    }

    #[test]
    fn one_time_comes_back_a_week_later() {
        let t = times(&[0]);
        assert_eq!(t.next_after(MONDAY), MONDAY + 7 * DAY);
        assert_eq!(t.next_after(MONDAY + 59), MONDAY + 7 * DAY);
        assert_eq!(t.next_after(MONDAY - 1), MONDAY);
    }

    #[test]
    fn refuses_times_that_cant_be() {
        for bad in [vec![], vec![-1], vec![WEEK_MINUTES], (0..101).collect()] {
            assert_eq!(Times::new(bad), None);
        }
        assert_eq!(Times::parse("[5,5,1]"), Some(times(&[1, 5])));
        assert_eq!(Times::parse("nonsense"), None);
    }

    const KNOWN: &str = "https://fcm.googleapis.com, https://*.push.apple.com";

    #[test]
    fn knows_the_push_services() {
        let ok = |e| audience(e, KNOWN);
        assert_eq!(
            ok("https://fcm.googleapis.com/fcm/send/abc:1"),
            Some("https://fcm.googleapis.com")
        );
        assert_eq!(
            ok("https://web.push.apple.com/Qabc"),
            Some("https://web.push.apple.com")
        );
    }

    #[test]
    fn refuses_every_other_address() {
        let long = format!("https://fcm.googleapis.com/{}", "a".repeat(MAX_ENDPOINT));
        for bad in [
            "https://evil.example/fcm.googleapis.com/",
            "https://fcm.googleapis.com.evil.example/x",
            "https://fcm.googleapis.com@evil.example/x",
            "https://evil.example#.push.apple.com/x",
            "https://evilpush.apple.com/x",
            "https://.push.apple.com/x",
            "https://push.apple.com/x",
            "http://fcm.googleapis.com/x",
            "https://fcm.googleapis.com:444/x",
            "https://fcm.googleapis.com",
            "https:///x",
            "https://fcm.googleapis.com/é",
            "nonsense",
            &long,
        ] {
            assert_eq!(audience(bad, KNOWN), None, "{bad}");
        }
    }

    #[test]
    fn a_pass_says_who_asks_whom_and_until_when() {
        let (text, expires_at) = pass_to_sign("https://a.example", "https://us.example", 1000);
        assert_eq!(expires_at, 1000 + PASS_SECONDS);
        let (header, claims) = text.split_once('.').unwrap();
        let read = |part| -> serde_json::Value {
            serde_json::from_slice(&BASE64_URL_SAFE_NO_PAD.decode(part).unwrap()).unwrap()
        };
        assert_eq!(read(header), json!({"typ": "JWT", "alg": "ES256"}));
        assert_eq!(
            read(claims),
            json!({"aud": "https://a.example", "exp": expires_at, "sub": "https://us.example"})
        );
    }

    #[test]
    fn a_device_is_due_until_it_moves_on() {
        let db = database();
        let t = times(&[60]);
        write(&db, &save(&user("a"), "x", &t, MONDAY));
        assert!(read_raw(&db, &due(MONDAY + HOUR - 1)).is_empty());
        let rows = read_raw(&db, &due(MONDAY + HOUR));
        assert_eq!(rows[0]["endpoint"], "x");
        assert_eq!(
            Times::parse(rows[0]["minutes"].as_str().unwrap()),
            Some(t.clone())
        );
        write(&db, &move_on("x", &t, MONDAY + HOUR));
        assert!(read_raw(&db, &due(MONDAY + HOUR)).is_empty());
        assert_eq!(read_raw(&db, &due(MONDAY + 7 * DAY + HOUR)).len(), 1);
    }

    #[test]
    fn only_the_owner_can_stop_a_device_and_a_new_owner_takes_it_over() {
        let db = database();
        let left = || read_raw(&db, &due(i64::MAX)).len();
        write(&db, &save(&user("a"), "x", &times(&[0]), MONDAY));
        write(&db, &remove(&user("b"), "x"));
        assert_eq!(left(), 1);
        write(&db, &save(&user("b"), "x", &times(&[0]), MONDAY));
        assert_eq!(left(), 1);
        write(&db, &remove(&user("a"), "x"));
        assert_eq!(left(), 1);
        write(&db, &remove(&user("b"), "x"));
        assert_eq!(left(), 0);
    }

    #[test]
    fn devices_go_with_the_account_or_when_their_address_is_gone() {
        let db = database();
        for (who, endpoint) in [("a", "x"), ("b", "y")] {
            write(&db, &save(&user(who), endpoint, &times(&[0]), MONDAY));
        }
        write(&db, &crate::session::delete_person(&user("a")));
        assert_eq!(read_raw(&db, &due(i64::MAX))[0]["endpoint"], "y");
        write(&db, &forget("y"));
        assert!(read_raw(&db, &due(i64::MAX)).is_empty());
    }

    #[test]
    fn a_pass_is_used_again_until_its_last_hour() {
        let db = database();
        write(&db, &save_pass("https://a.example", "old", 100));
        write(&db, &save_pass("https://a.example", "new", 10 * HOUR));
        let read = |now| read_raw(&db, &read_pass("https://a.example", now));
        assert_eq!(read(0)[0]["pass"], "new");
        assert!(read(9 * HOUR).is_empty());
    }
}
