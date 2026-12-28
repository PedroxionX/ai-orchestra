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
    let secret: Vec<usize> = find(text).into_iter().map(|(n, _)| n).collect();
    let hidden = spoken().of("[oculto: parece un secreto]", "[hidden: it looks like a secret]");
    text.lines().enumerate().map(|(n, l)| if secret.contains(&(n + 1)) { hidden } else { l }).collect::<Vec<_>>().join("\n")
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
        ] {
            assert_eq!(find(&format!("hola\n{line}\n")).iter().map(|f| f.0).collect::<Vec<_>>(), [2], "{line}");
        }
    }

    #[test]
    fn covers_only_those_lines() {
        assert_eq!(cover("uno\ncontraseña: Taller2026\ntres"), "uno\n[oculto: parece un secreto]\ntres");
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
        ] {
            assert!(find(line).is_empty(), "{line}");
        }
    }
}
