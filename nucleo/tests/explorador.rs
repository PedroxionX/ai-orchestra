//! Tipos, conexiones, problemas, clases y avisos de cambio.
mod comun;
use comun::*;
use nucleo::modelo::*;
use std::time::Duration;

fn tipo<'a>(p: &'a nucleo::Proyecto, ruta: &str) -> &'a str {
    &p.archivos[ruta].tipo
}

fn conecta(p: &nucleo::Proyecto, de: &str, a: &str, clase: ClaseConexion) -> bool {
    p.conexiones.iter().any(|c| c.de.ends_with(de) && c.a.ends_with(a) && c.clase == clase)
}

fn problemas(p: &nucleo::Proyecto) -> Vec<(ClaseProblema, &str, Option<usize>)> {
    p.problemas.iter().map(|x| (x.clase, x.ruta.as_str(), x.linea)).collect()
}

#[test]
fn clasifica_la_aplicacion_web() {
    let p = ejemplo("central-reservas-mirador");
    for (ruta, esperado) in [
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
        assert_eq!(tipo(&p, ruta), esperado, "{ruta}");
    }
    assert_eq!(p.archivos["AGENTS.md"].motivo, Motivo { nivel: Nivel::General, regla: "**/AGENTS.md".into() });
}

#[test]
fn el_videojuego_agrega_tipos_solo_con_configuracion() {
    let p = ejemplo("faro-de-niebla");
    assert_eq!(tipo(&p, "escenas/faro.tscn"), "escena");
    assert_eq!(p.config.tipos["escena"].icono, "clapperboard");
    assert_eq!(tipo(&p, "docs/biblia-del-mundo.md"), "contexto");
    assert_eq!(p.archivos["docs/biblia-del-mundo.md"].motivo.nivel, Nivel::Proyecto);
    assert_eq!(p.config.tipos["contexto"].nombre, "Contexto para IA", "ampliar un tipo conserva lo demás");
    assert_eq!(p.archivos["scripts/jugador.gd"].lenguaje.as_deref(), Some("gdscript"));
}

#[test]
fn conecta_textos_pruebas_y_clases() {
    let p = ejemplo("central-reservas-mirador");
    assert!(conecta(&p, "CLAUDE.md", "AGENTS.md", ClaseConexion::Importa));
    assert!(conecta(&p, "AGENTS.md", "docs/arquitectura.md", ClaseConexion::Menciona));
    assert!(conecta(&p, "docs/arquitectura.md", "servicios/reservas", ClaseConexion::Menciona));
    assert!(conecta(&p, "ReservaServiceTest.java", "ReservaService.java", ClaseConexion::Prueba));
    assert!(conecta(&p, "test_calculadora_de_tarifas.py", "calculadora_de_tarifas.py", ClaseConexion::Prueba));
    assert!(conecta(&p, "disponibilidad.test.ts", "disponibilidad.ts", ClaseConexion::Prueba));
    assert!(conecta(&p, "ReservaService.java", "ServicioBase.java", ClaseConexion::Hereda));
    assert!(conecta(&p, "ReservaService.java", "Cancelable.java", ClaseConexion::Hereda));
    assert!(conecta(&p, "ReservaService.java", "PoliticaDeCancelacion.java", ClaseConexion::Usa));
    assert!(conecta(&p, "calculadora_de_tarifas.py", "modelos.py", ClaseConexion::Hereda));
    assert!(conecta(&p, "Calendario.tsx", "disponibilidad.ts", ClaseConexion::Usa));
    let f = ejemplo("faro-de-niebla");
    assert!(conecta(&f, "AGENTS.md", "scripts/combate/AGENTS.md", ClaseConexion::Menciona));
    assert!(conecta(&f, "Enemigo.cs", "Entidad.cs", ClaseConexion::Hereda), "{:?} {:?}", f.conexiones, f.clases);
}

#[test]
fn lee_clases_en_los_cuatro_lenguajes() {
    let ver = |p: &nucleo::Proyecto, archivo: &str| -> Vec<String> {
        let (_, clases) = p.clases.iter().find(|(r, _)| r.ends_with(archivo)).unwrap();
        let mut v = vec![];
        for c in clases {
            v.push(format!("{:?} {} < {}", c.especie, c.nombre, c.hereda.join(", ")));
            v.extend(c.campos.iter().chain(&c.metodos).map(ToString::to_string));
        }
        v
    };
    let p = ejemplo("central-reservas-mirador");
    assert_eq!(
        ver(&p, "ReservaService.java"),
        [
            "Clase ReservaService < ServicioBase, Cancelable",
            "- calendario: Calendario",
            "- politica: PoliticaDeCancelacion",
            "+ crear(Solicitud solicitud): Reserva",
            "+ cancelar(UUID id, String motivo): Reembolso",
            "# avisar(Reserva reserva): void",
        ]
    );
    assert_eq!(ver(&p, "/Reserva.java"), ["Registro Reserva < ", "+ id: UUID", "+ estado: EstadoReserva"]);
    assert_eq!(ver(&p, "ServicioBase.java"), ["Clase ServicioBase < ", "~ intentos: int"]);
    assert_eq!(
        ver(&p, "calculadora_de_tarifas.py"),
        [
            "Clase CalculadoraDeTarifas < Tarifa",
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
        ver(&p, "disponibilidad.ts"),
        [
            "Interfaz Habitacion < ",
            "+ numero: string",
            "+ libre: boolean",
            "Clase Tablero < Panel",
            "- habitaciones: Habitacion[]",
            "- #orden",
            "+ buscar(texto: string): Habitacion[]",
            "Interfaz Panel < ",
            "+ buscar(texto: string): Habitacion[]",
        ]
    );
    assert_eq!(ver(&p, "Calendario.tsx"), ["Clase Calendario < ", "+ seleccion: Habitacion | null", "+ render()"]);
    assert_eq!(
        ver(&ejemplo("faro-de-niebla"), "Enemigo.cs"),
        [
            "Clase Enemigo < Entidad, IDisipable",
            "- vida: int",
            "+ Velocidad: float",
            "- niebla: int",
            "+ Disipar(float fuerza): void",
            "# Ve(Jugador jugador): bool",
        ]
    );
}

#[test]
fn codigo_a_medias_no_rompe_nada() {
    let d = temporal(&[("A.java", "class A { int x; void f( {"), ("vacio.py", ""), ("b.ts", "class {{{")]);
    assert_eq!(abrir(&d).archivos.len(), 3);
}

#[test]
fn encuentra_los_problemas_de_la_aplicacion_web() {
    assert_eq!(
        problemas(&ejemplo("central-reservas-mirador")),
        [
            (ClaseProblema::EnlaceRoto, "AGENTS.md", Some(13)),
            (ClaseProblema::EnlaceRoto, "servicios/reservas/CLAUDE.md", Some(5)),
            (ClaseProblema::GuiaQueNoSeLee, "servicios/tarifas/AGENTS.md", None),
            (ClaseProblema::GuiaSinMenciones, "docs/guias/migraciones-de-calendario.md", None),
        ]
    );
}

#[test]
fn avisa_de_carpetas_grandes_sin_guia() {
    let d = temporal(&[("CLAUDE.md", "Hola"), ("servicios/reservas/CLAUDE.md", "Hola"), ("servicios/reservas/A.java", "")]);
    for i in 0..38 {
        escribir(d.path(), &[(&format!("servicios/cobros/src/C{i}.java"), "class C {}")]);
    }
    let p = abrir(&d);
    assert_eq!(problemas(&p), [(ClaseProblema::CarpetaSinGuia, "servicios/cobros", None)]);
    assert!(p.problemas[0].mensaje.contains("38"));

    // Con una sola carpeta de código, basta la guía de la raíz.
    let d = temporal(&[("CLAUDE.md", "Hola")]);
    for i in 0..38 {
        escribir(d.path(), &[(&format!("src/c{i}.py"), "")]);
    }
    assert_eq!(problemas(&abrir(&d)), []);
}

#[test]
fn detecta_importaciones_en_circulo_una_sola_vez() {
    let d = temporal(&[("CLAUDE.md", "@a.md"), ("a.md", "@b.md"), ("b.md", "@CLAUDE.md")]);
    let p = abrir(&d);
    assert_eq!(p.problemas.len(), 1, "{:?}", p.problemas);
    assert_eq!(p.problemas[0].mensaje, "Se importa en círculo: CLAUDE.md → a.md → b.md → CLAUDE.md.");
}

#[test]
fn enlaces_que_no_son_problemas() {
    let d = temporal(&[
        (".gitignore", "salida/"),
        ("salida/informe.md", ""),
        ("docs/con espacio.md", ""),
        (
            "CLAUDE.md",
            "[web](https://ejemplo.com) [correo](mailto:a@b.co) [ancla](#uno) [ignorado](salida/informe.md)\n[espacio](docs/con%20espacio.md) `npm/no-existe.md`\n\n```\n[código](nada.md)\n```\n",
        ),
    ]);
    assert_eq!(problemas(&abrir(&d)), []);
}

#[test]
fn sugiere_la_ruta_correcta() {
    let d = temporal(&[("CLAUDE.md", "[a](docs/a.md)"), ("notas/a.md", "")]);
    assert!(abrir(&d).problemas[0].solucion.contains("notas/a.md"));
}

#[test]
fn agrupa_muchos_archivos_parecidos() {
    let d = temporal(&[("datos/LEEME.md", "")]);
    for i in 0..412 {
        escribir(d.path(), &[(&format!("datos/evento-{i}.json"), "{}")]);
    }
    let m = abrir(&d).montones();
    assert_eq!(m, [Monton { carpeta: "datos".into(), tipo: "datos".into(), extension: "json".into(), cuantos: 412 }]);
}

#[test]
fn ajustes_con_error_no_impiden_abrir() {
    for (texto, linea, dice) in [
        ("formato = 1\nimportante = []", Some(2), "importante"),
        ("formato = 1\n[tipos.x]\narchivos = [\"*.x\"]", None, "le falta `nombre`"),
        ("formato = 1\n[tipos.x]\nnombre = \"X\"\ncolor = \"fucsia\"", None, "fucsia"),
        ("formato = 9", None, "más nuevo"),
        ("formato = 1\nimportantes = [", Some(2), "no se entiende"),
    ] {
        let d = temporal(&[(".cuaderno/ajustes.toml", texto), ("CLAUDE.md", "")]);
        let p = abrir(&d);
        let e = &p.problemas[0];
        assert_eq!((e.clase, e.linea), (ClaseProblema::AjustesConError, linea), "{}", e.mensaje);
        assert!(e.mensaje.contains(dice), "{}", e.mensaje);
        assert_eq!(tipo(&p, "CLAUDE.md"), "contexto");
    }
}

#[test]
fn al_cambiar_un_archivo_se_actualizan_sus_clases_y_se_conservan_las_demas() {
    let d = temporal(&[("A.java", "class A { int uno; }"), ("B.java", "class B { A a; }")]);
    let (envia, recibe) = std::sync::mpsc::channel();
    let _vigilante = nucleo::vigilar(&abrir(&d), move |p| drop(envia.send(p))).unwrap();
    escribir(d.path(), &[("A.java", "class A { int uno; int dos; }")]);
    let p = recibe.recv_timeout(Duration::from_secs(10)).unwrap();
    assert_eq!(p.clases["A.java"][0].campos.len(), 2);
    assert_eq!(p.clases["B.java"][0].campos.len(), 1);
    assert!(conecta(&p, "B.java", "A.java", ClaseConexion::Usa));
}

#[test]
fn avisa_cuando_algo_cambia() {
    let d = temporal(&[("CLAUDE.md", "[a](a.md)")]);
    let p = abrir(&d);
    let (envia, recibe) = std::sync::mpsc::channel();
    let vigilante = nucleo::vigilar(&p, move |p| drop(envia.send(p))).unwrap();
    let espera = || recibe.recv_timeout(Duration::from_secs(10)).expect("no avisó del cambio");

    escribir(d.path(), &[("a.md", "")]);
    assert!(espera().problemas.is_empty());
    // Carpetas nuevas, con otras dentro, creadas de golpe.
    escribir(d.path(), &[("nueva/otra/b.md", "")]);
    let mut p = espera();
    while !p.archivos.contains_key("nueva/otra/b.md") {
        p = espera();
    }
    std::fs::remove_file(d.path().join("nueva/otra/b.md")).unwrap();
    while p.archivos.contains_key("nueva/otra/b.md") {
        p = espera();
    }
    drop(vigilante);
    std::thread::sleep(Duration::from_millis(100));
    while recibe.try_recv().is_ok() {}
    escribir(d.path(), &[("c.md", "")]);
    assert!(recibe.recv_timeout(Duration::from_millis(800)).is_err(), "siguió vigilando");
}
