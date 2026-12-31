//! The rules in https://code.claude.com/docs/en/memory, case by case.
mod common;
use app_core::claude::{Instructions, OutsidePlace, Permissions, When, instructions};
use common::*;

fn paths(i: &Instructions) -> Vec<&str> {
    i.items.iter().map(|x| x.path.as_str()).collect()
}

fn at_start(i: &Instructions) -> Vec<&str> {
    i.items.iter().filter(|x| x.when == When::AtStart).map(|x| x.path.as_str()).collect()
}

fn show(files: &[(&str, &str)], folder: &str) -> Instructions {
    let d = temp_project(files);
    instructions(&open(&d), folder, &Permissions::default())
}

/// "How CLAUDE.md files load": the `shop/api` example.
#[test]
fn documentation_example() {
    let i = show(
        &[
            ("CLAUDE.md", "tienda"),
            ("api/CLAUDE.md", "api"),
            ("api/CLAUDE.local.md", "notas"),
            ("api/tests/CLAUDE.md", "pruebas"),
            ("api/tests/a.py", ""),
        ],
        "api",
    );
    assert_eq!(paths(&i), ["CLAUDE.md", "api/CLAUDE.md", "api/CLAUDE.local.md", "api/tests/CLAUDE.md"]);
    assert_eq!(i.items[3].when, When::OnEnter("api/tests".into()));
}

/// "AGENTS.md": the table of what is read depending on what exists.
#[test]
fn agents_only_without_claude_files() {
    assert_eq!(paths(&show(&[("AGENTS.md", "x")], "")), ["AGENTS.md"]);
    assert_eq!(paths(&show(&[("AGENTS.md", "x"), ("CLAUDE.md", "y")], "")), ["CLAUDE.md"]);
    assert_eq!(paths(&show(&[("AGENTS.md", "x"), ("CLAUDE.local.md", "y")], "")), ["CLAUDE.local.md"]);
    assert_eq!(paths(&show(&[("AGENTS.md", "x"), (".claude/CLAUDE.md", "y")], "")), [".claude/CLAUDE.md"]);
    let i = show(&[("AGENTS.md", "x"), ("CLAUDE.md", "@AGENTS.md")], "");
    assert_eq!(paths(&i), ["CLAUDE.md", "AGENTS.md"]);
    assert_eq!(i.items[1].imported_by.as_deref(), Some("CLAUDE.md"));
}

/// A `CLAUDE.md` further up also counts; rules in `.claude/rules` do not.
#[test]
fn what_counts_as_a_claude_file() {
    let base = [("CLAUDE.md", "x"), ("api/AGENTS.md", "y")];
    assert_eq!(paths(&show(&base, "api")), ["CLAUDE.md"]);
    let i = show(
        &[(".claude/rules/a.md", "regla"), ("AGENTS.md", "x"), ("api/AGENTS.md", "y"), ("web/AGENTS.md", "z"), ("web/CLAUDE.md", "w")],
        "",
    );
    assert_eq!(paths(&i), ["AGENTS.md", ".claude/rules/a.md", "api/AGENTS.md", "web/CLAUDE.md"]);
    assert_eq!(paths(&show(&[("AGENTS.md", "a"), ("api/.claude/AGENTS.md", "b")], "api")), ["AGENTS.md", "api/.claude/AGENTS.md"]);
    assert_eq!(paths(&show(&[("AGENTS.override.md", "a"), ("AGENTS.local.md", "b")], "")), Vec::<&str>::new());
}

/// "Import additional files": four hops, paths relative to the file, nothing inside code.
#[test]
fn imports() {
    let i = show(
        &[
            ("CLAUDE.md", "@docs/1.md y `@docs/no.md`"),
            ("docs/no.md", ""),
            ("docs/1.md", "@2.md"),
            ("docs/2.md", "@3.md"),
            ("docs/3.md", "@4.md"),
            ("docs/4.md", "@5.md"),
            ("docs/5.md", ""),
        ],
        "",
    );
    assert_eq!(paths(&i), ["CLAUDE.md", "docs/1.md", "docs/2.md", "docs/3.md", "docs/4.md"]);
    // A cycle ends, and each file comes in once.
    assert_eq!(paths(&show(&[("CLAUDE.md", "@a.md"), ("a.md", "@CLAUDE.md")], "")), ["CLAUDE.md", "a.md"]);
}

/// "Path-specific rules": with `paths` they wait; each pattern starts at the rule's folder.
#[test]
fn rules_with_and_without_paths() {
    let i = show(
        &[
            ("CLAUDE.md", "x"),
            (".claude/rules/siempre.md", "a"),
            (".claude/rules/api/ts.md", "---\npaths:\n  - \"src/**/*.{ts,tsx}\"\n  - \"*.md\"\n  - \"/*.txt\"\n---\nRegla"),
            ("web/.claude/rules/css.md", "---\npaths: \"*.css\"\n---\nb"),
            ("web/.claude/rules/web.md", "c"),
        ],
        "",
    );
    assert_eq!(
        paths(&i),
        ["CLAUDE.md", ".claude/rules/siempre.md", ".claude/rules/api/ts.md", "web/.claude/rules/web.md", "web/.claude/rules/css.md"]
    );
    assert_eq!(i.items[2].when, When::OnTouch(vec!["src/**/*.{ts,tsx}".into(), "**/*.md".into(), "*.txt".into()]));
    assert_eq!(i.items[2].text, "Regla", "el encabezado no llega al agente");
    assert_eq!(i.items[3].when, When::OnEnter("web".into()));
    assert_eq!(i.items[4].when, When::OnTouch(vec!["web/**/*.css".into()]));
}

#[test]
fn comments_do_not_reach_the_agent() {
    let i = show(&[("CLAUDE.md", "Uno\n\n<!-- nota para personas -->\n\nDos\n\n```\n<!-- esto sí -->\n```")], "");
    assert!(!i.items[0].text.contains("nota para personas"));
    assert!(i.items[0].text.contains("esto sí"));
}

/// Git usually ignores it, but the agent receives it.
#[test]
fn shows_local_notes_even_if_git_ignores_them() {
    let d = temp_project(&[
        (".gitignore", "CLAUDE.local.md\n.claude/"),
        ("CLAUDE.md", "x"),
        ("CLAUDE.local.md", "y"),
        (".claude/rules/r.md", "z"),
        (".claude/otra.txt", ""),
    ]);
    let p = open(&d);
    assert!(p.files["CLAUDE.local.md"].ignored_by_git);
    assert!(!p.files.contains_key(".claude/otra.txt"));
    assert_eq!(paths(&instructions(&p, "", &Permissions::default())), ["CLAUDE.md", ".claude/rules/r.md", "CLAUDE.local.md"]);
}

#[cfg(unix)]
#[test]
fn a_symlink_is_read_once() {
    let d = temp_project(&[("AGENTS.md", "x")]);
    std::os::unix::fs::symlink("AGENTS.md", d.path().join("CLAUDE.md")).unwrap();
    let p = open(&d);
    assert_eq!(p.files["CLAUDE.md"].points_to.as_deref(), Some("AGENTS.md"));
    assert_eq!(paths(&instructions(&p, "", &Permissions::default())), ["CLAUDE.md"]);
    assert!(p.issues.is_empty(), "{:?}", p.issues);
}

/// The full order: organization, personal, parent folders and project.
#[test]
fn outside_files_need_permission() {
    let d = temp_project(&[
        ("org/CLAUDE.md", "organización"),
        ("casa/.claude/CLAUDE.md", "@preferencias.md y @../secreto.md"),
        ("casa/.claude/preferencias.md", "corto"),
        ("casa/secreto.md", "no"),
        ("casa/.claude/rules/mias.md", "a"),
        ("casa/.claude/rules/py.md", "---\npaths: \"*.py\"\n---\nb"),
        ("casa/trabajo/CLAUDE.md", "arriba"),
        ("casa/trabajo/tienda/AGENTS.md", "tienda"),
        ("casa/trabajo/tienda/CLAUDE.md", "tienda"),
    ]);
    let r = d.path().canonicalize().unwrap();
    let p = app_core::Project::open(&r.join("casa/trabajo/tienda")).unwrap();

    let without_permission = instructions(&p, "", &Permissions::default());
    assert_eq!(paths(&without_permission), ["CLAUDE.md"]);
    assert_eq!(without_permission.not_permitted, [OutsidePlace::Organization, OutsidePlace::Personal, OutsidePlace::ParentFolders]);
    let there = if cfg!(target_os = "macos") { "/Library/Application Support/ClaudeCode/CLAUDE.md" } else { "/etc/claude-code/CLAUDE.md" };
    assert_eq!(without_permission.organization, there, "each system has its own");

    let everything =
        Permissions { personal: Some(r.join("casa/.claude")), organization: Some(r.join("org/CLAUDE.md")), parent_folders: true };
    let with_permission = instructions(&p, "", &everything);
    assert!(with_permission.not_permitted.is_empty());
    let short: Vec<String> =
        paths(&with_permission).iter().map(|x| x.trim_start_matches(&format!("{}/", r.display())).to_string()).collect();
    assert_eq!(
        short,
        [
            "org/CLAUDE.md",
            "casa/.claude/CLAUDE.md",
            "casa/.claude/preferencias.md",
            "casa/.claude/rules/mias.md",
            // `parent_folders` allows the folders that contain the project, so
            // `casa/.claude/CLAUDE.md` is not repeated: it was already read as personal.
            "casa/trabajo/CLAUDE.md",
            "CLAUDE.md",
            "casa/.claude/rules/py.md",
        ]
    );
    assert_eq!(at_start(&with_permission).len(), 6);
    assert!(with_permission.items[0].outside_project && !with_permission.items[5].outside_project);
}
