//! What is wrong with a project's guides, and how to fix it.

use crate::claude;
use crate::language::say;
use crate::model::*;
use crate::paths;
use crate::places;
use crate::project::Project;
use std::collections::{BTreeMap, BTreeSet};

pub fn find_issues(p: &Project) -> Vec<Issue> {
    let mut v = vec![];
    broken_links(p, &mut v);
    import_cycles(p, &mut v);
    unread_guides(p, &mut v);
    folders_without_guide(p, &mut v);
    unmentioned_guides(p, &mut v);
    crate::index::find_issues(p, &mut v);
    network(p, &mut v);
    v.sort_by(|a, b| (a.severity, a.kind, &a.path, a.line).cmp(&(b.severity, b.kind, &b.path, b.line)));
    v
}

/// What isn't understood in the file of a network, or repeats.
fn network(p: &Project, v: &mut Vec<Issue>) {
    if !crate::network::is_network(p.root()) {
        return;
    }
    v.extend(crate::network::written_issues(p.root()).into_iter().map(|i| Issue {
        kind: IssueKind::InvalidNetwork,
        severity: i.severity,
        path: format!("{}/{}", places::FOLDER, crate::network::FILE),
        line: None,
        message: format!("{}.", i.text),
        fix: i.why,
    }));
}

fn broken_links(p: &Project, v: &mut Vec<Issue>) {
    for c in p.connections.iter().filter(|c| c.status == TargetStatus::Missing) {
        let similar = p.files.keys().find(|r| paths::name(r) == paths::name(&c.to));
        v.push(Issue {
            kind: IssueKind::BrokenLink,
            severity: Severity::Error,
            path: c.from.clone(),
            line: c.line,
            message: say!("Apunta a `{}`, que no existe.", "It points to `{}`, which doesn't exist.", c.to),
            fix: match similar {
                Some(r) => say!(
                    "Hay un archivo con ese nombre en `{r}`. Corrige la ruta.",
                    "There is a file with that name in `{r}`. Fix the path."
                ),
                // It may live in its own branch, and a fresh copy of the project doesn't have it.
                None if paths::inside(&c.to, places::FOLDER) && !p.root().join(places::in_project(p.root()).notebook).exists() => say!(
                    "Si el proyecto guarda `{0}/` en su propia rama, tráela: `git worktree add {0} ai-orchestra`. Si no, corrige la ruta.",
                    "If the project keeps `{0}/` in its own branch, bring it: `git worktree add {0} ai-orchestra`. If not, fix the path.",
                    places::FOLDER
                ),
                None => say!("Corrige la ruta, crea el archivo o quita el enlace.", "Fix the path, create the file or remove the link."),
            },
        });
    }
}

fn import_cycles(p: &Project, v: &mut Vec<Issue>) {
    let mut imports: BTreeMap<&str, Vec<&Connection>> = BTreeMap::new();
    for c in p.connections.iter().filter(|c| c.kind == ConnectionKind::Imports) {
        imports.entry(&c.from).or_default().push(c);
    }
    let mut reported: BTreeSet<Vec<&str>> = BTreeSet::new();
    for start in imports.keys() {
        let mut trail = vec![*start];
        follow(&imports, &mut trail, &mut |trail, closing| {
            // The same cycle is found from each of its files.
            let mut members = trail.to_vec();
            members.sort_unstable();
            if reported.insert(members) {
                let steps: Vec<&str> = trail.iter().copied().chain([trail[0]]).collect();
                v.push(Issue {
                    kind: IssueKind::ImportCycle,
                    severity: Severity::Error,
                    path: closing.from.clone(),
                    line: closing.line,
                    message: say!("Se importa en círculo: {}.", "It's imported in a circle: {}.", steps.join(" → ")),
                    fix: say!("Quita una de esas importaciones.", "Remove one of those imports."),
                });
            }
        });
    }
}

fn follow<'a>(
    imports: &BTreeMap<&'a str, Vec<&'a Connection>>,
    trail: &mut Vec<&'a str>,
    on_found: &mut impl FnMut(&[&'a str], &'a Connection),
) {
    let current = trail[trail.len() - 1];
    for c in imports.get(current).into_iter().flatten() {
        if c.to == trail[0] {
            on_found(trail, c);
        } else if !trail.contains(&c.to.as_str()) && trail.len() < 16 {
            trail.push(&c.to);
            follow(imports, trail, on_found);
            trail.pop();
        }
    }
}

fn unread_guides(p: &Project, v: &mut Vec<Issue>) {
    for (path, cause) in claude::unread(p) {
        v.push(Issue {
            kind: IssueKind::UnreadGuide,
            severity: Severity::Warning,
            message: say!("Claude Code no lo lee, porque existe `{cause}`.", "Claude Code doesn't read it, because `{cause}` exists."),
            fix: say!(
                "Impórtalo con `@AGENTS.md` desde un `CLAUDE.md` en la misma carpeta.",
                "Import it with `@AGENTS.md` from a `CLAUDE.md` in the same folder."
            ),
            path,
            line: None,
        });
    }
    for (path, file) in claude::loose_skills(p) {
        v.push(Issue {
            kind: IssueKind::UnreadGuide,
            severity: Severity::Warning,
            message: say!(
                "Claude Code no la carga como skill: solo busca el `SKILL.md` de cada carpeta.",
                "Claude Code doesn't load it as a skill: it only looks for the `SKILL.md` of each folder."
            ),
            fix: say!(
                "Pásala a `{file}` y di en su `description` cuándo usarla.",
                "Move it to `{file}` and say in its `description` when to use it."
            ),
            path,
            line: None,
        });
    }
}

fn unmentioned_guides(p: &Project, v: &mut Vec<Issue>) {
    let mentioned: BTreeSet<&str> = p.connections.iter().map(|c| c.to.as_str()).collect();
    for a in p.files.values() {
        let watched_kind = p.config.kinds.get(&a.kind).is_some_and(|t| t.warn_if_unmentioned);
        // Context added by the project: Claude Code does not find it by itself.
        let added_by_project = a.kind == "contexto" && a.reason.level == RuleLevel::Project && !claude::loads_by_itself(&a.path);
        // Mentioning a folder leads to everything in it.
        let reachable = mentioned.contains(a.path.as_str())
            || paths::ancestry(paths::folder(&a.path)).iter().any(|c| !c.is_empty() && mentioned.contains(c.as_str()));
        if (watched_kind || added_by_project) && !reachable {
            v.push(Issue {
                kind: IssueKind::UnmentionedGuide,
                severity: Severity::Warning,
                path: a.path.clone(),
                line: None,
                message: say!(
                    "Ningún archivo lleva a esta guía, así que un agente no sabrá que existe.",
                    "No file leads to this guide, so an agent won't know it exists."
                ),
                fix: say!(
                    "Enlázala desde un archivo de contexto, o bórrala si ya no sirve.",
                    "Link it from a context file, or delete it if it's no longer useful."
                ),
            });
        }
    }
}

fn folders_without_guide(p: &Project, v: &mut Vec<Issue>) {
    let guided: BTreeSet<String> = p.files.keys().filter_map(|r| claude::guided_folder(r)).collect();
    let mut code: BTreeMap<String, usize> = BTreeMap::new();
    // A mockup has code, but the project isn't made of it.
    for a in p.files.values().filter(|a| a.kind == "codigo" && !paths::inside(&a.path, places::FOLDER)) {
        for c in paths::ancestry(paths::folder(&a.path)) {
            *code.entry(c).or_default() += 1;
        }
    }
    let uses_agents = p.files.contains_key("AGENTS.md") && !p.files.contains_key("CLAUDE.md");
    let file = if uses_agents { "AGENTS.md" } else { "CLAUDE.md" };
    let notice = |path: &str, message: String| Issue {
        kind: IssueKind::FolderWithoutGuide,
        severity: Severity::Warning,
        path: path.into(),
        line: None,
        message,
        fix: say!(
            "Agrega un `{file}` corto con lo que un agente debe saber de esta carpeta.",
            "Add a short `{file}` with what an agent should know about this folder."
        ),
    };
    let mut flagged = BTreeSet::new();
    for c in p.folders.iter().filter(|c| !c.is_empty() && p.config.is_important(c) && !guided.contains(*c)) {
        flagged.insert(c.clone());
        v.push(notice(
            c,
            say!("Está marcada como importante y no tiene guía propia.", "It's marked as important and has no guide of its own."),
        ));
    }
    // Goes down from the root and stops at the first large folder without a guide.
    let mut pending = vec![String::new()];
    while let Some(parent) = pending.pop() {
        let children: Vec<&String> =
            p.folders.iter().filter(|c| !c.is_empty() && paths::folder(c) == parent && code.contains_key(*c)).collect();
        for c in &children {
            if guided.contains(*c) || flagged.contains(*c) {
                continue;
            }
            if guided.iter().chain(&flagged).any(|g| paths::inside(g, c)) {
                pending.push(c.to_string());
            } else if code[*c] > p.config.unguided_code_limit && children.len() > 1 {
                // If it is the only one with code, its parent folder's guide is enough.
                v.push(notice(
                    c,
                    say!("Tiene {} archivos de código y ninguna guía propia.", "It has {} code files and no guide of its own.", code[*c]),
                ));
            }
        }
    }
}
