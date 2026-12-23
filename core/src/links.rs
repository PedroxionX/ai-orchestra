//! Reads Markdown: links, mentioned paths and `@path` imports.

use pulldown_cmark::{Event, LinkType, Options, Parser, Tag, TagEnd};
use std::ops::Range;

#[derive(Debug, Default, PartialEq)]
pub struct Analysis {
    /// Markdown links: if they lead nowhere, they are broken.
    pub links: Vec<(String, usize)>,
    /// Paths written as text or as code: they only count if they exist.
    pub paths: Vec<(String, usize)>,
    /// `@path`, outside code and comments.
    pub imports: Vec<(String, usize)>,
    /// The text as the agent receives it: no front matter and no comments.
    pub clean: String,
}

pub fn analyze(text: &str) -> Analysis {
    let mut a = Analysis::default();
    let newlines: Vec<usize> = text.match_indices('\n').map(|(i, _)| i).collect();
    let line = |pos: usize| newlines.partition_point(|&s| s < pos) + 1;
    let mut code: Vec<Range<usize>> = vec![];
    let mut skipped: Vec<Range<usize>> = vec![];
    let mut strip: Vec<Range<usize>> = vec![];
    let mut data = None;

    for (event, r) in Parser::new_ext(text, Options::ENABLE_YAML_STYLE_METADATA_BLOCKS | Options::ENABLE_TABLES).into_offset_iter() {
        match event {
            Event::Start(Tag::Link { link_type, dest_url, .. } | Tag::Image { link_type, dest_url, .. }) => {
                if !matches!(link_type, LinkType::Email | LinkType::Autolink) {
                    a.links.push((dest_url.to_string(), line(r.start)));
                }
                skipped.push(r);
            }
            Event::Start(Tag::CodeBlock(_)) => skipped.push(r),
            Event::Code(_) => code.push(r),
            Event::Start(Tag::HtmlBlock) => {
                let block = text[r.clone()].trim();
                if block.starts_with("<!--") && block.ends_with("-->") {
                    strip.push(r.clone());
                }
                skipped.push(r);
            }
            Event::InlineHtml(_) => skipped.push(r),
            Event::Start(Tag::MetadataBlock(_)) => data = Some(r.start),
            Event::End(TagEnd::MetadataBlock(_)) => {
                let block = data.take().unwrap_or(r.start)..r.end;
                strip.push(block.clone());
                skipped.push(block);
            }
            _ => {}
        }
    }

    let at = |v: &[Range<usize>], pos: usize| v.iter().any(|r| r.contains(&pos));
    for (start, word) in words(text) {
        if at(&skipped, start) {
            continue;
        }
        if !at(&code, start)
            && let Some(path) = import_path(text, start, &word)
        {
            a.imports.push((path, line(start)));
            continue;
        }
        let is_decoration = |c: char| "()[]\"'`,;:*«»!?<>".contains(c);
        let clean = word.trim_start_matches(is_decoration).trim_end_matches(|c| is_decoration(c) || c == '.');
        if looks_like_path(clean) {
            a.paths.push((clean.to_string(), line(start)));
        }
    }

    let mut since = 0;
    for r in strip {
        a.clean.push_str(&text[since..r.start.max(since)]);
        since = r.end.max(since);
    }
    a.clean.push_str(&text[since..]);
    a.clean = a.clean.trim().to_string();
    a
}

/// Words separated by spaces, with their position. `\ ` does not separate.
fn words(text: &str) -> Vec<(usize, String)> {
    let mut v = vec![];
    let mut start = None;
    let mut escaped = false;
    for (i, c) in text.char_indices() {
        if c.is_whitespace() && !(escaped && c == ' ') {
            if let Some(s) = start.take() {
                v.push((s, text[s..i].to_string()));
            }
        } else if start.is_none() {
            start = Some(i);
        }
        escaped = c == '\\' && !escaped;
    }
    if let Some(s) = start {
        v.push((s, text[s..].to_string()));
    }
    v
}

/// `@path` at the start of a word. Skips mentions of people and packages such as `@types/node`.
fn import_path(text: &str, start: usize, word: &str) -> Option<String> {
    let unopened = word.trim_start_matches(['(', '"', '\'']);
    let path = unopened.strip_prefix('@')?;
    if text[..start].ends_with('\\') {
        return None;
    }
    let path = path.replace("\\ ", " ");
    let path = path.trim_end_matches([')', '"', '\'', ',', ';', ':', '.', '!', '?']);
    let has_extension = crate::config::extension(path).is_some_and(|e| e.len() <= 8 && e.chars().all(char::is_alphanumeric));
    let explicit = ["./", "../", "~/", "/"].iter().any(|p| path.starts_with(p)) && path.len() > 2;
    (has_extension || explicit).then(|| path.to_string())
}

fn looks_like_path(p: &str) -> bool {
    let valid_chars = p.chars().all(|c| c.is_alphanumeric() || matches!(c, '/' | '.' | '-' | '_' | '~' | '@'));
    valid_chars && (p.contains('/') || crate::config::extension(p).is_some_and(|e| e.chars().any(char::is_alphabetic)))
}

/// The `paths` patterns in a rule's front matter. `None` if it has none.
pub fn rule_paths(text: &str) -> Option<Vec<String>> {
    let rest = text.trim_start_matches('\u{feff}').strip_prefix("---")?;
    let fin = rest.find("\n---")?;
    let mut lines = rest[..fin].lines();
    let strip = |s: &str| s.trim().trim_matches(['"', '\'']).to_string();
    let value = lines.by_ref().find_map(|l| l.strip_prefix("paths:"))?.trim().to_string();
    let items: Vec<String> = if value.is_empty() {
        lines.map_while(|l| l.trim_start().strip_prefix('-').map(strip)).collect()
    } else {
        let v = value.trim_start_matches('[').trim_end_matches(']').trim_matches(['"', '\'']);
        split_commas(v).iter().map(|s| strip(s)).collect()
    };
    let items: Vec<String> = items.into_iter().filter(|p| !p.is_empty()).collect();
    (!items.is_empty()).then_some(items)
}

/// Splits on commas without breaking `{ts,tsx}`.
fn split_commas(s: &str) -> Vec<String> {
    let (mut v, mut current, mut level) = (vec![], String::new(), 0);
    for c in s.chars() {
        match c {
            '{' => level += 1,
            '}' => level -= 1,
            ',' if level == 0 => {
                v.push(std::mem::take(&mut current));
                continue;
            }
            _ => {}
        }
        current.push(c);
    }
    v.push(current);
    v
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn imports_only_outside_code_and_comments() {
        let a = analyze(
            "Lee @docs/guia.md y @README.md.\n\n`@no.md`\n\n```\n@tampoco.md\n```\n\n<!-- @oculto.md -->\n\nCon espacio @Design\\ Docs/api.md\n",
        );
        let paths: Vec<_> = a.imports.iter().map(|(r, l)| (r.as_str(), *l)).collect();
        assert_eq!(paths, [("docs/guia.md", 1), ("README.md", 1), ("Design Docs/api.md", 11)]);
        assert!(!a.clean.contains("oculto"));
        assert!(a.clean.contains("@tampoco.md"));
    }

    #[test]
    fn people_emails_and_packages_are_not_imports() {
        let a = analyze("Pregunta a @ana o a equipo@ejemplo.com. Usa @types/node.");
        assert!(a.imports.is_empty(), "{:?}", a.imports);
    }

    #[test]
    fn links_and_paths_with_their_line() {
        let a = analyze("# Uno\n\n[guía](docs/a.md#parte) y `docs/b.md`.\nver servicios/cobros/.\n");
        assert_eq!(a.links, [("docs/a.md#parte".to_string(), 3)]);
        assert_eq!(a.paths, [("docs/b.md".to_string(), 3), ("servicios/cobros/".to_string(), 4)]);
    }

    #[test]
    fn rule_paths_in_every_form() {
        let r = |s: &str| rule_paths(s);
        assert_eq!(
            r("---\npaths:\n  - \"src/**/*.{ts,tsx}\"\n  - 'lib/*.ts'\n---\nx"),
            Some(vec!["src/**/*.{ts,tsx}".into(), "lib/*.ts".into()])
        );
        assert_eq!(r("---\npaths: src/*.{a,b}, docs/*.md\n---\n"), Some(vec!["src/*.{a,b}".into(), "docs/*.md".into()]));
        assert_eq!(r("---\npaths: [\"a.md\", \"b.md\"]\n---\n"), Some(vec!["a.md".into(), "b.md".into()]));
        assert_eq!(r("---\ntitulo: x\n---\n"), None);
        assert_eq!(r("# Sin encabezado"), None);
    }
}
