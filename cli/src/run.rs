//! The scripts of the project, for an agent to know which ones there are, and to ask for one. They always run in the window: this only asks.

use super::tests::here;
use super::{Answer, Args, Failure, personal_folder};
use app_core::scripts::{self, Outcome, Refusal, Script, ScriptMark, Told};
#[cfg(unix)]
use app_core::scripts::{Ask, door};
use serde_json::json;

const HOW: &str = "They run from the window, when a person asks for it.\n";
const ALLOWED: &str =
    "A person lets you run the ones that say how. They run in the window, which has to be open. The others, only a person.\n";

pub fn list(args: &Args) -> Result<Answer, Failure> {
    let (project, _) = here(args)?;
    let v = scripts::view(&project, &personal_folder()?)?.for_agents();
    let mut text = String::new();
    for (n, s) in v.scripts.iter().enumerate() {
        if n == 0 || v.scripts[n - 1].file != s.file {
            text += &format!("{}{}\n", if n == 0 { "" } else { "\n" }, s.file);
        }
        text += &describe(s);
        if v.for_an_agent(&s.id).is_ok() {
            text += &indented(&format!("You can run it: {}", scripts::order_for(&s.id)));
        }
    }
    if v.scripts.is_empty() {
        text = format!(
            "No scripts were found. These were looked for: {}. In the window, a person can choose another file.\n",
            v.looked_for.join(", ")
        );
    } else {
        text += &format!("\n{}", if v.agents { ALLOWED } else { HOW });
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

/// Asks the window to run one, and waits for it.
pub fn ask(args: &Args, id: &str) -> Result<Answer, Failure> {
    let (project, _) = here(args)?;
    let personal = personal_folder()?;
    // The window decides again. Known here, it doesn't matter whether there is one.
    scripts::asked(&project, &personal, id).map_err(|why| refused(why, id))?;
    match reach(&project, &personal, id)? {
        Told::Refused(why) => Err(refused(why, id)),
        Told::Failed(why) => Err(Failure::Other(format!("`{id}` couldn't be run: {why}"))),
        Told::Wrote { how, text, runs } => {
            let mut out = String::new();
            if text.left_out > 0 {
                out += &format!("[{} lines of the beginning are missing]\n", text.left_out);
            }
            out += &text.text;
            if !text.text.is_empty() {
                out += "\n\n";
            }
            out += &went(&how);
            if text.covered > 0 {
                out += &format!(" {} of those lines are covered: they look like a secret.", text.covered);
            }
            if runs > 0 {
                out += " How the tests came out is in `ai-orchestra tests`.";
            }
            let ok = matches!(how, Outcome::Good | Outcome::Running);
            let data = json!({ "outcome": how, "text": text.text, "covered": text.covered, "left_out": text.left_out, "runs_kept": runs });
            Ok(Answer { text: out + "\n", data, ok })
        }
        Told::Closed | Told::Started | Told::Waits => {
            Err(Failure::Other(format!("The window closed before saying how `{id}` ended. Ask the person before running it again.")))
        }
    }
}

#[cfg(unix)]
fn reach(project: &app_core::Project, personal: &std::path::Path, id: &str) -> Result<Told, Failure> {
    let asked = Ask { project: project.root().to_path_buf(), id: id.into() };
    let told = door::ask(personal, &asked, |t| {
        eprintln!(
            "{}",
            match t {
                Told::Waits => "It asks for a password. Only a person can write it, in the window.",
                _ => "It is running in the window.",
            }
        );
    });
    told.ok_or_else(|| {
        Failure::Other("Nothing ran: AI Orchestra has to be open, with this project. Ask the person to open its window.".into())
    })
}

#[cfg(windows)]
fn reach(_: &app_core::Project, _: &std::path::Path, _: &str) -> Result<Told, Failure> {
    Err(Failure::Other("Nothing ran: on Windows, AI Orchestra doesn't run scripts yet.".into()))
}

fn went(how: &Outcome) -> String {
    match how {
        Outcome::Good => "It ended well.".into(),
        Outcome::Running => "It is one that stays open: it goes on in the window, and that is what it wrote until now.".into(),
        Outcome::Stopped => "It was stopped in the window before it ended.".into(),
        Outcome::Failed { signal: Some(s), .. } => format!("It failed: something ended it ({s})."),
        Outcome::Failed { code, .. } => format!("It failed with code {code}."),
    }
}

fn refused(why: Refusal, id: &str) -> Failure {
    let why = match why {
        Refusal::Off => {
            "a person hasn't let agents run scripts in this project. They can allow it in the window, in Scripts, or run it themselves."
                .into()
        }
        Refusal::Gone => format!("there is no script `{id}`. To see them: `ai-orchestra scripts`."),
        Refusal::Careful => format!("`{id}` is marked as delicate, and only a person runs those. Ask them."),
        Refusal::NeverRead => format!("nobody has read `{id}` in this computer yet. Ask the person to run it once in the window."),
        Refusal::Changed => format!("`{id}` changed since the person read it. Ask them to read it again in the window."),
        Refusal::Unknown => {
            "what the person says of the scripts can't be read, so it isn't known which ones are delicate. `ai-orchestra scripts` says why."
                .into()
        }
        Refusal::NotOpen => "the window is open, but not with this project. Ask the person to go to it there.".into(),
        Refusal::AlreadyRunning => format!("`{id}` is already running in the window."),
    };
    Failure::Other(format!("Nothing ran: {why}"))
}
