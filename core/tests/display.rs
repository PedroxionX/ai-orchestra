//! What the core hands over for display: resolved links, text outline and personal memory.
mod common;
use app_core::claude::{OutsidePlace, Permissions};
use app_core::model::TargetStatus;
use app_core::personal::{CanvasLayout, Personal, RecentProject, ThemeMode};
use common::*;

#[test]
fn every_link_tells_where_it_goes() {
    let d = temp_project(&[
        ("docs/a.md", "[b](b%20c.md#parte) [web](https://ejemplo.com) [no](../no.md) [fuera](../../x.md) [clave](../.env)"),
        ("docs/b c.md", ""),
        (".env", ""),
    ]);
    let c = open(&d).content("docs/a.md").unwrap();
    let show: Vec<_> = c.link_targets.iter().map(|(e, d)| (e.as_str(), d.path.as_str(), d.status)).collect();
    assert_eq!(
        show,
        [
            ("../../x.md", "../../x.md", TargetStatus::Outside),
            ("../.env", ".env", TargetStatus::Hidden),
            ("../no.md", "no.md", TargetStatus::Missing),
            ("b c.md#parte", "docs/b c.md", TargetStatus::Exists),
        ]
    );
}

#[test]
fn the_text_outline_matches_the_screen() {
    let p = sample("central-reservas-mirador");
    let m = app_core::outline::outline(&p, "servicios/reservas", &Permissions::default());
    for part in [
        "servicios/reservas: 8 archivos, Java",
        "1. CLAUDE.md\n    2. AGENTS.md (lo importa CLAUDE.md)\n",
        ".claude/rules/pruebas-java.md, al tocar **/*Test.java",
        "~/.claude/",
        "servicios/reservas/CLAUDE.md:5: Apunta a `docs/politicas/reembolsos.md`, que no existe.",
        "en el resto del proyecto: 2 problemas",
    ] {
        assert!(m.contains(part), "falta «{part}» en:\n{m}");
    }
}

#[test]
fn remembers_recents_permissions_and_canvas() {
    let d = tempfile::tempdir().unwrap();
    let mut p = Personal::open(d.path().join("ai-orchestra"));
    assert!(p.permissions().personal.is_none() && !p.permissions().parent_folders, "sin permiso no se mira nada de fuera");
    let recent = |path: &str| RecentProject { path: path.into(), name: "x".into(), files: 1, issues: 0, opened_at: 1, exists: false };
    p.remember(recent("/no/existe"));
    p.remember(recent(d.path().to_str().unwrap()));
    p.remember(recent("/no/existe"));
    p.set_permission(OutsidePlace::ParentFolders, true);
    p.state.appearance.mode = ThemeMode::Dark;
    p.save().unwrap();
    let l = CanvasLayout { open_folders: Some(vec!["docs".into()]), moved: [("a.md".into(), (3.5, -2.0))].into(), look: None };
    p.save_canvas("/a".as_ref(), &l).unwrap();

    let p = Personal::open(d.path().join("ai-orchestra"));
    assert_eq!(p.recent().iter().map(|r| r.exists).collect::<Vec<_>>(), [false, true]);
    assert!(p.permissions().parent_folders);
    assert_eq!(p.state.appearance.mode, ThemeMode::Dark);
    assert_eq!(p.canvas("/a".as_ref()), l);
    assert_eq!(p.canvas("/b".as_ref()), CanvasLayout::default());

    std::fs::write(d.path().join("ai-orchestra/state.toml"), "esto no es toml [").unwrap();
    assert!(!Personal::open(d.path().join("ai-orchestra")).permissions().parent_folders, "un archivo dañado no da permisos");
}
