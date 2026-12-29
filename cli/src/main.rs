//! The terminal command, meant for agents as much as for people. All the rules are in the core.

mod check;
mod network;
mod run;
mod sync;
mod tdd;
mod tests;
mod work;

use app_core::architecture;
use app_core::claude::{When, instructions};
use app_core::language::{self, Language};
use app_core::model::{Error, Severity, Visibility};
use app_core::notebook::showcase::{self, Mockup, MockupProblem, MockupState, NewMockup};
use app_core::notebook::{
    Broken, Diagnostic, Kind, NewProposal, Notebooks, OfferedPiece, OptionKind, OptionSpec, Origin, Piece, Prompt, PromptState, Proposal,
    Stored, Tray, check_piece, is_piece, list_of,
};
use app_core::personal::{Personal, data_folder};
use app_core::places::{self, Move};
use app_core::prepare::{self, PlannedFile};
use app_core::specs::{
    self, Comment, CommentState, DocumentState, FixRequest, PreparedStep, Spec, SpecGuide, SpecKit, SpecRole, SpecStage, SpecStep,
    StepRequest,
};
use app_core::structure::Symbol;
use app_core::work::{WorkKind, kind_from};
use app_core::{Project, outline, update};
use serde_json::{Value, json};
use server::{Server, Visitor};
use std::io::{ErrorKind, IsTerminal, Read, Write};
use std::path::{Path, PathBuf};
use std::process::ExitCode;

const HELP: &str = "\
Builds prompts from reusable pieces and shows what an agent knows about a project.
Nothing is changed unless a person accepts it.

  ai-orchestra pieces [name]        The pieces and their options, personal ones included
  ai-orchestra validate file.md     Says whether a prompt or a piece is right and, if not, what to fix
  ai-orchestra build file.md        The final text of a prompt, with each part in its tag
  ai-orchestra propose file.md --reason \"…\"
                                    Leaves a change in the tray without touching the original; a person decides
  ai-orchestra archive name         Puts away a prompt that was already used. A person can bring it back in the Notebook
  ai-orchestra proposals            What is in the tray, who proposed it and why
  ai-orchestra mockup path --title \"…\"
                                    Shows a person what you designed, in Mockups. Alone, it says how to prepare it
  ai-orchestra mockups              The mockups there are, where they are and which ones a person hasn't reviewed
  ai-orchestra map [folder]         What a folder holds and which instructions an agent gets there
  ai-orchestra structure file       What a code file declares, with its line and who can use it
  ai-orchestra architecture         The parts of the project and how they talk; if there is no diagram, how to make it
  ai-orchestra specs [spec]         What was made with Spec Kit: each spec, how far it is and what comes next. With one, its details
  ai-orchestra specs spec --next    The text that asks an agent for what comes next, the same that the window copies. With
                                    --step, for another step. A new one: `specs --step specify --ask \"…\"`
  ai-orchestra specs spec --fix spec.md
                                    The text that asks to correct a document with what the person said about it in the window
  ai-orchestra tests                How the tests came out the last time, since when each one fails, and how to save another run
  ai-orchestra tests name --fix     The text that asks an agent to fix a test, the same that the window copies. Part of its name is
                                    enough. Without a name, for what doesn't compile or for the only one that fails
  ai-orchestra tests --save [path]  Keeps the run that was just made: from the report that the tool left or, with -, from what
                                    it writes. It never runs them. The exact line for each folder is in `ai-orchestra tests`
  ai-orchestra tdd [number]         What is built with tests first: each change, how far it is and what comes next. A person adds
                                    them in the window
  ai-orchestra tdd number --next    The text that asks an agent for what comes next in one of them, the same that the window copies
  ai-orchestra scripts              The scripts that the project has, what a person says of each one and what it runs
  ai-orchestra run script           Asks the window to run one of them, and gives you what it wrote. Only if a person let agents do it,
                                    and only the ones that they read and aren't delicate
  ai-orchestra run script --on machine,other --author \"name\" --reason \"why\"
                                    In a network: leaves it for the person, who sees it and accepts it each time. It never runs by itself
  ai-orchestra work [number]        What there is to do: the cards and the state of each one. With a number, what it says
  ai-orchestra work number --next   The text to work on it, the same that the window copies
  ai-orchestra work number --to \"state\" --author \"name\"
                                    Leaves an accepted card in another state. An agent gets up to the one that the person chose,
                                    and never to the last one, which is what is finished. With --note, it also says how far it got
  ai-orchestra work --title \"…\" --author \"name\" --reason \"why\"
                                    Proposes a card. It isn't work until the person accepts it. It can also have --about,
                                    --criterion, --epic and --kind
  ai-orchestra network              In a network: its machines, what each one does, what changed and what this computer read of
                                    them. It never connects. With --restart service --on machine, asks the person to restart it
  ai-orchestra web [folder]         The same as the window, in a browser of this computer; it only opens projects in that folder
  ai-orchestra devices              The devices that can come in with `web --devices`; `devices remove \"name\"` takes one out
  ai-orchestra sync                 How .ai-orchestra/ is next to the online repository, if a person turned that on for the project.
                                    It doesn't connect. It says how to turn it on, pull and push
  ai-orchestra check                What is out of place: broken links, old guides, drafts and mockups in another folder, rows of
                                    the logbook without a result. It only looks. It exits with 1 if there is something to fix
  ai-orchestra init                 Prepares the project, if you accept: a guide to start from and an index of where to work
  ai-orchestra migrate              Moves folders with the earlier name to the new one, if you accept
  ai-orchestra update               Looks for a new version on GitHub, says what changes and installs it, if you accept

  --plain                           For build, specs, tests, tdd and work: without tags
  --author \"name\"                 For propose, mockup and work: who does it
  --personal                        For archive: the prompt is in the personal notebook, not in the project's
  --reason \"…\"                    For propose and work: why
  --target file                     For propose: what it changes, if the name doesn't say it: contexto/arquitectura.md
  --about, --option, --with, --run, --corrects, --did
                                    For mockup: run it alone to see what they are for
  --piece name                      For specs: a piece that the text also carries. Once for each one. For tests and tdd: instead of `tdd`
  --criterion \"…\"                 For work: what tells that it is ready. Once for each one
  --epic name                       For work: the number or the title of an epic
  --kind name                       For work: story, task or bug
  --note \"…\"                      For work, with --to: what is done, what is left and the next step, for whoever goes on
  --step name                       For specs: constitution, specify, clarify, plan, tasks, analyze, implement or converge
  --ask \"…\"                       For specs: what you want, in your words
  --agent name                      For specs: who the text is for, such as codex, if it isn't the one that Spec Kit has
  --save                            For tests: keeps a run, in .ai-orchestra/pruebas/
  --change number                   For tests, with --save: the change it is for. Its test is the only one that no run had before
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

const HOW_TO_MOCKUP: &str = "\
Shows a person what you designed. They see it in AI Orchestra, in its Mockups section, just as you made it.

  ai-orchestra mockup .ai-orchestra/mockups/home --title \"Home screen\" --about \"Three ways to arrange what is pending\"

Prepare it
  1. Put it in its own folder inside .ai-orchestra/mockups/, with an index.html that opens it. If the project has no
     .ai-orchestra/, use another folder of the project. Anything a browser can draw works: a page, a canvas, 3D, or an
     app exported to the web.
  2. Give it the style of the app you are designing, not one of its own.
  3. Everything it uses goes in that folder, with addresses that start there, such as ./style.css. It has no internet:
     nothing from Google Fonts or a CDN.
  4. Several proposals go in the same page, with buttons to change from one to another. Name them with --option.
  5. It opens as wide as the window, and its thumbnail is 1440 pixels wide.
  6. It can't open other windows, downloads or alerts, and what it saves is forgotten when it closes.

Correct it
  A person comments on it there and gives you the text with what to change. Work on the same folder and deliver it with
  --corrects and the version you started from. It becomes the next version; the earlier ones are kept.

  ai-orchestra mockup .ai-orchestra/mockups/home --corrects 1 --did \"1. Bigger buttons\" --did \"2. The date goes first\"

Deliver it
  path              The folder. If it's a single file, only that file: what is next to it isn't delivered
  --title \"…\"       What it is, in a few words. Otherwise, the title of the page
  --about \"…\"       One sentence: what is different or what to look at
  --option \"…\"      The name of each proposal inside. Once for each one
  --with file       A file from another folder of the project that it also uses. Once for each one
  --run \"…\"         What a person runs to see it outside. Needed if it isn't a page or an image
  --author \"…\"      Who you are
  --corrects N      The version that you corrected. What you don't say again, such as the title, stays as it was
  --did \"…\"         What you did about each point, in the same order. Once for each one

Keep its files there: the next version starts from them. If something is going to be missing, it says what to do. To fix
that, run the same again.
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
    next: bool,
    step: Option<SpecStep>,
    fix: Option<String>,
    pieces: Vec<String>,
    ask: Option<String>,
    agent: Option<String>,
    save: bool,
    personal: bool,
    change: Option<u32>,
    devices: bool,
    title: Option<String>,
    about: Option<String>,
    options: Vec<String>,
    with: Vec<PathBuf>,
    run: Option<String>,
    corrects: Option<u32>,
    did: Vec<String>,
    to: Option<String>,
    note: Option<String>,
    kind: Option<WorkKind>,
    epic: Option<String>,
    criteria: Vec<String>,
    on: Vec<String>,
    restart: Option<String>,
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
            "--title" => args.title = Some(list.next().ok_or("--title needs a text.")?),
            "--about" => args.about = Some(list.next().ok_or("--about needs a text.")?),
            "--option" => args.options.push(list.next().ok_or("--option needs a name.")?),
            "--with" => args.with.push(list.next().ok_or("--with needs a file.")?.into()),
            "--run" => args.run = Some(list.next().ok_or("--run needs a command.")?),
            "--corrects" => {
                let number = list.next().and_then(|n| n.parse().ok());
                args.corrects = Some(number.ok_or("--corrects needs the number of the version that you started from.")?);
            }
            "--did" => args.did.push(list.next().ok_or("--did needs a text.")?),
            "--to" => args.to = Some(list.next().ok_or("--to needs the name of a state, as `ai-orchestra work` gives it.")?),
            "--note" => args.note = Some(list.next().ok_or("--note needs a text.")?),
            "--kind" => args.kind = Some(list.next().and_then(|k| kind_from(&k)).ok_or("--kind needs one of these: story, task, bug.")?),
            "--epic" => args.epic = Some(list.next().ok_or("--epic needs the number or the title of an epic.")?),
            "--criterion" => args.criteria.push(list.next().ok_or("--criterion needs a text.")?),
            "--on" => {
                let named = list.next().ok_or("--on needs the machines, such as frambuesa,router.")?;
                args.on.extend(named.split(',').map(str::trim).filter(|m| !m.is_empty()).map(String::from));
            }
            "--restart" => args.restart = Some(list.next().ok_or("--restart needs a service, as `ai-orchestra network` gives it.")?),
            "--next" => args.next = true,
            "--change" => {
                let number = list.next().and_then(|n| n.parse().ok());
                args.change = Some(number.ok_or("--change needs the number of a change, as `ai-orchestra tdd` gives it.")?);
            }
            // There, what goes before says what to fix.
            "--fix" if args.order.first().is_some_and(|o| o == "tests") => args.fix = Some(String::new()),
            "--fix" => args.fix = Some(list.next().ok_or("--fix needs a document of the spec, such as spec.md.")?),
            "--piece" => args.pieces.push(list.next().ok_or("--piece needs a name.")?),
            "--ask" => args.ask = Some(list.next().ok_or("--ask needs a text.")?),
            "--agent" => args.agent = Some(list.next().ok_or("--agent needs a name, such as claude or codex.")?),
            "--step" => {
                let step = SpecStep::parse(&list.next().unwrap_or_default());
                args.step = Some(
                    step.ok_or("--step needs one of these: constitution, specify, clarify, plan, tasks, analyze, implement, converge.")?,
                );
            }
            "--personal" => args.personal = true,
            "--save" => args.save = true,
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
    let step = args.next || args.step.is_some();
    let preparing = step || args.fix.is_some();
    if args.only_text && order.first() != Some(&"build") && !preparing {
        return Err(Failure::Usage(
            "`--plain` only works with `build`, and with `specs`, `tests`, `tdd` and `work` to prepare a text.".into(),
        ));
    }
    if (args.step.is_some() || args.ask.is_some() || args.agent.is_some()) && order.first() != Some(&"specs") {
        return Err(Failure::Usage("`--step`, `--ask` and `--agent` only work with `specs`.".into()));
    }
    if args.next && !matches!(order.first(), Some(&("specs" | "tdd" | "work"))) {
        return Err(Failure::Usage("`--next` only works with `specs`, `tdd` and `work`.".into()));
    }
    if args.fix.is_some() && !matches!(order.first(), Some(&("specs" | "tests"))) {
        return Err(Failure::Usage("`--fix` only works with `specs` and `tests`.".into()));
    }
    if !args.pieces.is_empty() && !matches!(order.first(), Some(&("specs" | "tests" | "tdd"))) {
        return Err(Failure::Usage("`--piece` only works with `specs`, `tests` and `tdd`.".into()));
    }
    if order.first() == Some(&"sync") {
        return sync::run(args, &order[1..]);
    }
    if !args.pieces.is_empty() && !preparing {
        return Err(Failure::Usage("`--piece` needs `--next`, `--step` or `--fix`.".into()));
    }
    if (args.ask.is_some() || args.agent.is_some()) && !step {
        return Err(Failure::Usage("`--ask` and `--agent` need `--next` or `--step`.".into()));
    }
    if [args.next, args.step.is_some(), args.fix.is_some()].iter().filter(|x| **x).count() > 1 {
        return Err(Failure::Usage("Use only one of `--next`, `--step` and `--fix`.".into()));
    }
    if args.target.is_some() && order.first() != Some(&"propose") {
        return Err(Failure::Usage("`--target` only works with `propose`.".into()));
    }
    if (!args.on.is_empty() && !matches!(order.first(), Some(&("run" | "network"))))
        || (args.restart.is_some() && order.first() != Some(&"network"))
    {
        return Err(Failure::Usage("`--on` only works with `run` and `network`, and `--restart` with `network`.".into()));
    }
    let far = !args.on.is_empty();
    if args.reason.is_some() && !far && !matches!(order.first(), Some(&("propose" | "work"))) {
        return Err(Failure::Usage("`--reason` only works with `propose`, `work` and, with `--on`, `run` and `network`.".into()));
    }
    if args.author.is_some() && !far && !matches!(order.first(), Some(&("propose" | "mockup" | "work"))) {
        return Err(Failure::Usage("`--author` only works with `propose`, `mockup`, `work` and, with `--on`, `run` and `network`.".into()));
    }
    if (args.to.is_some() || args.note.is_some() || args.kind.is_some() || args.epic.is_some() || !args.criteria.is_empty())
        && order.first() != Some(&"work")
    {
        return Err(Failure::Usage("`--to`, `--note`, `--kind`, `--epic` and `--criterion` only work with `work`.".into()));
    }
    let titled = args.title.is_some() || args.about.is_some();
    let designing = args.run.is_some() || !args.options.is_empty() || !args.with.is_empty();
    let correcting = args.corrects.is_some() || !args.did.is_empty();
    if correcting && order.first() != Some(&"mockup") {
        return Err(Failure::Usage("`--corrects` and `--did` only work with `mockup`.".into()));
    }
    if !args.did.is_empty() && args.corrects.is_none() {
        return Err(Failure::Usage("`--did` needs `--corrects` and the version that you started from.".into()));
    }
    if designing && order.first() != Some(&"mockup") {
        return Err(Failure::Usage("`--option`, `--with` and `--run` only work with `mockup`.".into()));
    }
    if titled && !matches!(order.first(), Some(&("mockup" | "work"))) {
        return Err(Failure::Usage("`--title` and `--about` only work with `mockup` and `work`.".into()));
    }
    if args.personal && order.first() != Some(&"archive") {
        return Err(Failure::Usage("`--personal` only works with `archive`.".into()));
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
    if args.save && order.first() != Some(&"tests") {
        return Err(Failure::Usage("`--save` only works with `tests`.".into()));
    }
    if args.change.is_some() && !args.save {
        return Err(Failure::Usage("`--change` only works with `tests --save`.".into()));
    }
    if args.save && preparing {
        return Err(Failure::Usage("Use `--save` first, and then `--fix`.".into()));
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
        ["archive", name] => archive(args, name),
        ["archive"] => Err(Failure::Usage("Say which prompt: `ai-orchestra archive name`.".into())),
        ["proposals"] => list_proposals(args),
        ["mockup"] => Ok(Answer { text: HOW_TO_MOCKUP.into(), data: json!({ "help": HOW_TO_MOCKUP }), ok: true }),
        ["mockup", path] => deliver_mockup(args, path),
        ["mockups"] => list_mockups(args),
        ["map"] => map(args, None),
        ["map", folder] => map(args, Some(folder)),
        ["structure", file] => show_structure(args, file),
        ["architecture"] => show_architecture(args),
        ["specs"] if args.fix.is_some() => {
            Err(Failure::Usage("Say which spec: `ai-orchestra specs 001 --fix spec.md`. To see them: `ai-orchestra specs`.".into()))
        }
        ["specs", asked] if args.fix.is_some() => prepare_fix(args, asked),
        ["specs"] if preparing => prepare_step(args, None),
        ["specs", asked] if preparing => prepare_step(args, Some(asked)),
        ["specs"] => list_specs(args),
        ["specs", spec] => show_spec(args, spec),
        ["tests"] if args.save => tests::save(args, None),
        ["tests", path] if args.save => tests::save(args, Some(path)),
        ["tests"] if preparing => tests::fix(args, None),
        ["tests", name] if preparing => tests::fix(args, Some(name)),
        ["tests"] => tests::show(args),
        ["tests", ..] => Err(Failure::Usage(
            "To fix a test: `ai-orchestra tests name --fix`. To keep a run: `ai-orchestra tests --save report.xml`.".into(),
        )),
        ["tdd"] if args.next => {
            Err(Failure::Usage("Say which change: `ai-orchestra tdd 7 --next`. To see them: `ai-orchestra tdd`.".into()))
        }
        ["tdd", number] if args.next => tdd::next(args, number),
        ["tdd"] => tdd::show(args, None),
        ["tdd", number] => tdd::show(args, Some(number)),
        ["web"] => serve(args, None),
        ["web", folder] => serve(args, Some(folder)),
        ["devices"] => list_devices(),
        ["devices", "remove", name] => remove_device(name),
        ["devices", ..] => Err(Failure::Usage("To take one out: `ai-orchestra devices remove \"name\"`.".into())),
        ["check"] => check::show(args),
        ["scripts"] => run::list(args),
        ["network"] if args.restart.is_some() || !args.on.is_empty() => network::want(args, None),
        ["network"] => network::show(args),
        ["run"] => Err(Failure::Usage("Say which one: `ai-orchestra run script`. To see them: `ai-orchestra scripts`.".into())),
        ["run", id] if !args.on.is_empty() => network::want(args, Some(id)),
        ["run", id] => run::ask(args, id),
        ["work"] => work::run(args, None),
        ["work", which] => work::run(args, Some(which)),
        ["init"] => prepare_project(args),
        ["migrate"] => relocate(args),
        ["update"] => bring_new_version(args),
        ["structure"] => Err(Failure::Usage("It needs a file: `ai-orchestra structure src/main.rs`.".into())),
        ["validate" | "build" | "propose"] => Err(Failure::Usage(format!("It needs a file: `ai-orchestra {} file.md`.", order[0]))),
        ["check" | "scripts" | "network" | "init" | "migrate" | "update" | "proposals" | "mockups" | "architecture", ..] => {
            Err(Failure::Usage(format!("`{}` takes no arguments.", order[0])))
        }
        [
            "pieces" | "validate" | "build" | "propose" | "archive" | "mockup" | "map" | "structure" | "specs" | "tdd" | "work" | "web"
            | "run",
            ..,
        ] => Err(Failure::Usage(format!("`{}` takes a single argument.", order[0]))),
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

/// Where the notebook is: another worktree of a project shares the folder of the project itself.
fn notebook_root(args: &Args) -> Result<Option<PathBuf>, Failure> {
    let root = project_root(args, Path::new("."))?;
    Ok(root.map(|r| if app_core::sync::is_shared(&r) { app_core::sync::owner(&r) } else { r }))
}

fn notebooks(args: &Args) -> Result<Notebooks, Failure> {
    Ok(Notebooks::open(personal_folder()?, notebook_root(args)?.as_deref()))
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
    let found = update::look().map_err(Failure::Other)?;
    if args.json {
        return Ok(Answer { text: String::new(), data: serde_json::to_value(&found)?, ok: true });
    }
    let (this, last) = (&found.version, &found.latest);
    let done = if !found.newer {
        format!("You have {this}. There is no newer one on GitHub.")
    } else if found.installed {
        format!("{last} is already installed. This is still {this}: run it again.")
    } else {
        println!("You have {this}, and {last} is out.\n");
        println!("{}\n", if found.changes.is_empty() { format!("What changes: {}", found.page) } else { found.changes });
        match found.blocked {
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
    let seen = if p.showcase { "  Its result is seen in: the Mockups section, with `ai-orchestra mockup`\n" } else { "" };
    format!("{head}: {}\n{purpose}{seen}{options}{example}", p.description)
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
            "seen_as_mockup": p.showcase,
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

/// A person already allowed this in the window, where the text that asks for it was copied.
fn archive(args: &Args, asked: &str) -> Result<Answer, Failure> {
    let personal = Personal::open(personal_folder()?);
    let root = if args.personal { None } else { notebook_root(args)? };
    let notebooks = match &root {
        Some(r) => personal.notebooks(r),
        None => Notebooks::open(personal_folder()?, None),
    };
    let origin = if root.is_some() { Origin::Project } else { Origin::Personal };
    let name = asked.rsplit('/').next().unwrap_or(asked).trim_end_matches(".md");
    let state = notebooks.archive(origin, name).map_err(|e| match e {
        Error::Unavailable(_) => {
            let whose = if root.is_some() { "this project's" } else { "the personal" };
            let hint = if root.is_some() { " For a personal one, add `--personal`." } else { "" };
            Failure::Other(format!("There is no prompt `{name}` in {whose} notebook.{hint}"))
        }
        other => other.into(),
    })?;
    let kept = state == PromptState::Kept;
    let text = if kept {
        format!("`{name}` stays where it is: a person keeps it to use it again.\n")
    } else {
        format!("Archived: `{name}`. Its file didn't move. A person can bring it back in the Notebook.\n")
    };
    Ok(Answer { text, data: json!({ "name": name, "archived": !kept }), ok: true })
}

/// Both trays, from the project where the user is, if there is one.
fn with_tray<T>(args: &Args, action: impl FnOnce(&Tray) -> Result<T, Failure>) -> Result<T, Failure> {
    let project = notebook_root(args)?.map(|r| Project::open(&r)).transpose()?;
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

/// Notes down where it is. The files are not touched, and a person looks at it in the app.
fn deliver_mockup(args: &Args, path: &str) -> Result<Answer, Failure> {
    let path = Path::new(path);
    let near = if path.is_dir() { path } else { path.parent().filter(|p| p.is_dir()).unwrap_or(Path::new(".")) };
    let Some(root) = project_root(args, near)? else {
        return Err(Failure::Other("A mockup belongs to a project, and there is none here. Use `--project folder`.".into()));
    };
    let project = Project::open(&root)?;
    let notebooks = Notebooks::open(personal_folder()?, Some(project.root()));
    let text = |t: &Option<String>| t.clone().unwrap_or_default();
    let new = NewMockup {
        path,
        title: &text(&args.title),
        about: &text(&args.about),
        options: &args.options,
        with: &args.with,
        run: args.run.as_deref(),
        author: &text(&args.author),
        corrects: args.corrects,
        did: &args.did,
    };
    let done = showcase::deliver(&notebooks, &project, &new)?;
    let m = &done.mockup;
    let mut text = format!(
        "{}: \"{}\", version {}, in `{}`.\nA person sees it in AI Orchestra, in its Mockups section. Keep its files there: the next version starts from them.\n",
        if done.again { "Delivered again" } else { "Delivered" },
        m.title,
        m.versions.len(),
        m.file
    );
    if let (Some(run), true) = (&m.run, m.page.is_none()) {
        text.push_str(&format!("It can't be shown there, so it says how to see it outside: `{run}`.\n"));
    }
    if !done.notes.is_empty() {
        text.push_str(&format!("\nThis may not look right there. Fix it and deliver it again:\n{}", list_lines(&done.notes)));
    }
    if let Some(place) = &done.belongs {
        text.push_str(&format!(
            "\nMockups of this project go in `{place}`. Move it there and deliver it again: it keeps its place in the list.\n"
        ));
    }
    let data = json!({ "mockup": mockup_data(m), "again": done.again, "to_fix": done.notes, "move_to": done.belongs });
    Ok(Answer { text, data, ok: true })
}

fn list_lines(list: &[String]) -> String {
    list.iter().map(|l| format!("  {l}\n")).collect()
}

fn mockup_data(m: &Mockup) -> Value {
    json!({
        "name": m.id, "title": m.title, "about": m.about, "options": m.options, "project": m.project, "file": m.file, "author": m.author,
        "state": m.state, "version": m.versions.len(), "approved_version": m.approved, "why_discarded": m.why,
        "asked": m.versions.last().map(|v| v.notes.iter().map(|n| &n.text).collect::<Vec<_>>()),
        "reviewed": m.state != MockupState::Pending, "can_be_shown": m.page.is_some(), "missing": m.problem == Some(MockupProblem::Missing),
        "run": m.run,
    })
}

/// The project as it is now, with what a person let see outside of it.
fn specs_of(args: &Args) -> Result<(Project, Vec<SpecKit>), Failure> {
    let here = Path::new(".");
    let root = project_root(args, here)?.map_or_else(|| here.canonicalize(), |r| r.canonicalize())?;
    let project = Project::open(&root)?;
    let kits = specs::view(&project).kits;
    Ok((project, kits))
}

fn stage_name(s: SpecStage) -> &'static str {
    match s {
        SpecStage::InProgress => "In progress",
        SpecStage::Written => "Just written",
        SpecStage::Unclear => "Can't tell how far",
        SpecStage::Finished => "Finished",
    }
}

fn state_name(d: DocumentState) -> &'static str {
    match d {
        DocumentState::Written => "",
        DocumentState::Template => " (still the template)",
        DocumentState::Empty => " (empty)",
        DocumentState::Unreadable => " (can't be read)",
    }
}

fn count(n: usize, one: &str) -> String {
    format!("{n} {one}{}", if n == 1 { "" } else { "s" })
}

fn next_name(s: &Spec) -> String {
    if s.step.is_some() { format!("Next: {}", s.step_name) } else { s.step_name.clone() }
}

fn list_specs(args: &Args) -> Result<Answer, Failure> {
    let (_, kits) = specs_of(args)?;
    let mut text = String::new();
    for k in &kits {
        if kits.len() > 1 {
            text += &format!("# {}\n\n", if k.folder.is_empty() { "The project's root" } else { &k.folder });
        }
        let mut stage = None;
        for s in &k.specs {
            if stage.replace(s.stage) != Some(s.stage) {
                text += &format!("{}\n", stage_name(s.stage));
            }
            text += &format!("  {}  {}{}\n", s.key, s.name, if s.active { " (active)" } else { "" });
            text += &format!("    {}. {}\n", next_name(s), s.reason);
            if !s.doubts.is_empty() {
                text += &format!("    To clear up: {}\n", count(s.doubts.len(), "doubt"));
            }
            text += &format!("    Folder: {}\n", s.folder);
        }
        if k.specs.is_empty() {
            text += "Spec Kit is ready and there are no specs yet.\n";
        }
        if !k.loose.is_empty() {
            text += &format!("Of no spec\n  {}\n", k.loose.join("\n  "));
        }
        if let Some(c) = &k.constitution {
            text += &format!("Constitution\n  {}{}\n", c.path, state_name(c.state));
        }
        text += "\n";
    }
    if kits.is_empty() {
        text = "This project doesn't use Spec Kit: it has no `.specify/` folder.\n".into();
    } else {
        text += "One of them, with its documents, doubts and guides: `ai-orchestra specs 001`.\n";
    }
    Ok(Answer { text, data: json!({ "kits": kits }), ok: true })
}

/// By its number, its name or its folder.
fn find_spec<'a>(kits: &'a [SpecKit], asked: &str) -> Result<&'a Spec, Failure> {
    let all: Vec<&Spec> = kits.iter().flat_map(|k| &k.specs).collect();
    let folder = asked.trim_end_matches('/');
    let named = |s: &&&Spec| s.key.eq_ignore_ascii_case(asked) || s.folder.rsplit('/').next() == Some(folder);
    let found: Vec<&Spec> = match all.iter().find(|s| s.folder == folder) {
        Some(s) => vec![s],
        None => all.iter().filter(named).copied().collect(),
    };
    match found[..] {
        [s] => Ok(s),
        [] => Err(Failure::Other(format!("There is no spec `{asked}`. To see them: `ai-orchestra specs`."))),
        _ => {
            let folders: Vec<_> = found.iter().map(|s| format!("  {}", s.folder)).collect();
            Err(Failure::Other(format!("There are several called `{asked}`. Write the folder:\n{}", folders.join("\n"))))
        }
    }
}

fn show_spec(args: &Args, asked: &str) -> Result<Answer, Failure> {
    let (project, kits) = specs_of(args)?;
    let s = find_spec(&kits, asked)?;
    let personal = Personal::open(personal_folder()?);
    let guides = specs::guides(&project, &s.folder, &personal.permissions())?;
    let inside = |c: &Comment| c.path.strip_prefix(&s.folder).is_some_and(|rest| rest.starts_with('/'));
    let comments: Vec<_> = specs::comments(&project, personal.folder())?.into_iter().filter(inside).collect();
    let mut data = serde_json::to_value(s)?;
    data["guides"] = json!(guides);
    data["comments"] = json!(comments);
    Ok(Answer { text: spec_text(s, &guides, &comments), data, ok: true })
}

/// The same text that the window copies. Nothing is saved.
fn prepare_step(args: &Args, asked: Option<&str>) -> Result<Answer, Failure> {
    let (project, kits) = specs_of(args)?;
    let of_project = matches!(args.step, Some(SpecStep::Constitution | SpecStep::Specify));
    // The root is written as a dot.
    let kit = asked.and_then(|a| kits.iter().find(|k| k.folder == a.trim_end_matches(['/', '.'])));
    let (kit, spec) = match (asked, kit) {
        (_, Some(k)) if of_project => (k, None),
        (Some(a), _) => {
            let s = find_spec(&kits, a)?;
            (kits.iter().find(|k| k.specs.contains(s)).expect("it was found there"), Some(s))
        }
        (None, _) if !of_project => {
            return Err(Failure::Usage("Say which spec: `ai-orchestra specs 001 --next`. To see them: `ai-orchestra specs`.".into()));
        }
        (None, _) => match &kits[..] {
            [k] => (k, None),
            [] => return Err(Failure::Other("This project doesn't use Spec Kit: it has no `.specify/` folder.".into())),
            _ => {
                let folders: Vec<_> = kits.iter().map(|k| if k.folder.is_empty() { "." } else { &k.folder }).collect();
                return Err(Failure::Other(format!("Spec Kit is in several folders. Write which one:\n  {}", folders.join("\n  "))));
            }
        },
    };
    let step = args.step.or(spec.and_then(|s| s.step)).ok_or_else(|| {
        let why = spec.map(|s| s.reason.as_str()).unwrap_or_default();
        Failure::Other(format!("What comes next isn't known. {why} Choose it with `--step`."))
    })?;
    let request = StepRequest {
        kit: kit.folder.clone(),
        spec: spec.map(|s| s.folder.clone()),
        step,
        ask: args.ask.clone().unwrap_or_default(),
        pieces: args.pieces.clone(),
        agent: args.agent.clone(),
    };
    let made = specs::prepare(&project, &notebooks(args)?.library(), &request)?;
    made_text(args, made, json!({ "step": step }))
}

/// A document with its comments, as the window copies it. The ones whose line changed wait there for the person.
fn prepare_fix(args: &Args, asked: &str) -> Result<Answer, Failure> {
    let (project, kits) = specs_of(args)?;
    let s = find_spec(&kits, asked)?;
    let name = args.fix.as_deref().unwrap_or_default().trim_start_matches("./");
    let short = |path: &str| path.strip_prefix(&s.folder).unwrap_or(path).trim_start_matches('/').to_string();
    let path = s.documents.iter().map(|d| &d.path).find(|p| *p == name || short(p) == name).ok_or_else(|| {
        let all: Vec<_> = s.documents.iter().map(|d| format!("  {}", short(&d.path))).collect();
        Failure::Other(format!("That spec has no document `{name}`. It has:\n{}", all.join("\n")))
    })?;
    let personal = Personal::open(personal_folder()?);
    let request = FixRequest { path: path.clone(), pieces: args.pieces.clone() };
    let made = specs::prepare_fix(&project, personal.folder(), &notebooks(args)?.library(), &request)?;
    let comments = specs::comments(&project, personal.folder())?;
    let (sent, waiting): (Vec<_>, Vec<_>) = comments.iter().filter(|c| c.path == *path).partition(|c| c.counts());
    if !waiting.is_empty() && !args.json {
        let them = if waiting.len() == 1 { "1 comment is" } else { &format!("{} comments are", waiting.len()) };
        eprintln!(
            "{them} left out, because the line changed. To see which: `ai-orchestra specs {asked}`. Decide about them in the window."
        );
    }
    made_text(args, made, json!({ "document": path, "comments": sent.len(), "waiting": waiting.len() }))
}

fn made_text(args: &Args, made: PreparedStep, about: Value) -> Result<Answer, Failure> {
    let errors: Vec<Diagnostic> = made.preview.errors.iter().chain(made.preview.blocks.iter().flat_map(|b| &b.errors)).cloned().collect();
    let text = if args.only_text { made.preview.plain } else { made.preview.text };
    let Some(text) = text else {
        // As in `build`: what is saved to a file is only the text.
        if !args.json {
            eprint!("{}", lines(&errors, ""));
        }
        return Ok(Answer { text: String::new(), ..rejected(&errors) });
    };
    let mut data = json!({ "valid": true, "title": made.title, "command": made.command, "text": text, "pieces": args.pieces });
    if let (Value::Object(all), Value::Object(more)) = (&mut data, about) {
        all.extend(more);
    }
    Ok(Answer { data, text, ok: true })
}

fn spec_text(s: &Spec, guides: &[SpecGuide], comments: &[Comment]) -> String {
    let mut text = format!("{}  {}{}\n{}\n\n", s.key, s.name, if s.active { " (active)" } else { "" }, s.folder);
    text += &format!("{}\n  {}\n\nDocuments\n", next_name(s), s.reason);
    for d in &s.documents {
        text += &format!("  {}{}\n", d.path, state_name(d.state));
    }
    if !s.doubts.is_empty() {
        text += "\nTo clear up\n";
        for d in &s.doubts {
            text += &format!("  {}:{}  {}\n", d.path, d.line, d.text);
        }
    }
    if let Some(t) = &s.tasks {
        text += &format!("\nTasks: {} of {} done\n", t.done, t.total);
        for p in &t.phases {
            text += &format!("  {} of {}  {}\n", p.done, p.total, if p.name.is_empty() { "Without a title" } else { &p.name });
        }
        if let (Some(n), Some(list)) = (&t.next, s.documents.iter().find(|d| d.role == Some(SpecRole::Tasks))) {
            text += &format!(
                "  Next one, in {}:{}: {}{}\n",
                list.path,
                n.line,
                n.id.as_ref().map(|i| format!("{i} ")).unwrap_or_default(),
                n.text
            );
        }
    }
    if !comments.is_empty() {
        text += "\nWhat the person said about it\n";
        for c in comments {
            let line = c.line.map(|n| format!(":{n}")).unwrap_or_default();
            let note = match c.state {
                CommentState::Placed => String::new(),
                CommentState::Changed => format!(" (its line changed, so it waits; it used to say: {})", c.quote.trim()),
                CommentState::Kept => format!(" (its line changed and it still applies; it used to say: {})", c.quote.trim()),
                CommentState::Gone => " (the document isn't there now)".into(),
            };
            text += &format!("  {}{line}{note}\n    {}\n", c.path, c.text.replace('\n', "\n    "));
        }
        if let Some(c) = comments.iter().find(|c| c.counts()) {
            let name = c.path.strip_prefix(&s.folder).unwrap_or(&c.path).trim_start_matches('/');
            text += &format!("  The text that asks for it: `ai-orchestra specs {} --fix {name}`\n", s.key);
        }
    }
    text += "\nGuides that Claude Code gets while it works on this\n";
    let (unread, read): (Vec<_>, Vec<_>) = guides.iter().partition(|g| g.unread_because.is_some());
    for g in &read {
        let when = match &g.when {
            When::AtStart => String::new(),
            When::OnEnter(folder) => format!(", when it works in {folder}"),
            When::OnTouch(paths) => format!(", when it touches {}", paths.join(", ")),
        };
        text += &format!("  {}{when}\n", g.path);
    }
    if read.is_empty() {
        text += "  None\n";
    }
    for g in unread {
        text += &format!("  It will NOT get {}, because `{}` exists\n", g.path, g.unread_because.as_deref().unwrap_or_default());
    }
    text
}

fn list_mockups(args: &Args) -> Result<Answer, Failure> {
    let here = Path::new(".");
    let root = project_root(args, here)?.map_or_else(|| here.canonicalize(), |r| r.canonicalize())?;
    let project = Project::open(&root)?;
    let list = showcase::list(&personal_folder()?, &project);
    let several = list.iter().any(|m| m.project != project.name());
    let describe = |m: &Mockup| {
        let state = match m.state {
            MockupState::Pending => "waiting for a person to review it".into(),
            MockupState::Waiting => format!("a person asked to correct version {}", m.versions.len()),
            MockupState::Approved => format!("approved, version {}", m.approved.unwrap_or_default()),
            MockupState::Reviewed => "reviewed".into(),
            MockupState::Discarded => "discarded".to_string(),
        };
        let mut text = format!("{}: {state}\n  File: {}\n", m.title, m.file);
        let mut add = |name: &str, value: &str| {
            if !value.is_empty() {
                text.push_str(&format!("  {name}: {value}\n"));
            }
        };
        add("Project", if several { &m.project } else { "" });
        add("About", &m.about);
        add("Options", &m.options.join("; "));
        add("Who", &m.author);
        add("Why not", &m.why);
        if m.state == MockupState::Waiting {
            let asked =
                m.versions.last().map(|v| v.notes.iter().enumerate().map(|(i, n)| format!("{}. {}", i + 1, n.text)).collect::<Vec<_>>());
            add("What to correct", &asked.unwrap_or_default().join(" "));
        }
        add("To see it outside", m.run.as_deref().unwrap_or_default());
        add(
            "Problem",
            match m.problem {
                Some(MockupProblem::Missing) => "its file is no longer there",
                Some(MockupProblem::UnknownKind) => "AI Orchestra can't show this kind of file",
                Some(MockupProblem::NotKept) | None => "",
            },
        );
        text
    };
    let text = list.iter().map(describe).collect::<Vec<_>>().join("\n");
    Ok(Answer {
        text: if list.is_empty() { "There are no mockups. To deliver one: `ai-orchestra mockup`.\n".into() } else { text },
        data: json!({ "mockups": list.iter().map(mockup_data).collect::<Vec<_>>() }),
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
