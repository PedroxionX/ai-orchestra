//! How the tests came out. They are never run from here: a person or an agent runs them, and hands over the report.

use super::{Answer, Args, Failure, count, made_text, notebooks, personal_folder, project_root, tdd};
use app_core::Project;
use app_core::runs::{self, RunResult, SavedRun, Signal, Source, SuiteView, TestState, TestsRequest, TestsTask, TestsView, clock};
use serde_json::json;
use std::io::IsTerminal;
use std::path::Path;

/// More than these don't help whoever has to fix them.
const MAX_SHOWN: usize = 20;
const MAX_LINES: usize = 12;
const MAX_UNREAD: usize = 40;

/// The project, and the folder of it where the person or the agent is.
pub fn here(args: &Args) -> Result<(Project, String), Failure> {
    let here = Path::new(".").canonicalize()?;
    let root = project_root(args, &here)?.map_or_else(|| Ok(here.clone()), |r| r.canonicalize())?;
    let inside = here.strip_prefix(&root).unwrap_or(Path::new(""));
    let folder = inside.components().map(|c| c.as_os_str().to_string_lossy()).collect::<Vec<_>>().join("/");
    Ok((Project::open(&root)?, folder))
}

pub fn show(args: &Args) -> Result<Answer, Failure> {
    let (project, _) = here(args)?;
    let v = runs::view(&project, &personal_folder()?)?;
    let mut text = v.suites.iter().map(suite_text).collect::<Vec<_>>().join("\n");
    if !text.is_empty() {
        text.push('\n');
    }
    let how: String = v.suites.iter().filter(|s| !s.save.is_empty()).map(how_to_save).collect();
    if how.is_empty() && v.loose.is_empty() {
        text += "There are no tests here, or they are called in a way that isn't known. If there are, hand over what they write, or an XML\n\
                 report of JUnit:\n  your command 2>&1 | ai-orchestra tests --save -\n  ai-orchestra tests --save report.xml\n";
    } else if !how.is_empty() {
        text += &format!("To save a run\n{how}");
    }
    if !v.usual_ways.is_empty() || !v.loose.is_empty() {
        let gap = if how.is_empty() { "" } else { "\n" };
        let ran = v.suites.iter().filter(|s| s.save.is_empty()).flat_map(|s| &s.files);
        let files: Vec<String> = v.loose.iter().chain(ran).cloned().collect();
        text += &format!("{gap}How these are run isn't known: {}\n{}", listed(&files), usual_ways(&v));
    }
    if v.unreadable > 0 {
        text += &format!("\n{} can't be read.\n", count(v.unreadable, "saved run"));
    }
    Ok(Answer { text, data: json!(v), ok: true })
}

/// The text that asks for a fix. Part of the name is enough, if it is only of one that fails.
pub fn fix(args: &Args, name: Option<&str>) -> Result<Answer, Failure> {
    let (project, _) = here(args)?;
    let personal = personal_folder()?;
    let v = runs::view(&project, &personal)?;
    let library = notebooks(args)?.library();
    let failing: Vec<(&SuiteView, &TestState)> = v.suites.iter().flat_map(|s| s.tests.iter().filter(fails).map(move |t| (s, t))).collect();
    let broken = v.suites.iter().find(|s| s.last.as_ref().is_some_and(|r| !r.broken.is_empty()));
    let task = match (name, broken) {
        (None, Some(s)) => TestsTask::Compile { folder: s.folder.clone() },
        _ => {
            let (s, t) = chosen(name, &failing, &v)?;
            TestsTask::Fix { folder: s.folder.clone(), file: t.file.clone(), name: t.name.clone() }
        }
    };
    let pieces = if args.pieces.is_empty() { runs::usual_pieces(&library) } else { args.pieces.clone() };
    let made = runs::prepare(&project, &personal, &library, &TestsRequest { task, pieces: pieces.clone() })?;
    made_text(args, made, json!({ "pieces": pieces }))
}

fn fails(t: &&TestState) -> bool {
    matches!(t.signal, Signal::Broke | Signal::Fails)
}

fn chosen<'a>(
    name: Option<&str>,
    failing: &[(&'a SuiteView, &'a TestState)],
    v: &TestsView,
) -> Result<(&'a SuiteView, &'a TestState), Failure> {
    if failing.is_empty() && v.suites.iter().all(|s| s.last.is_none()) {
        return Err(Failure::Other("No run is saved, so what fails isn't known. `ai-orchestra tests` says how to save one.".into()));
    }
    let asked = name.unwrap_or_default().to_lowercase();
    let exact: Vec<_> = failing.iter().filter(|(_, t)| t.name.to_lowercase() == asked).collect();
    // Two may be called the same: then, the file says which.
    let has = |t: &TestState| [Some(&t.name), t.file.as_ref()].into_iter().flatten().any(|x| x.to_lowercase().contains(&asked));
    let found = if exact.is_empty() { failing.iter().filter(|(_, t)| has(t)).collect() } else { exact };
    match (&found[..], name) {
        ([one], _) => Ok(**one),
        ([], Some(name)) if v.suites.iter().flat_map(|s| &s.tests).any(has) => {
            Err(Failure::Other(format!("`{name}` doesn't fail in the last run that had it.")))
        }
        ([], Some(name)) => Err(Failure::Other(format!("No test that fails is called like `{name}`. To see them: `ai-orchestra tests`."))),
        ([], None) => Err(Failure::Other("Nothing fails in the last runs.".into())),
        (several, _) => {
            let list: Vec<String> = several.iter().map(|(_, t)| format!("  {}{}", t.name, in_file(t))).collect();
            let list = indented(&list.iter().map(String::as_str).take(MAX_SHOWN).collect::<Vec<_>>(), "");
            Err(Failure::Other(format!(
                "Several fail. Say which one, by its name or its file, as in `ai-orchestra tests name --fix`:\n{list}"
            )))
        }
    }
}

fn in_file(t: &TestState) -> String {
    t.file.as_ref().map(|f| format!(", in {f}")).unwrap_or_default()
}

/// From the folder where the tests are run. The tool has to be one that can be read.
fn usual_ways(v: &TestsView) -> String {
    let ways: String = v.usual_ways.iter().map(|w| format!("    {}\n", w.join("\n    "))).collect();
    if ways.is_empty() {
        return "  An XML report of JUnit can be saved: ai-orchestra tests --save report.xml\n".into();
    }
    format!("  With one of these tools, its report is saved like this:\n{ways}")
}

fn how_to_save(s: &SuiteView) -> String {
    format!("  From {}:\n    {}\n", place(&s.folder), s.save.join("\n    "))
}

pub fn place(folder: &str) -> &str {
    if folder.is_empty() { "the project's root" } else { folder }
}

/// Without a path, the report is where the tool leaves it.
pub fn save(args: &Args, path: Option<&str>) -> Result<Answer, Failure> {
    let (project, folder) = here(args)?;
    let personal = personal_folder()?;
    let mut input = std::io::stdin();
    let source = match path {
        Some("-") if input.is_terminal() => {
            return Err(Failure::Usage("Nothing is being handed over. Use it after a `|`: `ai-orchestra tests` says how.".into()));
        }
        Some("-") => Source::Input(&mut input),
        Some(p) if !Path::new(p).exists() => return Err(Failure::Other(format!("There is no file `{p}`."))),
        Some(p) => Source::Path(Path::new(p)),
        None => Source::Left,
    };
    let saved = runs::save(&project, &personal, &folder, source)?;
    let mut v = runs::view(&project, &personal)?;
    v.suites.retain(|s| saved.iter().any(|r| r.run.folder == s.folder));
    let text = saved.iter().map(|r| {
        let suite = v.suites.iter().find(|s| s.folder == r.run.folder);
        format!("Saved.{}\n\n{}{}", older(r), suite.map(suite_text).unwrap_or_default(), unread(r, &v))
    });
    let mut text = text.collect::<Vec<_>>().join("\n");
    let mut ok = saved.iter().all(|r| r.run.is_good() && r.older_than.is_none());
    let mut data = json!({ "saved": v.suites, "older_than": saved.iter().filter_map(|r| r.older_than.as_ref()).collect::<Vec<_>>() });
    if let Some(number) = args.change {
        let (told, change) = tdd::tie(args, number, &saved);
        text += &told;
        ok &= change.is_some();
        data["change"] = json!(change);
    }
    Ok(Answer { text, data, ok })
}

fn older(r: &SavedRun) -> String {
    let why =
        |f| format!(" But the report is from before the last change in `{f}`: if the tests didn't run now, the code may not compile.");
    r.older_than.as_ref().map(why).unwrap_or_default()
}

/// Whoever ran it with a `|` hasn't seen it.
fn unread(r: &SavedRun, v: &TestsView) -> String {
    let Some(text) = &r.run.unread else { return String::new() };
    let lines: Vec<&str> = text.trim_end().lines().collect();
    let from = lines.len().saturating_sub(MAX_UNREAD);
    format!("{}\nIt was kept as it is. It ends like this:\n{}\n", usual_ways(v), indented(&lines[from..], "  "))
}

fn suite_text(s: &SuiteView) -> String {
    let Some(last) = &s.last else { return format!("{}: no run is saved\n", place(&s.folder)) };
    let result = match last.result {
        RunResult::NotCompiled => "it didn't compile or load, so no test ran".into(),
        RunResult::Unclear if last.failed + last.passed == 0 => "what the tool wrote can't be understood".into(),
        _ if last.failed > 0 => format!("{} of {} failed", last.failed, last.failed + last.passed),
        _ => format!("{} passed", last.passed),
    };
    let skipped = if last.skipped > 0 { format!(", {} skipped", last.skipped) } else { String::new() };
    let file = last.file.as_ref().map_or("not saved yet: `ai-orchestra tests --save` keeps it".into(), |f| format!("in {f}"));
    let mut text = format!("{}: {result}{skipped}\n  Last run: {}, {file}\n", place(&s.folder), clock(last.at));
    if !s.changed.is_empty() {
        text += &format!("  The code changed after it, so run them again: {}\n", listed(&s.changed));
    }
    if last.left_out > 0 {
        text += &format!("  {} left out, because only some were asked for\n", last.left_out);
    }
    if last.unnamed > 0 {
        text += &format!("  {} passed without saying their name. Without `-q` it's known which ones\n", last.unnamed);
    }
    if last.cut {
        text += "  The report isn't complete: it ends before it should\n";
    }
    for b in last.broken.iter().take(MAX_SHOWN) {
        let line = b.line.map(|n| format!(":{n}")).unwrap_or_default();
        text += &format!("\n  Didn't compile or load: {}{line}\n{}\n", b.file, message(&b.message));
    }
    let failing: Vec<&TestState> = s.tests.iter().filter(fails).collect();
    if !failing.is_empty() && last.passed + last.failed + last.skipped == 0 {
        text += "\n  It says nothing about these, which failed the time before:\n";
    }
    text.extend(failing.iter().take(MAX_SHOWN).map(|t| test_text(t)));
    if failing.len() > MAX_SHOWN {
        text += &format!("\n  And {} more, with --json\n", failing.len() - MAX_SHOWN);
    }
    text
}

fn test_text(t: &TestState) -> String {
    let what = match t.signal {
        Signal::Broke => "Broke",
        _ => "Fails",
    };
    let mut text = format!("\n  {what}: {}\n", t.name);
    if let Some(f) = &t.file {
        text += &format!("    {f}{}\n", t.line.map(|n| format!(":{n}")).unwrap_or_default());
    }
    text += &match t.passed_at {
        Some(at) => format!("    Since {}. It passed on {}", clock(t.since), clock(at)),
        None if t.from_start => format!("    Since {}, and no run before it is saved", clock(t.since)),
        None => format!("    Since {}. It has never passed", clock(t.since)),
    };
    text += &if t.changed.is_empty() { "\n".into() } else { format!(", and then this changed: {}\n", listed(&t.changed)) };
    if t.wavers {
        text += "    With this same code it has passed and failed: it may depend on something else\n";
    }
    if t.left_out {
        text += "    It wasn't in the last run\n";
    }
    text + &message(t.message.as_deref().unwrap_or_default()) + "\n"
}

fn message(text: &str) -> String {
    let lines: Vec<&str> = text.lines().collect();
    let more = if lines.len() > MAX_LINES { "\n    […]" } else { "" };
    indented(&lines[..lines.len().min(MAX_LINES)], "    | ") + more
}

pub fn indented(lines: &[&str], indent: &str) -> String {
    lines.iter().map(|l| format!("{indent}{l}").trim_end().to_string()).collect::<Vec<_>>().join("\n")
}

fn listed(files: &[String]) -> String {
    const MOST: usize = 5;
    let more = files.len().saturating_sub(MOST);
    let rest = if more > 0 { format!(" and {more} more") } else { String::new() };
    files[..files.len().min(MOST)].join(", ") + &rest
}
