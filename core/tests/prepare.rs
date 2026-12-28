//! Prepares projects: it finds what can be proven, never invents nor overwrites, and the index leads where it should.

mod common;

use app_core::Project;
use app_core::index::{self, Zone};
use app_core::language::Language;
use app_core::model::IssueKind;
use app_core::notebook::SaveResult;
use app_core::prepare::{Plan, PlannedFile, accept, plan};
use common::{contents, open, temp_project, write_files};
use std::path::Path;

const INDEX: &str = ".ai-orchestra/INDICE.md";
const GUIDE: &str = app_core::places::GUIDE;

/// A copy of one of the examples, which are never changed.
fn copy_of(name: &str) -> tempfile::TempDir {
    let d = tempfile::tempdir().unwrap();
    for (path, (data, _)) in contents(&Path::new(env!("CARGO_MANIFEST_DIR")).join("../examples").join(name)) {
        std::fs::create_dir_all(d.path().join(&path).parent().unwrap()).unwrap();
        std::fs::write(d.path().join(&path), data).unwrap();
    }
    d
}

fn paths(p: &Plan) -> Vec<&str> {
    p.files.iter().map(|f| f.path.as_str()).collect()
}

fn file<'a>(p: &'a Plan, path: &str) -> &'a PlannedFile {
    p.files.iter().find(|f| f.path == path).unwrap_or_else(|| panic!("{path}: {p:#?}"))
}

fn finding<'a>(p: &'a Plan, label: &str) -> (&'a str, &'a str, bool) {
    let f = p.findings.iter().find(|f| f.label == label).unwrap();
    (&f.value, &f.source, f.missing)
}

/// Prepares it, checks that nothing else changed and that there is nothing left to do.
fn prepare(d: &tempfile::TempDir) -> Project {
    let before = contents(d.path());
    let seen = plan(&open(d), None).unwrap();
    assert_eq!(contents(d.path()), before, "planning must not write");
    accept(d.path(), &seen.files, None).unwrap();
    let mut after = contents(d.path());
    for f in &seen.files {
        assert_eq!(String::from_utf8(after.remove(&f.path).unwrap().0).unwrap(), f.text);
        if let Some((text, _)) = before.get(&f.path) {
            // What was there is still there, line by line.
            let kept: Vec<&str> = f.text.lines().enumerate().filter(|(n, _)| !f.added.contains(n)).map(|(_, l)| l).collect();
            let old = String::from_utf8(text.clone()).unwrap();
            // The app's own notice that there are no tasks goes away with the first one.
            let solid = |v: Vec<&str>| {
                v.into_iter().filter(|l| !l.is_empty() && *l != "Todavía no hay tareas anotadas.").map(String::from).collect::<Vec<_>>()
            };
            assert_eq!(solid(kept), solid(old.lines().collect()), "{}", f.path);
        }
    }
    let written = paths(&seen);
    assert_eq!(after, before.into_iter().filter(|(p, _)| !written.contains(&p.as_str())).collect());
    let again = plan(&open(d), None).unwrap();
    assert_eq!(paths(&again), Vec::<&str>::new(), "a second time there is nothing to do");
    open(d)
}

#[test]
fn both_examples_get_an_index_that_leads_to_the_right_folder() {
    let hotel = copy_of("central-reservas-mirador");
    let game = copy_of("faro-de-niebla");
    let zones = |p: &Project| index::view(p).unwrap().unwrap().zones;
    let (hotel_zones, game_zones) = (zones(&prepare(&hotel)), zones(&prepare(&game)));

    // What a person would ask for, the word that names it, and the file that has to change.
    let tasks: [(&[Zone], &str, &str, &str); 5] = [
        (
            &hotel_zones,
            "Que una de las reservas de hoy ya no se pueda cancelar",
            "reservas",
            "src/main/java/mx/mirador/reservas/PoliticaDeCancelacion.java",
        ),
        (&hotel_zones, "Las tarifas de temporada alta salen mal", "tarifas", "calculadora_de_tarifas.py"),
        (&hotel_zones, "En la web, el calendario se corta en el celular", "web", "src/Calendario.tsx"),
        (&game_zones, "Que un enemigo tarde más en atacar durante el combate", "combate", "Enemigo.cs"),
        (&game_zones, "Corregir lo que dice la farera en sus dialogos", "dialogos", "faro/farera.csv"),
    ];
    for (zones, task, word, changes) in tasks {
        assert!(task.contains(word));
        let found: Vec<&Zone> = zones.iter().filter(|z| z.task.split(' ').any(|w| w == word)).collect();
        let [zone] = found[..] else { panic!("{task}: {found:?}") };
        let root = if zones == hotel_zones { hotel.path() } else { game.path() };
        assert!(root.join(&zone.enter).join(changes).is_file(), "{task}: {}", zone.enter);
    }
    let zone = |zones: &[Zone], enter: &str| zones.iter().find(|z| z.enter == enter).unwrap().clone();
    let reservas = zone(&hotel_zones, "servicios/reservas/");
    assert_eq!(reservas.read, ["servicios/reservas/CLAUDE.md", "docs/arquitectura.md"]);
    assert_eq!(reservas.test, "gradle test, desde servicios/reservas/");
    assert_eq!(zone(&hotel_zones, "web/").test, "sus pruebas están en web/src/disponibilidad.test.ts");
    let combate = zone(&game_zones, "scripts/combate/");
    assert_eq!((combate.read, combate.test, combate.limit), (vec!["scripts/combate/AGENTS.md".to_string()], String::new(), String::new()));
}

#[test]
fn an_almost_empty_folder_says_what_it_does_not_know() {
    let d = temp_project(&[("notas.txt", "algo")]);
    let p = plan(&open(&d), None).unwrap();
    assert_eq!(paths(&p), [INDEX, "AGENTS.md", GUIDE]);
    for label in ["Tecnologías", "Zonas", "Cómo se prueba", "Guías"] {
        assert!(finding(&p, label).2, "{label}: {:?}", finding(&p, label));
    }
    assert!(file(&p, INDEX).text.ends_with("Todavía no hay tareas anotadas.\n"));
    assert!(p.assignment.unwrap().contains("Las tareas: todavía no hay ninguna."));
    prepare(&d);
    // The first folders with work fill the index, and what says that it is empty goes away.
    write_files(d.path(), &[("app/uno.py", ""), ("datos/uno.csv", "")]);
    let p = plan(&open(&d), None).unwrap();
    let f = file(&p, INDEX);
    assert_eq!((paths(&p).len(), f.text.contains("Todavía no"), f.added.len()), (1, false, 4));
    assert!(f.text.contains("## Cambiar algo de app\n- Entra a: app/\n\n## Cambiar algo de datos\n- Entra a: datos/\n"), "{}", f.text);
    prepare(&d);
}

#[test]
fn every_fact_says_where_it_comes_from() {
    let d = temp_project(&[
        (
            "package.json",
            r#"{"dependencies":{"react":"19"},"scripts":{"test":"vitest","build":"vite build","dev":"vite","otra cosa":"rm -rf /"}}"#,
        ),
        ("pnpm-lock.yaml", ""),
        ("src/ui/App.tsx", ""),
        ("src/api/a.ts", ""),
        ("api/pyproject.toml", "[tool.pytest]\n"),
        ("api/app/uno.py", ""),
        ("api/tests/test_uno.py", ""),
        ("sin/requirements.txt", "flask\npytest\n"),
        ("sin/app.py", ""),
        ("herramientas/Makefile", "test: a\nVERSION := 2\nlint:\n"),
        ("herramientas/a.sh", ""),
        ("node_modules/x/package.json", r#"{"scripts":{"test":"x"},"dependencies":{"vue":"3"}}"#),
        ("docs/uso.md", "# Uso"),
        ("README.md", "# Mi tienda\n\nVende."),
        (".env", "CLAVE=secreta"),
    ]);
    let p = plan(&open(&d), None).unwrap();
    let (value, source, _) = finding(&p, "Tecnologías");
    assert!(value.starts_with("React, Flask, ") && source.starts_with("package.json, sin/requirements.txt, "), "{value} | {source}");
    assert!(!value.contains("Vue"));
    let (value, source, _) = finding(&p, "Cómo se prueba");
    assert_eq!(value, "pnpm test; pytest, desde api/; make test, desde herramientas/");
    assert_eq!(source, "package.json, api/pyproject.toml, herramientas/Makefile");
    let agents = &file(&p, "AGENTS.md").text;
    let expected = "# Mi tienda\n\nAntes de cambiar algo, busca tu tarea en [.ai-orchestra/INDICE.md](.ai-orchestra/INDICE.md).\n\nPara usar piezas, o proponer cambios a ellas y al índice: [.ai-orchestra/cuaderno/CUADERNO.md](.ai-orchestra/cuaderno/CUADERNO.md).\n\n## Comandos\n\n- Probar: `pnpm test`\n- Probar: `pytest`, desde `api/`\n- Probar: `make test`, desde `herramientas/`\n- Compilar: `pnpm build`\n- Iniciar: `pnpm dev`\n- Revisar: `make lint`, desde `herramientas/`\n\n## Documentos\n\n- [docs/](docs/): 1 documento\n";
    assert_eq!(agents, expected);
    let index = &file(&p, INDEX).text;
    assert!(index.contains("- Entra a: src/ui/\n- Prueba: pnpm test\n"), "{index}");
    // Nothing covers this one: there are no tests in it, and the ones above are for something else.
    assert!(index.contains("- Entra a: sin/\n\n"), "{index}");
    let everything = format!("{p:?}");
    assert!(!everything.contains("secreta") && !everything.contains("rm -rf"));
}

#[test]
fn a_big_project_still_fits_on_one_screen() {
    let names: Vec<String> = (0..30).map(|n| format!("parte{n}/a.rs")).collect();
    let mut files: Vec<(&str, &str)> = names.iter().map(|n| (n.as_str(), "")).collect();
    files.extend([("nucleo/AGENTS.md", "# N"), ("nucleo/a.rs", ""), ("nucleo/dentro/AGENTS.md", "# D"), ("nucleo/dentro/b.rs", "")]);
    let d = temp_project(&files);
    let p = plan(&open(&d), None).unwrap();
    let text = &file(&p, INDEX).text;
    assert_eq!(text.matches("\n## ").count(), 10);
    assert!(text.contains("nucleo/\n") && !text.contains("nucleo/dentro/\n"), "{text}");
    assert!(p.notes[0].contains("22 carpetas no entraron"), "{:?}", p.notes);
    // A single folder with everything is divided.
    let d =
        temp_project(&[("src/main/java/x/cobros/A.java", ""), ("src/main/java/x/avisos/B.java", ""), ("src/test/java/x/ATest.java", "")]);
    let p = plan(&open(&d), None).unwrap();
    let text = &file(&p, INDEX).text;
    assert!(text.contains("- Entra a: src/main/java/x/avisos/\n") && text.contains("- Entra a: src/main/java/x/cobros/\n"), "{text}");
}

#[test]
fn claude_code_also_reads_the_new_guide() {
    let with = |files: &[(&str, &str)]| {
        let d = temp_project(files);
        let p = plan(&open(&d), None).unwrap();
        let text = p.files.iter().find(|f| f.path.contains("CLAUDE")).map(|f| (f.path.clone(), f.text.clone()));
        prepare(&d);
        text
    };
    let code = ("a/x.rs", "");
    assert_eq!(with(&[code, ("CLAUDE.md", "# Hola\n\nAlgo.\n")]), Some(("CLAUDE.md".into(), "@AGENTS.md\n\n# Hola\n\nAlgo.\n".into())));
    assert_eq!(with(&[code, ("CLAUDE.md", "---\na: 1\n---\nAlgo.")]).unwrap().1, "---\na: 1\n---\n\n@AGENTS.md\n\nAlgo.\n");
    assert_eq!(
        with(&[code, (".claude/CLAUDE.md", "Algo.\r\n")]),
        Some((".claude/CLAUDE.md".into(), "@../AGENTS.md\r\n\r\nAlgo.\r\n".into()))
    );
    assert_eq!(with(&[code, ("CLAUDE.md", "Lee @AGENTS.md\n"), ("AGENTS.md", "# A\n")]), None);
    assert_eq!(with(&[code, ("CLAUDE.md", "Lee @docs/a.md\n"), ("docs/a.md", "@../AGENTS.md\n")]), None);
    // That another folder imports it does not help at the root.
    assert!(with(&[code, ("CLAUDE.md", "Hola\n"), ("a/CLAUDE.md", "@../AGENTS.md\n")]).is_some());
    assert_eq!(with(&[code]), None);
}

#[cfg(unix)]
#[test]
fn symlinks_are_followed_inside_and_never_outside() {
    use std::os::unix::fs::symlink;
    // One of the two leads to the other: the text is the same, so nothing is imported.
    for (real, link) in [("AGENTS.md", "CLAUDE.md"), ("CLAUDE.md", "AGENTS.md")] {
        let d = temp_project(&[("a/x.rs", ""), (real, "# Hola\n")]);
        symlink(real, d.path().join(link)).unwrap();
        let p = plan(&open(&d), None).unwrap();
        assert_eq!(paths(&p), [INDEX, real, GUIDE]);
        accept(d.path(), &p.files, None).unwrap();
        assert!(d.path().join(link).is_symlink());
        assert!(paths(&plan(&open(&d), None).unwrap()).is_empty());
    }
    let outside = tempfile::tempdir().unwrap();
    std::fs::write(outside.path().join("A.md"), "# Ajeno\n").unwrap();
    let d = temp_project(&[("a/x.rs", "")]);
    symlink(outside.path().join("A.md"), d.path().join("AGENTS.md")).unwrap();
    symlink(outside.path(), d.path().join(".ai-orchestra")).unwrap();
    let p = plan(&open(&d), None).unwrap();
    assert!(p.notes.iter().any(|n| n.contains("`AGENTS.md` ya existe")), "{:?}", p.notes);
    assert!(accept(d.path(), &p.files, None).is_err());
    assert_eq!(contents(outside.path()).len(), 1);
}

#[test]
fn if_something_changed_after_it_was_shown_nothing_is_written() {
    let d = temp_project(&[("a/x.rs", ""), ("AGENTS.md", "# Hola\n")]);
    let seen = plan(&open(&d), None).unwrap();
    std::fs::write(d.path().join("AGENTS.md"), "# Otra cosa\n").unwrap();
    let before = contents(d.path());
    assert!(accept(d.path(), &seen.files, None).unwrap_err().to_string().contains("cambió desde que viste"));
    // Neither what was not shown.
    let mut forged = plan(&open(&d), None).unwrap().files;
    forged[0].path = "a/x.rs".into();
    assert!(accept(d.path(), &forged, None).is_err());
    assert_eq!(contents(d.path()), before);
    // With the earlier folder still in use, moving it goes first.
    let d = temp_project(&[("a/x.rs", ""), (".cuaderno/prompts/x.md", "+++\nformato = 1\n+++\n")]);
    let seen = plan(&open(&d), None).unwrap();
    assert!(seen.blocked.as_ref().unwrap().contains("ai-orchestra migrate"));
    assert!(accept(d.path(), &seen.files, None).is_err());
}

#[test]
fn the_link_goes_before_any_other() {
    let line = "Antes de cambiar algo, busca tu tarea en [.ai-orchestra/INDICE.md](.ai-orchestra/INDICE.md).\n\nPara usar piezas, o proponer cambios a ellas y al índice: [.ai-orchestra/cuaderno/CUADERNO.md](.ai-orchestra/cuaderno/CUADERNO.md).";
    let place = |text: &str| {
        let d = temp_project(&[("a/x.rs", ""), ("docs/a.md", ""), ("AGENTS.md", text)]);
        let p = plan(&open(&d), None).unwrap();
        file(&p, "AGENTS.md").text.replace(line, "@@")
    };
    assert_eq!(place("# T\n\nQué es.\nSigue.\n\n## Más\n"), "# T\n\nQué es.\nSigue.\n\n@@\n\n## Más\n");
    assert_eq!(place("# T\n\nLee [a](docs/a.md).\n"), "# T\n\n@@\n\nLee [a](docs/a.md).\n");
    assert_eq!(place("# T\n- Una regla\n"), "# T\n\n@@\n\n- Una regla\n");
    assert_eq!(place("- Una regla\n"), "@@\n\n- Una regla\n");
    assert_eq!(place(""), "@@\n");
    assert_eq!(place("Sin título"), "Sin título\n\n@@\n");
}

const WRITTEN: &str = "\u{feff}# Mi índice\r\n\r\nNota mía.\r\n\r\n## Escribir diálogos\r\n* **Entra a**: `dialogos/`\r\n- Lee antes: docs/tono.md, `docs/no.md`\r\n- Límite: No cambies\r\n  las columnas.\r\n- Prueba: Hablar con la farera\r\n\r\nPregunta a Ana.\r\n\r\n## Notas\r\n\r\n```\r\n## esto no es una tarea\r\n```\r\n";

#[test]
fn what_people_wrote_in_the_index_stays() {
    let d =
        temp_project(&[(INDEX, WRITTEN), ("dialogos/a.csv", ""), ("docs/tono.md", ""), ("AGENTS.md", "Ve a .ai-orchestra/INDICE.md\n")]);
    let p = open(&d);
    let v = index::view(&p).unwrap().unwrap();
    assert_eq!((v.head.as_str(), v.linked_from.as_deref()), ("# Mi índice\n\nNota mía.", Some("AGENTS.md")));
    assert_eq!(v.zones.iter().map(|z| z.task.as_str()).collect::<Vec<_>>(), ["Escribir diálogos", "Notas"]);
    let z = &v.zones[0];
    assert_eq!((z.enter.as_str(), &z.read[..], z.detected), ("`dialogos/`", &["docs/tono.md".to_string(), "docs/no.md".into()][..], false));
    assert_eq!(v.reviews[0].missing, ["docs/no.md"]);
    // Saving without changes gives the same text, only without what goes unseen.
    assert_eq!(v.reviews.iter().map(|r| r.text.clone()).collect::<Vec<_>>(), v.zones.iter().map(|z| z.raw.clone()).collect::<Vec<_>>());

    let mut zones = v.zones.clone();
    zones[0].test = "Abrir\nla escena".into();
    zones.push(Zone { task: "Cambiar algo".into(), enter: "docs/".into(), ..Zone::default() });
    let SaveResult::Saved(hash) = index::save(&p, &zones, &v.hash).unwrap() else { panic!() };
    let text = std::fs::read_to_string(d.path().join(INDEX)).unwrap();
    assert!(text.starts_with("# Mi índice\r\n\r\nNota mía.\r\n\r\n## Escribir diálogos\r\n- Entra a: `dialogos/`\r\n"), "{text}");
    assert!(
        text.contains("- Prueba: Abrir la escena\r\n")
            && text.contains("Pregunta a Ana.\r\n\r\n## Notas\r\n\r\n```\r\n## esto no es una tarea\r\n```\r\n"),
        "{text}"
    );
    assert!(text.ends_with("## Cambiar algo\r\n- Entra a: docs/\r\n"), "{text}");
    assert_eq!(index::view(&open(&d)).unwrap().unwrap().hash, hash);

    // With the earlier fingerprint, it is someone else's text now.
    assert_eq!(index::save(&p, &zones, &v.hash).unwrap(), SaveResult::ChangedOutside);
    zones[2].enter = " ".into();
    assert!(index::save(&p, &zones, &hash).is_err());
    assert_eq!(std::fs::read_to_string(d.path().join(INDEX)).unwrap(), text);
}

#[test]
fn the_index_warns_when_it_grows_old() {
    let d = copy_of("faro-de-niebla");
    prepare(&d);
    let warnings = |d: &tempfile::TempDir| {
        let of = |p: Project| p.issues.into_iter().filter(|i| matches!(i.kind, IssueKind::StaleIndex | IssueKind::UnlistedFolder));
        of(open(d)).map(|i| (i.path, i.line, i.message)).collect::<Vec<_>>()
    };
    assert_eq!(warnings(&d), []);
    std::fs::rename(d.path().join("dialogos"), d.path().join("textos")).unwrap();
    let sounds: Vec<String> = (0..34).map(|n| format!("sonidos/{n}.ogg")).collect();
    write_files(d.path(), &sounds.iter().map(|s| (s.as_str(), "")).collect::<Vec<_>>());
    write_files(d.path(), &[("poco/uno.gd", "")]);
    let expected = [
        (INDEX.to_string(), Some(6), "El índice lleva a `dialogos/`, que ya no existe.".to_string()),
        ("sonidos".into(), None, "Tiene 34 archivos y no está en el índice.".into()),
    ];
    assert_eq!(warnings(&d), expected);
    let v = index::view(&open(&d)).unwrap().unwrap();
    assert_eq!((v.unlisted.len(), v.unlisted[0].files, v.unlisted[0].zone.enter.as_str()), (1, 34, "sonidos/"));

    // Running it again adds what is missing, once, and leaves the rest to the person.
    let before = std::fs::read_to_string(d.path().join(INDEX)).unwrap();
    let p = plan(&open(&d), None).unwrap();
    assert!(p.notes[0].contains("`dialogos/`"));
    assert_eq!(file(&p, INDEX).text, format!("{before}\n## Cambiar algo de sonidos\n- Entra a: sonidos/\n"));
    prepare(&d);
    assert_eq!(warnings(&d).len(), 1);
}

#[test]
fn a_project_chooses_the_language_of_its_documents() {
    const SETTINGS: &str = ".ai-orchestra/ajustes.toml";
    let d = temp_project(&[("README.md", "# Shop\n"), ("shop/a.py", "x = 1\n"), ("tools/b.py", "y = 2\n"), ("tools/test_b.py", "z = 3\n")]);
    let english = Some(Language::English);
    let seen = plan(&open(&d), english).unwrap();
    assert_eq!(paths(&seen), [SETTINGS, INDEX, "AGENTS.md", GUIDE]);
    assert_eq!(file(&seen, SETTINGS).text, "formato = 1\nidioma = \"en\"\n");
    let written = file(&seen, INDEX).text.as_str();
    assert!(written.starts_with("# Where to work\n") && written.contains("## Change something in shop\n- Go to: shop/\n"), "{written}");
    assert!(written.contains("- Test: ") && file(&seen, GUIDE).text.starts_with("# Notebook\n"), "{written}");
    assert!(file(&seen, "AGENTS.md").text.contains("Before changing anything, find your task in"));
    let assignment = seen.assignment.as_ref().unwrap();
    assert!(
        assignment.contains("what tasks lead there") && assignment.contains("ai-orchestra propose .ai-orchestra/borradores/INDICE.md"),
        "{assignment}"
    );
    for f in &seen.files {
        assert!(!f.text.contains(['á', 'é', 'í', 'ó', 'ú', 'ñ', '¿', '«']), "{}: {}", f.path, f.text);
    }
    assert!(accept(d.path(), &seen.files, None).is_err(), "it is not what was seen");
    accept(d.path(), &seen.files, english).unwrap();

    // From here on the project says it by itself.
    let p = open(&d);
    assert_eq!(p.language(), Language::English);
    assert!(paths(&plan(&p, None).unwrap()).is_empty() && p.issues.is_empty());
    let v = index::view(&p).unwrap().unwrap();
    assert!(v.zones.iter().all(|z| z.detected && !z.enter.is_empty()), "{:?}", v.zones);
    let mut zones = v.zones.clone();
    zones[0].read = vec!["README.md".into()];
    zones[0].limit = "Never touch prices.".into();
    assert!(matches!(index::save(&p, &zones, &v.hash).unwrap(), SaveResult::Saved(_)));
    let after = std::fs::read_to_string(d.path().join(INDEX)).unwrap();
    assert!(after.contains("- Read first: README.md\n") && after.contains("- Limit: Never touch prices."), "{after}");

    // Changing it later touches the setting and nothing that is already written.
    write_files(d.path(), &[(SETTINGS, "# Mine\nformato = 1\nidioma = \"en\" # for now\n\n[tipos.contexto]\nagregar = [\"x.md\"]\n")]);
    let seen = plan(&open(&d), Some(Language::Spanish)).unwrap();
    assert_eq!(paths(&seen), [SETTINGS]);
    assert_eq!(seen.files[0].added, [2]);
    accept(d.path(), &seen.files, Some(Language::Spanish)).unwrap();
    let now = std::fs::read_to_string(d.path().join(SETTINGS)).unwrap();
    assert!(now.starts_with("# Mine\nformato = 1\nidioma = \"es\"") && now.contains("[tipos.contexto]\nagregar = [\"x.md\"]"), "{now}");
    assert_eq!(std::fs::read_to_string(d.path().join(INDEX)).unwrap(), after);
}

#[test]
fn an_earlier_guide_is_updated_only_if_nobody_changed_it() {
    let d = temp_project(&[("a/x.rs", "")]);
    prepare(&d);
    let now = std::fs::read_to_string(d.path().join(GUIDE)).unwrap();
    // One that a person changed stays, and it's said.
    let mine = format!("{now}\nLo mío.\n");
    std::fs::write(d.path().join(GUIDE), &mine).unwrap();
    let p = plan(&open(&d), None).unwrap();
    assert!(p.files.is_empty() && p.notes.iter().any(|n| n.contains("tiene cambios tuyos")), "{p:#?}");
    // The one that this version brings needs nothing, in either language.
    std::fs::write(d.path().join(GUIDE), include_str!("../../config/CUADERNO.en.md")).unwrap();
    let p = plan(&open(&d), None).unwrap();
    assert!(p.files.is_empty() && p.notes.is_empty(), "{p:#?}");

    // Every one that was ever committed is known. A copy of the project without its history can't tell.
    let git = |args: &[&str]| {
        let o = std::process::Command::new("git").args(args).current_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/..")).output().ok()?;
        o.status.success().then(|| String::from_utf8(o.stdout).ok()).flatten()
    };
    for (path, current) in [
        ("config/CUADERNO.md", include_str!("../../config/CUADERNO.md")),
        ("config/CUADERNO.en.md", include_str!("../../config/CUADERNO.en.md")),
    ] {
        for commit in git(&["log", "--format=%H", "--", path]).unwrap_or_default().lines() {
            let Some(old) = git(&["show", &format!("{commit}:{path}")]).filter(|o| o != current) else { continue };
            std::fs::write(d.path().join(GUIDE), &old).unwrap();
            let p = plan(&open(&d), None).unwrap();
            assert_eq!(
                (paths(&p), p.action.as_str()),
                (vec![GUIDE], "Actualizar la guía"),
                "falta en config/guias-anteriores.txt: {path} en {commit}"
            );
            assert!(file(&p, GUIDE).text == current && !file(&p, GUIDE).added.is_empty());
            accept(d.path(), &p.files, None).unwrap();
            assert_eq!(std::fs::read_to_string(d.path().join(GUIDE)).unwrap(), current);
        }
    }
}

#[test]
fn the_index_leads_to_the_specs_without_moving_them() {
    let d = temp_project(&[
        ("core/src/main.rs", "fn main() {}\n"),
        ("cli/src/main.rs", "fn main() {}\n"),
        (".specify/memory/constitution.md", "# Constitución\n"),
        ("specs/001-a/spec.md", "# A\n"),
    ]);
    let task = "## Seguir una spec\n- Entra a: specs/\n- Lee antes: .specify/memory/constitution.md\n";
    let text = prepare(&d).read(INDEX).unwrap().text;
    assert_eq!(text.matches(task).count(), 1, "{text}");
    assert!(d.path().join("specs/001-a/spec.md").is_file());

    // An index from before is offered it, and only if nothing leads there yet.
    let old = text.replace(task, "").trim_end().to_string() + "\n";
    let missing = || index::view(&open(&d)).unwrap().unwrap().unlisted.iter().any(|u| u.folder == "specs");
    assert!(!missing());
    write_files(d.path(), &[(INDEX, &old)]);
    assert!(missing());
    assert!(prepare(&d).read(INDEX).unwrap().text.contains(task));
    write_files(d.path(), &[(INDEX, &(old + "\n## Lo mío\n- Entra a: specs/001-a/\n"))]);
    assert!(!missing());
}
