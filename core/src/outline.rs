//! What the explorer shows, as text an agent can read.

use crate::claude::{OutsidePlace, Permissions, When, instructions};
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
        *kinds.entry(&p.config.kinds[&a.kind].name).or_default() += 1;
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
        count(inside.len(), "archivo"),
        languages.iter().take(3).map(|(l, _)| format!(", {l}")).collect::<String>()
    );

    let i = instructions(p, folder, permissions);
    let mut start = vec![];
    let mut later = vec![];
    for x in &i.items {
        let via = x.imported_by.as_ref().map(|p| format!(" (lo importa {p})")).unwrap_or_default();
        match &x.when {
            When::AtStart => start.push(format!("{}. {}{via}", start.len() + 1, x.path)),
            When::OnTouch(r) => later.push(format!("{}{via}, al tocar {}", x.path, r.join(", "))),
            When::OnEnter(c) => later.push(format!("{}{via}, al trabajar en {c}/", x.path)),
        }
    }
    let not_checked = i.not_permitted.iter().map(|l| match l {
        OutsidePlace::Organization => "instrucciones de la organización".into(),
        OutsidePlace::Personal => "~/.claude/".into(),
        OutsidePlace::ParentFolders => "carpetas que contienen al proyecto".into(),
    });
    let (near, far): (Vec<&Issue>, Vec<_>) = p.issues.iter().partition(|x| affects(x, folder, &i.items));
    let describe = |x: &Issue| format!("{}{}: {}", x.path, x.line.map(|l| format!(":{l}")).unwrap_or_default(), x.message);

    section(&mut t, "instrucciones, en orden", start);
    section(&mut t, "instrucciones que entran después", later);
    section(&mut t, "sin mirar, por falta de permiso", not_checked);
    section(&mut t, "contiene", kinds.into_iter().map(|(n, c)| format!("{c} {n}")));
    section(&mut t, "carpetas", p.folders.iter().filter(|c| !c.is_empty() && *c != folder && paths::folder(c) == folder).cloned());
    section(&mut t, "problemas que la afectan", near.into_iter().map(describe));
    if !far.is_empty() {
        let _ = writeln!(t, "  en el resto del proyecto: {}", count(far.len(), "problema"));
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
