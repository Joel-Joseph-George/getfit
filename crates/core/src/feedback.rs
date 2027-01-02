//! Notes about the app (#164). Anyone signed in can send one; the people who run Gritleaf
//! read them in the app.

use crate::store::Statement;
use serde::Deserialize;

/// Letters in a note. The app's text box stops there too.
pub const MAX_TEXT: usize = 2000;
/// Notes from one person in an hour, so a mistake can't fill the database.
pub const MAX_AN_HOUR: i64 = 10;
/// Notes in the list.
pub const LIST_LENGTH: i64 = 100;

/// A note as the app sends it.
#[derive(Deserialize)]
pub struct Note {
    /// Stays the same when the app tries again.
    id: String,
    text: String,
    page: Option<String>,
    version: String,
}

/// Is this a short name, made of letters, digits and `extra`?
fn is_name(text: &str, extra: &str) -> bool {
    let fits = |c: char| c.is_ascii_alphanumeric() || extra.contains(c);
    (1..=64).contains(&text.len()) && text.chars().all(fits)
}

impl Note {
    /// The note without the spaces around it, or None if the app can't have sent this.
    pub fn checked(mut self) -> Option<Self> {
        self.text = self.text.trim().into();
        let good = !self.text.is_empty()
            && self.text.chars().count() <= MAX_TEXT
            && is_name(&self.id, "-")
            && is_name(&self.version, "-.")
            && self.page.as_deref().is_none_or(|p| is_name(p, "/-_$"));
        good.then_some(self)
    }
}

fn statement(sql: &str, params: Vec<serde_json::Value>) -> Statement {
    Statement {
        sql: sql.into(),
        params,
    }
}

/// Saves a note, or the newer text of one that's there already. Returns a row, or none if
/// this person sent too many.
pub fn save(user_id: &str, note: &Note, now: i64) -> Statement {
    statement(
        "INSERT INTO feedback (id, user_id, created_at, text, page, version) \
         SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE (SELECT COUNT(*) FROM feedback \
         WHERE user_id = ?2 AND created_at > ?3 - 3600 AND id <> ?1) < ?7 \
         ON CONFLICT (id) DO UPDATE SET text = excluded.text \
         WHERE user_id = excluded.user_id RETURNING id",
        vec![
            note.id.as_str().into(),
            user_id.into(),
            now.into(),
            note.text.as_str().into(),
            note.page.as_deref().into(),
            note.version.as_str().into(),
            MAX_AN_HOUR.into(),
        ],
    )
}

/// Everyone's notes, the newest first, each with the name of who sent it.
pub fn read_all() -> Statement {
    statement(
        "SELECT feedback.id, text, page, feedback.version, feedback.created_at, name \
         FROM feedback JOIN user ON user.id = user_id \
         ORDER BY feedback.created_at DESC, feedback.id LIMIT ?1",
        vec![LIST_LENGTH.into()],
    )
}

pub fn remove(id: &str) -> Statement {
    statement("DELETE FROM feedback WHERE id = ?1", vec![id.into()])
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::session::delete_person;
    use crate::test_db::{database, read_raw, user, write};
    use rusqlite::Connection;
    use serde_json::json;

    const NOW: i64 = 1_800_000_000;

    fn note(id: &str, text: &str) -> Note {
        let sent = json!({"id": id, "text": text, "page": "/food/add", "version": "939d45f"});
        serde_json::from_value(sent).unwrap()
    }
    fn saves(db: &Connection, who: &str, note: &Note, now: i64) -> bool {
        !read_raw(db, &save(who, note, now)).is_empty()
    }
    fn texts(db: &Connection) -> Vec<String> {
        let rows = read_raw(db, &read_all());
        let text = |row: &crate::store::Row| row["text"].as_str().unwrap().into();
        rows.iter().map(text).collect()
    }

    #[test]
    fn a_note_is_checked() {
        assert_eq!(note("n", " Hello\n ").checked().unwrap().text, "Hello");
        // Letters count, not bytes.
        assert!(note("n", &"അ".repeat(MAX_TEXT)).checked().is_some());
        for bad in ["", " \n ", &"a".repeat(MAX_TEXT + 1)] {
            assert!(note("n", bad).checked().is_none());
        }
        for id in ["", "a b", &"a".repeat(65)] {
            assert!(note(id, "Hello").checked().is_none(), "{id}");
        }
        for (page, version, good) in [
            (json!(null), "test", true),
            (json!("/gym/workouts/$sessionId/edit"), "1.0.0", true),
            (json!("/food?q=secret"), "test", false),
            (json!(""), "test", false),
            (json!("/food"), "", false),
            (json!("/food"), "<b>", false),
        ] {
            let sent = json!({"id": "n", "text": "Hi", "page": page, "version": version});
            let read: Note = serde_json::from_value(sent).unwrap();
            assert_eq!(read.checked().is_some(), good, "{page} {version}");
        }
    }

    #[test]
    fn the_newest_note_is_first_and_removing_takes_one() {
        let db = database();
        assert!(saves(&db, "a", &note("1", "Old"), NOW));
        assert!(saves(&db, "b", &note("2", "New"), NOW + 1));
        assert_eq!(texts(&db), ["New", "Old"]);
        write(&db, &remove("2"));
        assert_eq!(texts(&db), ["Old"]);
    }

    #[test]
    fn a_note_sent_twice_is_there_once_with_its_last_text() {
        let db = database();
        assert!(saves(&db, "a", &note("1", "Typo"), NOW));
        assert!(saves(&db, "a", &note("1", "Fixed"), NOW + 5));
        assert_eq!(texts(&db), ["Fixed"]);
        // Nobody can change someone else's.
        assert!(!saves(&db, "b", &note("1", "Mine"), NOW + 6));
        assert_eq!(texts(&db), ["Fixed"]);
    }

    #[test]
    fn one_person_can_send_only_so_many_an_hour() {
        let db = database();
        for n in 0..MAX_AN_HOUR {
            assert!(saves(&db, "a", &note(&n.to_string(), "Hi"), NOW));
        }
        assert!(!saves(&db, "a", &note("more", "Hi"), NOW + 3599));
        // The last one again, when its answer got lost.
        assert!(saves(&db, "a", &note("0", "Hi"), NOW + 3599));
        assert!(saves(&db, "b", &note("other", "Hi"), NOW));
        assert!(saves(&db, "a", &note("more", "Hi"), NOW + 3600));
    }

    #[test]
    fn notes_go_with_the_account() {
        let db = database();
        assert!(saves(&db, "a", &note("1", "A"), NOW));
        assert!(saves(&db, "b", &note("2", "B"), NOW));
        write(&db, &delete_person(&user("a")));
        assert_eq!(texts(&db), ["B"]);
    }
}
