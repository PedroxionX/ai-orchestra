//! `.ai-orchestra/` up to date with Git. Anyone can see how it is; turning it on, pulling and pushing need a person.

use super::{Answer, Args, Failure, ask, count, personal_folder, project_root};
use app_core::personal::Personal;
use app_core::sync::{self, Held, SpecsHere, SyncAction, SyncChange, SyncMode, SyncSettings, SyncStatus};
use serde_json::{Value, json};
use std::path::{Path, PathBuf};

/// More than these don't help whoever has to decide.
const MAX_SHOWN: usize = 30;

const HOW: &str = "  ai-orchestra sync on      Turns it on for this project, after saying what it does
  ai-orchestra sync pull    Looks for what is new online and brings it
  ai-orchestra sync push    Uploads what is only here
  ai-orchestra sync clean   Takes the folder out of the branches that still have their own copy
  ai-orchestra sync off     Turns it off. The folder stays as it is
";

pub fn run(args: &Args, order: &[&str]) -> Result<Answer, Failure> {
    let here = project_root(args, Path::new("."))?.ok_or_else(|| Failure::Other("There is no project here.".into()))?;
    let root = sync::owner(&here.canonicalize()?);
    let mut s = Sync { personal: Personal::open(personal_folder()?), root, json: args.json };
    match order {
        [] => s.show(),
        ["on"] => s.turn_on(),
        ["off"] => s.turn_off(),
        ["pull"] => s.pull(),
        ["push"] => s.push(),
        ["clean"] => s.clean(),
        _ => Err(Failure::Usage(format!("`sync` goes alone or with one of these:\n\n{HOW}\n"))),
    }
}

/// What the project could say to whoever doesn't have the app. It is the person's to write.
const AFTER: &str = "
Those commits are only in this computer: push your branches when you want to.
Whoever clones the project without AI Orchestra brings the folder with
  git worktree add .ai-orchestra ai-orchestra
You can say so in AGENTS.md, and add the line `/.ai-orchestra` to .gitignore.
";

struct Sync {
    personal: Personal,
    root: PathBuf,
    json: bool,
}

impl Sync {
    fn show(&self) -> Result<Answer, Failure> {
        if !self.personal.synced(&self.root) {
            let text =
                format!("It's off in this project: Git isn't used and nothing connects.\n\n{HOW}\nOnly a person can accept each one.\n");
            return Ok(Answer { text, data: json!({ "on": false }), ok: true });
        }
        let status = sync::status(&self.root, self.allowed())?;
        let mut data = serde_json::to_value(&status)?;
        data["on"] = json!(true);
        Ok(Answer { ok: status.conflicts.is_empty(), text: tell(&status), data })
    }

    fn turn_on(&mut self) -> Result<Answer, Failure> {
        let plan = sync::plan(&self.root, self.allowed())?;
        if self.json {
            return Ok(Answer { text: String::new(), data: serde_json::to_value(&plan)?, ok: true });
        }
        if plan.ready && self.personal.synced(&self.root) {
            return said("It's already on. To see how it is: `ai-orchestra sync`.");
        }
        println!("Keeps `.ai-orchestra/` the same in all your branches and computers, with your own Git session.\n");
        println!("  It lives in a branch of its own, `{}`, apart from your code, in {}.", sync::BRANCH, plan.address);
        println!("  Whoever can see that repository will see it. If that branch is already online, the two are joined.");
        println!("  Changing branches doesn't change it anymore.");
        println!("  {}\n", alone(self.settings()));
        if !plan.files.is_empty() {
            println!("{} would be uploaded\n{}", count(plan.files.len(), "file"), short(&plan.files));
        }
        println!(
            "Everything in the folder goes: also proposals, used prompts, mockups with their comments, test runs and drafts.\n{}",
            held(&plan.held)
        );
        match ask("Turn it on and upload it?")? {
            None => return said("Nothing was done. To do it, a person runs `ai-orchestra sync on` in a terminal and accepts."),
            Some(false) => return said("Nothing was done."),
            Some(true) => {}
        }
        sync::turn_on(&self.root, self.allowed(), true)?;
        self.personal.set_sync(&self.root, SyncSettings { on: true, ..self.settings() });
        self.personal.save()?;
        // From here on it is on, whatever happens with the network.
        let uploaded = sync::push(&self.root, self.allowed(), true);
        println!(
            "\n{}",
            uploaded.map_or_else(|e| format!("It's on, but it wasn't uploaded. {e}"), |_| "It's on, and it's uploaded.".into())
        );
        self.clean()
    }

    fn turn_off(&mut self) -> Result<Answer, Failure> {
        if !self.personal.synced(&self.root) {
            return said("It was already off.");
        }
        match ask("Turn it off? The folder stays as it is, in its own branch, and nothing connects.")? {
            None => said("It's still on. To turn it off, a person runs `ai-orchestra sync off` in a terminal and accepts."),
            Some(false) => said("It's still on."),
            Some(true) => {
                self.personal.set_sync(&self.root, SyncSettings { on: false, ..self.settings() });
                self.personal.save()?;
                said("It's off.")
            }
        }
    }

    fn pull(&self) -> Result<Answer, Failure> {
        self.must_be_on()?;
        // Connecting is already doing something: an agent only gets how it was the last time.
        let person = std::io::IsTerminal::is_terminal(&std::io::stdin()) && !self.json;
        if !person {
            let mut a = self.show()?;
            a.text += "\nNothing was brought. To do it, a person runs `ai-orchestra sync pull` in a terminal and accepts.\n";
            return Ok(a);
        }
        let status = sync::check(&self.root, self.allowed())?;
        if status.incoming.is_empty() {
            return said("There is nothing new online.");
        }
        println!("{}", tell(&status));
        if !status.conflicts.is_empty() || status.paused.is_some() {
            return Ok(Answer { text: String::new(), data: Value::Null, ok: false });
        }
        match ask("Bring it?")? {
            Some(true) => {
                sync::pull(&self.root, self.allowed())?;
                said("Done. It's in your folder. Your branch and the rest of your files weren't touched.")
            }
            _ => said("Nothing was brought."),
        }
    }

    fn push(&mut self) -> Result<Answer, Failure> {
        self.must_be_on()?;
        let status = sync::status(&self.root, self.allowed())?;
        if self.json {
            return self.show();
        }
        if status.outgoing.is_empty() && status.paused.is_some() {
            return Ok(Answer { text: tell(&status) + "\nNothing was uploaded.\n", data: Value::Null, ok: false });
        }
        if status.outgoing.is_empty() && status.held.is_empty() {
            return said("There is nothing to upload.");
        }
        println!("{}", tell(&status));
        let suspicious: Vec<&Held> = status.held.iter().filter(|h| h.fingerprint.is_some()).collect();
        let mut allowed = false;
        if !suspicious.is_empty() {
            match ask("Are those lines right, without any real password or key? Yes uploads them too")? {
                None => return said("Nothing was uploaded. To do it, a person runs `ai-orchestra sync push` in a terminal and accepts."),
                Some(yes) => allowed = yes,
            }
        }
        if allowed {
            self.personal.state.not_secrets.extend(suspicious.iter().filter_map(|h| h.fingerprint.clone()));
            self.personal.save()?;
        } else if status.outgoing.is_empty() {
            return said("Nothing was uploaded.");
        }
        match ask("Upload it?")? {
            None => said("Nothing was uploaded. To do it, a person runs `ai-orchestra sync push` in a terminal and accepts."),
            Some(false) => said("Nothing was uploaded."),
            Some(true) => {
                sync::push(&self.root, self.allowed(), true)?;
                said("Uploaded.")
            }
        }
    }

    fn clean(&self) -> Result<Answer, Failure> {
        self.must_be_on()?;
        let carried = sync::status(&self.root, self.allowed())?.carried;
        if self.json {
            return Ok(Answer { text: String::new(), data: json!({ "branches": carried }), ok: true });
        }
        if carried.is_empty() {
            return said("No branch of this computer has its own copy of the folder.");
        }
        println!("\nThese branches still have their own copy of `.ai-orchestra/`\n{}", short(&carried));
        println!("Until it's taken out, Git won't let you go to them, or it could put the old copy over yours.");
        println!("It takes one commit in each. No file is deleted from this computer, and nothing is uploaded.\n");
        match ask("Take it out of them now?")? {
            None => said("Nothing was done. A person runs `ai-orchestra sync clean` in a terminal and accepts."),
            Some(false) => said("Nothing was done. When you want to: `ai-orchestra sync clean`."),
            Some(true) => {
                let done = sync::clean(&self.root, &carried, self.allowed())?;
                let ok = done.iter().all(|c| c.problem.is_none());
                let line = |c: &sync::Cleaned| format!("  {}: {}\n", c.branch, c.problem.as_deref().unwrap_or("done"));
                let mut text: String = done.iter().map(line).collect();
                if ok {
                    text += AFTER;
                }
                Ok(Answer { text, data: Value::Null, ok })
            }
        }
    }

    /// From here nothing starts by itself, unless the person chose it in the window.
    fn settings(&self) -> SyncSettings {
        self.personal.sync(&self.root).unwrap_or(SyncSettings { on: false, pull: SyncMode::Button, push: SyncMode::Button })
    }

    fn allowed(&self) -> &[String] {
        &self.personal.state.not_secrets
    }

    fn must_be_on(&self) -> Result<(), Failure> {
        if self.personal.synced(&self.root) {
            return Ok(());
        }
        Err(Failure::Other("It's off in this project. To turn it on, a person runs `ai-orchestra sync on`.".into()))
    }
}

/// What happens without asking, only while the window is open.
fn alone(s: SyncSettings) -> &'static str {
    match (s.pull == SyncMode::Auto, s.push == SyncMode::Auto) {
        (false, false) => "Nothing comes in nor goes out by itself: only when you ask for it.",
        (true, false) => "While AI Orchestra is open, it pulls by itself, as you chose there.",
        (false, true) => "While AI Orchestra is open, it pushes by itself, as you chose there.",
        (true, true) => "While AI Orchestra is open, it pulls and pushes by itself, as you chose there.",
    }
}

fn said(text: &str) -> Result<Answer, Failure> {
    Ok(Answer { text: format!("{text}\n"), data: json!({ "message": text }), ok: true })
}

fn short(list: &[String]) -> String {
    let mut text: String = list.iter().take(MAX_SHOWN).map(|x| format!("  {x}\n")).collect();
    if list.len() > MAX_SHOWN {
        text += &format!("  … and {} more\n", list.len() - MAX_SHOWN);
    }
    text
}

fn held(list: &[Held]) -> String {
    if list.is_empty() {
        return String::new();
    }
    let all: Vec<String> = list.iter().map(|h| format!("{}: {}", h.path, h.why)).collect();
    format!("\nThese stay here\n{}", short(&all))
}

fn changes(title: &str, list: &[SyncChange]) -> String {
    if list.is_empty() {
        return String::new();
    }
    let line = |c: &SyncChange| {
        let what = match c.action {
            SyncAction::Added => "new",
            SyncAction::Changed => "changed",
            SyncAction::Removed => "deleted",
        };
        let who = c.author.as_ref().map(|a| format!(", by {a}")).unwrap_or_default();
        let when = c.at.map(|t| format!(", {}", app_core::runs::clock(t))).unwrap_or_default();
        format!("{}: {what}{who}{when}", c.path)
    };
    format!("{title}\n{}", short(&list.iter().map(line).collect::<Vec<_>>()))
}

/// They go with the code, so uploading them is up to the person.
fn specs_here(s: &SpecsHere, branch: Option<&str>) -> String {
    let push = branch.map_or("push your branch".into(), |b| format!("push `{b}`"));
    let part = |list: &[String], what: &str| if list.is_empty() { String::new() } else { format!("  {}: {what}\n", list.join(", ")) };
    format!(
        "These specs aren't online: they go with your code, not in this folder\n{}{}{}",
        part(&s.uncommitted, &format!("commit them and {push}")),
        part(&s.unpushed, &push),
        part(&s.ignored, "Git ignores them, so they never go up")
    )
}

fn tell(s: &SyncStatus) -> String {
    let mut parts = vec![format!("`.ai-orchestra/` and {}, as of the last time it connected\n", s.address)];
    if let Some(b) = &s.paused {
        parts.push(format!(
            "Paused: your branch, `{b}`, still has its own copy of the folder. Until you take it out, what you save isn't uploaded and nothing comes in: `ai-orchestra sync clean`.\n"
        ));
    } else if !s.carried.is_empty() {
        parts.push(format!("Branches with their own copy: {}. Take it out with `ai-orchestra sync clean`.\n", s.carried.join(", ")));
    }
    if !s.conflicts.is_empty() {
        parts.push(format!(
            "It changed here and online, in the same place\n{}Your version is still in the folder. To decide with Git: `cd .ai-orchestra` and merge the online branch.\n",
            short(&s.conflicts)
        ));
    }
    parts.push(changes("New online", &s.incoming));
    parts.push(changes("Only here", &s.outgoing));
    if s.incoming.is_empty() && s.outgoing.is_empty() && s.paused.is_none() {
        parts.push("Both are the same.\n".into());
    }
    parts.push(held(&s.held).trim_start().into());
    parts.push(s.specs.as_ref().map(|x| specs_here(x, s.branch.as_deref())).unwrap_or_default());
    parts.retain(|p| !p.is_empty());
    parts.join("\n")
}
