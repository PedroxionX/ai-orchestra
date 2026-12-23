//! Las reglas de https://code.claude.com/docs/en/memory, caso por caso.
mod comun;
use comun::*;
use nucleo::claude::{Instrucciones, LugarExterno, Momento, Permisos, instrucciones};

fn rutas(i: &Instrucciones) -> Vec<&str> {
    i.lista.iter().map(|x| x.ruta.as_str()).collect()
}

fn al_iniciar(i: &Instrucciones) -> Vec<&str> {
    i.lista.iter().filter(|x| x.momento == Momento::AlIniciar).map(|x| x.ruta.as_str()).collect()
}

fn ver(archivos: &[(&str, &str)], carpeta: &str) -> Instrucciones {
    let d = temporal(archivos);
    instrucciones(&abrir(&d), carpeta, &Permisos::default())
}

/// «How CLAUDE.md files load»: el ejemplo de `shop/api`.
#[test]
fn ejemplo_de_la_documentacion() {
    let i = ver(
        &[
            ("CLAUDE.md", "tienda"),
            ("api/CLAUDE.md", "api"),
            ("api/CLAUDE.local.md", "notas"),
            ("api/tests/CLAUDE.md", "pruebas"),
            ("api/tests/a.py", ""),
        ],
        "api",
    );
    assert_eq!(rutas(&i), ["CLAUDE.md", "api/CLAUDE.md", "api/CLAUDE.local.md", "api/tests/CLAUDE.md"]);
    assert_eq!(i.lista[3].momento, Momento::AlEntrar("api/tests".into()));
}

/// «AGENTS.md»: la tabla de qué lee según lo que hay.
#[test]
fn agents_solo_si_no_hay_claude() {
    assert_eq!(rutas(&ver(&[("AGENTS.md", "x")], "")), ["AGENTS.md"]);
    assert_eq!(rutas(&ver(&[("AGENTS.md", "x"), ("CLAUDE.md", "y")], "")), ["CLAUDE.md"]);
    assert_eq!(rutas(&ver(&[("AGENTS.md", "x"), ("CLAUDE.local.md", "y")], "")), ["CLAUDE.local.md"]);
    assert_eq!(rutas(&ver(&[("AGENTS.md", "x"), (".claude/CLAUDE.md", "y")], "")), [".claude/CLAUDE.md"]);
    let i = ver(&[("AGENTS.md", "x"), ("CLAUDE.md", "@AGENTS.md")], "");
    assert_eq!(rutas(&i), ["CLAUDE.md", "AGENTS.md"]);
    assert_eq!(i.lista[1].importada_por.as_deref(), Some("CLAUDE.md"));
}

/// Un `CLAUDE.md` más arriba también cuenta; las reglas de `.claude/rules` no.
#[test]
fn que_cuenta_para_no_leer_agents() {
    let base = [("CLAUDE.md", "x"), ("api/AGENTS.md", "y")];
    assert_eq!(rutas(&ver(&base, "api")), ["CLAUDE.md"]);
    let i = ver(
        &[(".claude/rules/a.md", "regla"), ("AGENTS.md", "x"), ("api/AGENTS.md", "y"), ("web/AGENTS.md", "z"), ("web/CLAUDE.md", "w")],
        "",
    );
    assert_eq!(rutas(&i), ["AGENTS.md", ".claude/rules/a.md", "api/AGENTS.md", "web/CLAUDE.md"]);
    assert_eq!(rutas(&ver(&[("AGENTS.md", "a"), ("api/.claude/AGENTS.md", "b")], "api")), ["AGENTS.md", "api/.claude/AGENTS.md"]);
    assert_eq!(rutas(&ver(&[("AGENTS.override.md", "a"), ("AGENTS.local.md", "b")], "")), Vec::<&str>::new());
}

/// «Import additional files»: cuatro saltos, rutas desde el archivo y nada dentro de código.
#[test]
fn importaciones() {
    let i = ver(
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
    assert_eq!(rutas(&i), ["CLAUDE.md", "docs/1.md", "docs/2.md", "docs/3.md", "docs/4.md"]);
    // En círculo termina, y cada archivo entra una vez.
    assert_eq!(rutas(&ver(&[("CLAUDE.md", "@a.md"), ("a.md", "@CLAUDE.md")], "")), ["CLAUDE.md", "a.md"]);
}

/// «Path-specific rules»: con `paths` esperan; cada patrón parte de la carpeta de la regla.
#[test]
fn reglas_con_y_sin_rutas() {
    let i = ver(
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
        rutas(&i),
        ["CLAUDE.md", ".claude/rules/siempre.md", ".claude/rules/api/ts.md", "web/.claude/rules/web.md", "web/.claude/rules/css.md"]
    );
    assert_eq!(i.lista[2].momento, Momento::AlTocar(vec!["src/**/*.{ts,tsx}".into(), "**/*.md".into(), "*.txt".into()]));
    assert_eq!(i.lista[2].texto, "Regla", "el encabezado no llega al agente");
    assert_eq!(i.lista[3].momento, Momento::AlEntrar("web".into()));
    assert_eq!(i.lista[4].momento, Momento::AlTocar(vec!["web/**/*.css".into()]));
}

#[test]
fn los_comentarios_no_llegan_al_agente() {
    let i = ver(&[("CLAUDE.md", "Uno\n\n<!-- nota para personas -->\n\nDos\n\n```\n<!-- esto sí -->\n```")], "");
    assert!(!i.lista[0].texto.contains("nota para personas"));
    assert!(i.lista[0].texto.contains("esto sí"));
}

/// Git suele ignorarlo, pero el agente lo recibe.
#[test]
fn muestra_las_notas_locales_aunque_git_las_ignore() {
    let d = temporal(&[
        (".gitignore", "CLAUDE.local.md\n.claude/"),
        ("CLAUDE.md", "x"),
        ("CLAUDE.local.md", "y"),
        (".claude/rules/r.md", "z"),
        (".claude/otra.txt", ""),
    ]);
    let p = abrir(&d);
    assert!(p.archivos["CLAUDE.local.md"].ignorado_por_git);
    assert!(!p.archivos.contains_key(".claude/otra.txt"));
    assert_eq!(rutas(&instrucciones(&p, "", &Permisos::default())), ["CLAUDE.md", ".claude/rules/r.md", "CLAUDE.local.md"]);
}

#[cfg(unix)]
#[test]
fn un_acceso_directo_se_lee_una_vez() {
    let d = temporal(&[("AGENTS.md", "x")]);
    std::os::unix::fs::symlink("AGENTS.md", d.path().join("CLAUDE.md")).unwrap();
    let p = abrir(&d);
    assert_eq!(p.archivos["CLAUDE.md"].apunta_a.as_deref(), Some("AGENTS.md"));
    assert_eq!(rutas(&instrucciones(&p, "", &Permisos::default())), ["CLAUDE.md"]);
    assert!(p.problemas.is_empty(), "{:?}", p.problemas);
}

/// El orden completo: organización, personal, carpetas de arriba y proyecto.
#[test]
fn lo_de_fuera_solo_con_permiso() {
    let d = temporal(&[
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
    let p = nucleo::Proyecto::abrir(&r.join("casa/trabajo/tienda")).unwrap();

    let sin = instrucciones(&p, "", &Permisos::default());
    assert_eq!(rutas(&sin), ["CLAUDE.md"]);
    assert_eq!(sin.sin_permiso, [LugarExterno::Organizacion, LugarExterno::Personal, LugarExterno::CarpetasDeArriba]);

    let todo = Permisos { personal: Some(r.join("casa/.claude")), organizacion: Some(r.join("org/CLAUDE.md")), arriba: true };
    let con = instrucciones(&p, "", &todo);
    assert!(con.sin_permiso.is_empty());
    let cortas: Vec<String> = rutas(&con).iter().map(|x| x.trim_start_matches(&format!("{}/", r.display())).to_string()).collect();
    assert_eq!(
        cortas,
        [
            "org/CLAUDE.md",
            "casa/.claude/CLAUDE.md",
            "casa/.claude/preferencias.md",
            "casa/.claude/rules/mias.md",
            // `arriba` permite ver las carpetas que contienen al proyecto, así que
            // `casa/.claude/CLAUDE.md` no se repite: ya se leyó como personal.
            "casa/trabajo/CLAUDE.md",
            "CLAUDE.md",
            "casa/.claude/rules/py.md",
        ]
    );
    assert_eq!(al_iniciar(&con).len(), 6);
    assert!(con.lista[0].fuera_del_proyecto && !con.lista[5].fuera_del_proyecto);
}
