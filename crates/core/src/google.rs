//! Checking the ID token that Google gives someone who signs in (#35).
//!
//! An ID token is three base64 parts, `header.claims.signature`. The Worker checks the
//! signature with Google's public key; everything else is decided here.
//! Google's rules: <https://developers.google.com/identity/gsi/web/guides/verify-google-id-token>

use base64::{Engine, prelude::BASE64_URL_SAFE_NO_PAD};
use serde::{Deserialize, de::DeserializeOwned};
use sha2::{Digest, Sha256};

/// How far Google's clock and ours may differ, in seconds.
const CLOCK_SKEW: i64 = 60;

/// A token that has been taken apart, but NOT checked yet.
#[derive(Debug)]
pub struct IdToken<'a> {
    /// Which of Google's keys signed it.
    pub key_id: String,
    /// The text that was signed.
    pub signed: &'a str,
    pub signature: Vec<u8>,
    claims: Claims,
}

#[derive(Debug, Deserialize)]
struct Header {
    alg: String,
    kid: String,
}

#[derive(Debug, Deserialize)]
struct Claims {
    iss: String,
    aud: String,
    exp: i64,
    iat: i64,
    nonce: Option<String>,
    sub: String,
    email: Option<String>,
    #[serde(default)]
    email_verified: bool,
    /// The organisation, for a Google Workspace account.
    hd: Option<String>,
    name: Option<String>,
}

/// Who signed in, according to Google.
#[derive(Debug, PartialEq, Eq)]
pub struct Person {
    pub google_sub: String,
    /// In lower case.
    pub email: String,
    pub name: String,
}

#[derive(Debug, PartialEq, Eq)]
pub enum Refusal {
    /// Not a good token for this app, now and in this browser.
    BadToken(&'static str),
    /// Google can't promise that this email still belongs to this person.
    UnconfirmedEmail,
}

fn decode<T: DeserializeOwned>(part: &str) -> Option<T> {
    serde_json::from_slice(&BASE64_URL_SAFE_NO_PAD.decode(part).ok()?).ok()
}

impl<'a> IdToken<'a> {
    pub fn parse(token: &'a str) -> Option<Self> {
        let (signed, signature) = token.rsplit_once('.')?;
        let (header, claims) = signed.split_once('.')?;
        let header: Header = decode(header)?;
        // Never let a token choose how it is checked.
        if header.alg != "RS256" {
            return None;
        }
        Some(Self {
            key_id: header.kid,
            signed,
            signature: BASE64_URL_SAFE_NO_PAD.decode(signature).ok()?,
            claims: decode(claims)?,
        })
    }

    /// Who this is. Call it only after checking the signature.
    pub fn person(self, client_id: &str, nonce: &str, now: i64) -> Result<Person, Refusal> {
        let c = self.claims;
        let bad = |why| Err(Refusal::BadToken(why));
        if c.iss != "https://accounts.google.com" && c.iss != "accounts.google.com" {
            return bad("issuer");
        }
        // Made for another app.
        if c.aud != client_id {
            return bad("audience");
        }
        if c.exp <= now - CLOCK_SKEW {
            return bad("expired");
        }
        if c.iat > now + CLOCK_SKEW {
            return bad("from the future");
        }
        // Asked for by another browser, so perhaps stolen.
        if c.nonce.as_deref() != Some(nonce) {
            return bad("nonce");
        }
        if c.sub.is_empty() {
            return bad("no subject");
        }
        let email = normal_email(c.email.as_deref().unwrap_or_default());
        // Google only speaks for Gmail and Workspace addresses. Another address was
        // confirmed once, but may belong to someone else by now.
        let google_owns_it = email.ends_with("@gmail.com") || c.hd.is_some();
        if !c.email_verified || !google_owns_it {
            return Err(Refusal::UnconfirmedEmail);
        }
        Ok(Person {
            google_sub: c.sub,
            name: c.name.unwrap_or_else(|| email.clone()),
            email,
        })
    }
}

/// The nonce to send to Google for a browser that holds `secret` in a cookie. The
/// token shows the nonce but not the secret, so a stolen token is no use elsewhere.
pub fn nonce_for(secret: &str) -> String {
    BASE64_URL_SAFE_NO_PAD.encode(Sha256::digest(secret))
}

fn normal_email(email: &str) -> String {
    email.trim().to_lowercase()
}

/// Is this email on the invite list? The list is text, separated by commas or spaces.
pub fn is_invited(list: &str, email: &str) -> bool {
    let email = normal_email(email);
    list.split(|c: char| c == ',' || c.is_whitespace())
        .any(|entry| !entry.is_empty() && normal_email(entry) == email)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_db::random_secret;
    use serde_json::{Value, json};
    use std::sync::LazyLock;

    const NOW: i64 = 1_800_000_000;
    static NONCE: LazyLock<String> = LazyLock::new(random_secret);

    fn claims() -> Value {
        json!({
            "iss": "https://accounts.google.com", "aud": "our-app", "sub": "123",
            "exp": NOW + 3600, "iat": NOW, "nonce": *NONCE,
            "email": "Asha@Gmail.com", "email_verified": true, "name": "Asha",
        })
    }

    fn token(header: &Value, claims: &Value) -> String {
        let part = |v: &Value| BASE64_URL_SAFE_NO_PAD.encode(v.to_string());
        format!("{}.{}.c2ln", part(header), part(claims))
    }

    fn check(claims: &Value) -> Result<Person, Refusal> {
        let text = token(&json!({"alg": "RS256", "kid": "k"}), claims);
        IdToken::parse(&text)
            .unwrap()
            .person("our-app", &NONCE, NOW)
    }

    fn with(name: &str, value: Value) -> Value {
        let mut all = claims();
        all[name] = value;
        all
    }

    #[test]
    fn a_good_token_says_who_it_is() {
        let person = check(&claims()).unwrap();
        assert_eq!(
            person,
            Person {
                google_sub: "123".into(),
                email: "asha@gmail.com".into(),
                name: "Asha".into()
            }
        );
        assert!(check(&with("iss", json!("accounts.google.com"))).is_ok());
        let unnamed = check(&with("name", Value::Null)).unwrap();
        assert_eq!(unnamed.name, "asha@gmail.com");
    }

    #[test]
    fn a_token_is_taken_apart_for_the_signature_check() {
        let text = token(&json!({"alg": "RS256", "kid": "k"}), &claims());
        let parsed = IdToken::parse(&text).unwrap();
        assert_eq!(parsed.key_id, "k");
        assert_eq!(parsed.signature, b"sig");
        assert_eq!(format!("{}.c2ln", parsed.signed), text);
    }

    #[test]
    fn anything_else_is_no_token() {
        for text in ["", "a", "a.b", "a.b.c", "....", "e30.e30.c2ln"] {
            assert!(IdToken::parse(text).is_none(), "{text}");
        }
        for alg in ["none", "HS256", "rs256"] {
            let text = token(&json!({"alg": alg, "kid": "k"}), &claims());
            assert!(IdToken::parse(&text).is_none(), "{alg}");
        }
    }

    #[test]
    fn a_token_for_another_app_time_or_browser_is_refused() {
        for (name, value, why) in [
            ("iss", json!("https://evil.example"), "issuer"),
            ("aud", json!("another-app"), "audience"),
            ("exp", json!(NOW - 60), "expired"),
            ("iat", json!(NOW + 61), "from the future"),
            ("nonce", json!("other"), "nonce"),
            ("nonce", Value::Null, "nonce"),
            ("sub", json!(""), "no subject"),
        ] {
            assert_eq!(check(&with(name, value)), Err(Refusal::BadToken(why)));
        }
        // Clocks may differ a little.
        assert!(check(&with("exp", json!(NOW - 59))).is_ok());
        assert!(check(&with("iat", json!(NOW + 60))).is_ok());
    }

    #[test]
    fn only_emails_that_google_speaks_for_count() {
        let refused = Err(Refusal::UnconfirmedEmail);
        assert_eq!(check(&with("email_verified", json!(false))), refused);
        assert_eq!(check(&with("email", Value::Null)), refused);
        let other = with("email", json!("asha@example.com"));
        assert_eq!(check(&other), refused);
        let mut workspace = other;
        workspace["hd"] = json!("example.com");
        assert_eq!(check(&workspace).unwrap().email, "asha@example.com");
    }

    #[test]
    fn the_nonce_doesnt_give_the_secret_away() {
        // SHA-256 of "abc", from the standard.
        assert_eq!(
            nonce_for("abc"),
            "ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0"
        );
    }

    #[test]
    fn the_invite_list_takes_whole_emails_only() {
        let list = "asha@gmail.com, Biju@Example.com\nchitra@gmail.com";
        for email in ["asha@gmail.com", "ASHA@gmail.com", "biju@example.com"] {
            assert!(is_invited(list, email), "{email}");
        }
        for email in ["sha@gmail.com", "asha@gmail.co", "gmail.com", ""] {
            assert!(!is_invited(list, email), "{email}");
        }
        assert!(!is_invited("", "asha@gmail.com"));
        assert!(!is_invited(" , ", ""));
    }
}
