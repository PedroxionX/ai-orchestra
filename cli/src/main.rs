//! The terminal command, meant for agents as much as for people. All the rules are in the core.

mod update;

use app_core::architecture;
use app_core::claude::{When, instructions};
use app_core::language::{self, Language};
use app_core::model::{Error, Severity, Visibility};
use app_core::notebook::{
    Broken, Diagnostic, Kind, NewProposal, Notebooks, OfferedPiece, OptionKind, OptionSpec, Origin, Piece, Prompt, Proposal, Stored, Tray,
    check_piece, is_piece, list_of,
};
use app_core::personal::{Personal, data_folder};
use app_core::places::{self, Move};
use app_core::prepare::{self, PlannedFile};
use app_core::structure::Symbol;
use app_core::{Project, outline};
use serde_json::{Value, json};
use server::{Server, Visitor};
use std::io::{ErrorKind, IsTerminal, Read, Write};
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use update::Version;

const HELP: &str = "\
Builds prompts from reusable pieces and shows what an agent knows about a project.
Nothing is changed unless a person accepts it.

  ai-orchestra pieces [name]        The pieces and their options, personal ones included
  ai-orchestra validate file.md     Says whether a prompt or a piece is right and, if not, what to fix
  ai-orchestra build file.md        The final text of a prompt, with each part in its tag
  ai-orchestra propose file.md --reason \"…\"
                                    Leaves a change in the tray without touching the original; a person decides
  ai-orchestra proposals            What is in the tray, who proposed it and why
  ai-orchestra map [folder]         What a folder holds and which instructions an agent gets there
  ai-orchestra structure file       What a code file declares, with its line and who can use it
  ai-orchestra architecture         The parts of the project and how they talk; if there is no diagram, how to make it
  ai-orchestra web [folder]         The same as the window, in a browser of this computer; it only opens projects in that folder
  ai-orchestra devices              The devices that can come in with `web --devices`; `devices remove \"name\"` takes one out
  ai-orchestra init                 Prepares the project, if you accept: a guide to start from and an index of where to work
  ai-orchestra migrate              Moves folders with the earlier name to the new one, if you accept
  ai-orchestra update               Looks for a new version on GitHub, says what changes and installs it, if you accept

  --plain                           For build: without tags
  --author \"name\"                 For propose: who does it
  --reason \"…\"                    For propose: why
  --target file                     For propose: what it changes, if the name doesn't say it: contexto/arquitectura.md
  --lang es|en                      For init: the language of what it writes in the project; it's saved in its settings
  --port number                     For web: 4180 if not given
  --devices                         For web: also from your other devices, through Tailscale; you accept each one here, once
  --json                            The answer as data
  --project folder                  The project; otherwise, it's looked for from where you are
  --version                         Which version it is
  --help                            This text

With - instead of a file, it's read from the input.
Exits with 0 if everything is right, 1 if there is something to fix and 2 if the command isn't understood.
";

/// What each command was called before, for whoever follows an old guide.
const RENAMED: [(&str, &str); 15] = [
    ("piezas", "pieces"),
    ("validar", "validate"),
    ("armar", "build"),
    ("proponer", "propose"),
    ("propuestas", "proposals"),
    ("mapa", "map"),
    ("estructura", "structure"),
    ("arquitectura", "architecture"),
    ("mudar", "migrate"),
    ("ayuda", "help"),
    ("--solo-texto", "--plain"),
    ("--autor", "--author"),
    ("--motivo", "--reason"),
    ("--para", "--target"),
    ("--proyecto", "--project"),
];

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
    language: Option<Language>,
    port: Option<u16>,
    devices: bool,
}

fn main() -> ExitCode {
    language::speak(Language::English);
    let args = match read_args(std::env::args().skip(1)) {
        Ok(a) => a,
        Err(message) => return fail(false, Failure::Usage(message)),
    };
    let json = args.json;
    if !json && !matches!(args.order.first().map(String::as_str), None | Some("help" | "version" | "migrate" | "update")) {
        for m in pending_moves(&args).unwrap_or_default() {
            eprintln!(
                "{}",
                m.blocked.unwrap_or_else(|| format!("Using {} with its earlier name. To move it: `ai-orchestra migrate`.", whose(m.whose)))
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
        Failure::Usage(m) => (format!("{m} Run `ai-orchestra help` to see the commands."), 2),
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
            "--plain" => args.only_text = true,
            "--project" => args.project = Some(list.next().ok_or("--project needs a folder.")?.into()),
            "--author" => args.author = Some(list.next().ok_or("--author needs a name.")?),
            "--reason" => args.reason = Some(list.next().ok_or("--reason needs a text.")?),
            "--target" => args.target = Some(list.next().ok_or("--target needs a file.")?),
            "--lang" => {
                let code = list.next().unwrap_or_default();
                args.language = Some(Language::parse(&code).ok_or("--lang needs a language: es or en.")?);
            }
            "--devices" => args.devices = true,
            "--port" => args.port = Some(list.next().and_then(|n| n.parse().ok()).ok_or("--port needs a number, such as 4180.")?),
            "-V" | "--version" => args.order = vec!["version".into()],
            "-h" | "--help" => args.order = vec!["help".into()],
            other if other.starts_with("--") => return Err(unknown("option", other)),
            _ => args.order.push(a),
        }
    }
    Ok(args)
}

fn run(args: &Args) -> Result<Answer, Failure> {
    let order: Vec<&str> = args.order.iter().map(String::as_str).collect();
    if args.only_text && order.first() != Some(&"build") {
        return Err(Failure::Usage("`--plain` only works with `build`.".into()));
    }
    let proposing = [&args.author, &args.reason, &args.target].iter().any(|x| x.is_some());
    if proposing && order.first() != Some(&"propose") {
        return Err(Failure::Usage("`--author`, `--reason` and `--target` only work with `propose`.".into()));
    }
    if args.language.is_some() && order.first() != Some(&"init") {
        return Err(Failure::Usage("`--lang` only works with `init`.".into()));
    }
    if args.port.is_some() && order.first() != Some(&"web") {
        return Err(Failure::Usage("`--port` only works with `web`.".into()));
    }
    if args.devices && order.first() != Some(&"web") {
        return Err(Failure::Usage("`--devices` only works with `web`.".into()));
    }
    match order[..] {
        ["version"] => {
            let version = env!("CARGO_PKG_VERSION");
            Ok(Answer { text: format!("ai-orchestra {version}\n"), data: json!({ "version": version }), ok: true })
        }
        [] | ["help"] => Ok(Answer { text: HELP.into(), data: json!({ "help": HELP }), ok: true }),
        ["pieces"] => list_pieces(args, None),
        ["pieces", name] => list_pieces(args, Some(name)),
        ["validate", file] => validate(args, file),
        ["build", file] => assemble(args, file),
        ["propose", file] => propose(args, file),
        ["proposals"] => list_proposals(args),
        ["map"] => map(args, None),
        ["map", folder] => map(args, Some(folder)),
        ["structure", file] => show_structure(args, file),
        ["architecture"] => show_architecture(args),
        ["web"] => serve(args, None),
        ["web", folder] => serve(args, Some(folder)),
        ["devices"] => list_devices(),
        ["devices", "remove", name] => remove_device(name),
        ["devices", ..] => Err(Failure::Usage("To take one out: `ai-orchestra devices remove \"name\"`.".into())),
        ["init"] => prepare_project(args),
        ["migrate"] => relocate(args),
        ["update"] => bring_new_version(args),
        ["structure"] => Err(Failure::Usage("It needs a file: `ai-orchestra structure src/main.rs`.".into())),
        ["validate" | "build" | "propose"] => Err(Failure::Usage(format!("It needs a file: `ai-orchestra {} file.md`.", order[0]))),
        ["init" | "migrate" | "update" | "proposals" | "architecture", ..] => {
            Err(Failure::Usage(format!("`{}` takes no arguments.", order[0])))
        }
        ["pieces" | "validate" | "build" | "propose" | "map" | "structure" | "web", ..] => {
            Err(Failure::Usage(format!("`{}` takes a single argument.", order[0])))
        }
        [other, ..] => Err(Failure::Usage(unknown("command", other))),
    }
}

const PORT: u16 = 4180;

/// Prints the link and answers until the person closes it.
fn serve(args: &Args, folder: Option<&str>) -> Result<Answer, Failure> {
    let (within, is_project) = match folder.map(PathBuf::from) {
        Some(f) if !f.is_dir() => return Err(Failure::Other(format!("There is no folder `{}`.", f.display()))),
        Some(f) => (f.clone(), places::is_project(&f) || f.join(".git").exists()),
        None => project_root(args, Path::new("."))?.map_or_else(|| (PathBuf::from("."), false), |root| (root, true)),
    };
    if !server::has_ui() {
        return Err(Failure::Other("This copy was compiled without the screen. Run `npm run build` in `ui/` and compile it again.".into()));
    }
    let data = data_folder().ok_or_else(|| Failure::Other("Can't find your personal folder.".into()))?;
    let port = args.port.unwrap_or(PORT);
    let ask = args.devices.then(|| -> server::Ask { Box::new(accept_device) });
    let server = Server::new(data, &within, is_project, port, ask).map_err(|e| match e.kind() {
        ErrorKind::AddrInUse => {
            Failure::Other(format!("Port {port} is taken. Close what uses it or pick another one: `ai-orchestra web --port {}`.", port ^ 1))
        }
        _ => e.into(),
    })?;
    let (link, within) = (server.link(), server.within().display());
    if args.json {
        println!("{:#}", json!({ "url": link, "folder": within.to_string() }));
    } else {
        println!(
            "AI Orchestra is ready. Open this link:\n\n  {link}\n\nThe link only works on this computer, and it only opens projects in {within}.\n\
             It has the key, so don't share it. To close it: Ctrl+C."
        );
    }
    if args.devices {
        share(port);
    }
    // From here on, the messages are for the screen.
    language::speak(Language::Spanish);
    server.run()?;
    Ok(Answer { text: String::new(), data: Value::Null, ok: true })
}

/// Tailscale does it in the foreground: the same Ctrl+C ends both, and then nothing stays shared.
/// What it says, such as the address or what is missing, goes to the terminal as it is.
fn share(port: u16) {
    eprintln!("\nFor your other devices, Tailscale says:\n");
    std::thread::spawn(move || {
        let run = std::process::Command::new("tailscale").args(["serve", &port.to_string()]).stdin(std::process::Stdio::null()).status();
        let why = match run {
            Err(e) if e.kind() == ErrorKind::NotFound => "Tailscale isn't installed. Get it from https://tailscale.com/download, here and on the other device, and sign in with the same account on both.".into(),
            Err(e) => format!("Tailscale can't be started: {e}."),
            Ok(_) => "Tailscale stopped.".into(),
        };
        eprintln!("{why}\nOther devices can't come in. This computer still can.");
    });
}

/// Only a person at this terminal can say yes.
fn accept_device(v: &Visitor) -> bool {
    println!("\n{} wants to come in, with the account {}.\nIt must show this number: {}", v.name, v.user, v.number);
    let Ok(Some(yes)) = ask("Let it in?") else {
        eprintln!("There is no person here to accept it, so it stays out.");
        return false;
    };
    println!("{}", if yes { "It can come in from now on. To take it out: `ai-orchestra devices`." } else { "It stays out." });
    yes
}

fn list_devices() -> Result<Answer, Failure> {
    let devices = Personal::open(personal_folder()?).state.devices;
    let list: String = devices.iter().map(|d| format!("{} ({})\n", d.name, d.user)).collect();
    Ok(Answer {
        text: if devices.is_empty() { "No other device can come in.\n".into() } else { list },
        data: json!({ "devices": devices.iter().map(|d| json!({ "name": d.name, "user": d.user, "added_at": d.added_at })).collect::<Vec<_>>() }),
        ok: true,
    })
}

fn remove_device(name: &str) -> Result<Answer, Failure> {
    let mut personal = Personal::open(personal_folder()?);
    if !personal.remove_device(name) {
        return Err(Failure::Other(format!("There is no device `{name}`. To see them: `ai-orchestra devices`.")));
    }
    personal.save()?;
    Ok(Answer { text: format!("`{name}` can't come in anymore.\n"), data: json!({ "removed": name }), ok: true })
}

fn unknown(what: &str, name: &str) -> String {
    let now = RENAMED.iter().find(|(before, _)| *before == name).map(|(_, now)| format!(" It's now `{now}`."));
    format!("Unknown {what} `{name}`.{}", now.unwrap_or_default())
}

/// The given one, or the closest folder upwards with a notebook or a repository.
fn project_root(args: &Args, from: &Path) -> Result<Option<PathBuf>, Failure> {
    if let Some(p) = &args.project {
        return p.is_dir().then(|| Some(p.clone())).ok_or_else(|| Failure::Other(format!("There is no folder `{}`.", p.display())));
    }
    let from = from.canonicalize()?;
    let with = |found: fn(&Path) -> bool| from.ancestors().find(|a| found(a)).map(Path::to_path_buf);
    Ok(with(places::is_project).or_else(|| with(|a| a.join(".git").exists())))
}

fn personal_folder() -> Result<PathBuf, Failure> {
    Personal::default_folder().ok_or_else(|| Failure::Other("Can't find your personal folder.".into()))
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
            ErrorKind::NotFound => format!("There is no file `{file}`."),
            ErrorKind::InvalidData => format!("`{file}` isn't a text file."),
            _ => format!("Couldn't read `{file}`: {e}"),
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
        Origin::Personal => "your personal folder",
        Origin::Project => "this project's folder",
    }
}

/// `None` if there is no person to answer: then nothing is written.
fn ask(question: &str) -> Result<Option<bool>, Failure> {
    if !std::io::stdin().is_terminal() || !std::io::stdout().is_terminal() {
        return Ok(None);
    }
    print!("{question} [y/N] ");
    std::io::stdout().flush()?;
    let mut answer = String::new();
    std::io::stdin().read_line(&mut answer)?;
    Ok(Some(matches!(answer.trim().to_lowercase().as_str(), "y" | "yes")))
}

/// Shows where each file would go, and moves them only if a person accepts.
fn relocate(args: &Args) -> Result<Answer, Failure> {
    let moves = pending_moves(args)?;
    let data = json!({ "folders": moves.iter().map(|m| json!({
        "folder": if m.whose == Origin::Personal { "personal" } else { "project" }, "base": m.base, "blocked": m.blocked,
        "files": m.files.iter().map(|f| json!({ "from": f.from, "to": f.to })).collect::<Vec<_>>(),
    })).collect::<Vec<_>>() });
    let ok = moves.iter().all(|m| m.blocked.is_none());
    if args.json {
        return Ok(Answer { text: String::new(), data, ok });
    }
    for m in &moves {
        println!("It's {}, in {}\n", whose(m.whose), m.base.display());
        for f in &m.files {
            println!("  {}\n    → {}", f.from, f.to);
        }
        if let Some(why) = &m.blocked {
            println!("\n{why}\n");
            continue;
        }
        println!("\nThe texts don't change. The earlier folder is deleted at the end, once everything is the same in the new one.");
        println!(
            "{}\n",
            match ask("Move these files?")? {
                None => "Nothing was moved. To do it, a person runs `ai-orchestra migrate` in a terminal and accepts.".into(),
                Some(false) => "Nothing was moved. Everything still opens as before.".into(),
                Some(true) => {
                    places::accept(m)?;
                    let left = places::pending(m.whose, &m.base).and_then(|m| m.blocked);
                    left.unwrap_or_else(|| "Done. Everything is in its place.".into())
                }
            }
        );
    }
    let text = if moves.is_empty() { "There is nothing to move.\n".into() } else { String::new() };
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
            "version": this.to_string(), "latest": last.to_string(), "newer": newer, "changes": changes,
            "page": last.page(), "blocked": blocked,
        });
        return Ok(Answer { text: String::new(), data, ok: true });
    }
    let done = if !newer {
        format!("You have {this}. There is no newer one on GitHub.")
    } else {
        println!("You have {this}, and {last} is out.\n");
        println!("{}\n", if changes.is_empty() { format!("What changes: {}", last.page()) } else { changes });
        match blocked {
            Some(why) => why,
            None => match ask(&format!("Download {last} from GitHub and install it?"))? {
                None => "Nothing was installed. To do it, a person runs `ai-orchestra update` in a terminal and accepts.".into(),
                Some(false) => format!("Nothing was installed. You still have {this}."),
                Some(true) => {
                    update::install(last).map_err(Failure::Other)?;
                    format!(
                        "\nUpdated from {this} to {last}. Your prompts and pieces didn't change. If the window is open, close it and open it again."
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
    let plan = prepare::plan(&project, args.language)?;
    let data = json!({
        "project": project.name(),
        "language": args.language.unwrap_or(project.language()).code(),
        "found": plan.findings.iter().map(|f| json!({ "what": f.label, "value": f.value, "source": f.source, "missing": f.missing })).collect::<Vec<_>>(),
        "files": plan.files.iter().map(|f| json!({ "path": f.path, "new": f.current.is_none(), "text": f.text, "new_lines": f.added.iter().map(|n| n + 1).collect::<Vec<_>>() })).collect::<Vec<_>>(),
        "notes": plan.notes, "blocked": plan.blocked, "assignment": plan.assignment,
    });
    if args.json {
        return Ok(Answer { text: String::new(), data, ok: true });
    }
    println!("{}, in {}\n\nWhat was found", project.name(), root.display());
    for f in &plan.findings {
        println!("  {}: {}{}", f.label, f.value, if f.source.is_empty() { String::new() } else { format!(" ({})", f.source) });
    }
    if !plan.notes.is_empty() {
        println!("\nBefore going on\n{}", plan.notes.iter().map(|n| format!("  {n}")).collect::<Vec<_>>().join("\n"));
    }
    for f in &plan.files {
        println!("\n{}", whole(f));
    }
    let done = match (&plan.blocked, plan.files.is_empty()) {
        (Some(why), _) => why.clone(),
        (None, true) => "There is nothing to write: the project is already prepared.".into(),
        (None, false) => match ask(&format!("{}?", plan.action))? {
            None => "Nothing was written. To do it, a person runs `ai-orchestra init` in a terminal and accepts.".into(),
            Some(false) => "Nothing was written.".into(),
            Some(true) => {
                prepare::accept(&root, &plan.files, args.language)?;
                format!("Done. Written: {}.", plan.files.iter().map(|f| f.path.as_str()).collect::<Vec<_>>().join(", "))
            }
        },
    };
    println!("\n{done}");
    if let (Some(text), None) = (&plan.assignment, &plan.blocked) {
        println!("\nWhat is missing needs judgment. Copy this and paste it to your agent:\n\n{text}");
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
    let notebooks = notebooks(args)?;
    let mut pieces = notebooks.pieces();
    let offered = if name.is_none() { Personal::open(personal_folder()?).offered(&notebooks) } else { vec![] };
    pieces.retain(|s| !s.overridden && name.is_none_or(|n| s.name == n));
    pieces.sort_by(|a, b| a.name.cmp(&b.name));
    if let (Some(n), true) = (name, pieces.is_empty()) {
        return Err(Failure::Other(format!("There is no piece `{n}`. Use `ai-orchestra pieces` to see the ones there are.")));
    }
    Ok(Answer {
        text: pieces.iter().map(describe).chain(offer(&offered)).collect::<Vec<_>>().join("\n"),
        data: json!({ "pieces": pieces.iter().map(piece_data).collect::<Vec<_>>(), "offered": offered }),
        ok: pieces.iter().all(|s| s.content.is_ok()),
    })
}

fn offer(pieces: &[OfferedPiece]) -> Option<String> {
    let list: String = pieces.iter().map(|p| format!("  {}: {}\n", p.name, p.description)).collect();
    (!pieces.is_empty())
        .then(|| format!("New in this version, and not in your notebook yet. A person can add them in AI Orchestra, in Cuaderno:\n{list}"))
}

fn place(o: Origin) -> &'static str {
    match o {
        Origin::Personal => "personal",
        Origin::Project => "project",
    }
}

fn describe(s: &Stored<Piece>) -> String {
    let head = format!("{} ({})", s.name, place(s.origin));
    let p = match &s.content {
        Ok(p) => p,
        Err(errors) => return format!("{head}: it has errors and can't be used\n{}", lines(errors, "  ")),
    };
    let options: String =
        p.options.iter().map(|o| format!("  {}: {}\n", o.name, describe_option(o, p.primary.as_ref() == Some(&o.name)))).collect();
    let example: String = p.example_block().lines().map(|l| format!("  {l}\n")).collect();
    let purpose = p.purpose.as_ref().map(|p| format!("  What it is: {p}\n")).unwrap_or_default();
    format!("{head}: {}\n{purpose}{options}{example}", p.description)
}

fn describe_option(o: &OptionSpec, primary: bool) -> String {
    let kind = match o.kind {
        OptionKind::Text => "a text".into(),
        OptionKind::LongText => "a long text".into(),
        OptionKind::Number => format!("a number {}", o.range()).trim_end().to_string(),
        OptionKind::YesNo => "true or false".into(),
        OptionKind::One => format!("a text, such as {}", list_of(&o.values)),
        OptionKind::Several => format!("a list of texts, such as {}", list_of(&o.values)),
        OptionKind::List => "a list of texts".into(),
    };
    let mut notes = vec![kind];
    if o.required {
        notes.push("required".into());
    }
    if let Some(v) = &o.initial {
        notes.push(format!("if left out: {}", v.written()));
        if !o.required && o.kind != OptionKind::YesNo {
            notes.push(format!("{} leaves it blank", if matches!(o.kind, OptionKind::Several | OptionKind::List) { "[]" } else { "\"\"" }));
        }
    }
    if primary {
        notes.push("can go next to the name".into());
    }
    let label = o.label.to_lowercase();
    let label = if label == o.name.replace('_', " ") { String::new() } else { format!("{}; ", o.label) };
    label + &notes.join("; ")
}

fn piece_data(s: &Stored<Piece>) -> Value {
    let mut data = json!({ "name": s.name, "notebook": if s.origin == Origin::Project { "project" } else { "personal" } });
    let extra = match &s.content {
        Err(errors) => json!({ "errors": diagnostics(errors) }),
        Ok(p) => json!({
            "description": p.description,
            "purpose": p.purpose,
            "primary": p.primary,
            "example": p.example_block(),
            "options": p.options.iter().map(|o| json!({
                "name": o.name, "label": o.label, "type": o.kind.written(), "required": o.required,
                "min": o.min, "max": o.max, "values": o.values, "initial": o.initial,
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
    list.iter().map(|d| json!({ "line": d.line, "piece": d.piece, "message": d.message, "fix": d.fix })).collect()
}

fn rejected(errors: &[Diagnostic]) -> Answer {
    Answer { text: lines(errors, ""), data: json!({ "valid": false, "errors": diagnostics(errors) }), ok: false }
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
        let text = format!("The piece is right.\n{}", lines(&warnings, "Warning: "));
        return Ok(Answer { text, data: json!({ "valid": true, "warnings": diagnostics(&warnings) }), ok: true });
    }
    Ok(match Prompt::parse(&text).and_then(|p| p.assemble(&library)) {
        Ok(a) => {
            let used = if a.pieces.is_empty() { "It uses no pieces.".into() } else { format!("Uses: {}.", a.pieces.join(", ")) };
            Answer { text: format!("The prompt is right. {used}\n"), data: json!({ "valid": true, "pieces": a.pieces }), ok: true }
        }
        Err(errors) => rejected(&errors),
    })
}

fn assemble(args: &Args, file: &str) -> Result<Answer, Failure> {
    let text = read(file)?;
    if is_piece(&text) {
        return Err(Failure::Other("It's a piece, not a prompt. To check it, use `ai-orchestra validate`.".into()));
    }
    let library = notebooks(args)?.library();
    match Prompt::parse(&text).and_then(|p| p.assemble(&library)) {
        Ok(a) => {
            let text = if args.only_text { a.plain } else { a.text };
            Ok(Answer { data: json!({ "valid": true, "text": text, "pieces": a.pieces }), text, ok: true })
        }
        Err(errors) => {
            // The text goes to the output and the errors do not, so `build > file` never saves them.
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
        return Err(Failure::Usage("Say why: `--reason \"…\"`.".into()));
    };
    let text = read(file)?;
    let author = args.author.as_deref().unwrap_or_default();
    let new = NewProposal { file, target: args.target.as_deref(), text: &text, author, reason };
    with_tray(args, |tray| {
        Ok(match tray.propose(&new) {
            Ok(p) => {
                let where_ = if p.tray == Origin::Project { "project's" } else { "personal" };
                let anonymous =
                    if p.author.is_empty() { "You didn't say who you are; next time add `--author \"your name\"`.\n" } else { "" };
                let text = format!(
                    "It's in the {where_} tray: {}, \"{}\".\nThe original wasn't changed. A person reviews it in AI Orchestra, in Propuestas.\n{anonymous}",
                    p.action.to_lowercase(),
                    p.title
                ) + &breaks(&p, "");
                Answer { text, data: json!({ "valid": true, "proposal": proposal_data(&p) }), ok: true }
            }
            Err(Error::Invalid(errors)) => rejected(&errors),
            Err(e) => return Err(e.into()),
        })
    })
}

/// What would stop working, so whoever proposes it can fix that too.
fn breaks(p: &Proposal, indent: &str) -> String {
    let line = |b: &Broken| format!("{indent}Warning: if accepted, {} stops working. {}\n", named(b), b.error);
    p.breaks.iter().map(line).collect()
}

fn named(b: &Broken) -> String {
    format!("{} \"{}\"", if b.kind == Kind::Prompt { "the prompt" } else { "the piece" }, b.title)
}

fn proposal_data(p: &Proposal) -> Value {
    json!({
        "name": p.id, "tray": if p.tray == Origin::Project { "project" } else { "personal" }, "title": p.title, "action": p.action,
        "file": p.path, "author": p.author, "reason": p.reason, "changes": p.changes, "errors": diagnostics(&p.errors),
        "breaks": p.breaks.iter().map(|b| json!({ "what": named(b), "error": diagnostics(std::slice::from_ref(&b.error))[0] })).collect::<Vec<_>>(), "changed_outside": p.outdated,
    })
}

fn list_proposals(args: &Args) -> Result<Answer, Failure> {
    let (list, elsewhere) = with_tray(args, |tray| Ok(tray.list()))?;
    let describe = |p: &Proposal| {
        let state = match (p.errors.first(), p.outdated) {
            (Some(e), _) => format!("it has errors. {e}"),
            (None, true) => "the file changed after it was proposed".into(),
            (None, false) => "waiting for a person to review it".into(),
        };
        let author = if p.author.is_empty() { "it doesn't say" } else { &p.author };
        format!("{}: {}\n  File: {}\n  Who: {author}\n  Why: {}\n  State: {state}\n", p.title, p.action, p.path, p.reason)
            + &breaks(p, "  ")
    };
    let mut text =
        if list.is_empty() { "There are no proposals.\n".into() } else { list.iter().map(describe).collect::<Vec<_>>().join("\n") };
    if elsewhere > 0 {
        text.push_str(&format!("\nFor other projects: {elsewhere}.\n"));
    }
    Ok(Answer {
        text,
        data: json!({ "proposals": list.iter().map(proposal_data).collect::<Vec<_>>(), "for_other_projects": elsewhere }),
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
        None => format!("This project has no architecture diagram yet. This is how to make it:\n\n{}", v.assignment),
    };
    Ok(Answer {
        text,
        data: json!({ "architecture": v.drawing.map(|a| json!({
        "file": a.path, "author": a.author, "date": a.date, "changed": a.outdated, "text": a.text,
    })), "assignment": v.assignment }),
        ok: true,
    })
}

fn show_structure(args: &Args, file: &str) -> Result<Answer, Failure> {
    let path = Path::new(file);
    if !path.is_file() {
        return Err(Failure::Other(format!("There is no file `{file}`.")));
    }
    let real = path.canonicalize()?;
    let folder = real.parent().unwrap_or(&real);
    let root = project_root(args, folder)?.map_or_else(|| Ok(folder.to_path_buf()), |r| r.canonicalize())?;
    let inside = real.strip_prefix(&root).map_err(|_| Failure::Other("That file is outside the project.".into()))?;
    let inside = inside.components().map(|c| c.as_os_str().to_string_lossy()).collect::<Vec<_>>().join("/");
    let s = Project::to_read(&root)?.structure(&inside)?;
    let list = if s.symbols.is_empty() { "It declares no classes, functions or values.\n".into() } else { s.text() };
    let more = if s.cut { "There is more: only the first ones are shown.\n" } else { "" };
    Ok(Answer {
        text: format!("{inside}\nLine; + everyone, # subclasses, ~ the package, - nobody else; what it is and its name\n\n{list}{more}"),
        data: json!({ "file": inside, "structure": s.symbols.iter().map(symbol_data).collect::<Vec<_>>(), "more": s.cut }),
        ok: true,
    })
}

fn who(v: Visibility) -> &'static str {
    match v {
        Visibility::Public => "public",
        Visibility::Protected => "protected",
        Visibility::Package => "package",
        Visibility::Private => "private",
    }
}

fn symbol_data(s: &Symbol) -> Value {
    json!({
        "line": s.line, "kind": s.kind.word(), "visibility": s.visibility.map(who), "name": s.label,
        "contains": s.children.iter().map(symbol_data).collect::<Vec<_>>(),
    })
}

fn map(args: &Args, folder: Option<&str>) -> Result<Answer, Failure> {
    let start = folder.map(PathBuf::from).unwrap_or_else(|| args.project.clone().unwrap_or(".".into()));
    if !start.is_dir() {
        return Err(Failure::Other(format!("There is no folder `{}`.", start.display())));
    }
    let root = project_root(args, &start)?.map_or_else(|| start.canonicalize(), |r| r.canonicalize())?;
    let inside = start.canonicalize()?;
    let inside = inside.strip_prefix(&root).map_err(|_| Failure::Other("That folder is outside the project.".into()))?;
    let folder = inside.components().map(|c| c.as_os_str().to_string_lossy()).collect::<Vec<_>>().join("/");
    let project = Project::open(&root)?;
    let permissions = Personal::open(personal_folder()?).permissions();
    let received = instructions(&project, &folder, &permissions);
    let when = |w: &When| match w {
        When::AtStart => json!("at_start"),
        When::OnTouch(paths) => json!({ "on_touch": paths }),
        When::OnEnter(folder) => json!({ "on_enter": folder }),
    };
    let within = |path: &str| folder.is_empty() || path == folder || path.starts_with(&format!("{folder}/"));
    let data = json!({
        "project": project.name(),
        "folder": folder,
        "instructions": received.items.iter().map(|i| json!({ "path": i.path, "when": when(&i.when), "imported_by": i.imported_by })).collect::<Vec<_>>(),
        "files": project.files.values().filter(|f| within(&f.path)).map(|f| json!({ "path": f.path, "kind": f.kind })).collect::<Vec<_>>(),
        "issues": project.issues.iter().filter(|i| within(&i.path)).map(|i| json!({
            "path": i.path, "line": i.line, "severity": if i.severity == Severity::Error { "error" } else { "warning" }, "message": i.message, "fix": i.fix,
        })).collect::<Vec<_>>(),
    });
    Ok(Answer { text: outline::outline(&project, &folder, &permissions), data, ok: true })
}
