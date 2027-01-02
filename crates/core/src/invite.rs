//! Invite links (#43).
//!
//! The people who run Gritleaf are in the `ALLOWED_EMAILS` setting. Each of them can make one
//! link at a time, and whoever signs in with it is let in for good, until they're removed. The
//! link stops after a week or after enough people, in case it's passed on.

use crate::session::random_text;
use crate::store::Statement;
use sha2::{Digest, Sha256};

/// A week.
pub const LINK_SECONDS: i64 = 7 * 24 * 60 * 60;
/// People who can join with one link.
pub const PLACES: i64 = 10;
/// Letters in a code: 16 random bytes.
const CODE_LENGTH: usize = 22;

/// The secret part of a link.
pub struct InviteCode(String);

impl InviteCode {
    pub fn new(random: &[u8; 16]) -> Self {
        Self(random_text(random))
    }

    /// None if this can't be a code.
    pub fn parse(text: &str) -> Option<Self> {
        let fits = |b: u8| b.is_ascii_alphanumeric() || b == b'-' || b == b'_';
        (text.len() == CODE_LENGTH && text.bytes().all(fits)).then(|| Self(text.into()))
    }

    pub fn text(&self) -> &str {
        &self.0
    }

    /// The code is long and random, so one round of hashing is enough.
    fn hash(&self) -> String {
        random_text(&Sha256::digest(&self.0))
    }
}

fn statement(sql: &str, params: Vec<serde_json::Value>) -> Statement {
    Statement {
        sql: sql.into(),
        params,
    }
}

/// Saves a new link in place of this person's old one.
pub fn save_link(user_id: &str, code: &InviteCode, now: i64) -> Statement {
    statement(
        "INSERT INTO invite (user_id, code_hash, expires_at, places_left) VALUES (?1, ?2, ?3, ?4) \
         ON CONFLICT (user_id) DO UPDATE SET code_hash = excluded.code_hash, \
         expires_at = excluded.expires_at, places_left = excluded.places_left",
        vec![
            user_id.into(),
            code.hash().into(),
            (now + LINK_SECONDS).into(),
            PLACES.into(),
        ],
    )
}

/// This person's link, if it still works: a row with `expires_at` and `places_left`.
pub fn read_link(user_id: &str, now: i64) -> Statement {
    statement(
        "SELECT expires_at, places_left FROM invite \
         WHERE user_id = ?1 AND expires_at > ?2 AND places_left > 0",
        vec![user_id.into(), now.into()],
    )
}

/// Stops this person's link.
pub fn stop_link(user_id: &str) -> Statement {
    statement(
        "DELETE FROM invite WHERE user_id = ?1",
        vec![user_id.into()],
    )
}

/// Takes one place, in one statement so that two people can't both get the last one.
/// Returns a row, or none if the link doesn't work (any more).
pub fn take_place(code: &InviteCode, now: i64) -> Statement {
    statement(
        "UPDATE invite SET places_left = places_left - 1 \
         WHERE code_hash = ?1 AND expires_at > ?2 AND places_left > 0 RETURNING places_left",
        vec![code.hash().into(), now.into()],
    )
}

/// A row if this Google account joined with a link and wasn't removed.
pub fn find_friend(google_sub: &str) -> Statement {
    statement(
        "SELECT id FROM user WHERE google_sub = ?1 AND invited_at IS NOT NULL",
        vec![google_sub.into()],
    )
}

/// Lets this person in from now on.
pub fn let_in(user_id: &str, now: &str) -> Statement {
    statement(
        "UPDATE user SET invited_at = ?2 WHERE id = ?1",
        vec![user_id.into(), now.into()],
    )
}

/// Everyone who joined with a link, the newest first.
pub fn read_friends() -> Statement {
    statement(
        "SELECT id, name, email, invited_at FROM user \
         WHERE invited_at IS NOT NULL ORDER BY invited_at DESC, id",
        vec![],
    )
}

/// Takes the invite back, and signs the person out everywhere. All links stop too, or they
/// could come straight back with one. Run these in one transaction.
pub fn remove_friend(user_id: &str) -> [Statement; 3] {
    [
        statement(
            "UPDATE user SET invited_at = NULL WHERE id = ?1",
            vec![user_id.into()],
        ),
        crate::session::end_all(user_id),
        statement("DELETE FROM invite", vec![]),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::session::{RefreshToken, delete_person, start};
    use crate::test_db::{database, random_secret, read_raw, user, write};
    use rusqlite::Connection;

    const NOW: i64 = 1_800_000_000;

    fn code(n: u8) -> InviteCode {
        InviteCode::new(&[n; 16])
    }
    fn joins(db: &Connection, code: &InviteCode, now: i64) -> bool {
        !read_raw(db, &take_place(code, now)).is_empty()
    }

    #[test]
    fn a_code_survives_the_link() {
        let made = code(7);
        assert_eq!(InviteCode::parse(made.text()).unwrap().hash(), made.hash());
        let long = "a".repeat(23);
        for bad in [
            "",
            "abc",
            "aaaaaaaaaaaaaaaaaaaaa ",
            "' OR 1=1 --aaaaaaaaaaa",
            &long,
        ] {
            assert!(InviteCode::parse(bad).is_none(), "{bad}");
        }
    }

    #[test]
    fn a_link_works_until_its_places_are_taken() {
        let db = database();
        write(&db, &save_link("a", &code(1), NOW));
        for left in (0..PLACES).rev() {
            let row = &read_raw(&db, &take_place(&code(1), NOW))[0];
            assert_eq!(row["places_left"], left);
        }
        assert!(!joins(&db, &code(1), NOW));
        assert!(read_raw(&db, &read_link("a", NOW)).is_empty());
    }

    #[test]
    fn a_link_works_for_a_week() {
        let db = database();
        write(&db, &save_link("a", &code(1), NOW));
        let end = NOW + LINK_SECONDS;
        assert_eq!(read_raw(&db, &read_link("a", NOW))[0]["expires_at"], end);
        assert!(joins(&db, &code(1), end - 1));
        assert!(!joins(&db, &code(1), end));
        assert!(read_raw(&db, &read_link("a", end)).is_empty());
    }

    #[test]
    fn a_new_link_replaces_only_this_persons_old_one() {
        let db = database();
        write(&db, &save_link("a", &code(1), NOW));
        write(&db, &save_link("b", &code(2), NOW));
        write(&db, &save_link("a", &code(3), NOW));
        assert!(!joins(&db, &code(1), NOW));
        assert!(joins(&db, &code(2), NOW) && joins(&db, &code(3), NOW));
        write(&db, &stop_link("a"));
        assert!(!joins(&db, &code(3), NOW) && joins(&db, &code(2), NOW));
        // And it goes with the account.
        write(&db, &delete_person(&user("b")));
        assert!(!joins(&db, &code(2), NOW));
    }

    #[test]
    fn the_database_never_holds_a_code() {
        let db = database();
        write(&db, &save_link("a", &code(1), NOW));
        let row = &read_raw(&db, &statement("SELECT * FROM invite", vec![]))[0];
        assert!(row.values().all(|value| value != code(1).text()));
    }

    #[test]
    fn a_removed_friend_is_out_everywhere_and_cant_use_the_link_again() {
        let db = database();
        write(&db, &save_link("a", &code(1), NOW));
        write(&db, &let_in("b", "2027"));
        db.execute("UPDATE user SET google_sub = 'g' WHERE id = 'b'", [])
            .unwrap();
        let friends = read_raw(&db, &read_friends());
        assert_eq!((friends.len(), &friends[0]["id"]), (1, &"b".into()));
        assert_eq!(read_raw(&db, &find_friend("g")).len(), 1);
        let token = RefreshToken::new("s".into(), random_secret());
        write(&db, &start(&token, "b", NOW)[1]);

        for s in remove_friend("b") {
            write(&db, &s);
        }
        assert!(read_raw(&db, &read_friends()).is_empty());
        assert!(read_raw(&db, &find_friend("g")).is_empty());
        let sessions = statement("SELECT id FROM auth_session", vec![]);
        assert!(read_raw(&db, &sessions).is_empty());
        assert!(!joins(&db, &code(1), NOW));
    }
}
