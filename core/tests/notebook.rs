//! The notebook's format, from what a person or an agent writes to the final text.

mod common;

use app_core::model::Error;
use app_core::notebook::{
    Assembled, Kind, Library, NotebookView, Notebooks, OptionKind, Origin, Piece, Preview, Prompt, PromptState, SaveResult, Value, Values,
    check_piece, name_from, piece_from_text, preview, with_purpose,
};
use app_core::personal::Personal;
use common::write_files;
use std::path::Path;

const HEAD: &str = "+++\nformato = 1\ntitulo = \"T\"\n+++\n\n";

fn library(pieces: &[&str]) -> Library {
    let mut l = Library::default();
    for text in pieces {
        let p = Piece::parse(text);
        l.insert(p.as_ref().map_or("rota".into(), |p| p.name.clone()), p);
    }
    l
}

fn initial() -> Library {
    let empty = tempfile::tempdir().unwrap();
    Notebooks::open(empty.path().join("nada"), None).library()
}

fn piece(name: &str, options: &str, body: &str) -> String {
    format!("+++\nformato = 1\nnombre = \"{name}\"\ndescripcion = \"D\"\n{options}+++\n{body}\n")
}

fn assembled(body: &str, l: &Library) -> Result<Assembled, String> {
    let all = |e: Vec<app_core::notebook::Diagnostic>| e.iter().map(ToString::to_string).collect::<Vec<_>>().join("\n");
    Prompt::parse(&format!("{HEAD}{body}")).and_then(|p| p.assemble(l)).map_err(all)
}

/// The final text without tags, or the errors one per line.
fn assemble(body: &str, l: &Library) -> Result<String, String> {
    assembled(body, l).map(|a| a.plain)
}

/// The final text as it gets copied.
fn tagged(body: &str, l: &Library) -> String {
    assembled(body, l).unwrap().text
}

#[test]
fn the_approved_example_gives_the_agreed_text() {
    let text = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../examples/central-reservas-mirador/.ai-orchestra/cuaderno/prompts/redisenar-disponibilidad.md"),
    );
    let empty = tempfile::tempdir().unwrap();
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../examples/central-reservas-mirador");
    let n = Notebooks::open(empty.path().join("nada"), Some(&root));
    let a = Prompt::parse(&text.unwrap()).unwrap().assemble(&n.library()).unwrap();
    assert_eq!(a.pieces, ["mockups", "limites", "terminado-cuando"]);
    assert_eq!(
        a.text,
        "\
<tarea>
Rediseña la pantalla de disponibilidad para que recepción vea de un vistazo qué habitaciones quedan libres esta semana.
</tarea>

<entrega pieza=\"mockups\">
Antes de la arquitectura y del código, enséñame 3 propuestas que de verdad sean distintas en acomodo y forma de usarse, no solo en colores. Muéstralas en modo claro y oscuro.

Haz como máximo 6 capturas para revisar y no te quedes puliendo sin fin. Al terminar, recomienda una y dime por qué en pocas líneas. Detente y espera mi respuesta.

Lo que hagas va en su propia carpeta, dentro de `.ai-orchestra/mockups/`; si el proyecto no tiene `.ai-orchestra/`, en otra del proyecto. Antes de avisar, entrégalo con `ai-orchestra mockup`: así se ve en AI Orchestra, en Mockups. Esa orden sola, sin nada más, explica cómo.
</entrega>

<tarea>
La pantalla actual está en `web/src/Calendario.tsx`. Conserva los atajos de teclado que ya usa recepción.
</tarea>

<restricciones pieza=\"limites\">
Haz lo que pido y nada más. Si se te ocurre algo extra, proponlo aparte. No toques `servicios/cobros`.

Cualquier cambio visible se prueba primero con recepción.
</restricciones>

<terminado-cuando pieza=\"terminado-cuando\">
Está terminado cuando:

- Lo puedo abrir y usar. Un plan o un mockup no cuentan.
- Se ve como el mockup aprobado.
- Recepción encuentra una habitación libre sin ayuda.
</terminado-cuando>
"
    );
    assert_eq!(
        a.plain,
        "\
Rediseña la pantalla de disponibilidad para que recepción vea de un vistazo qué habitaciones quedan libres esta semana.

Antes de la arquitectura y del código, enséñame 3 propuestas que de verdad sean distintas en acomodo y forma de usarse, no solo en colores. Muéstralas en modo claro y oscuro.

Haz como máximo 6 capturas para revisar y no te quedes puliendo sin fin. Al terminar, recomienda una y dime por qué en pocas líneas. Detente y espera mi respuesta.

Lo que hagas va en su propia carpeta, dentro de `.ai-orchestra/mockups/`; si el proyecto no tiene `.ai-orchestra/`, en otra del proyecto. Antes de avisar, entrégalo con `ai-orchestra mockup`: así se ve en AI Orchestra, en Mockups. Esa orden sola, sin nada más, explica cómo.

La pantalla actual está en `web/src/Calendario.tsx`. Conserva los atajos de teclado que ya usa recepción.

Haz lo que pido y nada más. Si se te ocurre algo extra, proponlo aparte. No toques `servicios/cobros`.

Cualquier cambio visible se prueba primero con recepción.

Está terminado cuando:

- Lo puedo abrir y usar. Un plan o un mockup no cuentan.
- Se ve como el mockup aprobado.
- Recepción encuentra una habitación libre sin ayuda.
"
    );
}

#[test]
fn the_initial_pieces_are_valid_and_their_examples_work() {
    let empty = tempfile::tempdir().unwrap();
    let pieces = Notebooks::open(empty.path().join("nada"), None).pieces();
    assert_eq!(pieces.len(), 12);
    for s in pieces {
        let p = s.content.unwrap();
        assert_eq!(p.warnings, [], "{}", p.name);
        let text = assemble(&p.example_block(), &initial()).unwrap();
        assert!(!text.contains("{{") && !text.contains("  ") && !text.contains("\n\n\n"), "{text}");
    }
    assert!(!empty.path().join("nada").exists(), "listing must not write");
}

#[test]
fn each_part_says_what_it_is() {
    let l = library(&[
        &piece("saludo", "", "Hola."),
        &piece("fuera", "proposito = \"instrucciones\"\n", "Antes.\n\n```pieza dentro\n```\n\nDespués."),
        &piece("dentro", "proposito = \"restricciones\"\n[opciones.n]\ntipo = \"numero\"\nfrase = \"Son {{n}}.\"\n", "{{n}}"),
        &piece("vacia", "proposito = \"rol\"\n", "```pieza dentro\n```"),
    ]);
    // One that does not say what it is does not pretend to be something else.
    assert_eq!(tagged("```pieza saludo\n```", &l), "<pieza nombre=\"saludo\">\nHola.\n</pieza>\n");
    // One inside another keeps its own tag. What says nothing leaves no trace, not even an empty tag.
    assert_eq!(tagged("```pieza fuera\n```", &l), "<instrucciones pieza=\"fuera\">\nAntes.\n\nDespués.\n</instrucciones>\n");
    let four = library(&[
        &piece("fuera", "proposito = \"instrucciones\"\n", "Antes.\n\n```pieza dentro\nn = 4\n```\n\nDespués."),
        &piece("dentro", "proposito = \"restricciones\"\n[opciones.n]\ntipo = \"numero\"\nfrase = \"Son {{n}}.\"\n", "{{n}}"),
    ]);
    assert_eq!(
        tagged("```pieza fuera\n```", &four),
        "<instrucciones pieza=\"fuera\">\nAntes.\n\n<restricciones pieza=\"dentro\">\nSon 4.\n</restricciones>\n\nDespués.\n</instrucciones>\n"
    );
    assert_eq!(tagged("Uno.\n\n```pieza vacia\n```\n\n```pieza-propia rol\n```", &l), "<tarea>\nUno.\n</tarea>\n");
    // A title is written so it cannot end the tag early.
    assert_eq!(
        tagged("```pieza-propia contexto Dice \"hola\" & <adiós>\nx\n```", &l),
        "<contexto titulo=\"Dice &quot;hola&quot; &amp; &lt;adiós&gt;\">\nx\n</contexto>\n"
    );
}

#[test]
fn a_text_that_already_has_the_tag_stays_as_written() {
    let l = library(&[
        &piece("fuera", "proposito = \"rol\"\n", "```pieza dentro\n```"),
        &piece("dentro", "proposito = \"contexto\"\n", "Cierra con </rol>."),
    ]);
    // Ours is the one that changes, so it is clear where each part ends.
    assert_eq!(tagged("Usa </tarea> y ya.", &l), "<tarea-2>\nUsa </tarea> y ya.\n</tarea-2>\n");
    assert_eq!(tagged("<Tarea x=\"1\"> y <tarea-2/>", &l), "<tarea-3>\n<Tarea x=\"1\"> y <tarea-2/>\n</tarea-3>\n");
    assert_eq!(tagged("La <tareas> y la tarea.", &l), "<tarea>\nLa <tareas> y la tarea.\n</tarea>\n");
    assert_eq!(tagged("Usa <contexto>.", &l), "<tarea>\nUsa <contexto>.\n</tarea>\n");
    assert_eq!(
        tagged("```pieza fuera\n```", &l),
        "<rol-2 pieza=\"fuera\">\n<contexto pieza=\"dentro\">\nCierra con </rol>.\n</contexto>\n</rol-2>\n"
    );
}

#[test]
fn an_option_without_a_value_leaves_no_trace() {
    let l = initial();
    let text = assemble("```pieza mockups 2\nmodos = []\ndetenerse = false\n```", &l).unwrap();
    assert_eq!(
        text,
        "Antes de la arquitectura y del código, enséñame 2 propuestas que de verdad sean distintas en acomodo y forma de usarse, no solo en colores.\n\n\
         Al terminar, recomienda una y dime por qué en pocas líneas.\n\n\
         Lo que hagas va en su propia carpeta, dentro de `.ai-orchestra/mockups/`; si el proyecto no tiene `.ai-orchestra/`, en otra del proyecto. Antes de avisar, entrégalo con `ai-orchestra mockup`: así se ve en AI Orchestra, en Mockups. Esa orden sola, sin nada más, explica cómo.\n"
    );
    let text = assemble("```pieza primer-mensaje\nademas = [\"Tres ideas.\", \"Cómo se instala.\"]\n```", &l).unwrap();
    assert!(text.ends_with("con lo que recomiendas.\n3. Tres ideas.\n4. Cómo se instala.\n"), "{text}");
    assert!(assemble("```pieza primer-mensaje\n```", &l).unwrap().ends_with("con lo que recomiendas.\n"));
}

#[test]
fn normal_text_is_never_touched() {
    let l = initial();
    let text = "Usa `{mockups: 3}` y {{cantidad}}.\n\n```rust\nfn main() { println!(\"{{}}\"); }\n```\n\n    ```pieza mockups\n\n````markdown\n```pieza mockups\ncantidad = 3\n```\n````\n\n- uno  \n- dos {{ x }}";
    assert_eq!(assemble(text, &l).unwrap(), format!("{text}\n"));
    // What someone writes in an option is text too, even if it looks like something else.
    let l = library(&[&piece("p", "[opciones.a]\ntipo = \"texto\"\n[opciones.b]\ntipo = \"texto\"\n", "{{a}} {{b}}")]);
    assert_eq!(assemble("```pieza p\na = \"{{b}}\"\nb = \"x\"\n```", &l).unwrap(), "{{b}} x\n");
}

#[test]
fn errors_say_the_line_the_problem_and_the_fix() {
    let l = initial();
    let cases = [
        (
            "```pieza terminado-cuando\n```",
            "Línea 6: A `terminado-cuando` le falta `condiciones`. Agrega, por ejemplo, `condiciones = [\"Lo puedo abrir y usar. Un plan o un mockup no cuentan.\"]`.",
        ),
        (
            "hola\n\n```pieza mockups\nmodos = [\"claro\"]\ncantidad = 9\n```",
            "Línea 10: En `mockups`, `cantidad` no puede ser 9. Usa un número de 2 a 6.",
        ),
        (
            "```pieza mockups\ncantidad = \"3\"\n```",
            "Línea 7: En `mockups`, `cantidad` debe ser un número entero de 2 a 6. Escribe, por ejemplo, `cantidad = 2`.",
        ),
        (
            "```pieza mockups 3\nmodos = \"claro\"\n```",
            "Línea 7: En `mockups`, `modos` debe ser una lista de textos, como \"claro\", \"oscuro\". Escribe, por ejemplo, `modos = [\"claro\", \"oscuro\"]`.",
        ),
        ("```pieza mockups 3\ncantidad = 3\n```", "Línea 6: `cantidad` está dos veces: junto al nombre y abajo. Deja solo una."),
        (
            "```pieza mockups 3\ncapturas 6\n```",
            "Línea 7: No entiendo `capturas 6`. Revisa el signo `=`, las comillas, las comas y los corchetes. Los textos van entre comillas.",
        ),
        ("```pieza mockups 3\ncapturas = 6\ncapturas = 7\n```", "Línea 8: Está repetido: `capturas = 7`. Deja solo uno."),
        (
            "```pieza terminado-cuando ya\ncondiciones = [\"a\"]\n```",
            "Línea 6: `terminado-cuando` no tiene opción principal, así que «ya» no va junto al nombre. Escribe cada opción abajo, en su renglón.",
        ),
        ("```pieza\n```", "Línea 6: Falta el nombre de la pieza. Escríbelo después de `pieza`, por ejemplo: ```pieza mockups"),
        ("```pieza mockups 3", "Línea 6: La pieza `mockups` no se cierra. Agrega un renglón con ``` después de sus opciones."),
        (
            "- lista\n\n  ```pieza mockups 3\n  ```",
            "Línea 8: Una pieza no puede ir dentro de una lista o una cita. Ponla en su propio párrafo, pegada al margen.",
        ),
        (
            "<div>\n```pieza mockups 3\n```\n</div>",
            "Línea 7: Una pieza no puede ir dentro de HTML. Deja un renglón vacío antes y después de la pieza.",
        ),
        ("", "Línea 1: El prompt está vacío. Escribe algo después del encabezado."),
    ];
    for (body, expected) in cases {
        assert_eq!(assemble(body, &l).unwrap_err(), expected, "{body}");
    }
    let e = assemble("```pieza mokups 3\n```\n\n```pieza limites\nno_toques = []\n```", &l).unwrap_err();
    assert!(
        e.starts_with("Línea 6: No existe la pieza `mokups`. Las que hay son: commit-y-push, entrega-por-partes, forma-de-hablar,"),
        "{e}"
    );
    assert!(e.contains("\nLínea 10: `limites` no tiene la opción `no_toques`. Tiene: no_tocar, ideas_extra,"), "{e}");
}

#[test]
fn the_header_is_checked_too() {
    let errors = |t: &str| Prompt::parse(t).unwrap_err().iter().map(ToString::to_string).collect::<Vec<_>>().join("\n");
    assert!(errors("hola").starts_with("Línea 1: Falta el encabezado."));
    assert!(errors("+++\ntitulo = \"T\"\n+++\nx").starts_with("Línea 1: Falta la versión del formato."));
    assert_eq!(
        errors("+++\nformato = 2\n+++\nx"),
        "Línea 2: Usa el formato 2, y esta versión entiende hasta el 1. Actualiza la aplicación para abrirlo."
    );
    assert!(errors("+++\nformato = 1\n+++\nx").starts_with("Línea 1: Falta el título."));
    assert!(errors("+++\nformato = 1\ntitulo = \"T\"\nautor = \"x\"\n+++\nx").starts_with("Línea 4: No conozco `autor`"));
    // Files made in Windows, or with a mark at the start, work the same.
    assert!(Prompt::parse("\u{feff}+++\r\nformato = 1\r\ntitulo = \"T\"\r\n+++\r\nx\r\n").is_ok());
}

#[test]
fn a_piece_can_include_others_but_not_in_circles() {
    let inner = piece("b", "[opciones.n]\ntipo = \"numero\"\nobligatoria = true\n", "Son {{n}}.");
    let l = library(&[&piece("a", "", "Antes.\n\n```pieza b\nn = 4\n```\n\nDespués."), &inner]);
    assert_eq!(assemble("```pieza a\n```", &l).unwrap(), "Antes.\n\nSon 4.\n\nDespués.\n");

    let l = library(&[&piece("a", "", "```pieza b\n```"), &piece("b", "", "```pieza c\n```"), &piece("c", "", "x\n\n```pieza a\n```")]);
    let e = assemble("```pieza a\n```", &l).unwrap_err();
    assert_eq!(e, "Pieza `c`, línea 8: Las piezas se incluyen en círculo: a → b → c → a. Quita una de ellas.");

    let outer = piece("a", "[opciones.x]\ntipo = \"texto\"\n", "{{x}}\n\n```pieza c\nt = \"{{x}}\"\n```");
    let l = library(&[&outer, &piece("c", "[opciones.t]\ntipo = \"texto\"\n", "{{t}}")]);
    let e = check_piece(&Piece::parse(&outer).unwrap(), &l);
    assert!(e[0].message.contains("no funciona dentro de las opciones de otra pieza"), "{e:?}");
}

#[test]
fn a_piece_declares_its_form() {
    let p = Piece::parse(&piece(
        "x",
        "principal = \"z_uno\"\n[opciones.z_uno]\ntipo = \"una\"\nvalores = [\"b\", \"a\"]\ninicial = \"a\"\n[opciones.a_dos]\ntipo = \"texto_largo\"\netiqueta = \"Dos\"\nobligatoria = true\n",
        "{{z_uno}} {{a_dos}}",
    ))
    .unwrap();
    // In the order they were written, not alphabetical.
    assert_eq!(
        p.options.iter().map(|o| (o.name.as_str(), o.label.as_str(), o.kind)).collect::<Vec<_>>(),
        [("z_uno", "Z uno", OptionKind::One), ("a_dos", "Dos", OptionKind::LongText)]
    );
    assert_eq!(p.options[0].initial, Some(Value::Text("a".into())));
    assert!(p.warnings.is_empty());

    let fails = |options: &str, expected: &str| {
        let e = Piece::parse(&piece("x", options, "{{o}}")).unwrap_err();
        assert!(e[0].to_string().contains(expected), "{expected}\n{e:?}");
    };
    fails("[opciones.o]\n", "le falta su tipo");
    fails(
        "[opciones.o]\ntipo = \"color\"\n",
        "Línea 6: El tipo `color` no existe. Usa uno de estos: texto, texto_largo, numero, si_no, una, varias, lista.",
    );
    fails("[opciones.o]\ntipo = \"una\"\n", "no dice qué se puede escoger");
    fails("[opciones.o]\ntipo = \"si_no\"\n", "no dice qué escribir");
    fails(
        "[opciones.o]\ntipo = \"numero\"\nmaximo = 3\ninicial = 5\n",
        "Línea 8: El valor inicial no sirve: `o` no puede ser 5. Usa un número hasta 3.",
    );
    fails("[opciones.o]\ntipo = \"texto\"\nobligatorio = true\n", "Línea 7: No conozco `obligatorio`");
    fails("[opciones.o]\ntipo = \"texto\"\nfrase = \"{{otra}}\"\n", "Una frase solo puede usar su propia opción");
    fails("principal = \"no\"\n[opciones.o]\ntipo = \"texto\"\n", "La opción principal `no` no existe");
    let p = Piece::parse(&piece("x", "[opciones.o]\ntipo = \"texto\"\n", "{{oo}}")).unwrap();
    assert_eq!(p.warnings.len(), 2);
}

#[test]
fn lists_are_written_as_people_do() {
    let o = "[opciones.l]\ntipo = \"lista\"\n";
    let l = library(&[&piece("linea", o, "Usa {{l}}."), &piece("puntos", o, "  - [ ] {{l}}\n\nFin.")]);
    let line = |items: &str| assemble(&format!("```pieza linea\nl = {items}\n```"), &l).unwrap();
    assert_eq!(line("[\"a\"]"), "Usa a.\n");
    assert_eq!(line("[\"a\", \"b\", \"c\"]"), "Usa a, b y c.\n");
    assert_eq!(line("[\"Java\", \"inglés\"]"), "Usa Java e inglés.\n");
    assert_eq!(
        assemble("```pieza puntos\nl = [\"uno\\ndos\", \"tres\"]\n```", &l).unwrap(),
        "  - [ ] uno\n    dos\n  - [ ] tres\n\nFin.\n"
    );
    assert_eq!(assemble("```pieza puntos\n```", &l).unwrap(), "Fin.\n");
}

#[test]
fn the_project_wins_and_each_change_shows_who_it_affects() {
    let d = tempfile::tempdir().unwrap();
    let (me, root) = (d.path().join("yo"), d.path().join("p"));
    write_files(
        &me,
        &[("piezas/a.md", &piece("a", "", "Personal.")), ("piezas/b.md", &piece("b", "", "```pieza a\n```")), ("piezas/mal.md", "nada")],
    );
    write_files(
        &root,
        &[
            (".ai-orchestra/cuaderno/piezas/a.md", &piece("a", "", "Del proyecto.")),
            (".ai-orchestra/cuaderno/prompts/x.md", &format!("{HEAD}```pieza a\n```")),
        ],
    );
    let n = Notebooks::open(me.clone(), Some(&root));
    assert_eq!(assemble("```pieza a\n```", &n.library()).unwrap(), "Del proyecto.\n");
    assert_eq!(assemble("```pieza a\n```", &Notebooks::open(me, None).library()).unwrap(), "Personal.\n");
    let list: Vec<_> = n.pieces().into_iter().map(|s| (s.name, s.origin, s.overridden, s.content.is_ok())).collect();
    let expected = [
        ("a", Origin::Project, false, true),
        ("a", Origin::Personal, true, true),
        ("b", Origin::Personal, false, true),
        ("mal", Origin::Personal, false, false),
    ];
    assert_eq!(list, expected.map(|(n, o, s, c)| (n.to_string(), o, s, c)));
    assert_eq!(
        n.uses("a").into_iter().map(|u| (u.kind, u.name)).collect::<Vec<_>>(),
        [(Kind::Prompt, "x".to_string()), (Kind::Piece, "b".to_string())]
    );
    assert!(assemble("```pieza mal\n```", &n.library()).unwrap_err().starts_with("Pieza `mal`, línea 1: Falta el encabezado."));
}

#[test]
fn saving_never_steps_on_someone_elses_change() {
    let d = tempfile::tempdir().unwrap();
    let n = Notebooks::open(d.path().join("yo"), None);
    let (me, prompt) = (Origin::Personal, Kind::Prompt);
    let first = n.save(me, prompt, "x", &format!("{HEAD}uno"), None).unwrap();
    assert!(matches!(n.save(me, prompt, "x", "otro", None), Err(Error::Exists(_))));
    let file = d.path().join("yo/prompts/x.md");
    std::fs::write(&file, "de fuera").unwrap();
    assert!(matches!(n.save(me, prompt, "x", "mio", Some(&first)), Err(Error::ChangedOutside(_))));
    assert_eq!(std::fs::read_to_string(&file).unwrap(), "de fuera");
    std::fs::remove_file(&file).unwrap();
    assert!(matches!(n.save(me, prompt, "x", "mio", Some(&first)), Err(Error::ChangedOutside(_))));
    assert!(matches!(n.save(me, prompt, "../x", "mio", None), Err(Error::BadName(_))));
    assert!(matches!(n.save(Origin::Project, prompt, "x", "mio", None), Err(Error::Unavailable(_))));
    assert_eq!(std::fs::read_dir(d.path().join("yo/prompts")).unwrap().count(), 0);
}

#[test]
fn the_initial_pieces_can_be_changed_and_deleted() {
    let d = tempfile::tempdir().unwrap();
    let n = Notebooks::open(d.path().into(), None);
    let read = n.read(Origin::Personal, Kind::Piece, "limites").unwrap();
    n.save(Origin::Personal, Kind::Piece, "limites", &piece("limites", "", "Otros."), Some(&read.hash)).unwrap();
    assert_eq!(n.pieces().len(), 12);
    assert_eq!(assemble("```pieza limites\n```", &n.library()).unwrap(), "Otros.\n");
    std::fs::remove_file(d.path().join("piezas/mockups.md")).unwrap();
    n.seed().unwrap();
    assert_eq!(n.pieces().len(), 11);
}

#[test]
fn a_used_prompt_keeps_its_exact_text() {
    let d = tempfile::tempdir().unwrap();
    let n = Notebooks::open(d.path().into(), None);
    let me = Origin::Personal;
    n.save(me, Kind::Piece, "a", &piece("a", "", "Antes."), None).unwrap();
    n.save(me, Kind::Prompt, "x", &format!("{HEAD}```pieza a\n```"), None).unwrap();
    // Whatever was copied: with tags or without them, even if the piece changed since.
    let copied = tagged("```pieza a\n```", &n.library());
    std::fs::write(d.path().join("piezas/a.md"), piece("a", "", "Después.")).unwrap();
    let file = n.mark_used(me, "x", &copied, "2026-12-22-1403").unwrap();
    assert_eq!(file, "2026-12-22-1403-x.md");
    assert_eq!(n.mark_used(me, "x", "Antes.\n", "2026-12-22-1403").unwrap(), "2026-12-22-1403-x-2.md");
    assert_eq!(std::fs::read_to_string(d.path().join("usados").join(&file)).unwrap(), "<pieza nombre=\"a\">\nAntes.\n</pieza>\n");
    assert_eq!(n.read_used(me, "2026-12-22-1403-x-2").unwrap(), "Antes.\n");
    assert!(n.mark_used(me, "x", "Antes.\n", "../2026").is_err());
    assert!(n.mark_used(me, "../x", "Antes.\n", "2026-12-22-1403").is_err());
}

#[cfg(unix)]
#[test]
fn a_project_notebook_cannot_reach_outside() {
    use std::os::unix::fs::symlink;
    let d = tempfile::tempdir().unwrap();
    let root = d.path().join("p");
    write_files(
        d.path(),
        &[("fuera/secreto.md", &piece("secreto", "", "Clave.")), ("p/.ai-orchestra/cuaderno/piezas/a.md", &piece("a", "", "x"))],
    );
    symlink(d.path().join("fuera/secreto.md"), root.join(".ai-orchestra/cuaderno/piezas/secreto.md")).unwrap();
    symlink(d.path().join("fuera"), root.join(".ai-orchestra/cuaderno/prompts")).unwrap();
    let n = Notebooks::open(d.path().join("yo"), Some(&root)).with_approval(true);
    let e = assemble("```pieza secreto\n```", &n.library()).unwrap_err();
    assert!(e.contains("fuera del proyecto") && !e.contains("Clave"), "{e}");
    assert!(n.save(Origin::Project, Kind::Prompt, "x", "x", None).is_err());
    assert!(!d.path().join("fuera/x.md").exists());
}

fn values(list: &[(&str, Value)]) -> Values {
    list.iter().map(|(k, v)| (k.to_string(), v.clone())).collect()
}

#[test]
fn the_preview_shows_what_it_can_and_matches_the_final_text() {
    let l = initial();
    let body = "Hola.\n\n```pieza limites\n```\n\nAdiós.\n";
    let p = preview(None, body, &l);
    let a = assembled(body, &l).unwrap();
    assert_eq!((p.text.unwrap(), p.plain.unwrap()), (a.text.clone(), a.plain));
    assert_eq!(p.parts.iter().map(|p| p.block).collect::<Vec<_>>(), [None, Some(0), None]);
    // The parts are what the screen shows: together they are the text that gets copied.
    assert_eq!(p.parts.iter().map(|p| p.exact.as_str()).collect::<Vec<_>>().join("\n\n") + "\n", a.text);
    let what = |i: usize| (p.parts[i].purpose.as_deref(), p.parts[i].name.as_deref());
    assert_eq!((what(0), what(1)), ((Some("tarea"), None), (Some("restricciones"), Some("limites"))));

    let Preview { text, parts, blocks, errors, .. } =
        preview(None, "Hola.\n\n```pieza mockups 9\ncapturas = 4\n```\n\n```pieza mal =\nx\n```", &l);
    assert_eq!((text, parts.len(), blocks.len(), errors.len()), (None, 1, 1, 1));
    // What is right is kept, so the form can show it.
    assert_eq!(blocks[0].values["capturas"], Value::Number(4));
    assert!(blocks[0].errors[0].message.contains("`cantidad` no puede ser 9") && blocks[0].errors[0].line == Some(3));
    assert_eq!(errors[0].line, Some(8));
    assert_eq!(preview(None, "", &l).text, None);
}

#[test]
fn the_form_changes_only_what_it_must() {
    let l = initial();
    let new = l.new_block("mockups").unwrap();
    assert_eq!((new.raw.as_str(), new.errors.len()), ("```pieza mockups\n```", 0));
    let raw = "```pieza mockups 3\n# para revisar rápido\ncapturas = 6 # pocas\n```";
    let edit = |raw: &str, change: &[(&str, Value)]| {
        let mut v = preview(None, raw, &l).blocks[0].values.clone();
        v.extend(values(change));
        l.edit_block(raw, &v).unwrap().raw
    };
    assert_eq!(
        edit(raw, &[("capturas", Value::Number(4))]),
        "```pieza mockups\n# para revisar rápido\ncapturas = 4 # pocas\ncantidad = 3\n```"
    );
    // Going back to the initial value removes the line.
    let one = edit(&new.raw, &[("detenerse", Value::YesNo(false))]);
    assert_eq!(one, "```pieza mockups\ndetenerse = false\n```");
    assert_eq!(edit(&one, &[("detenerse", Value::YesNo(true))]), new.raw);
    let long: Vec<String> = ["Lo puedo abrir y usar. Un plan no cuenta.", "Dice \"hola\" y C:\\ sin romperse."].map(String::from).into();
    let b = l.edit_block("```pieza terminado-cuando\n```", &values(&[("condiciones", Value::List(long.clone()))])).unwrap();
    assert_eq!(b.raw.lines().count(), 6, "{}", b.raw);
    assert_eq!((b.values["condiciones"].clone(), b.errors.len()), (Value::List(long), 0));
    assert_eq!(l.edit_block(&b.raw, &values(&[])).unwrap().raw, "```pieza terminado-cuando\n```");
}

#[test]
fn a_prompt_is_created_edited_and_kept_whole() {
    let d = tempfile::tempdir().unwrap();
    let n = Notebooks::open(d.path().into(), None);
    let me = Origin::Personal;
    assert_eq!(n.create_prompt(me, "¿Rediseñar la página? Sí", None, "").unwrap(), "redisenar-la-pagina-si");
    assert_eq!(n.create_prompt(me, "¿Rediseñar la página? Sí", None, "").unwrap(), "redisenar-la-pagina-si-2");
    assert_eq!(name_from("¡!"), "sin-titulo");
    let name = "redisenar-la-pagina-si";
    let file = d.path().join("prompts").join(format!("{name}.md"));
    std::fs::write(&file, "+++\n# mío\nformato = 1\ntitulo = \"A\" # corto\n+++\nuno\n").unwrap();
    let p = n.prompt(me, name).unwrap();
    assert_eq!((p.title.as_str(), p.body.as_str()), ("A", "uno\n"));
    let SaveResult::Saved(hash) = n.save_prompt(me, name, "A", "dos\n\n```pieza limites\n```\n\n", &p.hash).unwrap() else { panic!() };
    assert_eq!(
        std::fs::read_to_string(&file).unwrap(),
        "+++\n# mío\nformato = 1\ntitulo = \"A\" # corto\n+++\n\ndos\n\n```pieza limites\n```\n"
    );
    assert_eq!(n.save_prompt(me, name, "A", "tres", &p.hash).unwrap(), SaveResult::ChangedOutside);
    n.save_prompt(me, name, "Dice \"B\"", "tres", &hash).unwrap();
    assert_eq!(n.prompt(me, name).unwrap().title, "Dice \"B\"");
}

#[test]
fn a_selected_text_becomes_a_piece() {
    let d = tempfile::tempdir().unwrap();
    let n = Notebooks::open(d.path().into(), None);
    let text = piece_from_text("saludo", "Para \"empezar\"", "instrucciones", "Hola.\n\n```pieza limites\n```\n");
    assert!(matches!(n.save_piece(Origin::Personal, "saludo", &text, None), Ok(SaveResult::Saved(_))));
    assert!(assemble("```pieza saludo\n```", &n.library()).unwrap().starts_with("Hola.\n\nHaz lo que pido"));
    let circle = text.replace("limites", "saludo");
    assert!(matches!(n.save_piece(Origin::Personal, "saludo", &circle, None), Err(Error::Invalid(_))));
    let view = NotebookView::from(&n);
    assert_eq!(view.pieces.iter().find(|p| p.name == "limites").unwrap().uses.len(), 1);
}

#[test]
fn a_project_is_read_only_until_its_notebook_is_approved() {
    let d = tempfile::tempdir().unwrap();
    let root = d.path().join("p");
    std::fs::create_dir(&root).unwrap();
    let mut me = Personal::open(d.path().join("yo"));
    assert!(matches!(me.notebooks(&root).create_prompt(Origin::Project, "x", None, ""), Err(Error::NotApproved)));
    assert_eq!(std::fs::read_dir(&root).unwrap().count(), 0);
    me.approve(&root);
    me.save().unwrap();
    let me = Personal::open(d.path().join("yo"));
    me.notebooks(&root).create_prompt(Origin::Project, "x", None, "").unwrap();
    assert!(root.join(".ai-orchestra/cuaderno/prompts/x.md").exists());
    assert!(!me.approved(d.path()));
}

#[test]
fn a_piece_of_its_own_carries_its_text_untouched() {
    let l = initial();
    let own = "```pieza-propia pistas-técnicas Dónde empezar a buscar\n- `a.gd` {{x}}\n\n  - dos\n```";
    let code = "````pieza-propia contexto\n```pieza limites\n```\n````";
    let body = format!("Hola.\n\n{own}\n\n{code}\n\n```pieza-propia rol\n```\n");
    assert_eq!(assemble(&body, &l).unwrap(), "Hola.\n\n- `a.gd` {{x}}\n\n  - dos\n\n```pieza limites\n```\n");
    let p = preview(None, &body, &l);
    assert_eq!(p.blocks.iter().map(|b| (b.raw.as_str(), b.piece.is_none())).collect::<Vec<_>>()[..2], [(own, true), (code, true)]);
    assert_eq!((p.blocks.len(), p.parts.last().unwrap().block), (3, Some(1)));

    for (block, expected) in [
        ("```pieza-propia\nx\n```", "Falta decir qué es"),
        ("```pieza-propia Contexto\nx\n```", "`Contexto` no sirve"),
        ("```pieza-propia contexto\nx", "no se cierra"),
    ] {
        let e = assemble(block, &l).unwrap_err();
        assert!(e.contains(expected) && e.starts_with("Línea 6"), "{e}");
    }
}

#[test]
fn a_piece_says_what_it_is() {
    let d = tempfile::tempdir().unwrap();
    let n = Notebooks::open(d.path().into(), None);
    assert!(n.pieces().iter().all(|p| p.content.as_ref().unwrap().purpose.is_some()));
    let old = "+++\n# mía\nformato = 1\nnombre = \"a\"\ndescripcion = \"b\"\n\n[opciones.x]\ntipo = \"texto\"\n+++\n\nHola {{x}}\n";
    // Older pieces do not say it, and still work.
    assert_eq!(Piece::parse(old).unwrap().purpose, None);
    let new = with_purpose(old, "contexto").unwrap();
    assert_eq!(new, old.replace("descripcion = \"b\"\n", "descripcion = \"b\"\nproposito = \"contexto\"\n"));
    assert_eq!(Piece::parse(&with_purpose(&new, "tono-propio").unwrap()).unwrap().purpose.as_deref(), Some("tono-propio"));
    assert!(Piece::parse(&new.replace("\"contexto\"", "\"Mi contexto\"")).is_err());
}

#[test]
fn an_initial_piece_saved_before_still_says_what_it_is() {
    let d = tempfile::tempdir().unwrap();
    let old = "+++\nformato = 1\nnombre = \"NAME\"\ndescripcion = \"b\"\n+++\n\nHola\n";
    let (initial, mine) = (old.replace("NAME", "limites"), old.replace("NAME", "mia"));
    write_files(d.path(), &[("piezas/limites.md", &initial), ("piezas/mia.md", &mine)]);
    let n = Notebooks::open(d.path().into(), None);
    let purpose = |name: &str| n.pieces().into_iter().find(|p| p.name == name).unwrap().content.unwrap().purpose;
    assert_eq!((purpose("limites").as_deref(), purpose("mia")), (Some("restricciones"), None));
    assert_eq!(std::fs::read_to_string(d.path().join("piezas/limites.md")).unwrap(), initial);
}

/// The person may have no opinion, or one that nobody thought of.
#[test]
fn no_piece_forces_a_choice() {
    let l = initial();
    let own = |t: &str| Value::Text(t.into());
    for name in l.names() {
        let new = l.new_block(name).unwrap();
        let piece = Piece::parse(&std::fs::read_to_string(format!("{}/../pieces/{name}.md", env!("CARGO_MANIFEST_DIR"))).unwrap()).unwrap();
        // The only one that would say nothing without it.
        let needed: Vec<_> = piece.options.iter().filter(|o| o.required).map(|o| o.name.as_str()).collect();
        assert_eq!(needed, if name == "terminado-cuando" { vec!["condiciones"] } else { vec![] }, "{name}");
        if !needed.is_empty() {
            continue;
        }
        let blank = piece.options.iter().map(|o| {
            let nothing = match o.kind {
                OptionKind::YesNo => Value::YesNo(false),
                OptionKind::Several | OptionKind::List => Value::List(vec![]),
                _ => own(""),
            };
            (o.name.clone(), nothing)
        });
        let block = l.edit_block(&new.raw, &blank.collect()).unwrap();
        assert!(block.errors.is_empty(), "{name}: {:?}", block.errors);
        let text = assembled(&block.raw, &l).map_or(String::new(), |a| a.plain);
        for odd in ["{{", "  ", " ,", " .", ": .", "\n\n\n"] {
            assert!(!text.contains(odd), "{name}, {odd:?}: {text}");
        }
        for o in piece.options.iter().filter(|o| matches!(o.kind, OptionKind::One | OptionKind::Several)) {
            let mine = if o.kind == OptionKind::One {
                own("como en mi otro proyecto")
            } else {
                Value::List(vec!["alto contraste".into(), o.values[0].clone()])
            };
            let block = l.edit_block(&new.raw, &[(o.name.clone(), mine.clone())].into()).unwrap();
            let expected = if o.kind == OptionKind::One { mine } else { Value::List(vec![o.values[0].clone(), "alto contraste".into()]) };
            assert_eq!((block.errors.len(), &block.values[&o.name]), (0, &expected), "{name}");
        }
    }
    let text = |body: &str| assembled(body, &l).unwrap().plain;
    assert!(
        text("```pieza versionado\nformato = \"1.0.0-beta\"\ndecide = \"\"\n```")
            .contains("- Formato: 1.0.0-beta.\n- Cuándo sube: al terminar cada encargo.\n- Si no")
    );
    assert!(text("```pieza primer-mensaje\ndudas = \"\"\n```").contains("2. Tus dudas, cada una con lo que recomiendas."));
    assert!(text("```pieza primer-mensaje\n```").contains("2. Tus dudas, 5 como máximo, cada una"));
    assert_eq!(
        text("```pieza forma-de-hablar\nlargo = \"en una tabla\"\npendientes = false\n```"),
        "Háblame en español. Contesta en una tabla. Evita los tecnicismos innecesarios.\n"
    );
}

#[test]
fn a_notebook_saved_before_is_offered_the_pieces_that_came_later() {
    let d = tempfile::tempdir().unwrap();
    let n = Notebooks::open(d.path().into(), None);
    assert!(n.missing_pieces().is_empty(), "nothing saved yet: it already sees every piece");
    let mine = "+++\nformato = 1\nnombre = \"limites\"\ndescripcion = \"Los míos\"\n+++\n\nNada más.\n";
    write_files(d.path(), &[("piezas/limites.md", mine), ("piezas/otra.md", mine)]);
    let missing: Vec<String> = n.missing_pieces().into_iter().map(|p| p.name).collect();
    assert_eq!((missing.len(), missing.contains(&"limites".into())), (11, false));

    let mut personal = Personal::open(d.path().into());
    personal.decline(vec!["mockups".into(), "versionado".into()]);
    personal.save().unwrap();
    let offered = Personal::open(d.path().into()).offered(&n);
    assert!(offered.len() == 9 && offered.iter().all(|p| !p.description.is_empty() && p.name != "mockups"));

    n.add_missing(&["mejorar-prompts".into(), "limites".into(), "../x".into()]).unwrap();
    assert_eq!(n.missing_pieces().len(), 10);
    let read = |name: &str| std::fs::read_to_string(d.path().join("piezas").join(name)).unwrap();
    assert_eq!((read("limites.md").as_str(), read("mejorar-prompts.md").starts_with("+++")), (mine, true));
    assert!(!d.path().join("x.md").exists());
}

#[test]
fn a_command_goes_first_and_without_a_tag() {
    let l = initial();
    let with = |command: &str, body: &str| {
        let text = format!("+++\nformato = 1\ntitulo = \"T\"\ncomando = {command}\n+++\n\n{body}");
        Prompt::parse(&text).and_then(|p| p.assemble(&l)).map_err(|e| e[0].to_string())
    };
    let a = with("\"/speckit-plan\"", "Hola.").unwrap();
    assert_eq!((a.text.as_str(), a.plain.as_str()), ("/speckit-plan <tarea>\nHola.\n</tarea>\n", "/speckit-plan Hola.\n"));
    assert_eq!(with("\"$x\"", "").unwrap().text, "$x\n");
    for bad in ["\"plan\"", "\"/plan ya\"", "\"/a\\nb\"", "\"<x\"", "\"/\"", "\"\"", "3"] {
        assert!(with(bad, "Hola.").unwrap_err().starts_with("Línea 4: El comando debe ser una sola palabra"), "{bad}");
    }
    let shown = preview(Some("/speckit-plan"), "Hola.", &l);
    assert_eq!((shown.command.as_deref(), shown.text), (Some("/speckit-plan"), Some(a.text)));

    let d = tempfile::tempdir().unwrap();
    let n = Notebooks::open(d.path().into(), None);
    let name = n.create_prompt(Origin::Personal, "Un \"plan\"", Some("/speckit-plan"), "Hola.\n").unwrap();
    let file = d.path().join(format!("prompts/{name}.md"));
    assert_eq!(
        std::fs::read_to_string(&file).unwrap(),
        "+++\nformato = 1\ntitulo = 'Un \"plan\"'\ncomando = \"/speckit-plan\"\n+++\n\nHola.\n"
    );
    let doc = n.prompt(Origin::Personal, &name).unwrap();
    assert_eq!(doc.command.as_deref(), Some("/speckit-plan"));
    // Writing in it leaves the command alone.
    n.save_prompt(Origin::Personal, &name, "Otro", "Adiós.", &doc.hash).unwrap();
    assert_eq!(n.prompt(Origin::Personal, &name).unwrap().command.as_deref(), Some("/speckit-plan"));
    assert!(n.create_prompt(Origin::Personal, "Malo", Some("rm -rf"), "x").is_err());
    assert!(!d.path().join("prompts/malo.md").exists());
}

#[test]
fn a_finished_prompt_is_put_away_without_moving_it() {
    let d = tempfile::tempdir().unwrap();
    let root = d.path().join("p");
    std::fs::create_dir_all(&root).unwrap();
    let n = Notebooks::open(d.path().join("yo"), Some(&root)).with_approval(true);
    let (us, me) = (Origin::Project, Origin::Personal);
    let file = root.join(".ai-orchestra/cuaderno/prompts/x.md");
    // Whatever else it has stays as it is, also a comment and a text that has mistakes.
    let text = "+++\nformato = 1\ntitulo = \"T\" # mío\n+++\n\n\nHola.\n\n```pieza no-existe\n```\n\n";
    n.save(us, Kind::Prompt, "x", text, None).unwrap();
    n.save(me, Kind::Prompt, "x", text, None).unwrap();
    let closing = n.closing(us, "x").unwrap();
    assert!(closing.contains("`ai-orchestra archive x`"), "{closing}");
    assert!(n.closing(me, "x").unwrap().contains("`ai-orchestra archive x --personal`"));

    assert_eq!(n.archive(us, "x").unwrap(), PromptState::Archived);
    assert_eq!(std::fs::read_to_string(&file).unwrap(), text.replace("# mío\n", "# mío\nestado = \"archivado\"\n"));
    assert_eq!((n.prompt(us, "x").unwrap().state, n.prompt(me, "x").unwrap().state), (PromptState::Archived, PromptState::Active));
    assert_eq!(n.closing(us, "x"), None);
    let seen = NotebookView::from(&n);
    assert_eq!(seen.prompts.iter().map(|p| p.state).collect::<Vec<_>>(), [PromptState::Archived, PromptState::Active]);
    // Writing in it does not bring it back, and bringing it back leaves the file as it was.
    let doc = n.prompt(us, "x").unwrap();
    n.save_prompt(us, "x", "T", "Hola.", &doc.hash).unwrap();
    assert_eq!(n.prompt(us, "x").unwrap().state, PromptState::Archived);
    n.archive(me, "x").unwrap();
    n.set_prompt_state(me, "x", PromptState::Active).unwrap();
    assert_eq!(std::fs::read_to_string(d.path().join("yo/prompts/x.md")).unwrap(), text);

    // One that is used many times stays.
    n.set_prompt_state(us, "x", PromptState::Kept).unwrap();
    assert_eq!((n.archive(us, "x").unwrap(), n.closing(us, "x")), (PromptState::Kept, None));
    assert!(matches!(n.archive(us, "y"), Err(Error::Unavailable(_))));
    let e = Prompt::parse("+++\nformato = 1\ntitulo = \"T\"\nestado = \"otro\"\n+++\n\nx").unwrap_err();
    assert!(e[0].to_string().starts_with("Línea 4: Ese estado no existe"), "{}", e[0]);

    // Without permission to write in the project, asking for it would only fail.
    n.set_prompt_state(us, "x", PromptState::Active).unwrap();
    let reading = Notebooks::open(d.path().join("yo"), Some(&root));
    assert_eq!(reading.closing(us, "x"), None);
    assert!(matches!(reading.archive(us, "x"), Err(Error::NotApproved)));
}

#[test]
fn what_to_do_at_the_end_goes_last() {
    let l = initial();
    let p = preview(Some("/x"), "Hola.", &l).with_closing("Archívalo.");
    assert_eq!(p.text.as_deref(), Some("/x <tarea>\nHola.\n</tarea>\n\n<al-terminar>\nArchívalo.\n</al-terminar>\n"));
    assert_eq!(p.plain.as_deref(), Some("/x Hola.\n\nArchívalo.\n"));
    assert_eq!(p.parts.last().unwrap().purpose.as_deref(), Some("al-terminar"));
    assert_eq!(preview(Some("/x"), "", &l).with_closing("Archívalo.").text.as_deref(), Some("/x\n"));
    assert_eq!(preview(None, "", &l).with_closing("Archívalo.").text, None);
}

#[test]
fn a_file_is_kept_apart_from_what_the_user_wrote() {
    let l = initial();
    let outside = "````archivo-externo mis notas.md\n# Notas {{x}}\n\n```pieza limites\n```\n````";
    let body = format!("Hola.\n\n{outside}\n\n```archivo-proyecto docs/a b.md\n```\n");
    let a = assembled(&body, &l).unwrap();
    assert_eq!(
        a.text,
        "<tarea>\nHola.\n</tarea>\n\n<archivo-externo nombre=\"mis notas.md\">\n# Notas {{x}}\n\n```pieza limites\n```\n</archivo-externo>\n\n\
         <archivo-del-proyecto ruta=\"docs/a b.md\">\nLee `docs/a b.md`, de este proyecto.\n</archivo-del-proyecto>\n"
    );
    // What it says is not a piece, even if it looks like one.
    assert!(a.pieces.is_empty());
    let p = preview(None, &body, &l);
    assert_eq!(p.text.as_ref(), Some(&a.text));
    assert_eq!(p.blocks.iter().map(|b| b.raw.as_str()).next(), Some(outside));
    let named = |i: usize| (p.parts[i].purpose.as_deref().unwrap(), p.parts[i].name.as_deref().unwrap(), p.parts[i].block);
    assert_eq!(named(1), ("archivo-externo", "mis notas.md", Some(0)));
    assert_eq!(named(2), ("archivo-del-proyecto", "docs/a b.md", Some(1)));
}

#[test]
fn a_piece_can_carry_files() {
    let file = "```archivo-externo a.txt\nuno\n```";
    let own = format!("````pieza-propia contexto Notas\nAntes.\n\n{file}\n\n```pieza limites\n```\n````");
    let expected = "<contexto titulo=\"Notas\">\nAntes.\n\n<archivo-externo nombre=\"a.txt\">\nuno\n</archivo-externo>\n\n```pieza limites\n```\n</contexto>\n";
    assert_eq!(assembled(&own, &initial()).unwrap().text, expected);
    let l = library(&[&piece("guia", "", &format!("Lee esto.\n\n{file}"))]);
    let text = assembled("```pieza guia\n```", &l).unwrap().text;
    assert!(text.contains("Lee esto.\n\n<archivo-externo nombre=\"a.txt\">\nuno\n</archivo-externo>"), "{text}");
}

#[test]
fn a_file_with_mistakes_says_which() {
    for (block, expected) in [
        ("```archivo-externo\nx\n```", "Falta el nombre del archivo"),
        ("```archivo-externo a.md\nx", "`a.md` no se cierra"),
        ("```archivo-externo a.md\n```", "`a.md` está vacío"),
        ("- ```archivo-externo a.md\n  x\n  ```", "Un archivo no puede ir dentro"),
    ] {
        let e = assemble(block, &initial()).unwrap_err();
        assert!(e.contains(expected) && e.starts_with("Línea 6"), "{e}");
    }
    let e = assemble("````pieza-propia contexto\nx\n\n```archivo-externo\ny\n```\n````", &initial()).unwrap_err();
    assert!(e.starts_with("Línea 9"), "{e}");
}

#[test]
fn what_could_not_be_opened_again_is_not_saved() {
    let d = tempfile::tempdir().unwrap();
    let n = Notebooks::open(d.path().into(), None);
    let name = n.create_prompt(Origin::Personal, "x", None, "Hola").unwrap();
    let before = n.prompt(Origin::Personal, &name).unwrap();
    assert!(n.save_prompt(Origin::Personal, &name, "x", &"a".repeat(1024 * 1024), &before.hash).is_err());
    assert_eq!(n.prompt(Origin::Personal, &name).unwrap(), before);
}

#[test]
fn the_pieces_to_work_with_tests_and_with_specs_need_nothing_else() {
    let d = tempfile::tempdir().unwrap();
    let library = Notebooks::open(d.path().into(), None).library();
    let text = |body: &str| assemble(body, &library).unwrap();
    let tdd = text("```pieza tdd\n```");
    assert!(
        tdd.starts_with("Trabaja con pruebas primero, un cambio a la vez:\n1. Escribe una prueba") && tdd.contains("Para depurar,"),
        "{tdd}"
    );
    let sdd = text("```pieza sdd\n```");
    assert!(sdd.starts_with("La spec manda.") && sdd.contains("- Para depurar,") && !sdd.contains("speckit"), "{sdd}");
}
