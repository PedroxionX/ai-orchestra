//! Kinds, connections, issues, classes and change notices.
mod common;
use app_core::model::*;
use common::*;
use std::time::Duration;

fn kind<'a>(p: &'a app_core::Project, path: &str) -> &'a str {
    &p.files[path].kind
}

fn connects(p: &app_core::Project, from: &str, to: &str, kind: ConnectionKind) -> bool {
    p.connections.iter().any(|c| c.from.ends_with(from) && c.to.ends_with(to) && c.kind == kind)
}

fn issues(p: &app_core::Project) -> Vec<(IssueKind, &str, Option<usize>)> {
    p.issues.iter().map(|x| (x.kind, x.path.as_str(), x.line)).collect()
}

#[test]
fn classifies_the_web_app() {
    let p = sample("central-reservas-mirador");
    for (path, expected) in [
        ("AGENTS.md", "contexto"),
        (".claude/rules/pruebas-java.md", "contexto"),
        ("docs/arquitectura.md", "documento"),
        ("docs/decisiones/0007-separar-cobros-del-calendario.md", "decision"),
        ("docs/guias/estilo-de-mensajes.md", "guia"),
        ("prompts/revisar-textos.md", "prompt"),
        ("servicios/reservas/build.gradle.kts", "configuracion"),
        ("servicios/reservas/src/main/java/mx/mirador/reservas/Reserva.java", "codigo"),
        ("servicios/reservas/src/test/java/mx/mirador/reservas/ReservaServiceTest.java", "prueba"),
        ("servicios/tarifas/test_calculadora_de_tarifas.py", "prueba"),
        ("web/package.json", "configuracion"),
        ("web/src/disponibilidad.test.ts", "prueba"),
    ] {
        assert_eq!(kind(&p, path), expected, "{path}");
    }
    assert_eq!(p.files["AGENTS.md"].reason, Reason { level: RuleLevel::General, rule: "**/AGENTS.md".into() });
}

#[test]
fn the_game_adds_kinds_with_settings_only() {
    let p = sample("faro-de-niebla");
    assert_eq!(kind(&p, "escenas/faro.tscn"), "escena");
    assert_eq!(p.config.kinds["escena"].icon, "clapperboard");
    assert_eq!(kind(&p, "docs/biblia-del-mundo.md"), "contexto");
    assert_eq!(p.files["docs/biblia-del-mundo.md"].reason.level, RuleLevel::Project);
    assert_eq!(p.config.kinds["contexto"].name, "Contexto para IA", "ampliar un tipo conserva lo demás");
    assert_eq!(p.files["scripts/jugador.gd"].language.as_deref(), Some("gdscript"));
}

#[test]
fn connects_texts_tests_and_classes() {
    let p = sample("central-reservas-mirador");
    assert!(connects(&p, "CLAUDE.md", "AGENTS.md", ConnectionKind::Imports));
    assert!(connects(&p, "AGENTS.md", "docs/arquitectura.md", ConnectionKind::Mentions));
    assert!(connects(&p, "docs/arquitectura.md", "servicios/reservas", ConnectionKind::Mentions));
    assert!(connects(&p, "ReservaServiceTest.java", "ReservaService.java", ConnectionKind::Tests));
    assert!(connects(&p, "test_calculadora_de_tarifas.py", "calculadora_de_tarifas.py", ConnectionKind::Tests));
    assert!(connects(&p, "disponibilidad.test.ts", "disponibilidad.ts", ConnectionKind::Tests));
    assert!(connects(&p, "ReservaService.java", "ServicioBase.java", ConnectionKind::Inherits));
    assert!(connects(&p, "ReservaService.java", "Cancelable.java", ConnectionKind::Inherits));
    assert!(connects(&p, "ReservaService.java", "PoliticaDeCancelacion.java", ConnectionKind::Uses));
    assert!(connects(&p, "calculadora_de_tarifas.py", "modelos.py", ConnectionKind::Inherits));
    assert!(connects(&p, "Calendario.tsx", "disponibilidad.ts", ConnectionKind::Uses));
    let f = sample("faro-de-niebla");
    assert!(connects(&f, "AGENTS.md", "scripts/combate/AGENTS.md", ConnectionKind::Mentions));
    assert!(connects(&f, "Enemigo.cs", "Entidad.cs", ConnectionKind::Inherits), "{:?} {:?}", f.connections, f.classes);
}

#[test]
fn reads_classes_in_all_four_languages() {
    let show = |p: &app_core::Project, file: &str| -> Vec<String> {
        let (_, classes) = p.classes.iter().find(|(r, _)| r.ends_with(file)).unwrap();
        let mut v = vec![];
        for c in classes {
            v.push(format!("{:?} {} < {}", c.kind, c.name, c.inherits.join(", ")));
            v.extend(c.fields.iter().chain(&c.methods).map(ToString::to_string));
        }
        v
    };
    let p = sample("central-reservas-mirador");
    assert_eq!(
        show(&p, "ReservaService.java"),
        [
            "Class ReservaService < ServicioBase, Cancelable",
            "- calendario: Calendario",
            "- politica: PoliticaDeCancelacion",
            "+ crear(Solicitud solicitud): Reserva",
            "+ cancelar(UUID id, String motivo): Reembolso",
            "# avisar(Reserva reserva): void",
        ]
    );
    assert_eq!(show(&p, "/Reserva.java"), ["Record Reserva < ", "+ id: UUID", "+ estado: EstadoReserva"]);
    assert_eq!(show(&p, "ServicioBase.java"), ["Class ServicioBase < ", "~ intentos: int"]);
    assert_eq!(
        show(&p, "calculadora_de_tarifas.py"),
        [
            "Class CalculadoraDeTarifas < Tarifa",
            "+ impuesto: float",
            "+ temporada",
            "- _cache: dict",
            "+ __init__(temporada: str)",
            "+ calcular(noches: int): float",
            "+ redondear(valor: float): float",
            "- _ajustar()",
        ]
    );
    assert_eq!(
        show(&p, "disponibilidad.ts"),
        [
            "Interface Habitacion < ",
            "+ numero: string",
            "+ libre: boolean",
            "Class Tablero < Panel",
            "- habitaciones: Habitacion[]",
            "- #orden",
            "+ buscar(texto: string): Habitacion[]",
            "Interface Panel < ",
            "+ buscar(texto: string): Habitacion[]",
        ]
    );
    assert_eq!(show(&p, "Calendario.tsx"), ["Class Calendario < ", "+ seleccion: Habitacion | null", "+ render()"]);
    assert_eq!(
        show(&sample("faro-de-niebla"), "Enemigo.cs"),
        [
            "Class Enemigo < Entidad, IDisipable",
            "- vida: int",
            "+ Velocidad: float",
            "- niebla: int",
            "+ Disipar(float fuerza): void",
            "# Ve(Jugador jugador): bool",
        ]
    );
}

#[test]
fn unfinished_code_breaks_nothing() {
    let d = temp_project(&[("A.java", "class A { int x; void f( {"), ("vacio.py", ""), ("b.ts", "class {{{")]);
    assert_eq!(open(&d).files.len(), 3);
}

#[test]
fn finds_the_issues_in_the_web_app() {
    assert_eq!(
        issues(&sample("central-reservas-mirador")),
        [
            (IssueKind::BrokenLink, "AGENTS.md", Some(13)),
            (IssueKind::BrokenLink, "servicios/reservas/CLAUDE.md", Some(5)),
            (IssueKind::UnreadGuide, "servicios/tarifas/AGENTS.md", None),
            (IssueKind::UnmentionedGuide, "docs/guias/migraciones-de-calendario.md", None),
        ]
    );
}

#[test]
fn flags_the_skills_that_are_not_loaded() {
    let d = temp_project(&[
        ("CLAUDE.md", "Lee [estilo](.claude/skills/estilo.md)."),
        ("docs/partes.md", "Hay una: `.claude/skills/datos/sql.md`"),
        (".claude/skills/README.md", "Las que hay"),
        (".claude/skills/estilo.md", "Lleva a [sql](datos/sql.md)"),
        (".claude/skills/datos/sql.md", "x"),
        (".claude/skills/subir/skill.md", "x"),
        (".claude/skills/probar/SKILL.md", "x"),
        (".claude/skills/probar/referencias/casos.md", "x"),
        (".claude/skills/juego/.claude-plugin/plugin.json", "{}"),
        (".claude/skills/juego/agents/revisor.md", "x"),
        ("web/.claude/skills/menu.md", "x"),
        ("skills/otra.md", "x"),
    ]);
    let p = open(&d);
    let found = [".claude/skills/datos/sql.md", ".claude/skills/subir/skill.md", "web/.claude/skills/menu.md"];
    assert_eq!(issues(&p), found.map(|f| (IssueKind::UnreadGuide, f, None)));
    let moved = [".claude/skills/sql/SKILL.md", ".claude/skills/subir/SKILL.md", "web/.claude/skills/menu/SKILL.md"];
    assert!(p.issues.iter().zip(moved).all(|(i, to)| i.fix.contains(&format!("`{to}`"))), "{:?}", p.issues);
}

#[test]
fn flags_large_folders_without_a_guide() {
    let d = temp_project(&[("CLAUDE.md", "Hola"), ("servicios/reservas/CLAUDE.md", "Hola"), ("servicios/reservas/A.java", "")]);
    for i in 0..38 {
        write_files(d.path(), &[(&format!("servicios/cobros/src/C{i}.java"), "class C {}")]);
        write_files(d.path(), &[(&format!(".ai-orchestra/mockups/inicio/{i}.js"), "let a;")]);
    }
    let p = open(&d);
    assert_eq!(issues(&p), [(IssueKind::FolderWithoutGuide, "servicios/cobros", None)]);
    assert!(p.issues[0].message.contains("38"));

    // With a single code folder, the root's guide is enough.
    let d = temp_project(&[("CLAUDE.md", "Hola")]);
    for i in 0..38 {
        write_files(d.path(), &[(&format!("src/c{i}.py"), "")]);
    }
    assert_eq!(issues(&open(&d)), []);
}

#[test]
fn reports_an_import_cycle_once() {
    let d = temp_project(&[("CLAUDE.md", "@a.md"), ("a.md", "@b.md"), ("b.md", "@CLAUDE.md")]);
    let p = open(&d);
    assert_eq!(p.issues.len(), 1, "{:?}", p.issues);
    assert_eq!(p.issues[0].message, "Se importa en círculo: CLAUDE.md → a.md → b.md → CLAUDE.md.");
}

#[test]
fn links_that_are_not_issues() {
    let d = temp_project(&[
        (".gitignore", "salida/"),
        ("salida/informe.md", ""),
        ("docs/con espacio.md", ""),
        (
            "CLAUDE.md",
            "[web](https://ejemplo.com) [correo](mailto:a@b.co) [ancla](#uno) [ignorado](salida/informe.md)\n[espacio](docs/con%20espacio.md) `npm/no-existe.md`\n\n```\n[código](nada.md)\n```\n",
        ),
    ]);
    assert_eq!(issues(&open(&d)), []);
}

#[test]
fn suggests_the_right_path() {
    let d = temp_project(&[("CLAUDE.md", "[a](docs/a.md)"), ("notas/a.md", "")]);
    assert!(open(&d).issues[0].fix.contains("notas/a.md"));
}

#[test]
fn groups_many_similar_files() {
    let d = temp_project(&[("datos/LEEME.md", "")]);
    for i in 0..412 {
        write_files(d.path(), &[(&format!("datos/evento-{i}.json"), "{}")]);
    }
    let m = open(&d).groups();
    assert_eq!(m, [FileGroup { folder: "datos".into(), kind: "datos".into(), extension: "json".into(), count: 412 }]);
}

#[test]
fn invalid_settings_do_not_prevent_opening() {
    for (text, line, expected) in [
        ("formato = 1\nimportante = []", Some(2), "importante"),
        ("formato = 1\n[tipos.x]\narchivos = [\"*.x\"]", None, "le falta `nombre`"),
        ("formato = 1\n[tipos.x]\nnombre = \"X\"\ncolor = \"fucsia\"", None, "fucsia"),
        ("formato = 9", None, "más nuevo"),
        ("formato = 1\nimportantes = [", Some(2), "no se entiende"),
    ] {
        let d = temp_project(&[(".ai-orchestra/ajustes.toml", text), ("CLAUDE.md", "")]);
        let p = open(&d);
        let e = &p.issues[0];
        assert_eq!((e.kind, e.line), (IssueKind::InvalidSettings, line), "{}", e.message);
        assert!(e.message.contains(expected), "{}", e.message);
        assert_eq!(kind(&p, "CLAUDE.md"), "contexto");
    }
}

#[test]
fn changing_a_file_updates_its_classes_and_keeps_the_rest() {
    let d = temp_project(&[("A.java", "class A { int uno; }"), ("B.java", "class B { A a; }")]);
    let (tx, rx) = std::sync::mpsc::channel();
    let _watcher = app_core::watch(&open(&d), move |p| drop(tx.send(p.unwrap()))).unwrap();
    write_files(d.path(), &[("A.java", "class A { int uno; int dos; }")]);
    let p = rx.recv_timeout(Duration::from_secs(10)).unwrap();
    assert_eq!(p.classes["A.java"][0].fields.len(), 2);
    assert_eq!(p.classes["B.java"][0].fields.len(), 1);
    assert!(connects(&p, "B.java", "A.java", ConnectionKind::Uses));
}

#[test]
fn notifies_when_something_changes() {
    let d = temp_project(&[("CLAUDE.md", "[a](a.md)")]);
    let p = open(&d);
    let (tx, rx) = std::sync::mpsc::channel();
    let watcher = app_core::watch(&p, move |p| drop(tx.send(p.unwrap()))).unwrap();
    let wait = || rx.recv_timeout(Duration::from_secs(10)).expect("no avisó del cambio");

    write_files(d.path(), &[("a.md", "")]);
    assert!(wait().issues.is_empty());
    // New folders, with others inside, created at once.
    write_files(d.path(), &[("nueva/otra/b.md", "")]);
    let mut p = wait();
    while !p.files.contains_key("nueva/otra/b.md") {
        p = wait();
    }
    std::fs::remove_file(d.path().join("nueva/otra/b.md")).unwrap();
    while p.files.contains_key("nueva/otra/b.md") {
        p = wait();
    }
    drop(watcher);
    std::thread::sleep(Duration::from_millis(100));
    while rx.try_recv().is_ok() {}
    write_files(d.path(), &[("c.md", "")]);
    assert!(rx.recv_timeout(Duration::from_millis(800)).is_err(), "siguió vigilando");
}
