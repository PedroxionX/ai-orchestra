//! What the explorer shows, as text an agent can read.

use crate::claude::{OutsidePlace, Permissions, When, instructions};
use crate::language::{say, spoken};
use crate::model::Issue;
use crate::paths;
use crate::project::Project;
use std::collections::BTreeMap;
use std::fmt::Write;

/// Describes a folder: the instructions an agent gets there, what it holds and what is wrong.
pub fn outline(p: &Project, folder: &str, permissions: &Permissions) -> String {
    let inside: Vec<_> = p.files.values().filter(|a| paths::inside(&a.path, folder)).collect();
    let mut languages: BTreeMap<&str, usize> = BTreeMap::new();
    let mut kinds: BTreeMap<&str, usize> = BTreeMap::new();
    for a in &inside {
        *kinds.entry(p.config.kinds[&a.kind].spoken()).or_default() += 1;
        if let Some(l) = &a.language {
            *languages.entry(&p.config.languages[l].name).or_default() += 1;
        }
    }
    let mut languages: Vec<_> = languages.into_iter().collect();
    languages.sort_by_key(|(_, n)| std::cmp::Reverse(*n));

    let mut t = String::new();
    let name = if folder.is_empty() { p.name() } else { folder.into() };
    let _ = writeln!(
        t,
        "{name}: {}{}",
        count(inside.len(), spoken().of("archivo", "file")),
        languages.iter().take(3).map(|(l, _)| format!(", {l}")).collect::<String>()
    );

    let i = instructions(p, folder, permissions);
    let mut start = vec![];
    let mut later = vec![];
    for x in &i.items {
        let via = x.imported_by.as_ref().map(|p| say!(" (lo importa {p})", " (imported by {p})")).unwrap_or_default();
        match &x.when {
            When::AtStart => start.push(format!("{}. {}{via}", start.len() + 1, x.path)),
            When::OnTouch(r) => later.push(say!("{}{via}, al tocar {}", "{}{via}, when touching {}", x.path, r.join(", "))),
            When::OnEnter(c) => later.push(say!("{}{via}, al trabajar en {c}/", "{}{via}, when working in {c}/", x.path)),
        }
    }
    let not_checked = i.not_permitted.iter().map(|l| match l {
        OutsidePlace::Organization => say!("instrucciones de la organización", "the organization's instructions"),
        OutsidePlace::Personal => "~/.claude/".into(),
        OutsidePlace::ParentFolders => say!("carpetas que contienen al proyecto", "folders that contain the project"),
    });
    let (near, far): (Vec<&Issue>, Vec<_>) = p.issues.iter().partition(|x| affects(x, folder, &i.items));
    let describe = |x: &Issue| format!("{}{}: {}", x.path, x.line.map(|l| format!(":{l}")).unwrap_or_default(), x.message);

    section(&mut t, &say!("instrucciones, en orden", "instructions, in order"), start);
    section(&mut t, &say!("instrucciones que entran después", "instructions that come in later"), later);
    section(&mut t, &say!("sin mirar, por falta de permiso", "not checked, for lack of permission"), not_checked);
    section(&mut t, spoken().of("contiene", "contains"), kinds.into_iter().map(|(n, c)| format!("{c} {n}")));
    section(
        &mut t,
        spoken().of("carpetas", "folders"),
        p.folders.iter().filter(|c| !c.is_empty() && *c != folder && paths::folder(c) == folder).cloned(),
    );
    section(&mut t, &say!("problemas que la afectan", "issues that affect it"), near.into_iter().map(describe));
    if !far.is_empty() {
        let _ = writeln!(
            t,
            "  {}: {}",
            say!("en el resto del proyecto", "in the rest of the project"),
            count(far.len(), spoken().of("problema", "issue"))
        );
    }
    t
}

/// An issue affects a folder if it is inside it or in something the agent reads there.
fn affects(x: &Issue, folder: &str, items: &[crate::claude::Instruction]) -> bool {
    paths::inside(&x.path, folder) || items.iter().any(|i| i.path == x.path)
}

fn count(n: usize, noun: &str) -> String {
    if n == 1 { format!("1 {noun}") } else { format!("{n} {noun}s") }
}

fn section(t: &mut String, title: &str, lines: impl IntoIterator<Item = String>) {
    let mut lines = lines.into_iter().peekable();
    if lines.peek().is_some() {
        let _ = writeln!(t, "  {title}:");
    }
    for l in lines {
        let _ = writeln!(t, "    {l}");
    }
}
