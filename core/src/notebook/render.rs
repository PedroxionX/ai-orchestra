//! Puts the values into a piece's text. An option without a value leaves no trace.

use super::piece::{OptionSpec, Value};
use std::collections::BTreeMap;

pub type Values = BTreeMap<String, Value>;

enum Token<'a> {
    Text(&'a str),
    /// The name inside `{{…}}`.
    Slot(&'a str),
}

fn tokens(line: &str) -> Vec<Token<'_>> {
    let mut list = vec![];
    let mut text = 0;
    let mut from = 0;
    while let Some(open) = line[from..].find("{{").map(|i| from + i) {
        let Some(close) = line[open..].find("}}").map(|i| open + i) else { break };
        let name = line[open + 2..close].trim();
        if !name.is_empty() && name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_') {
            list.push(Token::Text(&line[text..open]));
            list.push(Token::Slot(name));
            text = close + 2;
            from = text;
        } else {
            from = open + 1;
        }
    }
    list.push(Token::Text(&line[text..]));
    list
}

/// Everything that looks like `{{name}}`, declared or not.
pub fn placeholders(text: &str) -> Vec<String> {
    let names = text.lines().flat_map(tokens).filter_map(|t| if let Token::Slot(n) = t { Some(n.to_string()) } else { None });
    let mut list: Vec<String> = names.collect();
    list.dedup();
    list
}

pub fn fill(template: &str, options: &[OptionSpec], values: &Values) -> String {
    fill_with(template, &|name| {
        let option = options.iter().find(|o| o.name == name)?;
        let value = values.get(name).filter(|v| !v.is_empty());
        Some(match (value, &option.phrase) {
            (None, _) => Slot::Empty,
            (Some(v), None) => Slot::of(v),
            (Some(v), Some(phrase)) => Slot::Text(fill_with(phrase, &|n| (n == name).then(|| Slot::of(v)))),
        })
    })
}

enum Slot {
    Empty,
    Text(String),
    Items(Vec<String>),
}

impl Slot {
    fn of(v: &Value) -> Slot {
        match v {
            Value::List(l) => Slot::Items(l.clone()),
            Value::Text(t) => Slot::Text(t.clone()),
            Value::Number(n) => Slot::Text(n.to_string()),
            Value::YesNo(_) => Slot::Empty,
        }
    }
}

fn fill_with(template: &str, slot: &dyn Fn(&str) -> Option<Slot>) -> String {
    let mut lines: Vec<String> = vec![];
    let mut skip_blank = false;
    for line in template.lines() {
        if line.trim().is_empty() {
            if !skip_blank {
                lines.push(line.into());
            }
            continue;
        }
        skip_blank = false;
        match fill_line(line, slot) {
            Some(filled) => lines.push(filled),
            // The blank line after it would double the one before.
            None => skip_blank = lines.last().is_none_or(|l| l.trim().is_empty()),
        }
    }
    lines.join("\n").trim_end().to_string()
}

/// `None` if the line only had options without a value.
fn fill_line(line: &str, slot: &dyn Fn(&str) -> Option<Slot>) -> Option<String> {
    let tokens = tokens(line);
    // A list marker followed by a list: one line per item.
    if let [Token::Text(marker), Token::Slot(name), Token::Text(end)] = tokens[..]
        && is_marker(marker)
        && end.trim().is_empty()
        && let Some(Slot::Items(items)) = slot(name)
    {
        return Some(repeat(marker, &items));
    }
    let mut out = String::new();
    let mut left_empty = false;
    let mut any_empty = false;
    for t in tokens {
        let text = match t {
            Token::Text(t) => t.to_string(),
            Token::Slot(name) => match slot(name) {
                None => format!("{{{{{name}}}}}"),
                Some(Slot::Text(t)) => t,
                Some(Slot::Items(items)) => in_words(&items),
                Some(Slot::Empty) => {
                    left_empty = true;
                    any_empty = true;
                    continue;
                }
            },
        };
        // Whoever left takes one of the spaces around with it.
        let joined = left_empty && (out.is_empty() || out.ends_with(' '));
        out.push_str(if joined { text.trim_start_matches(' ') } else { &text });
        left_empty = left_empty && text.is_empty();
    }
    if any_empty {
        out.truncate(out.trim_end().len());
        if out.trim().is_empty() || is_marker(&format!("{out} ")) {
            return None;
        }
    }
    Some(out)
}

/// `- `, `* `, `1. ` or `- [ ] `, with or without indentation.
fn is_marker(text: &str) -> bool {
    let Some(t) = text.strip_suffix(' ') else { return false };
    let t = t.trim();
    let t = t.strip_suffix("[ ]").map_or(t, str::trim);
    matches!(t, "-" | "*" | "+") || number_of(t).is_some()
}

fn number_of(marker: &str) -> Option<(usize, char)> {
    let end = marker.chars().last().filter(|c| matches!(c, '.' | ')'))?;
    marker[..marker.len() - 1].parse().ok().map(|n| (n, end))
}

fn repeat(marker: &str, items: &[String]) -> String {
    let indent = &marker[..marker.len() - marker.trim_start().len()];
    let number = number_of(marker.trim());
    let line = |(i, item): (usize, &String)| {
        let start = number.map_or(marker.to_string(), |(n, end)| format!("{indent}{}{end} ", n + i));
        // The rest of a long item stays under its first line.
        let under = " ".repeat(start.chars().count() - if start.contains("[ ]") { 4 } else { 0 });
        format!("{start}{}", item.replace('\n', &format!("\n{under}")))
    };
    items.iter().enumerate().map(line).collect::<Vec<_>>().join("\n")
}

/// «a, b y c».
fn in_words(items: &[String]) -> String {
    match items {
        [] => String::new(),
        [one] => one.clone(),
        [first @ .., last] => {
            let l = last.to_lowercase();
            let sounds_i = l.starts_with(['i', 'í']) || (l.starts_with("hi") && !l.starts_with("hie") && !l.starts_with("hia"));
            format!("{} {} {last}", first.join(", "), if sounds_i { "e" } else { "y" })
        }
    }
}
