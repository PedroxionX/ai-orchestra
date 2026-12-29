//! What a tool said, before knowing which files of the project it talks about.

use super::{cargo, junit};

#[derive(Debug, Default, PartialEq)]
pub(super) struct Report {
    pub tests: Vec<Reported>,
    /// What didn't get to run: a file that doesn't compile or can't be loaded.
    pub broken: Vec<Unloaded>,
    /// The ones that passed without saying their name.
    pub unnamed: usize,
    /// The ones that whoever ran it left out.
    pub left_out: usize,
    /// It ends before it should.
    pub cut: bool,
    /// All of it, if it isn't in a way that can be read.
    pub unread: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub(super) struct Reported {
    pub from: From,
    pub name: String,
    pub outcome: Outcome,
    /// If it failed: the short reason, and all that the tool wrote.
    pub message: String,
    pub detail: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub(super) enum Outcome {
    Skipped,
    Passed,
    Failed,
}

/// How each tool says where a test is.
#[derive(Debug, Clone, PartialEq)]
pub(super) enum From {
    Class {
        class: String,
        file: Option<String>,
    },
    Binary(Binary),
    /// An example in the documentation of the code. The name says its file.
    Docs,
}

/// One of the programs that `cargo test` makes.
#[derive(Debug, Clone, Default, PartialEq)]
pub(super) struct Binary {
    /// Its main file, from the folder of its package. Empty if the output doesn't say it.
    pub source: String,
    /// The name of the program.
    pub name: String,
    pub package: Option<String>,
    /// Its tests are inside the code, not in `tests/`.
    pub unit: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub(super) struct Unloaded {
    /// A path or, in some tools, the name of its module.
    pub file: String,
    pub line: Option<usize>,
    pub message: String,
}

/// By what comes first: the output of a tool may have the other's inside, in what a test wrote.
pub(super) fn read(text: &str) -> Report {
    let text = without_colors(text);
    let report = match (junit::starts(&text), cargo::starts(&text)) {
        (Some(x), Some(c)) if c < x => cargo::read(&text),
        (Some(_), _) => junit::read(&text),
        (None, Some(_)) => cargo::read(&text),
        (None, None) => Report::default(),
    };
    let understood = !report.tests.is_empty() || !report.broken.is_empty() || report.unnamed > 0;
    let empty = report == Report::default() && (junit::starts(&text).is_some() || cargo::starts(&text).is_some());
    if understood || report.left_out > 0 || empty { report } else { Report { unread: Some(text), ..report } }
}

/// Colors and other orders for the terminal.
pub(crate) fn without_colors(text: &str) -> String {
    let mut clean = String::with_capacity(text.len());
    let mut rest = text.chars().peekable();
    while let Some(c) = rest.next() {
        match c {
            '\u{1b}' if rest.peek() == Some(&'[') => {
                rest.next();
                // It ends with a letter or a sign.
                while rest.next().is_some_and(|c| !('@'..='~').contains(&c)) {}
            }
            // A title or a link. It ends with a bell, or with its own closing.
            '\u{1b}' if matches!(rest.peek(), Some(']' | 'P' | '_' | '^')) => {
                while let Some(c) = rest.next() {
                    if c == '\u{7}' || (c == '\u{1b}' && rest.next_if_eq(&'\\').is_some()) {
                        break;
                    }
                }
            }
            // Which letters it draws with.
            '\u{1b}' if matches!(rest.peek(), Some('(' | ')')) => {
                rest.nth(1);
            }
            // Whoever draws a progress bar writes over the same line.
            '\r' if rest.peek() != Some(&'\n') => clean.push('\n'),
            '\u{1b}' | '\r' => {}
            _ => clean.push(c),
        }
    }
    clean
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn colors_are_not_part_of_the_text() {
        let link = "`\u{1b}]8;;https://x.org\u{1b}\\test\u{1b}]8;;\u{1b}\\` ok\u{1b}]0;title\u{7}!";
        assert_eq!(without_colors(link), "`test` ok!");
        assert_eq!(without_colors("a ... \u{1b}[31mFAILED\u{1b}(B\u{1b}[m\r\n"), "a ... FAILED\n");
        assert_eq!(without_colors("\u{1b}[1m\u{1b}[31mrojo\u{1b}[0m\r\nfin [x]"), "rojo\nfin [x]");
    }

    #[test]
    fn what_is_not_understood_stays_whole() {
        let r = read("PASS  12 specs\nall good\n");
        assert_eq!(r.unread.as_deref(), Some("PASS  12 specs\nall good\n"));
        assert!(r.tests.is_empty() && !r.cut);
    }

    #[test]
    fn the_output_of_a_test_does_not_change_who_wrote_it() {
        let xml = r#"<testsuites><testsuite name="x"><testcase name="a" classname="b"/></testsuite></testsuites>"#;
        let text = format!(
            "running 1 test\ntest reads ... FAILED\n\nfailures:\n\n---- reads stdout ----\n{xml}\n\nfailures:\n    reads\n\ntest result: FAILED. 0 passed; 1 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s\n"
        );
        let r = read(&text);
        assert_eq!(r.tests.iter().map(|t| t.name.as_str()).collect::<Vec<_>>(), ["reads"]);
    }
}
