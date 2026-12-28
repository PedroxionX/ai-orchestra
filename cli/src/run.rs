//! The scripts of the project, for an agent to know which ones there are. They run from the window.

use super::tests::here;
use super::{Answer, Args, Failure, personal_folder};
use app_core::scripts::{self, Script, ScriptMark};
use serde_json::json;

const HOW: &str = "They run from the window, when a person asks for it.\n";

pub fn list(args: &Args) -> Result<Answer, Failure> {
    let (project, _) = here(args)?;
    let v = scripts::view(&project, &personal_folder()?)?.for_agents();
    let mut text = String::new();
    for (n, s) in v.scripts.iter().enumerate() {
        if n == 0 || v.scripts[n - 1].file != s.file {
            text += &format!("{}{}\n", if n == 0 { "" } else { "\n" }, s.file);
        }
        text += &describe(s);
    }
    if v.scripts.is_empty() {
        text = format!(
            "No scripts were found. These were looked for: {}. In the window, a person can choose another file.\n",
            v.looked_for.join(", ")
        );
    } else {
        text += &format!("\n{HOW}");
    }
    for file in &v.unread {
        text += &format!("`{file}` can't be understood, so its scripts aren't here.\n");
    }
    if let Some(e) = &v.notes_error {
        text += &format!("{e}\n");
    }
    let ok = v.unread.is_empty() && v.notes_error.is_none();
    Ok(Answer { text, data: json!(v), ok })
}

fn describe(s: &Script) -> String {
    let from = if s.folder.is_empty() { String::new() } else { format!(", from {}/", s.folder) };
    let mut out = if s.gone { format!("  {}: it isn't there anymore\n", s.name) } else { format!("  {}{from}\n", s.command) };
    let marks = s.note.marks.iter().map(|m| match m {
        ScriptMark::Careful => "Careful with it",
        ScriptMark::StaysOpen => "It stays open",
        ScriptMark::Tests => "It runs the tests",
    });
    // The words of the person go first. What the file says is told apart.
    let own = [&s.note.title, &s.note.about].into_iter().filter(|t| !t.is_empty()).cloned();
    let own: Vec<String> = own.chain(marks.map(String::from)).collect();
    for said in own {
        out += &indented(&said);
    }
    if let Some(c) = &s.comment {
        out += &indented(&format!("Its file says: {c}"));
    }
    if let Some(r) = &s.runs {
        out += &indented(&format!("It runs: {r}"));
    }
    out
}

fn indented(text: &str) -> String {
    text.lines().map(|l| format!("    {l}").trim_end().to_string() + "\n").collect()
}
