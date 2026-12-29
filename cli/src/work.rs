//! What there is to do in the project, for an agent: it reads the cards, proposes others, and leaves the accepted ones up to the
//! state that the person chose. The rules are in the core.

use super::tests::here;
use super::{Answer, Args, Failure, count, made_text, notebooks, personal_folder, read};
use app_core::work::{self, NewCardProposal, WorkCard, WorkItem, WorkKind, WorkPriority, WorkView};
use serde_json::json;

const NONE: &str = "There are no cards. A person adds them in the window, in Trabajo. To propose one:\n  ai-orchestra work --title \"…\" --author \"your name\" --reason \"why\"\n";

pub fn run(args: &Args, which: Option<&str>) -> Result<Answer, Failure> {
    let proposing =
        args.kind.is_some() || args.epic.is_some() || !args.criteria.is_empty() || args.about.is_some() || args.reason.is_some();
    let usage = |m: &str| Err(Failure::Usage(m.into()));
    match which {
        _ if args.note.is_some() && args.to.is_none() => {
            return usage("`--note` goes with `--to`: `ai-orchestra work 21 --to \"state\" --author \"your name\" --note \"…\"`.");
        }
        None if args.title.is_some() => return propose(args),
        None if proposing => return usage("To propose a card, `--title` is needed: `ai-orchestra work --title \"…\"`."),
        Some(_) if proposing || args.title.is_some() => {
            return usage("A card is written in the window. From here one can only be proposed, without a number.");
        }
        None if args.next || args.to.is_some() => {
            return usage("Say which card: `ai-orchestra work 21`. To see them: `ai-orchestra work`.");
        }
        _ => {}
    }
    match which {
        Some(_) if args.next && args.to.is_some() => usage("Use only one of `--next` and `--to`."),
        Some(which) if args.next => next(args, which),
        Some(which) if args.to.is_some() => hand_over(args, which),
        _ if args.author.is_some() => usage("`--author` goes with `--to`, or with `--title` to propose a card."),
        Some(which) => show(args, which),
        None => list(args),
    }
}

fn seen(args: &Args) -> Result<WorkView, Failure> {
    let (project, _) = here(args)?;
    Ok(work::view(&project, &personal_folder()?)?)
}

fn list(args: &Args) -> Result<Answer, Failure> {
    let v = seen(args)?;
    let mut text = String::new();
    let mut part = |title: String, cards: Vec<&WorkCard>, more: &dyn Fn(&WorkCard) -> String| {
        if !cards.is_empty() {
            text += &format!("{}{title}\n", if text.is_empty() { "" } else { "\n" });
            cards.iter().for_each(|c| text += &format!("  {}{}\n", heading(c), more(c)));
        }
    };
    let accepted = |state: Option<&str>| v.cards.iter().filter(|c| c.proposal.is_none() && c.state.as_deref() == state).collect::<Vec<_>>();
    for s in &v.board.states {
        let role = if s.id == v.board.reach {
            " (this is as far as an agent moves them)"
        } else if s.id == v.board.done() {
            " (only the person moves them here)"
        } else {
            ""
        };
        part(format!("{}{role}", s.name), accepted(Some(&s.id)), &facts);
    }
    part("Backlog".into(), accepted(None), &facts);
    let proposed = v.cards.iter().filter(|c| c.proposal.is_some()).collect();
    part("Proposed, for the person to accept".into(), proposed, &|c| {
        c.proposal.as_ref().map(|p| format!(", by {}", p.by)).unwrap_or_default()
    });
    if text.is_empty() {
        text = NONE.into();
    } else {
        text += "\nThe text to work on one: `ai-orchestra work number --next`\n";
    }
    for p in &v.problems {
        text += &format!("{}: {}\n", p.path, p.why);
    }
    Ok(Answer { text, ok: v.problems.is_empty(), data: json!(v) })
}

fn show(args: &Args, which: &str) -> Result<Answer, Failure> {
    let v = seen(args)?;
    let c = work::one(&v.cards, which)?;
    let t = &c.text;
    let place = match (&c.proposal, &c.state) {
        (Some(p), _) => format!("Proposed by {}: {}", p.by, p.why),
        (None, Some(s)) => v.board.name(s).to_string(),
        (None, None) => "Backlog".into(),
    };
    let mut text = format!("{}\n  {place}{}\n", heading(c), c.by.as_ref().map(|by| format!(", left there by {by}")).unwrap_or_default());
    if let Some(e) = t.epic.as_ref().and_then(|id| v.epics.iter().find(|e| e.id == *id)) {
        text += &format!("  Epic {}: {}\n", e.number, e.text.title);
    }
    let priority = t.priority.map(|p| match p {
        WorkPriority::High => "high",
        WorkPriority::Medium => "medium",
        WorkPriority::Low => "low",
    });
    text += &priority.map(|p| format!("  Priority: {p}\n")).unwrap_or_default();
    if !t.tags.is_empty() {
        text += &format!("  Tags: {}\n", t.tags.join(", "));
    }
    if let Some(why) = &t.blocked {
        text += &format!("  Blocked: {}\n", if why.is_empty() { "nobody wrote why" } else { why });
    }
    if let Some(note) = &t.note {
        text += &format!("  How far it got: {note}\n");
    }
    if !t.about.is_empty() {
        text += &format!("\n{}\n", t.about);
    }
    for (title, items) in [("It is ready when", &t.criteria), ("Tasks", &t.tasks)] {
        if !items.is_empty() {
            text += &format!("\n{title}\n{}", items.iter().map(box_of).collect::<String>());
        }
    }
    if c.proposal.is_none() {
        text += &format!(
            "\nThe text to work on it: `ai-orchestra work {} --next`\n",
            if c.repeated { c.id.clone() } else { c.number.to_string() }
        );
    }
    Ok(Answer { text, data: json!(c), ok: true })
}

/// The same text that the window copies.
fn next(args: &Args, which: &str) -> Result<Answer, Failure> {
    let (project, _) = here(args)?;
    let made = work::prepare(&project, &personal_folder()?, &notebooks(args)?.library(), which)?;
    made_text(args, made, json!({ "card": which }))
}

fn hand_over(args: &Args, which: &str) -> Result<Answer, Failure> {
    let (project, _) = here(args)?;
    let by = args.author.as_deref().ok_or_else(|| Failure::Usage("Say who you are, with `--author \"your name\"`.".into()))?;
    let personal = personal_folder()?;
    let c = work::hand_over(&project, &personal, which, args.to.as_deref().unwrap_or_default(), by, args.note.as_deref())?;
    let board = work::view(&project, &personal)?.board;
    let state = c.state.as_deref().map_or("the backlog", |s| board.name(s));
    let left = c.text.criteria.iter().filter(|i| !i.done).count();
    let mut text = format!("{} is now in \"{state}\".\n", heading(&c));
    if c.state.as_deref() == Some(&board.reach) {
        text += &format!("The person reviews it and moves it to \"{}\".", board.name(board.done()));
        text += &if left > 0 { format!(" {} to check.\n", criteria(left)) } else { "\n".into() };
    }
    Ok(Answer { text, data: json!(c), ok: true })
}

fn propose(args: &Args) -> Result<Answer, Failure> {
    let (project, _) = here(args)?;
    let needed = |x: &Option<String>, what: &str| x.clone().ok_or_else(|| Failure::Usage(format!("To propose a card, {what} is needed.")));
    let about = match args.about.as_deref() {
        Some("-") => read("-")?,
        other => other.unwrap_or_default().into(),
    };
    let new = NewCardProposal {
        kind: args.kind.unwrap_or(WorkKind::Story),
        title: args.title.clone().unwrap_or_default(),
        epic: args.epic.clone(),
        about,
        criteria: args.criteria.clone(),
        by: needed(&args.author, "`--author \"your name\"`")?,
        why: needed(&args.reason, "`--reason \"why\"`")?,
    };
    let c = work::propose_card(&project, &personal_folder()?, &new)?;
    let text = format!("Proposed: {}. It isn't work yet: the person accepts it or not, in Trabajo.\n", heading(&c));
    Ok(Answer { text, data: json!(c), ok: true })
}

fn heading(c: &WorkCard) -> String {
    let kind = match c.text.kind {
        WorkKind::Story => "HU",
        WorkKind::Task => "Task",
        WorkKind::Bug => "Bug",
    };
    format!("{} {kind}: {}", c.number, c.text.title)
}

fn facts(c: &WorkCard) -> String {
    let mut said = vec![];
    if let Some(by) = &c.by {
        said.push(format!("left by {by}"));
    }
    if c.text.blocked.is_some() {
        said.push("blocked".into());
    }
    if c.repeated {
        said.push(format!("another has its number, this one is {}", c.id));
    }
    if said.is_empty() { String::new() } else { format!(" ({})", said.join("; ")) }
}

fn criteria(n: usize) -> String {
    if n == 1 { "There is 1 criterion".into() } else { format!("There are {}", count(n, "criterion").replace("criterions", "criteria")) }
}

fn box_of(i: &WorkItem) -> String {
    format!("  [{}] {}\n", if i.done { "x" } else { " " }, i.text)
}
