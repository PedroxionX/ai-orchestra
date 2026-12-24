//! The terminal command, meant for agents as much as for people. All the rules are in the core.

mod update;

use app_core::architecture;
use app_core::claude::{When, instructions};
use app_core::model::{Error, Severity};
use app_core::notebook::{
    Broken, Diagnostic, Kind, NewProposal, Notebooks, OptionKind, OptionSpec, Origin, Piece, Prompt, Proposal, Stored, Tray, check_piece,
    is_piece, list_of,
};
use app_core::personal::{Personal, data_folder};
use app_core::places::{self, Move};
use app_core::prepare::{self, PlannedFile};
use app_core::structure::Symbol;
use app_core::{Project, outline};
use serde_json::{Value, json};
use std::io::{ErrorKind, IsTerminal, Read, Write};
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use update::Version;

const HELP: &str = "\
Arma prompts con piezas reutilizables y muestra el contexto de un proyecto.
No cambia ningún archivo sin que una persona lo acepte.

  ai-orchestra piezas [nombre]      Las piezas y sus opciones, también las personales
  ai-orchestra validar archivo.md   Dice si un prompt o una pieza está bien y, si no, qué corregir
  ai-orchestra armar archivo.md     El texto final de un prompt, con cada parte en su etiqueta
  ai-orchestra proponer archivo.md --motivo \"…\"
                                    Deja un cambio en la bandeja, sin tocar el original; una persona decide
  ai-orchestra propuestas           Lo que hay en la bandeja, quién lo propuso y por qué
  ai-orchestra mapa [carpeta]       Qué hay en una carpeta y qué instrucciones recibe ahí un agente
  ai-orchestra estructura archivo   Lo que declara un archivo de código, con su línea y quién puede usarlo
  ai-orchestra arquitectura         Las partes del proyecto y cómo se hablan; si no hay diagrama, cómo hacerlo
  ai-orchestra init                 Prepara el proyecto: guía de entrada e índice de dónde trabajar, si aceptas
  ai-orchestra mudar                Pasa las carpetas con el nombre anterior al nuevo, si aceptas
  ai-orchestra actualizar           Busca en GitHub una versión nueva, dice qué cambia y la instala, si aceptas

  --solo-texto                      Al armar, sin etiquetas
  --autor \"nombre\"                  Al proponer, quién lo hace
  --para archivo                    Al proponer, qué cambia, si el nombre no lo dice: contexto/arquitectura.md
  --json                            La respuesta como datos
  --proyecto carpeta                El proyecto; si no, se busca desde donde estás
  --version                         Qué versión es

Con - en lugar del archivo, lo lee de la entrada.
Termina en 0 si todo está bien, en 1 si hay algo que corregir y en 2 si la orden no se entiende.
";

/// What to print, and whether everything was right.
struct Answer {
    text: String,
    data: Value,
    ok: bool,
}

enum Failure {
    /// The order itself is wrong.
    Usage(String),
    Other(String),
}

impl<E: std::error::Error> From<E> for Failure {
    fn from(e: E) -> Self {
        Failure::Other(e.to_string())
    }
}

#[derive(Default)]
struct Args {
    order: Vec<String>,
    json: bool,
    only_text: bool,
    author: Option<String>,
    reason: Option<String>,
    target: Option<String>,
    project: Option<PathBuf>,
}

fn main() -> ExitCode {
    let args = match read_args(std::env::args().skip(1)) {
        Ok(a) => a,
        Err(message) => return fail(false, Failure::Usage(message)),
    };
    let json = args.json;
    if !json && !matches!(args.order.first().map(String::as_str), None | Some("ayuda" | "version" | "mudar" | "actualizar")) {
        for m in pending_moves(&args).unwrap_or_default() {
            eprintln!(
                "{}",
                m.blocked.unwrap_or_else(|| format!("Uso {} con su nombre anterior. Para mudarla: `ai-orchestra mudar`.", whose(m.whose)))
            );
        }
    }
    match run(&args) {
        Ok(a) => {
            let text = if json { format!("{:#}\n", a.data) } else { a.text };
            match std::io::stdout().write_all(text.as_bytes()) {
                // Whoever was reading had enough, as in `| head`.
                Err(e) if e.kind() != ErrorKind::BrokenPipe => fail(false, e.into()),
                _ => ExitCode::from(u8::from(!a.ok)),
            }
        }
        Err(f) => fail(json, f),
    }
}

fn fail(json: bool, f: Failure) -> ExitCode {
    let (message, code) = match f {
        Failure::Usage(m) => (format!("{m} Escribe `ai-orchestra ayuda` para ver las órdenes."), 2),
        Failure::Other(m) => (m, 1),
    };
    if json {
        println!("{:#}", json!({ "error": message }));
    } else {
        eprintln!("{message}");
    }
    ExitCode::from(code)
}

fn read_args(mut list: impl Iterator<Item = String>) -> Result<Args, String> {
    let mut args = Args::default();
    while let Some(a) = list.next() {
        match a.as_str() {
            "--json" => args.json = true,
            "--solo-texto" => args.only_text = true,
            "--proyecto" => args.project = Some(list.next().ok_or("Falta la carpeta después de --proyecto.")?.into()),
            "--autor" => args.author = Some(list.next().ok_or("Falta el nombre después de --autor.")?),
            "--motivo" => args.reason = Some(list.next().ok_or("Falta el motivo después de --motivo.")?),
            "--para" => args.target = Some(list.next().ok_or("Falta el archivo después de --para.")?),
            "-V" | "--version" => args.order = vec!["version".into()],
            "-h" | "--help" | "--ayuda" => args.order = vec!["ayuda".into()],
            other if other.starts_with("--") => return Err(format!("No conozco {other}.")),
            _ => args.order.push(a),
        }
    }
    Ok(args)
}

fn run(args: &Args) -> Result<Answer, Failure> {
    let order: Vec<&str> = args.order.iter().map(String::as_str).collect();
    if args.only_text && order.first() != Some(&"armar") {
        return Err(Failure::Usage("`--solo-texto` solo sirve con `armar`.".into()));
    }
    let proposing = [&args.author, &args.reason, &args.target].iter().any(|x| x.is_some());
    if proposing && order.first() != Some(&"proponer") {
        return Err(Failure::Usage("`--autor`, `--motivo` y `--para` solo sirven con `proponer`.".into()));
    }
    match order[..] {
        ["version"] => {
            let version = env!("CARGO_PKG_VERSION");
            Ok(Answer { text: format!("ai-orchestra {version}\n"), data: json!({ "version": version }), ok: true })
        }
        [] | ["ayuda"] => Ok(Answer { text: HELP.into(), data: json!({ "ayuda": HELP }), ok: true }),
        ["piezas"] => list_pieces(args, None),
        ["piezas", name] => list_pieces(args, Some(name)),
        ["validar", file] => validate(args, file),
        ["armar", file] => assemble(args, file),
        ["proponer", file] => propose(args, file),
        ["propuestas"] => list_proposals(args),
        ["mapa"] => map(args, None),
        ["mapa", folder] => map(args, Some(folder)),
        ["estructura", file] => show_structure(args, file),
        ["arquitectura"] => show_architecture(args),
        ["init"] => prepare_project(args),
        ["mudar"] => relocate(args),
        ["actualizar"] => bring_new_version(args),
        ["estructura"] => Err(Failure::Usage("Falta el archivo: `ai-orchestra estructura src/main.rs`.".into())),
        ["validar" | "armar" | "proponer"] => Err(Failure::Usage(format!("Falta el archivo: `ai-orchestra {} archivo.md`.", order[0]))),
        ["init" | "mudar" | "actualizar" | "propuestas" | "arquitectura", ..] => {
            Err(Failure::Usage(format!("`{}` no recibe datos.", order[0])))
        }
        ["piezas" | "validar" | "armar" | "proponer" | "mapa" | "estructura", ..] => {
            Err(Failure::Usage(format!("`{}` recibe un solo dato.", order[0])))
        }
        [other, ..] => Err(Failure::Usage(format!("No conozco la orden `{other}`."))),
    }
}

/// The given one, or the closest folder upwards with a notebook or a repository.
fn project_root(args: &Args, from: &Path) -> Result<Option<PathBuf>, Failure> {
    if let Some(p) = &args.project {
        return p.is_dir().then(|| Some(p.clone())).ok_or_else(|| Failure::Other(format!("No encuentro la carpeta «{}».", p.display())));
    }
    let from = from.canonicalize()?;
    let with = |found: fn(&Path) -> bool| from.ancestors().find(|a| found(a)).map(Path::to_path_buf);
    Ok(with(places::is_project).or_else(|| with(|a| a.join(".git").exists())))
}

fn personal_folder() -> Result<PathBuf, Failure> {
    Personal::default_folder().ok_or_else(|| Failure::Other("No encuentro tu carpeta personal.".into()))
}

fn notebooks(args: &Args) -> Result<Notebooks, Failure> {
    Ok(Notebooks::open(personal_folder()?, project_root(args, Path::new("."))?.as_deref()))
}

fn read(file: &str) -> Result<String, Failure> {
    let mut text = String::new();
    let result =
        if file == "-" { std::io::stdin().read_to_string(&mut text).map(|_| ()) } else { std::fs::read_to_string(file).map(|t| text = t) };
    result.map(|()| text).map_err(|e| {
        Failure::Other(match e.kind() {
            ErrorKind::NotFound => format!("No encuentro el archivo «{file}»."),
            ErrorKind::InvalidData => format!("«{file}» no es un archivo de texto."),
            _ => format!("No pude leer «{file}»: {e}"),
        })
    })
}

fn pending_moves(args: &Args) -> Result<Vec<Move>, Failure> {
    let personal = data_folder().and_then(|d| places::pending(Origin::Personal, &d));
    let project = project_root(args, Path::new("."))?.and_then(|r| places::pending(Origin::Project, &r));
    Ok(personal.into_iter().chain(project).collect())
}

fn whose(o: Origin) -> &'static str {
    match o {
        Origin::Personal => "tu carpeta personal",
        Origin::Project => "la carpeta de este proyecto",
    }
}

/// `None` if there is no person to answer: then nothing is written.
fn ask(question: &str) -> Result<Option<bool>, Failure> {
    if !std::io::stdin().is_terminal() || !std::io::stdout().is_terminal() {
        return Ok(None);
    }
    print!("{question} [s/N] ");
    std::io::stdout().flush()?;
    let mut answer = String::new();
    std::io::stdin().read_line(&mut answer)?;
    Ok(Some(matches!(answer.trim().to_lowercase().as_str(), "s" | "si" | "sí")))
}

/// Shows where each file would go, and moves them only if a person accepts.
fn relocate(args: &Args) -> Result<Answer, Failure> {
    let moves = pending_moves(args)?;
    let data = json!({ "carpetas": moves.iter().map(|m| json!({
        "carpeta": if m.whose == Origin::Personal { "personal" } else { "proyecto" }, "base": m.base, "impedimento": m.blocked,
        "archivos": m.files.iter().map(|f| json!({ "de": f.from, "a": f.to })).collect::<Vec<_>>(),
    })).collect::<Vec<_>>() });
    let ok = moves.iter().all(|m| m.blocked.is_none());
    if args.json {
        return Ok(Answer { text: String::new(), data, ok });
    }
    for m in &moves {
        println!("Es {}, en {}\n", whose(m.whose), m.base.display());
        for f in &m.files {
            println!("  {}\n    → {}", f.from, f.to);
        }
        if let Some(why) = &m.blocked {
            println!("\n{why}\n");
            continue;
        }
        println!("\nLos textos no cambian. La carpeta anterior se borra al final, cuando todo quedó igual en la nueva.");
        println!(
            "{}\n",
            match ask("¿Mudo estos archivos?")? {
                None => "No moví nada. Para hacerlo, una persona ejecuta `ai-orchestra mudar` en una terminal y acepta.".into(),
                Some(false) => "No moví nada. Todo sigue abriendo como antes.".into(),
                Some(true) => {
                    places::accept(m)?;
                    let left = places::pending(m.whose, &m.base).and_then(|m| m.blocked);
                    left.unwrap_or_else(|| "Listo. Quedó todo en su lugar.".into())
                }
            }
        );
    }
    let text = if moves.is_empty() { "No hay nada que mudar.\n".into() } else { String::new() };
    Ok(Answer { text, data, ok })
}

/// Shows what the new version changes, and installs it only if a person accepts.
fn bring_new_version(args: &Args) -> Result<Answer, Failure> {
    let this = Version::this();
    let last = update::latest().map_err(Failure::Other)?;
    let newer = last > this;
    let changes = if newer { update::changes(this, last) } else { String::new() };
    let blocked = newer.then(|| update::blocked(last)).flatten();
    if args.json {
        let data = json!({
            "version": this.to_string(), "ultima": last.to_string(), "hay_nueva": newer, "cambios": changes,
            "pagina": last.page(), "impedimento": blocked,
        });
        return Ok(Answer { text: String::new(), data, ok: true });
    }
    let done = if !newer {
        format!("Tienes la {this}. En GitHub no hay una más nueva.")
    } else {
        println!("Tienes la {this} y ya está la {last}.\n");
        println!("{}\n", if changes.is_empty() { format!("Qué cambia: {}", last.page()) } else { changes });
        match blocked {
            Some(why) => why,
            None => match ask(&format!("¿Descargo la {last} de GitHub y la instalo?"))? {
                None => "No instalé nada. Para hacerlo, una persona ejecuta `ai-orchestra actualizar` en una terminal y acepta.".into(),
                Some(false) => format!("No instalé nada. Sigues con la {this}."),
                Some(true) => {
                    update::install(last).map_err(Failure::Other)?;
                    format!(
                        "\nPasaste de la {this} a la {last}. Tus prompts y piezas no cambiaron. Si la ventana está abierta, ciérrala y vuelve a abrirla."
                    )
                }
            },
        }
    };
    Ok(Answer { text: done + "\n", data: Value::Null, ok: true })
}

/// Shows what it found and every file whole, and writes them only if a person accepts.
fn prepare_project(args: &Args) -> Result<Answer, Failure> {
    let here = Path::new(".");
    let root = project_root(args, here)?.map_or_else(|| here.canonicalize(), |r| r.canonicalize())?;
    let project = Project::open(&root)?;
    let plan = prepare::plan(&project)?;
    let data = json!({
        "proyecto": project.name(),
        "encontrado": plan.findings.iter().map(|f| json!({ "que": f.label, "valor": f.value, "origen": f.source, "falta": f.missing })).collect::<Vec<_>>(),
        "archivos": plan.files.iter().map(|f| json!({ "ruta": f.path, "nuevo": f.current.is_none(), "texto": f.text, "lineas_nuevas": f.added.iter().map(|n| n + 1).collect::<Vec<_>>() })).collect::<Vec<_>>(),
        "avisos": plan.notes, "impedimento": plan.blocked, "encargo": plan.assignment,
    });
    if args.json {
        return Ok(Answer { text: String::new(), data, ok: true });
    }
    println!("{}, en {}\n\nLo que encontré", project.name(), root.display());
    for f in &plan.findings {
        println!("  {}: {}{}", f.label, f.value, if f.source.is_empty() { String::new() } else { format!(" ({})", f.source) });
    }
    if !plan.notes.is_empty() {
        println!("\nAntes de seguir\n{}", plan.notes.iter().map(|n| format!("  {n}")).collect::<Vec<_>>().join("\n"));
    }
    for f in &plan.files {
        println!("\n{}", whole(f));
    }
    let done = match (&plan.blocked, plan.files.is_empty()) {
        (Some(why), _) => why.clone(),
        (None, true) => "No hay nada que escribir: el proyecto ya está preparado.".into(),
        (None, false) => match ask(&format!("¿{}?", plan.action))? {
            None => "No escribí nada. Para hacerlo, una persona ejecuta `ai-orchestra init` en una terminal y acepta.".into(),
            Some(false) => "No escribí nada.".into(),
            Some(true) => {
                prepare::accept(&root, &plan.files)?;
                format!("Listo. Escribí {}.", plan.files.iter().map(|f| f.path.as_str()).collect::<Vec<_>>().join(", "))
            }
        },
    };
    println!("\n{done}");
    if let (Some(text), None) = (&plan.assignment, &plan.blocked) {
        println!("\nLo que falta pide criterio. Copia este encargo y pégalo a tu agente:\n\n{text}");
    }
    Ok(Answer { text: String::new(), data, ok: plan.blocked.is_none() })
}

/// The complete file. If it already exists, `+` marks what is new.
fn whole(f: &PlannedFile) -> String {
    let mark = |(n, l): (usize, &str)| match (f.current.is_some(), f.added.contains(&n)) {
        (false, _) => format!("  | {l}"),
        (true, true) => format!("+ | {l}"),
        (true, false) => format!("  | {l}"),
    };
    let text = f.text.lines().enumerate().map(mark).map(|l| l.trim_end().to_string()).collect::<Vec<_>>().join("\n");
    format!("{} ({}): {}\n{text}", f.path, f.change.to_lowercase(), f.about)
}

fn list_pieces(args: &Args, name: Option<&str>) -> Result<Answer, Failure> {
    let mut pieces = notebooks(args)?.pieces();
    pieces.retain(|s| !s.overridden && name.is_none_or(|n| s.name == n));
    pieces.sort_by(|a, b| a.name.cmp(&b.name));
    if let (Some(n), true) = (name, pieces.is_empty()) {
        return Err(Failure::Other(format!("No existe la pieza `{n}`. Usa `ai-orchestra piezas` para ver las que hay.")));
    }
    Ok(Answer {
        text: pieces.iter().map(describe).collect::<Vec<_>>().join("\n"),
        data: json!({ "piezas": pieces.iter().map(piece_data).collect::<Vec<_>>() }),
        ok: pieces.iter().all(|s| s.content.is_ok()),
    })
}

fn place(o: Origin) -> &'static str {
    match o {
        Origin::Personal => "personal",
        Origin::Project => "del proyecto",
    }
}

fn describe(s: &Stored<Piece>) -> String {
    let head = format!("{} ({})", s.name, place(s.origin));
    let p = match &s.content {
        Ok(p) => p,
        Err(errors) => return format!("{head}: tiene errores y no se puede usar\n{}", lines(errors, "  ")),
    };
    let options: String =
        p.options.iter().map(|o| format!("  {}: {}\n", o.name, describe_option(o, p.primary.as_ref() == Some(&o.name)))).collect();
    let example: String = p.example_block().lines().map(|l| format!("  {l}\n")).collect();
    let purpose = p.purpose.as_ref().map(|p| format!("  Qué es: {p}\n")).unwrap_or_default();
    format!("{head}: {}\n{purpose}{options}{example}", p.description)
}

fn describe_option(o: &OptionSpec, primary: bool) -> String {
    let kind = match o.kind {
        OptionKind::Text => "un texto".into(),
        OptionKind::LongText => "un texto largo".into(),
        OptionKind::Number => format!("un número {}", o.range()).trim_end().to_string(),
        OptionKind::YesNo => "true o false".into(),
        OptionKind::One => format!("uno de {}", list_of(&o.values)),
        OptionKind::Several => format!("lista con algunos de {}", list_of(&o.values)),
        OptionKind::List => "lista de textos".into(),
    };
    let mut notes = vec![kind];
    if o.required {
        notes.push("obligatoria".into());
    }
    if let Some(v) = &o.initial {
        notes.push(format!("si no la pones: {}", v.written()));
    }
    if primary {
        notes.push("puede ir junto al nombre".into());
    }
    let label = o.label.to_lowercase();
    let label = if label == o.name.replace('_', " ") { String::new() } else { format!("{}; ", o.label) };
    label + &notes.join("; ")
}

fn piece_data(s: &Stored<Piece>) -> Value {
    let mut data = json!({ "nombre": s.name, "cuaderno": if s.origin == Origin::Project { "proyecto" } else { "personal" } });
    let extra = match &s.content {
        Err(errors) => json!({ "errores": diagnostics(errors) }),
        Ok(p) => json!({
            "descripcion": p.description,
            "proposito": p.purpose,
            "principal": p.primary,
            "ejemplo": p.example_block(),
            "opciones": p.options.iter().map(|o| json!({
                "nombre": o.name, "etiqueta": o.label, "tipo": o.kind.written(), "obligatoria": o.required,
                "minimo": o.min, "maximo": o.max, "valores": o.values, "inicial": o.initial,
            })).collect::<Vec<_>>(),
        }),
    };
    if let (Value::Object(a), Value::Object(b)) = (&mut data, extra) {
        a.extend(b);
    }
    data
}

fn lines(list: &[Diagnostic], indent: &str) -> String {
    list.iter().map(|d| format!("{indent}{d}\n")).collect()
}

fn diagnostics(list: &[Diagnostic]) -> Vec<Value> {
    list.iter().map(|d| json!({ "linea": d.line, "pieza": d.piece, "mensaje": d.message, "solucion": d.fix })).collect()
}

fn rejected(errors: &[Diagnostic]) -> Answer {
    Answer { text: lines(errors, ""), data: json!({ "valido": false, "errores": diagnostics(errors) }), ok: false }
}

fn validate(args: &Args, file: &str) -> Result<Answer, Failure> {
    let text = read(file)?;
    let library = notebooks(args)?.library();
    if is_piece(&text) {
        let (errors, warnings) = match Piece::parse(&text) {
            Ok(p) => (check_piece(&p, &library), p.warnings),
            Err(e) => (e, vec![]),
        };
        if !errors.is_empty() {
            return Ok(rejected(&errors));
        }
        let text = format!("La pieza está bien.\n{}", lines(&warnings, "Aviso: "));
        return Ok(Answer { text, data: json!({ "valido": true, "avisos": diagnostics(&warnings) }), ok: true });
    }
    Ok(match Prompt::parse(&text).and_then(|p| p.assemble(&library)) {
        Ok(a) => {
            let used = if a.pieces.is_empty() { "No usa piezas.".into() } else { format!("Usa: {}.", a.pieces.join(", ")) };
            Answer { text: format!("El prompt está bien. {used}\n"), data: json!({ "valido": true, "piezas": a.pieces }), ok: true }
        }
        Err(errors) => rejected(&errors),
    })
}

fn assemble(args: &Args, file: &str) -> Result<Answer, Failure> {
    let text = read(file)?;
    if is_piece(&text) {
        return Err(Failure::Other("Es una pieza, no un prompt. Para revisarla usa `ai-orchestra validar`.".into()));
    }
    let library = notebooks(args)?.library();
    match Prompt::parse(&text).and_then(|p| p.assemble(&library)) {
        Ok(a) => {
            let text = if args.only_text { a.plain } else { a.text };
            Ok(Answer { data: json!({ "valido": true, "texto": text, "piezas": a.pieces }), text, ok: true })
        }
        Err(errors) => {
            // The text goes to the output and the errors do not, so `armar > archivo` never saves them.
            if !args.json {
                eprint!("{}", lines(&errors, ""));
            }
            Ok(Answer { text: String::new(), ..rejected(&errors) })
        }
    }
}

/// Both trays, from the project where the user is, if there is one.
fn with_tray<T>(args: &Args, action: impl FnOnce(&Tray) -> Result<T, Failure>) -> Result<T, Failure> {
    let project = project_root(args, Path::new("."))?.map(|r| Project::open(&r)).transpose()?;
    let notebooks = Notebooks::open(personal_folder()?, project.as_ref().map(Project::root));
    action(&Tray::new(&notebooks, project.as_ref()))
}

/// Never changes the original: a person compares and decides.
fn propose(args: &Args, file: &str) -> Result<Answer, Failure> {
    let Some(reason) = args.reason.as_deref().filter(|r| !r.trim().is_empty()) else {
        return Err(Failure::Usage("Falta decir por qué: `--motivo \"…\"`.".into()));
    };
    let text = read(file)?;
    let author = args.author.as_deref().unwrap_or_default();
    let new = NewProposal { file, target: args.target.as_deref(), text: &text, author, reason };
    with_tray(args, |tray| {
        Ok(match tray.propose(&new) {
            Ok(p) => {
                let where_ = if p.tray == Origin::Project { "del proyecto" } else { "personal" };
                let anonymous =
                    if p.author.is_empty() { "No dijiste quién eres; la próxima vez agrega `--autor \"tu nombre\"`.\n" } else { "" };
                let text = format!(
                    "Está en la bandeja {where_}: {}, «{}».\nNo cambié el original. Una persona lo revisa en AI Orchestra, en Propuestas.\n{anonymous}",
                    p.action.to_lowercase(),
                    p.title
                ) + &breaks(&p, "");
                Answer { text, data: json!({ "valido": true, "propuesta": proposal_data(&p) }), ok: true }
            }
            Err(Error::Invalid(errors)) => rejected(&errors),
            Err(e) => return Err(e.into()),
        })
    })
}

/// What would stop working, so whoever proposes it can fix that too.
fn breaks(p: &Proposal, indent: &str) -> String {
    let line = |b: &Broken| format!("{indent}Aviso: si se acepta, deja de funcionar {}. {}\n", named(b), b.error);
    p.breaks.iter().map(line).collect()
}

fn named(b: &Broken) -> String {
    format!("{} «{}»", if b.kind == Kind::Prompt { "el prompt" } else { "la pieza" }, b.title)
}

fn proposal_data(p: &Proposal) -> Value {
    json!({
        "nombre": p.id, "bandeja": if p.tray == Origin::Project { "proyecto" } else { "personal" }, "titulo": p.title, "que_hace": p.action,
        "archivo": p.path, "autor": p.author, "motivo": p.reason, "cambios": p.changes, "errores": diagnostics(&p.errors),
        "deja_de_funcionar": p.breaks.iter().map(|b| json!({ "que": named(b), "error": diagnostics(std::slice::from_ref(&b.error))[0] })).collect::<Vec<_>>(), "cambio_por_fuera": p.outdated,
    })
}

fn list_proposals(args: &Args) -> Result<Answer, Failure> {
    let (list, elsewhere) = with_tray(args, |tray| Ok(tray.list()))?;
    let describe = |p: &Proposal| {
        let state = match (p.errors.first(), p.outdated) {
            (Some(e), _) => format!("tiene errores. {e}"),
            (None, true) => "el archivo cambió después de proponerla".into(),
            (None, false) => "espera a que una persona la revise".into(),
        };
        let author = if p.author.is_empty() { "no lo dice" } else { &p.author };
        format!("{}: {}\n  Archivo: {}\n  Quién: {author}\n  Por qué: {}\n  Estado: {state}\n", p.title, p.action, p.path, p.reason)
            + &breaks(p, "  ")
    };
    let mut text = if list.is_empty() { "No hay propuestas.\n".into() } else { list.iter().map(describe).collect::<Vec<_>>().join("\n") };
    if elsewhere > 0 {
        text.push_str(&format!("\nPara otros proyectos: {elsewhere}.\n"));
    }
    Ok(Answer {
        text,
        data: json!({ "propuestas": list.iter().map(proposal_data).collect::<Vec<_>>(), "de_otros_proyectos": elsewhere }),
        ok: true,
    })
}

fn show_architecture(args: &Args) -> Result<Answer, Failure> {
    let here = Path::new(".");
    let root = project_root(args, here)?.map_or_else(|| here.canonicalize(), |r| r.canonicalize())?;
    let v = architecture::view(&Project::open(&root)?)?;
    if !v.errors.is_empty() {
        return Ok(rejected(&v.errors));
    }
    let text = match &v.drawing {
        Some(a) => a.text.clone(),
        None => format!("Este proyecto todavía no tiene diagrama de arquitectura. Así se hace:\n\n{}", v.assignment),
    };
    Ok(Answer {
        text,
        data: json!({ "arquitectura": v.drawing.map(|a| json!({
        "archivo": a.path, "autor": a.author, "fecha": a.date, "cambiaron": a.outdated, "texto": a.text,
    })), "encargo": v.assignment }),
        ok: true,
    })
}

fn show_structure(args: &Args, file: &str) -> Result<Answer, Failure> {
    let path = Path::new(file);
    if !path.is_file() {
        return Err(Failure::Other(format!("No encuentro el archivo «{file}».")));
    }
    let real = path.canonicalize()?;
    let folder = real.parent().unwrap_or(&real);
    let root = project_root(args, folder)?.map_or_else(|| Ok(folder.to_path_buf()), |r| r.canonicalize())?;
    let inside = real.strip_prefix(&root).map_err(|_| Failure::Other("Ese archivo está fuera del proyecto.".into()))?;
    let inside = inside.components().map(|c| c.as_os_str().to_string_lossy()).collect::<Vec<_>>().join("/");
    let s = Project::to_read(&root)?.structure(&inside)?;
    let list = if s.symbols.is_empty() { "No declara clases, funciones ni valores.\n".into() } else { s.text() };
    let more = if s.cut { "Hay más: solo salen las primeras.\n" } else { "" };
    Ok(Answer {
        text: format!("{inside}\nLínea; + todos, # las que heredan, ~ el paquete, - nadie más; qué es y cómo se llama\n\n{list}{more}"),
        data: json!({ "archivo": inside, "estructura": s.symbols.iter().map(symbol_data).collect::<Vec<_>>(), "hay_mas": s.cut }),
        ok: true,
    })
}

fn symbol_data(s: &Symbol) -> Value {
    json!({
        "linea": s.line, "que_es": s.kind.word(), "visibilidad": s.visibility, "nombre": s.label,
        "contiene": s.children.iter().map(symbol_data).collect::<Vec<_>>(),
    })
}

fn map(args: &Args, folder: Option<&str>) -> Result<Answer, Failure> {
    let start = folder.map(PathBuf::from).unwrap_or_else(|| args.project.clone().unwrap_or(".".into()));
    if !start.is_dir() {
        return Err(Failure::Other(format!("No encuentro la carpeta «{}».", start.display())));
    }
    let root = project_root(args, &start)?.map_or_else(|| start.canonicalize(), |r| r.canonicalize())?;
    let inside = start.canonicalize()?;
    let inside = inside.strip_prefix(&root).map_err(|_| Failure::Other("Esa carpeta está fuera del proyecto.".into()))?;
    let folder = inside.components().map(|c| c.as_os_str().to_string_lossy()).collect::<Vec<_>>().join("/");
    let project = Project::open(&root)?;
    let permissions = Personal::open(personal_folder()?).permissions();
    let received = instructions(&project, &folder, &permissions);
    let when = |w: &When| match w {
        When::AtStart => json!("al iniciar"),
        When::OnTouch(paths) => json!({ "al_tocar": paths }),
        When::OnEnter(folder) => json!({ "al_trabajar_en": folder }),
    };
    let within = |path: &str| folder.is_empty() || path == folder || path.starts_with(&format!("{folder}/"));
    let data = json!({
        "proyecto": project.name(),
        "carpeta": folder,
        "instrucciones": received.items.iter().map(|i| json!({ "ruta": i.path, "cuando": when(&i.when), "importada_por": i.imported_by })).collect::<Vec<_>>(),
        "archivos": project.files.values().filter(|f| within(&f.path)).map(|f| json!({ "ruta": f.path, "tipo": f.kind })).collect::<Vec<_>>(),
        "problemas": project.issues.iter().filter(|i| within(&i.path)).map(|i| json!({
            "ruta": i.path, "linea": i.line, "gravedad": if i.severity == Severity::Error { "error" } else { "aviso" }, "mensaje": i.message, "solucion": i.fix,
        })).collect::<Vec<_>>(),
    });
    Ok(Answer { text: outline::outline(&project, &folder, &permissions), data, ok: true })
}
