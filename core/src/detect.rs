//! What can be known about a project without guessing. Every fact says which file it comes from.
//! What counts as evidence is in `config/tecnologias.toml`.

use crate::claude;
use crate::index::Zone;
use crate::language::{Language, write_in};
use crate::model::{ConnectionKind, Error, ProjectFile};
use crate::paths;
use crate::project::Project;
use serde::Deserialize;
use std::collections::{BTreeMap, BTreeSet};

const RULES: &str = include_str!("../../config/tecnologias.toml");
/// More tasks than this do not fit on one screen.
pub(crate) const MAX_ZONES: usize = 10;
const MAX_READ: usize = 3;
/// Kinds that are read before working, not worked on.
const TEXTS: [&str; 5] = ["contexto", "guia", "decision", "documento", "prompt"];
/// What each common script does, by its name.
const SCRIPTS: [(&str, Does); 7] = [
    ("test", Does::Test),
    ("build", Does::Build),
    ("dev", Does::Start),
    ("start", Does::Start),
    ("serve", Does::Start),
    ("lint", Does::Check),
    ("check", Does::Check),
];

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Rules {
    #[serde(rename = "formato")]
    _format: u32,
    #[serde(rename = "ajenas")]
    foreign: Vec<String>,
    #[serde(rename = "modulos")]
    modules: Vec<String>,
    #[serde(rename = "tecnologias")]
    technologies: Vec<Clue>,
    #[serde(rename = "pruebas")]
    tests: Vec<Clue>,
    #[serde(rename = "reportes")]
    reports: Vec<Reporter>,
    pub scripts: Vec<ScriptRule>,
}

/// Which files have scripts, and how each one runs.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct ScriptRule {
    #[serde(rename = "archivos")]
    pub files: Vec<String>,
    #[serde(rename = "forma")]
    pub shape: ScriptShape,
    /// What runs a file that doesn't say it.
    #[serde(default, rename = "con")]
    pub with: String,
    /// What goes before its name.
    #[serde(default, rename = "orden")]
    pub command: String,
    /// The ones whose name is this and then its own run with it.
    #[serde(default, rename = "alrededor")]
    pub around: Vec<String>,
    #[serde(default, rename = "comentario")]
    pub comment: String,
    /// Only if a person chooses the file.
    #[serde(default, rename = "escogido")]
    pub chosen: bool,
}

#[derive(Clone, Copy, PartialEq, Eq, Deserialize)]
pub(crate) enum ScriptShape {
    #[serde(rename = "archivo")]
    File,
    #[serde(rename = "declarados")]
    Declared,
    #[serde(rename = "objetivos")]
    Targets,
}

impl ScriptRule {
    /// Where the name of the file is among the ones it looks for.
    pub fn place(&self, path: &str) -> Option<usize> {
        self.files.iter().position(|n| matches(paths::name(path), n))
    }
}

/// How a tool is asked for a report that can be read.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Reporter {
    #[serde(rename = "en")]
    within: Vec<String>,
    #[serde(default, rename = "antes")]
    before: String,
    #[serde(default, rename = "agrega")]
    after: String,
    #[serde(default, rename = "deja")]
    leaves: Vec<String>,
    #[serde(default)]
    variable: String,
    #[serde(default, rename = "valor")]
    value: String,
    /// With this in what runs, it already says where its report goes.
    #[serde(default, rename = "salvo")]
    unless: String,
    #[serde(rename = "lenguajes")]
    languages: Vec<String>,
}

const SAVE: &str = "ai-orchestra tests --save";

impl Reporter {
    /// What to run so that the report is kept. `script` says that the command is one of `npm`, which passes on what goes after `--`.
    fn lines(&self, command: &str, script: bool) -> Vec<String> {
        if !self.leaves.is_empty() {
            return vec![command.into(), SAVE.into()];
        }
        let parts = [self.before.as_str(), command, if script && !self.after.is_empty() { "--" } else { "" }, &self.after];
        vec![format!("{} | {SAVE} -", parts.into_iter().filter(|t| !t.is_empty()).collect::<Vec<_>>().join(" "))]
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Clue {
    #[serde(rename = "nombre", alias = "orden")]
    says: String,
    #[serde(rename = "archivos")]
    files: Vec<String>,
    #[serde(rename = "contiene")]
    contains: Option<String>,
    #[serde(default, rename = "siempre")]
    always: bool,
    #[serde(default, rename = "lenguajes")]
    languages: Vec<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Fact {
    pub value: String,
    pub source: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) enum Does {
    Test,
    Build,
    Start,
    Check,
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Command {
    pub does: Does,
    pub line: String,
    /// Where it runs.
    pub folder: String,
    pub source: String,
    /// What it covers. Empty if it could be anything.
    languages: Vec<String>,
}

impl Command {
    pub fn written(&self, l: Language) -> String {
        if self.folder.is_empty() { self.line.clone() } else { write_in!(l, "{}, desde {}/", "{}, from {}/", self.line, self.folder) }
    }
}

/// A folder whose tests are run together, with one command.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Suite {
    /// The root is the empty string.
    pub folder: String,
    pub line: String,
    /// What it covers. Empty if it could be anything.
    pub languages: Vec<String>,
    /// What to run, from that folder, so that its report is kept.
    pub save: Vec<String>,
    /// Where the tool leaves its report by itself, from that folder.
    pub leaves: Vec<String>,
}

impl Suite {
    pub fn covers(&self, f: &ProjectFile) -> bool {
        paths::inside(&f.path, &self.folder)
            && (self.languages.is_empty() || f.language.as_ref().is_some_and(|l| self.languages.contains(l)))
    }
}

/// A folder where people work.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Place {
    /// The root is the empty string.
    pub folder: String,
    pub files: usize,
    /// The project itself says it matters: it has its own guide, is a module or is marked as important.
    pub anchored: bool,
}

#[derive(Clone)]
pub(crate) struct Places {
    pub list: Vec<Place>,
    /// How many did not fit.
    pub left_out: usize,
}

/// `*` stands for anything, once.
fn matches(name: &str, pattern: &str) -> bool {
    match pattern.split_once('*') {
        None => name == pattern,
        Some((a, b)) => name.len() >= a.len() + b.len() && name.starts_with(a) && name.ends_with(b),
    }
}

impl Rules {
    pub fn load() -> Result<Self, Error> {
        toml::from_str(RULES).map_err(|e| Error::Config(e.to_string()))
    }

    /// The project's own files: neither hidden folders nor code brought from elsewhere.
    pub fn own<'a>(&'a self, p: &'a Project) -> impl Iterator<Item = &'a ProjectFile> {
        p.files.values().filter(|f| {
            let folder = paths::folder(&f.path);
            folder.is_empty() || !folder.split('/').any(|c| c.starts_with('.') || self.foreign.iter().any(|x| x == c))
        })
    }

    /// Files that give a clue, the closest to the root first.
    fn found<'a>(&'a self, p: &'a Project, clue: &'a Clue) -> impl Iterator<Item = &'a str> {
        let named = self.own(p).filter(|f| clue.files.iter().any(|n| matches(paths::name(&f.path), n)));
        let mut list: Vec<&str> = named.map(|f| f.path.as_str()).collect();
        list.sort_by_key(|r| (r.matches('/').count(), *r));
        list.into_iter().filter(|r| match &clue.contains {
            None => true,
            Some(text) => p.read(r).is_ok_and(|l| l.text.contains(text.as_str())),
        })
    }

    pub fn technologies(&self, p: &Project, l: Language) -> Vec<Fact> {
        let mut list: Vec<Fact> = vec![];
        for clue in &self.technologies {
            if let Some(source) = self.found(p, clue).next() {
                list.push(Fact { value: clue.says.clone(), source: source.into() });
            }
        }
        let mut languages: BTreeMap<&str, (usize, &str)> = BTreeMap::new();
        for f in self.own(p).filter(|f| f.kind == "codigo") {
            let Some(l) = &f.language else { continue };
            let folder = paths::folder(&f.path);
            let (count, common) = languages.entry(l).or_insert((0, folder));
            *count += 1;
            while !common.is_empty() && *common != folder && !paths::inside(folder, common) {
                *common = paths::folder(common);
            }
        }
        let mut languages: Vec<_> = languages.into_iter().collect();
        languages.sort_by_key(|(_, (count, _))| std::cmp::Reverse(*count));
        list.extend(languages.into_iter().take(4).map(|(id, (count, folder))| Fact {
            value: p.config.languages[id].name.clone(),
            source: match (folder, count) {
                ("", 1) => write_in!(l, "1 archivo", "1 file"),
                ("", n) => write_in!(l, "{n} archivos", "{n} files"),
                (f, _) => format!("{f}/"),
            },
        }));
        list
    }

    /// The ones the project declares, and the usual ones of its tools.
    pub fn commands(&self, p: &Project) -> Vec<Command> {
        let mut list: Vec<Command> = vec![];
        for f in self.own(p) {
            let folder = paths::folder(&f.path);
            let (names, tool, languages) = match paths::name(&f.path) {
                "package.json" => {
                    (json_scripts(p, &f.path), package_manager(p, folder), &["typescript", "tsx", "javascript", "html", "css"][..])
                }
                "composer.json" => (json_scripts(p, &f.path), "composer".into(), &["php"][..]),
                "Makefile" => (make_targets(p, &f.path), "make".into(), &[][..]),
                _ => continue,
            };
            let mut done = BTreeSet::new();
            for (name, does) in SCRIPTS {
                if names.contains(name) && done.insert(does) {
                    let run = if tool == "npm" && !matches!(name, "test" | "start") { "npm run" } else { &tool };
                    list.push(Command {
                        does,
                        line: format!("{run} {name}"),
                        folder: folder.into(),
                        source: f.path.clone(),
                        languages: languages.iter().map(|l| l.to_string()).collect(),
                    });
                }
            }
        }
        for clue in &self.tests {
            for source in self.found(p, clue) {
                let folder = paths::folder(source);
                let known = list.iter().any(|c| c.does == Does::Test && c.folder == folder);
                if !known && (clue.always || !tests_in(p, folder).is_empty()) {
                    list.push(Command {
                        does: Does::Test,
                        line: clue.says.clone(),
                        folder: folder.into(),
                        source: source.into(),
                        languages: clue.languages.clone(),
                    });
                }
            }
        }
        list.sort_by(|a, b| (a.does, a.folder.matches('/').count(), &a.folder).cmp(&(b.does, b.folder.matches('/').count(), &b.folder)));
        list
    }

    /// The folders where tests are run. A tool that is run from above takes the ones below with it.
    pub fn suites(&self, p: &Project) -> Vec<Suite> {
        let tests: Vec<Command> = self.commands(p).into_iter().filter(|c| c.does == Does::Test).collect();
        let declared = |c: &Command| matches!(paths::name(&c.source), "package.json" | "composer.json" | "Makefile");
        let covers = |above: &Command, c: &Command| {
            !declared(c)
                && above.folder != c.folder
                && paths::inside(&c.folder, &above.folder)
                && (above.languages.iter().any(|l| c.languages.contains(l)) || what_it_runs(p, above).contains(&c.line))
        };
        let own = tests.iter().filter(|c| !tests.iter().any(|above| covers(above, c)));
        own.map(|c| {
            let runs = what_it_runs(p, c);
            let reporter = self.reports.iter().find(|r| r.within.iter().any(|t| runs.contains(t)));
            // What goes after the name of a script reaches the tool. What goes after a target of `make` does not.
            let reaches = !matches!(paths::name(&c.source), "composer.json" | "Makefile");
            let save = match reporter {
                Some(r) if r.after.is_empty() || reaches => r.lines(&c.line, c.line.starts_with("npm ")),
                _ => vec![format!("{} 2>&1 | {SAVE} -", c.line)],
            };
            let leaves = reporter.map(|r| r.leaves.clone()).unwrap_or_default();
            Suite { folder: c.folder.clone(), line: c.line.clone(), languages: c.languages.clone(), save, leaves }
        })
        .collect()
    }

    /// What a script needs so that its tools leave their report in a file: a variable and its value, with `{archivo}` where that
    /// file goes. The tools are the ones that it names, or that the tests of the project use: it may run them through another.
    pub fn told(&self, p: &Project, script: &str) -> Vec<(&str, &str)> {
        let tests = self.commands(p).into_iter().filter(|c| c.does == Does::Test).map(|c| what_it_runs(p, &c));
        let all = tests.chain([script.into()]).collect::<Vec<_>>().join("\n");
        let used = |r: &&Reporter| r.within.iter().any(|t| all.contains(t)) && (r.unless.is_empty() || !all.contains(&r.unless));
        self.reports.iter().filter(|r| !r.variable.is_empty()).filter(used).map(|r| (r.variable.as_str(), r.value.as_str())).collect()
    }

    /// For tests that nothing says how they are run: how each tool of their language hands over its report.
    pub fn usual_ways(&self, files: &[&ProjectFile]) -> Vec<Vec<String>> {
        let speaks = |r: &&Reporter| files.iter().any(|f| f.language.as_ref().is_some_and(|l| r.languages.contains(l)));
        self.reports.iter().filter(speaks).map(|r| r.lines(&r.within[0], false)).collect()
    }

    /// The folders that are a part with a life of its own.
    pub fn modules(&self, p: &Project) -> BTreeSet<String> {
        let is = |f: &&ProjectFile| self.modules.iter().any(|m| matches(paths::name(&f.path), m));
        self.own(p).filter(is).map(|f| paths::folder(&f.path).into()).collect()
    }

    /// Code brought from elsewhere.
    pub fn is_foreign(&self, folder: &str) -> bool {
        self.foreign.iter().any(|x| x == folder)
    }

    /// The folders worth a line in the index.
    pub fn places(&self, p: &Project) -> Places {
        let work = Work::new(self, p, false);
        // A project may be nothing but texts.
        let work = if work.total.is_empty() { Work::new(self, p, true) } else { work };
        let mut chosen: BTreeSet<String> = work.anchors.clone();
        for c in work.children("") {
            work.spread(c, &mut chosen);
        }
        work.drop_empty(&mut chosen);
        // A single folder says nothing: go down to where it divides.
        for _ in 0..4 {
            let [only] = chosen.iter().collect::<Vec<_>>()[..] else { break };
            let mut at = only.as_str();
            while let (0, [child]) = (work.direct(at), &work.children(at)[..]) {
                at = child;
            }
            let children = work.children(at);
            if children.is_empty() {
                break;
            }
            let mut next = if work.direct(at) > 0 { BTreeSet::from([at.to_string()]) } else { BTreeSet::new() };
            for c in children {
                work.spread(c, &mut next);
            }
            work.drop_empty(&mut next);
            chosen = next;
        }
        let place = |folder: String| Place {
            files: p.files.keys().filter(|r| paths::inside(r, &folder)).count(),
            anchored: work.anchors.contains(&folder),
            folder,
        };
        let mut list: Vec<Place> = chosen.into_iter().map(place).collect();
        if self.own(p).any(|f| f.kind == "codigo" && paths::folder(&f.path).is_empty()) {
            list.push(place(String::new()));
        }
        let all = list.len();
        if all > MAX_ZONES {
            // The ones inside others go first: whoever enters the outer one finds them.
            let anchored: Vec<String> = list.iter().filter(|x| x.anchored).map(|x| x.folder.clone()).collect();
            list.retain(|x| !anchored.iter().any(|a| paths::inside(&x.folder, a) && x.folder != *a));
        }
        list.sort_by_key(|x| (!x.anchored, x.folder.matches('/').count(), std::cmp::Reverse(x.files)));
        list.truncate(MAX_ZONES);
        let left_out = all - list.len();
        list.sort_by(|a, b| a.folder.cmp(&b.folder));
        Places { list, left_out }
    }

    /// The task for each place, with what the project says about it.
    pub fn zones(&self, p: &Project, places: &[Place], l: Language) -> Vec<Zone> {
        let commands = self.commands(p);
        let same_name = |x: &Place| places.iter().filter(|y| paths::name(&y.folder) == paths::name(&x.folder)).count() > 1;
        let zone = |x: &Place| {
            let name = match paths::folder(&x.folder) {
                _ if x.folder.is_empty() => p.name(),
                parent if same_name(x) && !parent.is_empty() => format!("{}/{}", paths::name(parent), paths::name(&x.folder)),
                _ => paths::name(&x.folder).into(),
            };
            Zone {
                task: format!("{}{name}", unnamed_task(l)),
                enter: if x.folder.is_empty() { self.root_code(p) } else { format!("{}/", x.folder) },
                read: if x.folder.is_empty() { vec![] } else { to_read(p, &x.folder) },
                test: how_to_test(p, &commands, &x.folder, l),
                detected: true,
                ..Zone::default()
            }
        };
        places.iter().map(zone).collect()
    }

    fn root_code(&self, p: &Project) -> String {
        let code: Vec<&str> =
            self.own(p).filter(|f| f.kind == "codigo" && paths::folder(&f.path).is_empty()).map(|f| f.path.as_str()).collect();
        if code.len() > MAX_READ { "./".into() } else { code.join(", ") }
    }
}

/// How many files people work on, by folder.
struct Work {
    direct: BTreeMap<String, usize>,
    /// At any depth.
    total: BTreeMap<String, usize>,
    anchors: BTreeSet<String>,
}

impl Work {
    fn new(rules: &Rules, p: &Project, texts: bool) -> Self {
        let mut w = Work { direct: BTreeMap::new(), total: BTreeMap::new(), anchors: BTreeSet::new() };
        for f in rules.own(p) {
            let folder = paths::folder(&f.path);
            let counts = f.kind != "prueba" && texts == TEXTS.contains(&f.kind.as_str()) && f.kind != "contexto";
            if folder.is_empty() || !counts {
                continue;
            }
            *w.direct.entry(folder.into()).or_default() += 1;
            for c in paths::ancestry(folder).into_iter().skip(1) {
                *w.total.entry(c).or_default() += 1;
            }
        }
        let guided = rules.own(p).filter_map(|f| claude::guided_folder(&f.path));
        let modules = rules
            .own(p)
            .filter(|f| rules.modules.iter().any(|m| matches(paths::name(&f.path), m)))
            .map(|f| paths::folder(&f.path).to_string());
        let important = p.folders.iter().filter(|c| p.config.is_important(c)).cloned();
        w.anchors = guided.chain(modules).chain(important).filter(|c| w.total.contains_key(c)).collect();
        w
    }

    fn direct(&self, folder: &str) -> usize {
        self.direct.get(folder).copied().unwrap_or(0)
    }

    fn children(&self, folder: &str) -> Vec<&str> {
        self.total.keys().filter(|c| paths::folder(c) == folder).map(String::as_str).collect()
    }

    /// A folder that only holds others is not a place to work: the ones inside are.
    fn spread(&self, folder: &str, chosen: &mut BTreeSet<String>) {
        let children = self.children(folder);
        if self.anchors.contains(folder) || self.direct(folder) > 0 || children.len() < 2 {
            chosen.insert(folder.into());
        } else {
            children.into_iter().for_each(|c| self.spread(c, chosen));
        }
    }

    /// Takes out the ones whose files are all in others already chosen.
    fn drop_empty(&self, chosen: &mut BTreeSet<String>) {
        let all = chosen.clone();
        chosen.retain(|c| {
            let inner = all.iter().filter(|x| paths::inside(x, c) && *x != c);
            let outermost = inner.filter(|x| !all.iter().any(|y| y != c && paths::inside(y, c) && paths::inside(x, y)));
            self.total.get(c).copied().unwrap_or(0) > outermost.map(|x| self.total.get(x).copied().unwrap_or(0)).sum()
        });
    }
}

/// The folder's own guides, and the ones elsewhere that talk about it.
fn to_read(p: &Project, folder: &str) -> Vec<String> {
    let own = |r: &str| claude::guided_folder(r).is_some_and(|c| c == folder);
    let imported = |r: &str| p.connections.iter().any(|c| c.kind == ConnectionKind::Imports && c.to == r && own(&c.from));
    let mut list: Vec<String> = p.files.values().filter(|f| own(&f.path) && f.points_to.is_none()).map(|f| f.path.clone()).collect();
    list.retain(|r| !imported(r));
    let readme = format!("{folder}/README.md");
    if p.files.contains_key(&readme) {
        list.push(readme);
    }
    for c in &p.connections {
        let from = &c.from;
        let about = c.kind == ConnectionKind::Mentions && (c.to == folder || paths::inside(&c.to, folder));
        // What is at the root is read anyway, and the app's folder is where this goes.
        let elsewhere = !paths::folder(from).is_empty() && !paths::inside(from, folder) && !from.starts_with('.');
        let guide = p.files.get(from).is_some_and(|f| matches!(f.kind.as_str(), "guia" | "decision" | "documento"));
        if about && elsewhere && guide && !list.contains(from) {
            list.push(from.clone());
        }
    }
    list.truncate(MAX_READ);
    list
}

/// How a task starts when only its folder is known.
pub(crate) fn unnamed_task(l: Language) -> &'static str {
    l.of("Cambiar algo de ", "Change something in ")
}

pub(crate) fn tests_are_in(l: Language) -> &'static str {
    l.of("sus pruebas están en ", "its tests are in ")
}

/// The command that runs in the folder or, if there is none, where its tests are. Empty if nothing says it.
fn how_to_test(p: &Project, commands: &[Command], folder: &str, l: Language) -> String {
    let tests = || commands.iter().filter(|c| c.does == Does::Test);
    let mut inside: Vec<String> =
        tests().filter(|c| c.folder == folder || paths::inside(&c.folder, folder)).map(|c| c.written(l)).collect();
    inside.truncate(2);
    if !inside.is_empty() {
        return inside.join("; ");
    }
    // One from above counts only if it covers what is here.
    let has = |l: &String| p.files.values().any(|f| f.language.as_ref() == Some(l) && paths::inside(&f.path, folder));
    let covers = |c: &&Command| c.languages.is_empty() || c.languages.iter().any(has);
    let above = paths::ancestry(folder).into_iter().rev().find_map(|a| tests().filter(covers).find(|c| c.folder == a));
    match (above, &tests_in(p, folder)[..]) {
        (Some(c), _) => c.written(l),
        (None, []) => String::new(),
        (None, [one]) => format!("{}{one}", tests_are_in(l)),
        (None, [first, ..]) => format!("{}{}/", tests_are_in(l), paths::folder(first)),
    }
}

fn tests_in<'a>(p: &'a Project, folder: &str) -> Vec<&'a str> {
    p.files.values().filter(|f| f.kind == "prueba" && paths::inside(&f.path, folder)).map(|f| f.path.as_str()).collect()
}

/// Only their names: what they run is the project's business.
fn json_scripts(p: &Project, path: &str) -> BTreeSet<String> {
    let data = p.read(path).ok().and_then(|l| serde_json::from_str::<serde_json::Value>(&l.text).ok());
    let scripts = data.as_ref().and_then(|d| d.get("scripts")?.as_object());
    let real = |v: &serde_json::Value| !v.as_str().is_some_and(|t| t.contains("no test specified"));
    scripts.into_iter().flatten().filter(|(_, v)| real(v)).map(|(k, _)| k.clone()).collect()
}

/// The command and, if it is a script of the project, what the script says. Only to know which tool it is.
fn what_it_runs(p: &Project, c: &Command) -> String {
    let text = || p.read(&c.source).map(|l| l.text).unwrap_or_default();
    let script = match paths::name(&c.source) {
        "package.json" | "composer.json" => {
            let data: serde_json::Value = serde_json::from_str(&text()).unwrap_or_default();
            data["scripts"]["test"].as_str().map(String::from)
        }
        "Makefile" => {
            let recipe = |t: &str| t.lines().skip_while(|l| !l.starts_with("test:")).skip(1).take_while(|l| l.starts_with('\t')).collect();
            Some(recipe(&text()))
        }
        _ => None,
    };
    format!("{}\n{}", c.line, script.unwrap_or_default())
}

fn make_targets(p: &Project, path: &str) -> BTreeSet<String> {
    let text = p.read(path).map(|l| l.text).unwrap_or_default();
    let target = |l: &str| l.split_once(':').filter(|(_, rest)| !rest.starts_with('=')).map(|(name, _)| name.trim_end().to_string());
    text.lines().filter_map(target).collect()
}

/// By the lock file closest to the folder.
pub(crate) fn package_manager(p: &Project, folder: &str) -> String {
    const LOCKS: [(&str, &str); 5] = [
        ("package-lock.json", "npm"),
        ("pnpm-lock.yaml", "pnpm"),
        ("yarn.lock", "yarn"),
        ("bun.lock", "bun run"),
        ("bun.lockb", "bun run"),
    ];
    let with = |c: String| LOCKS.iter().find(|(f, _)| p.files.contains_key(&if c.is_empty() { f.to_string() } else { format!("{c}/{f}") }));
    paths::ancestry(folder).into_iter().rev().find_map(with).map_or("npm", |(_, tool)| tool).into()
}
