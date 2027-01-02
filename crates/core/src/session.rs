//! Staying signed in (#35).
//!
//! Two tokens. The *access token* goes with every request; it is signed, so checking it
//! needs no database, and it stops working after 15 minutes. The *refresh token* is in a
//! cookie that scripts can't read, and gets a new access token. Each one is used once:
//! using it gives the next one. If an old one turns up later, someone copied it, and that
//! browser's session ends for both.

use crate::google::Person;
use crate::store::{Statement, UserId};
use base64::{Engine, prelude::BASE64_URL_SAFE_NO_PAD};
use hmac::{Hmac, KeyInit, Mac};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

/// 15 minutes.
pub const ACCESS_SECONDS: i64 = 15 * 60;
/// Signed out after 90 days without opening the app online.
pub const SESSION_SECONDS: i64 = 90 * 24 * 60 * 60;
/// A shorter signing key could be guessed.
const MIN_KEY: usize = 32;

// ---------------------------------------------------------------------------
// Access tokens
// ---------------------------------------------------------------------------

/// Signs and checks access tokens.
pub struct AccessKey(Hmac<Sha256>);

/// `{"alg":"HS256","typ":"JWT"}`. Every token has exactly this header.
const HEADER: &str = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9";

#[derive(Serialize, Deserialize)]
struct AccessClaims {
    sub: String,
    exp: i64,
}

impl AccessKey {
    /// None if the secret is too short to be safe.
    pub fn new(secret: &str) -> Option<Self> {
        if secret.len() < MIN_KEY {
            return None;
        }
        Hmac::new_from_slice(secret.as_bytes()).ok().map(Self)
    }

    fn mac(&self, text: &str) -> Hmac<Sha256> {
        self.0.clone().chain_update(text)
    }

    pub fn issue(&self, user_id: &str, now: i64) -> String {
        let claims = serde_json::json!({"sub": user_id, "exp": now + ACCESS_SECONDS});
        let signed = format!(
            "{HEADER}.{}",
            BASE64_URL_SAFE_NO_PAD.encode(claims.to_string())
        );
        let signature = self.mac(&signed).finalize().into_bytes();
        format!("{signed}.{}", BASE64_URL_SAFE_NO_PAD.encode(signature))
    }

    /// The only way for a request to get a [`UserId`].
    pub fn check(&self, token: &str, now: i64) -> Option<UserId> {
        let (signed, signature) = token.rsplit_once('.')?;
        let signature = BASE64_URL_SAFE_NO_PAD.decode(signature).ok()?;
        // Takes the same time for every wrong signature.
        self.mac(signed).verify_slice(&signature).ok()?;
        let claims = BASE64_URL_SAFE_NO_PAD
            .decode(signed.strip_prefix(HEADER)?.strip_prefix('.')?)
            .ok()?;
        let claims: AccessClaims = serde_json::from_slice(&claims).ok()?;
        (claims.exp > now).then(|| UserId::from_verified_sign_in(claims.sub))
    }
}

// ---------------------------------------------------------------------------
// Refresh tokens
// ---------------------------------------------------------------------------

/// `<session id>.<secret>`, both random.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RefreshToken {
    session: String,
    secret: String,
}

/// Random bytes as text, for ids and secrets.
pub fn random_text(bytes: &[u8]) -> String {
    BASE64_URL_SAFE_NO_PAD.encode(bytes)
}

impl RefreshToken {
    /// For someone who just signed in. Both parts must be random.
    pub fn new(session: String, secret: String) -> Self {
        Self { session, secret }
    }

    pub fn parse(text: &str) -> Option<Self> {
        let (session, secret) = text.split_once('.')?;
        (!session.is_empty() && !secret.is_empty())
            .then(|| Self::new(session.into(), secret.into()))
    }

    /// The next token of the same session.
    pub fn next(&self, secret: String) -> Self {
        Self::new(self.session.clone(), secret)
    }

    /// What goes in the cookie.
    pub fn text(&self) -> String {
        format!("{}.{}", self.session, self.secret)
    }

    /// The secret is long and random, so one round of hashing is enough.
    fn hash(&self) -> String {
        random_text(&Sha256::digest(&self.secret))
    }
}

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------

fn statement(sql: &str, params: Vec<serde_json::Value>) -> Statement {
    Statement {
        sql: sql.into(),
        params,
    }
}

/// Adds the person, or finds them by their Google id and updates name and email.
/// Returns one row with the `id`: `new_id`, or the one they already had.
pub fn save_person(person: &Person, new_id: &str, created_at: &str) -> Statement {
    statement(
        "INSERT INTO user (id, created_at, google_sub, email, name) VALUES (?1, ?2, ?3, ?4, ?5) \
         ON CONFLICT (google_sub) DO UPDATE SET email = excluded.email, name = excluded.name \
         RETURNING id",
        vec![
            new_id.into(),
            created_at.into(),
            person.google_sub.as_str().into(),
            person.email.as_str().into(),
            person.name.as_str().into(),
        ],
    )
}

/// A row with `id`, `email`, `name`, and `invited_at` if they joined with a link.
pub fn read_person(user_id: &str) -> Statement {
    statement(
        "SELECT id, email, name, invited_at FROM user WHERE id = ?1",
        vec![user_id.into()],
    )
}

/// Deletes the account and, through the database's own rules (ON DELETE CASCADE), every
/// row and session of this person.
pub fn delete_person(user_id: &UserId) -> Statement {
    statement(
        "DELETE FROM user WHERE id = ?1",
        vec![user_id.as_str().into()],
    )
}

/// Clears out expired sessions, then starts a new one.
pub fn start(token: &RefreshToken, user_id: &str, now: i64) -> [Statement; 2] {
    [
        statement(
            "DELETE FROM auth_session WHERE expires_at <= ?1",
            vec![now.into()],
        ),
        statement(
            "INSERT INTO auth_session (id, user_id, token_hash, expires_at) VALUES (?1, ?2, ?3, ?4)",
            vec![
                token.session.as_str().into(),
                user_id.into(),
                token.hash().into(),
                (now + SESSION_SECONDS).into(),
            ],
        ),
    ]
}

/// Swaps `token` for `next`, in one statement so that two requests can't both win.
/// Returns a row with `user_id`, or none if the token is no good: then run [`end`].
///
/// The token before the current one is taken too: the answer with the current one may
/// have got lost. If a thief used it, the owner's token stops being known, and the
/// owner's next request ends the session.
pub fn rotate(token: &RefreshToken, next: &RefreshToken, now: i64) -> Statement {
    statement(
        "UPDATE auth_session SET previous_hash = ?2, token_hash = ?3, expires_at = ?4 \
         WHERE id = ?1 AND (token_hash = ?2 OR previous_hash = ?2) AND expires_at > ?5 \
         RETURNING user_id",
        vec![
            token.session.as_str().into(),
            token.hash().into(),
            next.hash().into(),
            (now + SESSION_SECONDS).into(),
            now.into(),
        ],
    )
}

/// Ends this browser's session.
pub fn end(token: &RefreshToken) -> Statement {
    statement(
        "DELETE FROM auth_session WHERE id = ?1",
        vec![token.session.as_str().into()],
    )
}

/// Signs a person out everywhere, when their invite is gone.
pub fn end_all(user_id: &str) -> Statement {
    statement(
        "DELETE FROM auth_session WHERE user_id = ?1",
        vec![user_id.into()],
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::{TABLES, check, save_all};
    use crate::test_db::{database, random_secret, read_raw, sample, user, write};
    use rusqlite::Connection;
    use std::sync::LazyLock;

    const NOW: i64 = 1_800_000_000;
    static SECRET: LazyLock<String> = LazyLock::new(random_secret);

    fn key() -> AccessKey {
        AccessKey::new(&SECRET).unwrap()
    }

    #[test]
    fn an_access_token_works_for_its_user_until_it_expires() {
        let token = key().issue("a", NOW);
        assert_eq!(key().check(&token, NOW), Some(user("a")));
        let end = NOW + ACCESS_SECONDS;
        assert_eq!(key().check(&token, end - 1), Some(user("a")));
        assert_eq!(key().check(&token, end), None);
    }

    #[test]
    fn a_changed_or_foreign_access_token_is_refused() {
        let token = key().issue("a", NOW);
        let parts: Vec<_> = token.split('.').collect();
        let forged = BASE64_URL_SAFE_NO_PAD.encode(format!(r#"{{"sub":"b","exp":{}}}"#, NOW * 2));
        // {"alg":"none"}
        let no_check = "eyJhbGciOiJub25lIn0";
        for bad in [
            format!("{}.{forged}.{}", parts[0], parts[2]),
            format!("{}.{}.", parts[0], parts[1]),
            format!("{no_check}.{forged}."),
            format!("{}.{}", parts[0], parts[1]),
            format!("{token}x"),
            String::new(),
        ] {
            assert_eq!(key().check(&bad, NOW), None, "{bad}");
        }
        let other = AccessKey::new(&random_secret()).unwrap();
        assert_eq!(other.check(&token, NOW), None);
    }

    #[test]
    fn a_short_secret_is_refused() {
        for length in [0, 31] {
            assert!(AccessKey::new(&SECRET[..length]).is_none());
        }
        assert!(AccessKey::new(&SECRET[..32]).is_some());
    }

    #[test]
    fn a_refresh_token_survives_the_cookie() {
        let token = RefreshToken::new("s".into(), "one".into());
        assert_eq!(RefreshToken::parse(&token.text()), Some(token));
        for bad in ["", "s", ".one", "s."] {
            assert_eq!(RefreshToken::parse(bad), None, "{bad}");
        }
    }

    fn token(secret: &str) -> RefreshToken {
        RefreshToken::new("s".into(), secret.into())
    }

    /// As the Worker does it: a token that isn't known ends the session.
    fn refresh(db: &Connection, old: &str, new: &str, now: i64) -> bool {
        let ok = read_raw(db, &rotate(&token(old), &token(old).next(new.into()), now));
        if ok.is_empty() {
            write(db, &end(&token(old)));
            return false;
        }
        assert_eq!(ok[0]["user_id"], "a");
        true
    }

    fn signed_in() -> Connection {
        let db = database();
        for s in start(&token("one"), "a", NOW) {
            write(&db, &s);
        }
        db
    }

    #[test]
    fn each_refresh_token_gives_the_next() {
        let db = signed_in();
        assert!(refresh(&db, "one", "two", NOW));
        assert!(refresh(&db, "two", "three", NOW));
        assert!(refresh(&db, "three", "four", NOW));
    }

    #[test]
    fn a_lost_answer_doesnt_sign_you_out() {
        let db = signed_in();
        assert!(refresh(&db, "one", "lost", NOW));
        assert!(refresh(&db, "one", "lost too", NOW));
        assert!(refresh(&db, "one", "two", NOW));
        assert!(refresh(&db, "two", "three", NOW));
    }

    #[test]
    fn a_copied_token_ends_the_session_for_both() {
        // The thief comes late.
        let db = signed_in();
        assert!(refresh(&db, "one", "two", NOW));
        assert!(refresh(&db, "two", "three", NOW));
        assert!(!refresh(&db, "one", "thief", NOW));
        assert!(!refresh(&db, "three", "four", NOW));

        // The thief comes first.
        let db = signed_in();
        assert!(refresh(&db, "one", "thief", NOW));
        assert!(refresh(&db, "thief", "thief 2", NOW));
        assert!(!refresh(&db, "one", "two", NOW));
        assert!(!refresh(&db, "thief 2", "thief 3", NOW));
    }

    #[test]
    fn a_session_lasts_while_its_used() {
        let db = signed_in();
        let last_moment = NOW + SESSION_SECONDS - 1;
        assert!(refresh(&db, "one", "two", last_moment));
        assert!(!refresh(&db, "two", "three", last_moment + SESSION_SECONDS));
    }

    #[test]
    fn signing_in_clears_out_expired_sessions() {
        let db = signed_in();
        let later = RefreshToken::new("later".into(), "x".into());
        for s in start(&later, "b", NOW + SESSION_SECONDS) {
            write(&db, &s);
        }
        let left = read_raw(&db, &statement("SELECT id FROM auth_session", vec![]));
        assert_eq!(left.len(), 1);
        assert_eq!(left[0]["id"], "later");
    }

    #[test]
    fn the_database_never_holds_a_token() {
        let db = signed_in();
        refresh(&db, "one", "two", NOW);
        let row = &read_raw(&db, &statement("SELECT * FROM auth_session", vec![]))[0];
        for value in row.values() {
            assert!(value != "one" && value != "two");
        }
    }

    #[test]
    fn signing_out_ends_one_session_or_all_of_one_person() {
        let count =
            |db: &Connection| read_raw(db, &statement("SELECT id FROM auth_session", vec![])).len();
        let db = signed_in();
        for (session, who) in [("s2", "a"), ("s3", "b")] {
            let token = RefreshToken::new(session.into(), "x".into());
            write(&db, &start(&token, who, NOW)[1]);
        }
        write(&db, &end(&token("anything")));
        assert_eq!(count(&db), 2);
        write(&db, &end_all("a"));
        assert_eq!(count(&db), 1);
    }

    #[test]
    fn deleting_a_person_leaves_nothing_of_them_and_all_of_the_others() {
        let db = database();
        let mut tables: Vec<&str> = TABLES.iter().map(|t| t.name).collect();
        for (who, session) in [("a", "s1"), ("b", "s2")] {
            for t in TABLES {
                let row = check(t, &sample(t)).unwrap();
                write(&db, &save_all(&user(who), t, 1, &[(1, row)]));
            }
            let token = RefreshToken::new(session.into(), random_secret());
            write(&db, &start(&token, who, NOW)[1]);
        }
        tables.push("auth_session");
        write(&db, &delete_person(&user("a")));
        for table in tables {
            let all = statement(&format!("SELECT user_id FROM {table}"), vec![]);
            let left = read_raw(&db, &all);
            assert_eq!(left.len(), 1, "{table}");
            assert_eq!(left[0]["user_id"], "b", "{table}");
        }
        assert!(read_raw(&db, &read_person("a")).is_empty());
    }

    #[test]
    fn a_person_is_known_by_their_google_id_not_their_email() {
        let db = database();
        let person = |sub: &str, email: &str| Person {
            google_sub: sub.into(),
            email: email.into(),
            name: "Asha".into(),
        };
        let save =
            |p: &Person, id: &str| read_raw(&db, &save_person(p, id, "2026"))[0]["id"].clone();
        assert_eq!(save(&person("g1", "old@gmail.com"), "u1"), "u1");
        assert_eq!(save(&person("g1", "new@gmail.com"), "u2"), "u1");
        // Someone else who now has the old address gets their own account.
        assert_eq!(save(&person("g2", "old@gmail.com"), "u3"), "u3");
        let row = &read_raw(&db, &read_person("u1"))[0];
        assert_eq!(row["email"], "new@gmail.com");
        assert_eq!(row["name"], "Asha");
    }
}
