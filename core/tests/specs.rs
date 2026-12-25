//! The specs of Spec Kit, as their files say.
mod common;
use app_core::claude::{Permissions, When};
use app_core::notebook::{Notebooks, Origin, Prompt};
use app_core::specs::{
    DocumentState, PreparedStep, Spec, SpecKit, SpecRole, SpecStage, SpecStep, SpecsView, StepRequest, guides, prepare, view,
};
use app_core::{Project, watch};
use common::*;
use std::sync::mpsc::channel;
use std::time::Duration;

fn only(v: SpecsView) -> SpecKit {
    assert_eq!(v.kits.len(), 1, "{v:?}");
    v.kits.into_iter().next().unwrap()
}

/// A project with these files in `specs/001-a/`.
fn one(files: &[(&str, &str)]) -> Spec {
    let d = temp_project(&[(".specify/x", "")]);
    for (name, text) in files {
        write_files(d.path(), &[(&format!("specs/001-a/{name}"), text)]);
    }
    let mut kit = only(view(&open(&d)));
    assert_eq!(kit.specs.len(), 1, "{kit:?}");
    kit.specs.remove(0)
}

fn find<'a>(k: &'a SpecKit, key: &str) -> &'a Spec {
    k.specs.iter().find(|s| s.key == key).unwrap_or_else(|| panic!("{key}"))
}

#[test]
fn a_real_project_with_every_odd_case() {
    let p = sample("taller-ronda");
    let v = view(&p);
    assert_eq!(v.kits.iter().map(|k| k.folder.as_str()).collect::<Vec<_>>(), ["", "sitio"]);
    let k = &v.kits[0];
    let short: Vec<_> = k.specs.iter().map(|s| (s.key.as_str(), s.name.as_str(), s.stage, s.step)).collect();
    use SpecStage::*;
    assert_eq!(
        short,
        [
            ("002", "Avisos de entrega", InProgress, Some(SpecStep::Implement)),
            ("003", "Cobro en línea", Written, Some(SpecStep::Clarify)),
            ("004", "Turnos del taller", Written, Some(SpecStep::Plan)),
            ("F13", "Repuestos en existencia", Unclear, None),
            ("001", "Registro de bicicletas", Finished, Some(SpecStep::Converge)),
        ]
    );
    assert_eq!(k.loose, ["specs/README.md", "specs/glosario.md"]);
    assert_eq!(k.constitution.as_ref().unwrap().state, DocumentState::Template);
    assert_eq!(k.specs.iter().filter(|s| s.active).map(|s| s.key.as_str()).collect::<Vec<_>>(), ["002"]);

    // Just prepared, and with its own constitution.
    let site = &v.kits[1];
    assert!(site.specs.is_empty() && site.loose.is_empty());
    assert_eq!(site.constitution.as_ref().unwrap().state, DocumentState::Written);
    assert_eq!(site.constitution.as_ref().unwrap().path, "sitio/.specify/memory/constitution.md");
}

#[test]
fn counts_boxes_and_not_words() {
    let v = view(&sample("taller-ronda"));
    let s = find(&v.kits[0], "002");
    let t = s.tasks.as_ref().unwrap();
    // Neither the one in a comment nor the one in a block of code, and `[~]` isn't finished.
    assert_eq!((t.done, t.total), (4, 9));
    let phases: Vec<_> = t.phases.iter().map(|f| (f.name.as_str(), f.done, f.total)).collect();
    assert_eq!(
        phases,
        [("Fase 1: Preparar", 2, 2), ("Fase 2: Mandar el aviso (Historia 1)", 2, 5), ("Fase 3: Escoger el canal (Historia 2)", 0, 2)]
    );
    let next = t.next.as_ref().unwrap();
    assert_eq!((next.id.as_deref(), next.phase), (Some("T004"), 1));
    assert_eq!(next.text, "[Avisos] Mandar el aviso desde `servicio/avisos/enviar.py`");
    let text = sample("taller-ronda").read("specs/002-avisos-de-entrega/tasks.md").unwrap().text;
    assert!(text.lines().nth(next.line - 1).unwrap().starts_with("- [~] T004"));
    assert!(text.lines().nth(t.phases[1].line - 1).unwrap().starts_with("## Fase 2"));
    assert_eq!(s.reason, "Van 4 de 9 tareas. Sigue T004, en «Fase 2: Mandar el aviso (Historia 1)».");
}

#[test]
fn every_document_is_shown_with_the_main_ones_first() {
    let v = view(&sample("taller-ronda"));
    let of = |key| -> Vec<String> {
        let s = find(&v.kits[0], key);
        s.documents.iter().map(|d| d.path.strip_prefix(&format!("{}/", s.folder)).unwrap().to_string()).collect()
    };
    let expected =
        ["spec.md", "plan.md", "tasks.md", "checklists/requirements.md", "contracts/aviso.yaml", "notas-del-mostrador.md", "research.md"];
    assert_eq!(of("002"), expected);
    assert_eq!(of("F13"), ["spec.md", "plan.md", "tasks.md", "tareas/almacen.md", "tareas/mostrador.md"]);
}

#[test]
fn an_index_of_tasks_is_neither_zero_nor_finished() {
    let v = view(&sample("taller-ronda"));
    let s = find(&v.kits[0], "F13");
    assert_eq!(s.tasks, None);
    assert_eq!(s.reason, "`tasks.md` no tiene casillas. Con eso no se puede saber cuánto va ni qué sigue.");
}

#[test]
fn doubts_say_where_they_are() {
    let v = view(&sample("taller-ronda"));
    let found: Vec<_> = find(&v.kits[0], "003").doubts.iter().map(|d| (d.line, d.text.as_str())).collect();
    // The one that only explains the mark, written as code, isn't a doubt.
    assert_eq!(found, [(5, "¿se paga todo o solo el anticipo?"), (7, "¿quién autoriza la devolución [taller o dueño]?")]);
    // With a plan they are still told, and they don't change what comes next.
    let s = find(&v.kits[0], "002");
    assert_eq!((s.doubts.len(), s.step), (1, Some(SpecStep::Implement)));
    assert_eq!(s.doubts[0].mark, "[NEEDS CLARIFICATION: ¿el taller abre en domingo?]");
    // One that is never closed ends with its line.
    let s = one(&[("spec.md", "# A\n\n- Uno [NEEDS CLARIFICATION: ¿cuál\n- Dos\n")]);
    assert_eq!((s.doubts[0].text.as_str(), s.doubts[0].line), ("¿cuál", 3));
}

#[test]
fn an_unfilled_template_counts_as_missing() {
    let v = view(&sample("taller-ronda"));
    let s = find(&v.kits[0], "004");
    assert_eq!(s.documents[1].state, DocumentState::Template, "the project has a template of its own");
    assert_eq!(s.reason, "`plan.md` sigue siendo la plantilla: nadie lo ha llenado.");

    let spec = ("spec.md", "# Spec: A\n");
    let s = one(&[spec, ("plan.md", "# Implementation Plan: [FEATURE]\n\n[Extract from feature spec: x]\n")]);
    assert_eq!((s.documents[1].state, s.step), (DocumentState::Template, Some(SpecStep::Plan)));
    // Only the title was left: somebody did fill it in.
    let s = one(&[spec, ("plan.md", "# Implementation Plan: [FEATURE]\n\nCon Rust.\n")]);
    assert_eq!((s.documents[1].state, s.step), (DocumentState::Written, Some(SpecStep::Tasks)));
    let s = one(&[spec, ("plan.md", " \n")]);
    assert_eq!((s.documents[1].state, s.reason.as_str()), (DocumentState::Empty, "`plan.md` está vacío."));
    // Its sample tasks are not progress.
    let tasks = "# Tasks: [FEATURE NAME]\n\n## Phase 1: [Title]\n\n- [ ] T001 Create\n";
    let s = one(&[spec, ("plan.md", "Con Rust."), ("tasks.md", tasks)]);
    assert_eq!((s.step, s.tasks), (Some(SpecStep::Tasks), None));
    let s = one(&[("spec.md", "# Feature Specification: [FEATURE NAME]\n\n[Describe this user journey in plain language]\n")]);
    assert_eq!((s.step, s.name.as_str()), (Some(SpecStep::Specify), "A"));
}

#[test]
fn the_first_rule_that_applies_wins() {
    let plan = ("plan.md", "Con Rust.");
    assert_eq!(one(&[plan]).step, Some(SpecStep::Specify));
    assert_eq!(one(&[plan]).reason, "Todavía no existe `spec.md`.");
    assert_eq!(one(&[("spec.md", "# A"), ("tasks.md", "- [x] T001 a")]).step, Some(SpecStep::Plan));
    let s = one(&[("spec.md", "# A"), plan, ("tasks.md", "1. [x] Uno\n2. [ ] Dos\n\n* [X] Tres\n")]);
    let t = s.tasks.as_ref().unwrap();
    assert_eq!((t.done, t.total, t.phases.len()), (2, 3, 1));
    assert_eq!(s.reason, "Van 2 de 3 tareas. Sigue Dos.");
    // What only looks like a box.
    let s = one(&[("spec.md", "# A"), plan, ("tasks.md", "- [1] nota\n- [x](x.md) enlace\n- [P] marca\n[ ] suelta\n")]);
    assert_eq!((s.stage, s.tasks), (SpecStage::Unclear, None));
    // Too big to be read: nothing is guessed.
    let s = one(&[("spec.md", "# A"), ("plan.md", &"a".repeat(3 << 20))]);
    assert_eq!((s.stage, s.step, s.documents[1].state), (SpecStage::Unclear, None, DocumentState::Unreadable));
}

#[test]
fn names_come_from_the_title_and_then_from_the_folder() {
    let d = temp_project(&[
        (".specify/x", ""),
        ("specs/20261224-101500-pagos-en-caja/plan.md", "Sin título."),
        ("specs/user-auth/spec.md", "# FEATURE SPECIFICATION: `Login` de usuarios\n"),
        ("specs/007/spec.md", "Nada."),
    ]);
    let k = only(view(&open(&d)));
    let names: Vec<_> = k.specs.iter().map(|s| (s.key.as_str(), s.name.as_str())).collect();
    assert_eq!(names, [("20261224-101500", "Pagos en caja"), ("007", "007"), ("user-auth", "Login de usuarios")]);
}

#[test]
fn a_folder_belongs_to_the_spec_above_unless_it_has_its_own() {
    let d = temp_project(&[
        (".specify/x", ""),
        ("specs/epica/plan.md", "El plan de todas."),
        ("specs/epica/001-a/spec.md", "# A"),
        ("specs/epica/001-a/movil/tasks.md", "- [ ] T001 a"),
        ("specs/epica/roadmap.md", "x"),
        ("specs/spec.md", "# De nadie"),
    ]);
    let k = only(view(&open(&d)));
    assert_eq!(k.loose, ["specs/spec.md"]);
    let a = find(&k, "001");
    assert_eq!(
        a.documents.iter().map(|d| (d.path.as_str(), d.role)).collect::<Vec<_>>(),
        [("specs/epica/001-a/spec.md", Some(SpecRole::Spec)), ("specs/epica/001-a/movil/tasks.md", None),]
    );
    assert_eq!(find(&k, "epica").documents.len(), 2);
}

#[test]
fn the_active_one_may_be_missing_or_somewhere_else() {
    let spec = ("specs/001-a/spec.md", "# A");
    for said in
        [r#"{"feature_directory":"specs/009-no"}"#, r#"{"feature_directory":"../fuera"}"#, r#"{"feature_directory":"specs"}"#, "{", "{}"]
    {
        let d = temp_project(&[(".specify/feature.json", said), spec]);
        let k = only(view(&open(&d)));
        assert_eq!(k.specs.iter().map(|s| (s.key.as_str(), s.active)).collect::<Vec<_>>(), [("001", false)], "{said}");
    }
    let d = temp_project(&[(".specify/feature.json", r#"{"feature_directory":"docs/pagos/"}"#), ("docs/pagos/nota.md", "x"), spec]);
    let k = only(view(&open(&d)));
    let s = find(&k, "pagos");
    assert_eq!((s.active, s.step, s.documents.len()), (true, Some(SpecStep::Specify), 1));
    // As a whole path of this computer.
    let whole = d.path().canonicalize().unwrap().join("specs/001-a");
    write_files(d.path(), &[(".specify/feature.json", &serde_json::json!({ "feature_directory": whole }).to_string())]);
    assert!(find(&only(view(&open(&d))), "001").active);
}

#[test]
fn a_project_without_spec_kit_has_nothing() {
    assert!(view(&sample("central-reservas-mirador")).kits.is_empty());
    let d = temp_project(&[
        ("specs/001-a/spec.md", "# A"),
        (".ai-orchestra/ajustes.toml", "formato = 1\nignorar = [\".specify\"]"),
        (".specify/x", ""),
    ]);
    assert!(view(&open(&d)).kits.is_empty(), "its settings leave it out");
}

#[test]
fn what_git_ignores_is_read_and_watched() {
    let d = temp_project(&[
        (".gitignore", "specs/*\n.specify/"),
        (".specify/memory/constitution.md", "# Reglas"),
        ("specs/001-a/spec.md", "# A"),
        ("specs/001-a/.env", "CLAVE=1"),
    ]);
    std::process::Command::new("git").args(["init", "-q"]).current_dir(d.path()).status().unwrap();
    let p = open(&d);
    assert!(!p.files.contains_key("specs/001-a/spec.md"));
    let k = only(view(&p));
    assert!(k.constitution.is_some());
    assert_eq!(k.specs[0].documents.len(), 1, "a secret isn't told");

    let (tx, rx) = channel();
    let _watcher = watch(&p, move |p| tx.send(p.unwrap()).unwrap()).unwrap();
    write_files(d.path(), &[("specs/001-a/plan.md", "Con Rust.")]);
    let changed = rx.recv_timeout(Duration::from_secs(8)).unwrap();
    assert_eq!(only(view(&changed)).specs[0].step, Some(SpecStep::Tasks));
}

#[test]
fn says_which_guides_reach_the_agent_and_which_do_not() {
    let p = sample("taller-ronda");
    let got = |spec: &str| -> Vec<(String, bool)> {
        let list = guides(&p, spec, &Permissions::default()).unwrap();
        list.into_iter().map(|g| (g.path, g.unread_because.is_none())).collect()
    };
    let own = |list: &[(&str, bool)]| list.iter().map(|(p, r)| (p.to_string(), *r)).collect::<Vec<_>>();
    assert_eq!(
        got("specs/002-avisos-de-entrega"),
        own(&[("CLAUDE.md", true), ("servicio/avisos/CLAUDE.md", true), ("servicio/ordenes/AGENTS.md", false)])
    );
    // It names nothing yet, so there is nothing to add to the ones of the project.
    assert_eq!(got("specs/003-cobro-en-linea"), own(&[("CLAUDE.md", true)]));
    assert!(guides(&p, "specs/no", &Permissions::default()).is_err());

    let d = temp_project(&[
        (".specify/x", ""),
        ("CLAUDE.md", "a"),
        (".claude/rules/api.md", "---\npaths: src/api/**\n---\nUna"),
        (".claude/rules/web.md", "---\npaths: src/web/**\n---\nOtra"),
        ("src/main.rs", ""),
        ("specs/001-a/tasks.md", "- [ ] T001 Crear `src/api/nuevo.rs`"),
    ]);
    let list = guides(&open(&d), "specs/001-a", &Permissions::default()).unwrap();
    let touched: Vec<_> = list.iter().filter(|g| matches!(g.when, When::OnTouch(_))).map(|g| g.path.as_str()).collect();
    assert_eq!(touched, [".claude/rules/api.md"], "even if the file doesn't exist yet");
}

#[test]
fn going_through_the_specs_changes_no_file() {
    let from = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../examples/taller-ronda");
    let d = tempfile::tempdir().unwrap();
    for (path, (bytes, _)) in contents(&from) {
        let to = d.path().join(path);
        std::fs::create_dir_all(to.parent().unwrap()).unwrap();
        std::fs::write(to, bytes).unwrap();
    }
    let before = contents(d.path());
    let p = Project::open(d.path()).unwrap();
    for k in view(&p).kits {
        for s in &k.specs {
            guides(&p, &s.folder, &Permissions::default()).unwrap();
            for doc in &s.documents {
                p.content(&doc.path).unwrap();
            }
        }
        for path in k.loose.iter().chain(k.constitution.as_ref().map(|c| &c.path)) {
            p.content(path).unwrap();
        }
    }
    assert_eq!(contents(d.path()), before);
}

fn step(p: &Project, spec: Option<&str>, step: SpecStep, change: impl FnOnce(&mut StepRequest)) -> Result<PreparedStep, String> {
    let nowhere = tempfile::tempdir().unwrap();
    let library = Notebooks::open(nowhere.path().join("nada"), None).library();
    let mut asked = StepRequest { kit: String::new(), spec: spec.map(Into::into), step, ask: String::new(), pieces: vec![], agent: None };
    change(&mut asked);
    prepare(p, &library, &asked).map_err(|e| e.to_string())
}

fn text(made: Result<PreparedStep, String>) -> String {
    let made = made.unwrap();
    made.preview.text.unwrap_or_else(|| panic!("{:?}", made.preview.errors))
}

#[test]
fn the_next_step_is_a_command_followed_by_what_the_agent_needs() {
    let p = sample("taller-ronda");
    let made = step(&p, Some("specs/004-turnos"), SpecStep::Plan, |a| a.pieces = vec!["limites".into(), "limites".into()]).unwrap();
    assert_eq!((made.title.as_str(), made.command.as_deref()), ("Hacer el plan: Turnos del taller", Some("/speckit-plan")));
    let text = made.preview.text.clone().unwrap();
    let start = "/speckit-plan <tarea>\nTrabaja en specs/004-turnos. Usa SPECIFY_FEATURE_DIRECTORY=specs/004-turnos, porque Spec Kit tiene activa otra.\n</tarea>\n\n<restricciones pieza=\"limites\">\n";
    assert!(text.starts_with(start) && text.ends_with("</restricciones>\n") && text.matches("<restricciones").count() == 1, "{text}");
    let plain = made.preview.plain.clone().unwrap();
    assert!(plain.starts_with("/speckit-plan Trabaja en specs/004-turnos. Usa") && !plain.contains('<'), "{plain}");

    // The active one needs no more explanation.
    let active = text_of_active(&p);
    assert_eq!(active, "/speckit-implement <tarea>\nTrabaja en specs/002-avisos-de-entrega.\n</tarea>\n");

    // Saved in the notebook, it still gives the same.
    let d = tempfile::tempdir().unwrap();
    let n = Notebooks::open(d.path().join("cuaderno"), None);
    let name = n.create_prompt(Origin::Personal, &made.title, made.command.as_deref(), &made.body).unwrap();
    let saved = std::fs::read_to_string(d.path().join(format!("cuaderno/prompts/{name}.md"))).unwrap();
    assert_eq!(Prompt::parse(&saved).unwrap().assemble(&n.library()).unwrap().text, text);
}

fn text_of_active(p: &Project) -> String {
    text(step(p, Some("specs/002-avisos-de-entrega"), SpecStep::Implement, |_| {}))
}

#[test]
fn says_which_spec_when_spec_kit_would_not_know() {
    let d = temp_project(&[
        (".specify/integration.json", r#"{"integration": "claude"}"#),
        ("specs/001 a/spec.md", "# A\n"),
        ("specs/002-b/checklists/x.md", "x"),
        ("specs/002-b/plan.md", "# B\n"),
        ("web/.specify/integration.json", r#"{"default_integration": "claude"}"#),
        ("web/.specify/feature.json", r#"{"feature_directory": "specs/001-w"}"#),
        ("web/specs/001-w/spec.md", "# W\n"),
        ("web/specs/002-v/spec.md", "# V\n"),
    ]);
    let p = open(&d);
    assert_eq!(
        text(step(&p, Some("specs/001 a"), SpecStep::Plan, |_| {})),
        "/speckit-plan <tarea>\nTrabaja en specs/001 a. Usa SPECIFY_FEATURE_DIRECTORY=\"specs/001 a\", porque Spec Kit no tiene ninguna activa.\n</tarea>\n"
    );
    // Its paths start where Spec Kit is.
    assert_eq!(
        text(step(&p, Some("web/specs/001-w"), SpecStep::Plan, |a| a.kit = "web".into())),
        "/speckit-plan <tarea>\nColócate en la carpeta web, donde está Spec Kit. Trabaja en specs/001-w.\n</tarea>\n"
    );
    assert!(text(step(&p, Some("web/specs/002-v"), SpecStep::Plan, |a| a.kit = "web".into())).contains("DIRECTORY=specs/002-v, porque"));
    // A folder that is already there gets its spec, instead of another folder.
    let made = step(&p, Some("specs/002-b"), SpecStep::Specify, |a| a.ask = "Que avise.".into());
    assert_eq!(
        text(made),
        "/speckit-specify <tarea>\nTrabaja en specs/002-b. Usa SPECIFY_FEATURE_DIRECTORY=specs/002-b, para no crear otra carpeta.\n\nQue avise.\n</tarea>\n"
    );
    assert_eq!(step(&p, Some("specs/001 a"), SpecStep::Specify, |a| a.ask = "x".into()).unwrap_err(), "Esa spec ya está escrita.");
    assert!(step(&p, Some("specs/no"), SpecStep::Plan, |_| {}).is_err());
    assert_eq!(step(&p, None, SpecStep::Plan, |_| {}).unwrap_err(), "Ese paso necesita una spec.");
}

#[test]
fn a_new_spec_starts_from_what_the_person_wants() {
    let p = sample("taller-ronda");
    let ask = "Que el mostrador vea qué bicicletas llevan más de una semana sin recogerse.\n\nSin tocar los avisos.";
    let made = step(&p, None, SpecStep::Specify, |a| a.ask = format!("\n{ask}\n")).unwrap();
    assert_eq!(made.preview.text.unwrap(), format!("/speckit-specify <tarea>\n{ask}\n</tarea>\n"));
    assert_eq!(made.title, "Escribir la spec: Que el mostrador vea qué bicicletas llevan más de…");
    let nothing = step(&p, None, SpecStep::Specify, |a| a.pieces = vec!["limites".into()]).unwrap().preview;
    assert_eq!((nothing.text, nothing.errors[0].message.as_str()), (None, "Falta decir qué quieres construir."));
    // The command alone is enough when there is nothing to say.
    assert_eq!(text(step(&p, None, SpecStep::Constitution, |_| {})), "/speckit-constitution\n");
    assert!(
        text(step(&p, None, SpecStep::Constitution, |a| a.pieces = vec!["limites".into()]))
            .starts_with("/speckit-constitution <restricciones")
    );

    let open = step(&p, None, SpecStep::Specify, |a| (a.ask, a.pieces) = ("Así:\n```\nx".into(), vec!["limites".into()])).unwrap().preview;
    assert!(open.text.is_none() && open.errors[0].message.contains("abierto un bloque"), "{open:?}");
    let missing = step(&p, None, SpecStep::Constitution, |a| a.pieces = vec!["no-hay".into()]).unwrap().preview;
    assert!(missing.text.is_none() && missing.blocks[0].errors[0].message.contains("No existe la pieza `no-hay`"), "{missing:?}");
}

#[test]
fn each_agent_gets_the_command_as_it_writes_them() {
    let form = |json: &str| {
        let d = temp_project(&[(".specify/integration.json", json)]);
        only(view(&open(&d))).form
    };
    for (json, start) in [
        (r#"{"default_integration": "claude", "installed_integrations": ["claude", "codex"]}"#, Some("/speckit-")),
        (r#"{"default_integration": "codex"}"#, Some("$speckit-")),
        (r#"{"default_integration": "kimi"}"#, Some("/skill:speckit-")),
        (r#"{"integration": "gemini"}"#, Some("/speckit.")),
        // Spec Kit says which sign it used: the same agent may have two.
        (r#"{"default_integration": "bob", "integration_settings": {"bob": {"invoke_separator": "."}}}"#, Some("/speckit.")),
        (r#"{"default_integration": "generic", "integration_settings": {"generic": {"invoke_separator": "-"}}}"#, Some("/speckit-")),
        (r#"{"default_integration": "claude", "integration_settings": {"claude": {"invoke_separator": "; rm"}}}"#, Some("/speckit-")),
        (r#"{"default_integration": "otro"}"#, None),
        ("no es json", None),
    ] {
        assert_eq!(form(json).as_deref(), start, "{json}");
    }

    let d = temp_project(&[(".specify/x", ""), ("specs/001-a/spec.md", "# A\n")]);
    let p = open(&d);
    let plan = |agent: Option<&str>| step(&p, Some("specs/001-a"), SpecStep::Plan, |a| a.agent = agent.map(Into::into)).map(|m| m.command);
    assert!(plan(None).unwrap_err().contains("Escoge cómo escribe los comandos"));
    assert_eq!(plan(Some("codex")).unwrap().unwrap(), "$speckit-plan");
    assert_eq!(plan(Some("/speckit.")).unwrap().unwrap(), "/speckit.plan");
    assert!(plan(Some("otro")).is_err());
}

#[test]
fn what_is_prepared_goes_in_the_language_of_the_project() {
    let d = temp_project(&[
        (".ai-orchestra/ajustes.toml", "formato = 1\nidioma = \"en\"\n"),
        (".specify/integration.json", r#"{"default_integration": "claude"}"#),
        ("specs/001-a/spec.md", "# A\n"),
    ]);
    let made = step(&open(&d), Some("specs/001-a"), SpecStep::Plan, |_| {}).unwrap();
    assert_eq!(made.title, "Make the plan: A");
    assert!(
        made.preview
            .text
            .unwrap()
            .contains("Work on specs/001-a. Use SPECIFY_FEATURE_DIRECTORY=specs/001-a, because Spec Kit has none active.")
    );
}
