//! What is built with tests first. A person adds the changes in the window; from here they are read, and an agent takes
//! the text of what comes next.

use super::tests::{here, indented, place};
use super::{Answer, Args, Failure, count, made_text, notebooks, personal_folder};
use app_core::runs::{self, ChangeKind, SavedRun, Signal, TddChange, TddReason, TddStep, TestName, TestsRequest, TestsTask, clock};
use serde_json::json;

/// More than these don't help whoever has to choose.
const MAX_SHOWN: usize = 12;

/// All of them or, with a number, only that one.
pub fn show(args: &Args, number: Option<&str>) -> Result<Answer, Failure> {
    let asked = number.map(parse).transpose()?;
    let (project, _) = here(args)?;
    let personal = personal_folder()?;
    let v = runs::view(&project, &personal)?;
    let mut all = runs::tdd_changes(&project, &personal, &v)?;
    if let Some(n) = asked {
        all.retain(|c| c.number == n);
        if all.is_empty() {
            return Err(Failure::Other(format!("There is no change {n}. To see them: `ai-orchestra tdd`.")));
        }
        let text = all.iter().map(|c| format!("{}{}", change_text(c), details(c))).collect();
        return Ok(Answer { text, data: json!(all[0]), ok: true });
    }
    // A test that broke needs somebody even if it isn't of any change.
    let broke = v.suites.iter().flat_map(|s| {
        let fails = s.tests.iter().filter(|t| t.signal == Signal::Broke);
        fails.map(|t| TestName { folder: s.folder.clone(), file: t.file.clone(), name: t.name.clone() })
    });
    let broke: Vec<TestName> = broke.filter(|n| all.iter().all(|c| c.test.as_ref() != Some(n))).collect();
    let mut text = all.iter().map(change_text).collect::<Vec<_>>().join("\n");
    if all.is_empty() {
        text = "There are no changes with tests first. A person adds them in the window, in Pruebas > TDD.\n".into();
    } else if let Some(c) = all.iter().find(|c| c.step != TddStep::Done) {
        text += &format!("\nThe text of what comes next in one of them: `ai-orchestra tdd {} --next`\n", c.number);
    }
    if !broke.is_empty() {
        text += "\nThese broke and aren't of any change. `ai-orchestra tests name --fix` gives the text\n";
        text += &names(&broke);
    }
    Ok(Answer { text, data: json!({ "changes": all, "broke": broke }), ok: true })
}

/// The same text that the window copies.
pub fn next(args: &Args, number: &str) -> Result<Answer, Failure> {
    let number = parse(number)?;
    let (project, _) = here(args)?;
    let library = notebooks(args)?.library();
    let pieces = if args.pieces.is_empty() { runs::usual_pieces(&library) } else { args.pieces.clone() };
    let asked = TestsRequest { task: TestsTask::Change { number }, pieces: pieces.clone() };
    let made = runs::prepare(&project, &personal_folder()?, &library, &asked)?;
    made_text(args, made, json!({ "pieces": pieces }))
}

/// After saving the runs that were made for a change. They are kept even if that change isn't there.
pub fn tie(args: &Args, number: u32, saved: &[SavedRun]) -> (String, Option<TddChange>) {
    let tied = here(args).and_then(|(project, _)| Ok(runs::tie(&project, &personal_folder()?, number, saved)?));
    match tied {
        Ok(c) => (format!("\n{}{}", change_text(&c), details(&c)), Some(c)),
        Err(Failure::Usage(why) | Failure::Other(why)) => (format!("\n{why} The run was saved anyway.\n"), None),
    }
}

pub fn parse(number: &str) -> Result<u32, Failure> {
    number.parse().map_err(|_| Failure::Usage(format!("`{number}` isn't the number of a change. To see them: `ai-orchestra tdd`.")))
}

fn change_text(c: &TddChange) -> String {
    let kind = if c.kind == ChangeKind::Bug { " (a bug)" } else { "" };
    let text = indented(&c.text.lines().collect::<Vec<_>>(), "   ");
    let mut text = format!("{}  {}{kind}\n   {}: {}\n", c.number, text.trim_start(), step_name(c.step), reason(c));
    if let Some(t) = &c.test {
        text += &format!("   Its test: {}\n", name(t));
    }
    text
}

fn details(c: &TddChange) -> String {
    let mut text = String::new();
    if !c.broke.is_empty() {
        text += &format!("   Along the way {} broke\n{}", count(c.broke.len(), "other test"), names(&c.broke));
    }
    if c.step == TddStep::Choose {
        if !c.candidates.is_empty() {
            text += &format!("   It may be one of these\n{}", names(&c.candidates));
        }
        text += "   A person says which one it is in the window, in Pruebas > TDD\n";
    }
    if c.step != TddStep::Done {
        text += &format!("   The text of what comes next: `ai-orchestra tdd {} --next`\n", c.number);
    }
    text
}

fn names(list: &[TestName]) -> String {
    let mut text: String = list.iter().take(MAX_SHOWN).map(|t| format!("     {}\n", name(t))).collect();
    if list.len() > MAX_SHOWN {
        text += &format!("     And {} more, with --json\n", list.len() - MAX_SHOWN);
    }
    text
}

fn name(t: &TestName) -> String {
    format!("{}, in {}", t.name, t.file.as_deref().unwrap_or(place(&t.folder)))
}

fn step_name(s: TddStep) -> &'static str {
    match s {
        TddStep::Write => "Write the test",
        TddStep::Choose => "Say which one is its test",
        TddStep::Run => "Run the tests",
        TddStep::Compile => "Fix what doesn't compile",
        TddStep::Check => "Check the test",
        TddStep::Pass => "Make it pass",
        TddStep::Tidy => "Tidy the code",
        TddStep::Done => "Done",
        TddStep::Fix => "Fix it",
    }
}

fn reason(c: &TddChange) -> String {
    let since = |at: Option<u64>| at.map(clock).unwrap_or_default();
    match c.why {
        TddReason::NoTest => "it has no test yet".into(),
        TddReason::SeveralNew => "the run that was saved for it brought several new ones".into(),
        TddReason::NoneNew => "the run that was saved for it brought no new one".into(),
        TddReason::FirstRun => "it was the first run, so it isn't known which one is new".into(),
        TddReason::Gone => "the one it had isn't there now".into(),
        TddReason::NoReport => "no saved run says how its test comes out".into(),
        TddReason::Changed => "the code changed after the last run".into(),
        TddReason::NotCompiled => "in the last run it couldn't be loaded, which isn't the same as failing".into(),
        TddReason::NeverFailed => "it passed from the first time, so it may not be checking anything".into(),
        TddReason::Skipped => "the tool skips it, so it checks nothing".into(),
        TddReason::Fails => format!("it fails since {}", since(c.failed_at)),
        TddReason::FailsAgain => "it passed before, and it fails again".into(),
        TddReason::Passed => format!("it failed, and it passes since {}", since(c.passed_at)),
        TddReason::AlreadyPassed => "it passed already in the first run that is saved, so it isn't known if it ever failed".into(),
        TddReason::Done => "a person said that it stays like this".into(),
    }
}
