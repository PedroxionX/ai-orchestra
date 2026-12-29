//! Text that looks like a password or a key. What it looks like is in `config/secretos.toml`.

use crate::language::spoken;
use regex::Regex;
use serde::Deserialize;
use std::sync::LazyLock;

#[derive(Deserialize)]
struct Shapes {
    #[serde(rename = "forma")]
    shapes: Vec<Shape>,
}

#[derive(Deserialize)]
struct Shape {
    #[serde(rename = "nombre")]
    spanish: String,
    #[serde(rename = "en_ingles")]
    english: String,
    #[serde(rename = "patron")]
    pattern: String,
}

static SHAPES: LazyLock<Vec<(Shape, Regex)>> = LazyLock::new(|| {
    let all: Shapes = toml::from_str(include_str!("../../config/secretos.toml")).expect("the built-in secrets are right");
    let ready = |s: Shape| Regex::new(&s.pattern).map(|r| (s, r)).expect("the built-in patterns are right");
    all.shapes.into_iter().map(ready).collect()
});

/// The lines that look like a secret, from 1, and what each one looks like. Never the secret itself.
pub(crate) fn find(text: &str) -> Vec<(usize, String)> {
    let looks = |line: &str| SHAPES.iter().find(|(_, r)| r.is_match(line)).map(|(s, _)| spoken().of(&s.spanish, &s.english).clone());
    text.lines().enumerate().filter_map(|(n, l)| Some((n + 1, looks(l)?))).collect()
}

/// The same text, without the lines that look like a secret.
pub(crate) fn cover(text: &str) -> String {
    covered(text).0
}

/// What is written in the place of one.
pub(crate) fn hidden() -> &'static str {
    spoken().of("[oculto: parece un secreto]", "[hidden: it looks like a secret]")
}

/// Shorter than this, it would also cover common words.
const LEAST: usize = 6;

/// Also says how many lines are covered. What a line calls a password is covered wherever else it is written.
pub(crate) fn covered(text: &str) -> (String, usize) {
    covered_with(text, &[])
}

/// The passwords of a text, to cover them in another.
pub(crate) fn values(text: &str) -> Vec<String> {
    let mut all: Vec<String> = text.lines().flat_map(|l| shapes_in(l).1).map(String::from).collect();
    all.sort();
    all.dedup();
    all
}

/// Whether a line has a secret, and what the secret is if it can be told apart from the rest.
fn shapes_in(line: &str) -> (bool, Vec<&str>) {
    let (mut secret, mut values) = (false, vec![]);
    for (_, r) in SHAPES.iter() {
        for found in r.captures_iter(line) {
            secret = true;
            // The one of the password is the last part of its shape, up to where the word ends.
            let Some(value) = found.iter().flatten().last() else { continue };
            let whole = line[value.start()..].split(|c: char| c.is_whitespace() || "\"'`".contains(c)).next().unwrap_or_default();
            values.extend([value.as_str(), whole].into_iter().filter(|v| v.chars().count() >= LEAST));
        }
    }
    (secret, values)
}

/// `known` are the ones that another text already told.
pub(crate) fn covered_with(text: &str, known: &[String]) -> (String, usize) {
    let lines: Vec<&str> = text.lines().collect();
    let mut secret = vec![false; lines.len()];
    let mut values: Vec<&str> = known.iter().map(String::as_str).collect();
    for (n, line) in lines.iter().enumerate() {
        let (has, found) = shapes_in(line);
        secret[n] = has;
        values.extend(found);
    }
    cover_keys(&lines, &mut secret);
    for (n, line) in lines.iter().enumerate() {
        secret[n] |= values.iter().any(|v| line.contains(v));
    }
    let hidden = hidden();
    let shown: Vec<&str> = lines.iter().zip(&secret).map(|(l, s)| if *s { hidden } else { l }).collect();
    (shown.join("\n"), secret.iter().filter(|s| **s).count())
}

/// A private key takes many lines, and only its first and its last ones say what it is.
fn cover_keys(lines: &[&str], secret: &mut [bool]) {
    let ends = |l: &str| l.contains("-----END ") && l.contains("PRIVATE KEY");
    let starts = |l: &str| l.contains("-----BEGIN ") && l.contains("PRIVATE KEY");
    let mut inside = false;
    for (n, line) in lines.iter().enumerate() {
        inside |= starts(line);
        if ends(line) && !inside {
            // Its start was lost.
            let body = |l: &str| l.trim().len() >= 16 && l.trim().chars().all(|c| c.is_ascii_alphanumeric() || "+/=".contains(c));
            let from = lines[..n].iter().rposition(|l| !body(l)).map_or(0, |at| at + 1);
            secret[from..=n].fill(true);
        }
        secret[n] |= inside;
        inside &= !ends(line);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_ones_with_a_known_shape() {
        // Made in pieces, so that nobody takes this file for a leak.
        let key = |start: &str, n: usize| format!("{start}{}", "a1B2c3D4".repeat(8).chars().take(n).collect::<String>());
        for line in [
            key("ghp_", 36),
            key("usa sk-", 40),
            format!("AKIA{}", "A1B2C3D4E5F6G7H8"),
            "-----BEGIN OPENSSH PRIVATE KEY-----".into(),
            "postgres://ana:abc@servidor/base".into(),
            "contraseña: Taller2026".into(),
            "**Password**: `hunter22`".into(),
            "API_KEY=ab12cd34".into(),
            key("curl -H 'Authorization: Bearer ", 24),
            "Authorization: Basic YW5hOmNhc2NhYmVs".into(),
            key("Set-Cookie: tema=claro; sesion=", 24),
        ] {
            assert_eq!(find(&format!("hola\n{line}\n")).iter().map(|f| f.0).collect::<Vec<_>>(), [2], "{line}");
        }
    }

    #[test]
    fn covers_only_those_lines() {
        assert_eq!(cover("uno\ncontraseña: Taller2026\ntres"), "uno\n[oculto: parece un secreto]\ntres");
    }

    #[test]
    fn covers_the_same_password_where_nobody_says_what_it_is() {
        let text = "DB_PASSWORD=Taller2026$x\nentrando con Taller2026$x\nel taller abre en 2026\nmysql://ana:cascabel@base/uno\nerror: cascabel no entra";
        let hidden = "[oculto: parece un secreto]";
        assert_eq!(covered(text), ([hidden, hidden, "el taller abre en 2026", hidden, hidden].join("\n"), 4));
    }

    #[test]
    fn covers_the_key_of_a_request_wherever_it_is() {
        let key = "a1B2c3D4".repeat(3);
        let text = format!("> Authorization: Bearer {key}==\n< 200\nguardé {key}\n> Cookie: a=b; sid={key}%3D; tema=claro");
        let hidden = "[oculto: parece un secreto]";
        assert_eq!(covered(&text), ([hidden, "< 200", hidden, hidden].join("\n"), 3));
    }

    #[test]
    fn covers_a_whole_private_key() {
        let body = "a1B2c3D4".repeat(8);
        let key = |edge: &str| format!("-----{edge} RSA PRIVATE KEY-----");
        let (shown, lines) = covered(&["antes", &key("BEGIN"), &body, "corta==", &key("END"), "después"].join("\n"));
        assert_eq!((lines, shown.starts_with("antes\n"), shown.ends_with("\ndespués")), (4, true, true));
        assert!(!shown.contains("corta") && !shown.contains("a1B2"));
        // Only its end is left, or only its start.
        assert_eq!(covered(&["antes de la llave", &body, &body, &key("END"), "después"].join("\n")).1, 3);
        assert_eq!(covered(&["antes", &key("BEGIN"), &body].join("\n")).1, 2);
    }

    #[test]
    fn common_text_is_not_a_secret() {
        for line in [
            "La contraseña: la que te dieron",
            "token: <tu-token>",
            "api_key = ${API_KEY_2}",
            "Cambia la clave del locker 12",
            "https://github.com/ana/taller",
            "git@github.com:ana/taller.git",
            "sk-corta",
            "| Token | 3 |",
            "Authorization: Bearer <tu-token>",
            "Authorization: Bearer $TOKEN_2",
            "The bearer authentication-scheme is in RFC 6750",
            "Authorization: Basic authentication",
            "Es un curso basic YW5hOmNhc2NhYmVs",
            "Set-Cookie: tema=claro; Max-Age=3600",
            "cookie: la de la sesión",
        ] {
            assert!(find(line).is_empty(), "{line}");
        }
    }
}
