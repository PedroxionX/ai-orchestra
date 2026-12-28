//! What was made with Spec Kit: its specs, how far each one is and what comes next. Everything comes from its files and
//! nothing is written in the project. What the files don't say is left unsaid.

mod comments;
mod prepare;

pub(crate) use comments::FOLDER as COMMENTS;
pub(crate) use comments::own_piece;
pub use comments::{Comment, CommentChange, CommentState, FixRequest, NewComment, add_comment, change_comment, comments, prepare_fix};
pub(crate) use prepare::with_pieces;
pub use prepare::{CommandForm, PreparedStep, StepChoice, StepRequest, prepare};

use crate::claude::{self, Permissions, When};
use crate::config::pattern;
use crate::language::{say, spoken};
use crate::links;
use crate::model::Error;
use crate::paths;
use crate::project::{Project, modified, with_slashes};
use pulldown_cmark::{Event, HeadingLevel, Options, Parser, Tag, TagEnd};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::ops::Range;
use std::path::Path;
use std::sync::LazyLock;
use ts_rs::TS;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Settings {
    #[serde(rename = "formato")]
    format: u32,
    #[serde(rename = "carpeta")]
    folder: String,
    specs: String,
    #[serde(rename = "activa")]
    active: String,
    #[serde(rename = "activa_en")]
    active_key: String,
    #[serde(rename = "constitucion")]
    constitution: String,
    #[serde(rename = "plantillas")]
    templates: String,
    #[serde(rename = "duda")]
    doubt: String,
    #[serde(rename = "agente")]
    agent: String,
    /// The first one that is there.
    #[serde(rename = "agente_en")]
    agent_key: Vec<String>,
    #[serde(rename = "agente_ajustes")]
    agent_settings: String,
    #[serde(rename = "agente_separador")]
    separator_key: String,
    #[serde(rename = "formas")]
    forms: Vec<prepare::Form>,
    #[serde(rename = "documentos")]
    documents: Documents,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Documents {
    spec: Known,
    plan: Known,
    #[serde(rename = "tareas")]
    tasks: Known,
    #[serde(rename = "constitucion")]
    constitution: Known,
}

/// A document that Spec Kit makes from a template.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Known {
    #[serde(rename = "archivo")]
    file: String,
    #[serde(rename = "plantilla")]
    template: String,
    #[serde(rename = "sin_llenar")]
    unfilled: Vec<String>,
    #[serde(rename = "titulos")]
    titles: Vec<String>,
}

static SETTINGS: LazyLock<Settings> = LazyLock::new(|| {
    let s: Settings = toml::from_str(include_str!("../../config/spec-kit.toml")).expect("config/spec-kit.toml is valid");
    assert_eq!(s.format, 1);
    s
});

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct SpecsView {
    /// One for each folder prepared with Spec Kit. None if the project doesn't use it.
    pub kits: Vec<SpecKit>,
    /// The ones to choose from, in order.
    pub steps: Vec<StepChoice>,
    /// The ways that agents write a command.
    pub forms: Vec<CommandForm>,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct SpecKit {
    /// The project's root is the empty string.
    pub folder: String,
    pub constitution: Option<SpecDocument>,
    /// How its agent writes the commands. `None` if it isn't known.
    pub form: Option<String>,
    /// By how far they are, and then by folder.
    pub specs: Vec<Spec>,
    /// Next to the specs, but of none of them.
    pub loose: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Spec {
    /// What people call it: `001`, `F13`.
    pub key: String,
    pub name: String,
    pub folder: String,
    /// The one that Spec Kit works on if nobody says another.
    pub active: bool,
    pub stage: SpecStage,
    /// `None` if the files don't say it.
    pub step: Option<SpecStep>,
    pub step_name: String,
    /// Why that is the step, or why it isn't known.
    pub reason: String,
    /// The three main ones go first.
    pub documents: Vec<SpecDocument>,
    pub doubts: Vec<Doubt>,
    /// `None` if there is no list, or if it has nothing to check.
    pub tasks: Option<TaskList>,
    /// Paths of the project that its plan and its tasks name.
    #[serde(skip)]
    pub touches: BTreeSet<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum SpecStage {
    /// It has a plan.
    InProgress,
    Written,
    Unclear,
    Finished,
}

/// The commands of Spec Kit that take the work forward.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum SpecStep {
    Constitution,
    Specify,
    Clarify,
    Plan,
    Tasks,
    Analyze,
    Implement,
    Converge,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct SpecDocument {
    pub path: String,
    /// `None` for the ones that are not of every spec.
    pub role: Option<SpecRole>,
    pub state: DocumentState,
    /// Milliseconds since 1970.
    pub modified: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum SpecRole {
    Spec,
    Plan,
    Tasks,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
#[serde(rename_all = "snake_case")]
pub enum DocumentState {
    Written,
    /// Spec Kit copied it and nobody has filled it in.
    Template,
    Empty,
    Unreadable,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct Doubt {
    pub path: String,
    pub line: usize,
    pub text: String,
    /// As it is written, to find it in its line.
    pub mark: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct TaskList {
    pub done: usize,
    pub total: usize,
    pub phases: Vec<TaskPhase>,
    /// The first one that isn't checked.
    pub next: Option<NextTask>,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct TaskPhase {
    /// Empty if the tasks have no title above.
    pub name: String,
    pub line: usize,
    pub done: usize,
    pub total: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct NextTask {
    /// Such as `T012`, if it has one.
    pub id: Option<String>,
    /// As it is written, with its marks.
    pub text: String,
    pub line: usize,
    /// Its place in `phases`.
    pub phase: usize,
}

/// A guide that counts when somebody works on a spec.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct SpecGuide {
    pub path: String,
    pub outside_project: bool,
    pub when: When,
    pub imported_by: Option<String>,
    /// Why Claude Code will not read it, if it will not.
    pub unread_because: Option<String>,
}

impl SpecRole {
    const ALL: [SpecRole; 3] = [SpecRole::Spec, SpecRole::Plan, SpecRole::Tasks];

    fn known(self) -> &'static Known {
        let d = &SETTINGS.documents;
        match self {
            SpecRole::Spec => &d.spec,
            SpecRole::Plan => &d.plan,
            SpecRole::Tasks => &d.tasks,
        }
    }
}

/// The project as it is now: what Git ignores also counts, and the texts are read again.
pub fn view(p: &Project) -> SpecsView {
    SpecsView { kits: kits(p).iter().map(|k| kit(p, k)).collect(), steps: prepare::choices(), forms: prepare::forms() }
}

/// The guides an agent gets when it starts next to the specs and works on what this one names.
pub fn guides(p: &Project, spec: &str, permissions: &Permissions) -> Result<Vec<SpecGuide>, Error> {
    let view = view(p);
    let found = view.kits.iter().find_map(|k| Some((k, k.specs.iter().find(|s| s.folder == spec)?)));
    let (kit, spec) = found.ok_or_else(|| Error::Unavailable(spec.into()))?;
    let counts = |w: &When| match w {
        When::AtStart => true,
        When::OnEnter(folder) => spec.touches.iter().any(|t| t == folder || paths::inside(t, folder)),
        When::OnTouch(patterns) => patterns.iter().filter_map(|x| pattern(x).ok()).any(|x| spec.touches.iter().any(|t| x.is_match(t))),
    };
    let received = claude::instructions(p, &kit.folder, permissions).items.into_iter().filter(|i| counts(&i.when));
    let mut list: Vec<SpecGuide> = received
        .map(|i| SpecGuide {
            path: i.path,
            outside_project: i.outside_project,
            when: i.when,
            imported_by: i.imported_by,
            unread_because: None,
        })
        .collect();
    for (path, cause) in claude::unread(p) {
        let Some(folder) = claude::guided_folder(&path) else { continue };
        let near = paths::inside(&kit.folder, &folder) || kit.folder == folder || counts(&When::OnEnter(folder.clone()));
        if near && !list.iter().any(|g| g.path == path) {
            list.push(SpecGuide {
                path,
                outside_project: false,
                when: When::OnEnter(folder),
                imported_by: None,
                unread_because: Some(cause),
            });
        }
    }
    Ok(list)
}

/// What to watch besides the folders of the project, because Git may ignore it.
pub(crate) fn folders(p: &Project) -> Vec<String> {
    let mut list = vec![];
    for k in kits(p) {
        let own = at(&k, &SETTINGS.folder);
        list.push(at(&own, paths::folder(&SETTINGS.constitution)));
        list.push(own);
        let specs = at(&k, &SETTINGS.specs);
        for root in active(p, &k).into_iter().chain([specs]) {
            list.extend(files(p, &root).0);
        }
    }
    list
}

fn at(folder: &str, name: &str) -> String {
    paths::join(folder, name).unwrap_or_default()
}

/// What Spec Kit writes in this folder, if it was prepared with it: what is its own and the specs.
pub(crate) fn own_folders(root: &Path) -> Option<[&'static str; 2]> {
    root.join(&SETTINGS.folder).is_dir().then(|| [SETTINGS.folder.as_str(), SETTINGS.specs.as_str()])
}

/// The folder with the specs of the whole project, and its constitution if there is one. `None` without any of them.
pub(crate) fn to_follow(p: &Project) -> Option<(&'static str, Option<String>)> {
    let [own, specs] = own_folders(p.root())?;
    let constitution = at(own, &SETTINGS.constitution);
    let there = p.root().join(specs).is_dir() && !p.is_left_out(specs);
    there.then(|| (specs, p.root().join(&constitution).is_file().then_some(constitution)))
}

/// The folders prepared with Spec Kit.
fn kits(p: &Project) -> Vec<String> {
    let own = |f: &str| f.split('/').any(|x| x == SETTINGS.folder);
    let has_one = |f: &String| p.root().join(f).join(&SETTINGS.folder).is_dir() && !p.is_left_out(&at(f, &SETTINGS.folder));
    p.folders.iter().filter(|f| !own(f) && has_one(f)).cloned().collect()
}

/// The folder of the spec that Spec Kit works on, if it says one that exists.
fn active(p: &Project, kit: &str) -> Option<String> {
    let file = p.read(&at(&at(kit, &SETTINGS.folder), &SETTINGS.active)).ok()?;
    let data: serde_json::Value = serde_json::from_str(&file.text).ok()?;
    let said = data.get(&SETTINGS.active_key)?.as_str()?.trim();
    let folder = if Path::new(said).is_absolute() {
        with_slashes(Path::new(said).strip_prefix(p.root()).ok()?)
    } else {
        paths::join(kit, &said.replace('\\', "/"))?
    };
    let is_spec = !folder.is_empty() && folder != kit && folder != at(kit, &SETTINGS.specs);
    (is_spec && p.root().join(&folder).is_dir()).then_some(folder)
}

/// The folders and files in there, whatever Git says, with the date of each file.
fn files(p: &Project, folder: &str) -> (Vec<String>, BTreeMap<String, u64>) {
    let (mut folders, mut files) = (vec![], BTreeMap::new());
    if p.is_left_out(folder) {
        return (folders, files);
    }
    let mut walker = p.walker(&p.root().join(folder));
    walker.git_ignore(false).git_exclude(false).ignore(false).hidden(true);
    walker.filter_entry(|e| e.file_name() != "node_modules");
    for e in walker.build().flatten() {
        let Ok(path) = e.path().strip_prefix(p.root()).map(with_slashes) else { continue };
        if e.file_type().is_some_and(|t| t.is_dir()) {
            folders.push(path);
        } else if !p.config.is_secret(&path) && !(e.path_is_symlink() && p.read(&path).is_err()) {
            files.insert(path, e.metadata().map_or(0, |m| modified(&m)));
        }
    }
    (folders, files)
}

fn kit(p: &Project, kit: &str) -> SpecKit {
    let root = at(kit, &SETTINGS.specs);
    let active = active(p, kit);
    let mut all = files(p, &root).1;
    if let Some(a) = &active {
        all.extend(files(p, a).1);
    }

    // Sorted, so the folder that contains another goes first.
    let mut folders: BTreeSet<String> = active.iter().cloned().collect();
    let with = |role: SpecRole| -> BTreeSet<&str> {
        all.keys().filter(|f| paths::name(f) == role.known().file).map(|f| paths::folder(f)).filter(|f| *f != root).collect()
    };
    folders.extend(with(SpecRole::Spec).into_iter().map(String::from));
    for f in with(SpecRole::Plan).union(&with(SpecRole::Tasks)) {
        // Without a spec of its own, a plan inside a spec is one more of its documents.
        if !folders.iter().any(|x| paths::inside(f, x)) {
            folders.insert(f.to_string());
        }
    }

    let mut documents: BTreeMap<&String, Vec<(&String, u64)>> = folders.iter().map(|f| (f, vec![])).collect();
    let mut loose = vec![];
    for (path, date) in &all {
        match folders.iter().filter(|f| paths::inside(path, f)).max_by_key(|f| f.len()) {
            Some(f) => documents.entry(f).or_default().push((path, *date)),
            None => loose.push(path.clone()),
        }
    }
    let mut specs: Vec<Spec> = documents.into_iter().map(|(f, d)| spec(p, kit, f, &d, active.as_ref() == Some(f))).collect();
    specs.sort_by(|a, b| (a.stage, &a.folder).cmp(&(b.stage, &b.folder)));

    let path = at(&at(kit, &SETTINGS.folder), &SETTINGS.constitution);
    let constitution = p.root().join(&path).metadata().ok().map(|m| {
        let state = read(p, kit, &path, &SETTINGS.documents.constitution).0;
        SpecDocument { path, role: None, state, modified: modified(&m) }
    });
    SpecKit { folder: kit.into(), constitution, form: prepare::form_of(p, kit), specs, loose }
}

fn spec(p: &Project, kit: &str, folder: &str, files: &[(&String, u64)], active: bool) -> Spec {
    let mut documents: Vec<SpecDocument> = files
        .iter()
        .map(|(path, date)| {
            let role = SpecRole::ALL.into_iter().find(|r| **path == at(folder, &r.known().file));
            SpecDocument { path: path.to_string(), role, state: DocumentState::Written, modified: *date }
        })
        .collect();
    documents.sort_by_key(|d| (d.role.is_none(), d.role));

    let (mut name, mut doubts, mut tasks, mut touches) = (None, vec![], None, BTreeSet::new());
    for d in &mut documents {
        let Some(role) = d.role else { continue };
        let known = role.known();
        let (state, text) = read(p, kit, &d.path, known);
        d.state = state;
        if state != DocumentState::Written {
            continue;
        }
        let read = Reading::of(&text);
        name = name.or_else(|| read.title(known));
        doubts.extend(read.doubts(&d.path));
        if role == SpecRole::Tasks {
            tasks = read.tasks();
        }
        if role != SpecRole::Spec {
            let named = links::analyze(&text).paths.into_iter().filter_map(|(path, _)| paths::join(kit, &path));
            touches.extend(named.filter(|t| is_work(p, kit, folder, t)));
        }
    }
    let (key, slug) = split_name(paths::name(folder));
    let (stage, step, reason) = progress(&documents, &doubts, tasks.as_ref());
    Spec {
        key,
        name: name.unwrap_or(slug),
        folder: folder.into(),
        active,
        stage,
        step,
        step_name: step.map_or_else(|| say!("No se sabe qué sigue", "What comes next isn't known"), |s| s.name(spoken()).into()),
        reason,
        documents,
        doubts,
        tasks,
        touches,
    }
}

/// Is it a place where the work is done? The file may not exist yet, but some folder above it does.
fn is_work(p: &Project, kit: &str, spec: &str, path: &str) -> bool {
    let ours = [at(kit, &SETTINGS.specs), at(kit, &SETTINGS.folder), spec.to_string()];
    if path == kit || ours.iter().any(|f| f == path || paths::inside(path, f)) {
        return false;
    }
    p.files.contains_key(path) || paths::ancestry(path).iter().any(|f| f != kit && !f.is_empty() && p.folders.contains(f))
}

/// The first rule that applies wins, and it says why.
fn progress(documents: &[SpecDocument], doubts: &[Doubt], tasks: Option<&TaskList>) -> (SpecStage, Option<SpecStep>, String) {
    let state = |r: SpecRole| documents.iter().find(|d| d.role == Some(r)).map(|d| d.state);
    let written = |r| state(r) == Some(DocumentState::Written);
    let planned = if written(SpecRole::Plan) { SpecStage::InProgress } else { SpecStage::Written };
    if let Some(r) = SpecRole::ALL.into_iter().find(|r| state(*r) == Some(DocumentState::Unreadable)) {
        let file = &r.known().file;
        let why = say!("No se pudo leer `{file}`: es muy grande o no es texto.", "`{file}` couldn't be read: it's too big or isn't text.");
        return (SpecStage::Unclear, None, why);
    }
    let missing = |r: SpecRole| {
        let file = &r.known().file;
        match state(r) {
            Some(DocumentState::Template) => {
                say!("`{file}` sigue siendo la plantilla: nadie lo ha llenado.", "`{file}` is still the template: nobody has filled it in.")
            }
            Some(_) => say!("`{file}` está vacío.", "`{file}` is empty."),
            None => say!("Todavía no existe `{file}`.", "There is no `{file}` yet."),
        }
    };
    if !written(SpecRole::Spec) {
        return (planned, Some(SpecStep::Specify), missing(SpecRole::Spec));
    }
    if !written(SpecRole::Plan) {
        return match doubts.len() {
            0 => (planned, Some(SpecStep::Plan), missing(SpecRole::Plan)),
            1 => {
                let why = say!(
                    "Tiene una duda marcada. Conviene resolverla antes del plan.",
                    "It has a doubt marked. It's better to solve it before the plan."
                );
                (planned, Some(SpecStep::Clarify), why)
            }
            n => {
                let why = say!(
                    "Tiene {n} dudas marcadas. Conviene resolverlas antes del plan.",
                    "It has {n} doubts marked. It's better to solve them before the plan."
                );
                (planned, Some(SpecStep::Clarify), why)
            }
        };
    }
    if !written(SpecRole::Tasks) {
        return (planned, Some(SpecStep::Tasks), missing(SpecRole::Tasks));
    }
    let Some(t) = tasks else {
        let file = &SETTINGS.documents.tasks.file;
        let why = say!(
            "`{file}` no tiene casillas. Con eso no se puede saber cuánto va ni qué sigue.",
            "`{file}` has nothing to check off. That's not enough to know how far it is or what comes next."
        );
        return (SpecStage::Unclear, None, why);
    };
    let (done, total) = (t.done, t.total);
    let Some(next) = &t.next else {
        let why = say!(
            "Todas las tareas están marcadas: {total} de {total}. Eso dice el archivo; falta comprobar que el código lo cumpla.",
            "Every task is checked: {total} of {total}. That's what the file says; the code still has to be checked against it."
        );
        return (SpecStage::Finished, Some(SpecStep::Converge), why);
    };
    let what = next.id.as_ref().unwrap_or(&next.text);
    let phase = &t.phases[next.phase].name;
    let why = if phase.is_empty() {
        say!("Van {done} de {total} tareas. Sigue {what}.", "{done} of {total} tasks are done. {what} is next.")
    } else {
        say!(
            "Van {done} de {total} tareas. Sigue {what}, en «{phase}».",
            "{done} of {total} tasks are done. {what} is next, in \"{phase}\"."
        )
    };
    (SpecStage::InProgress, Some(SpecStep::Implement), why)
}

/// `001-user-login` is `001` and `User login`. A date and a time are a single number.
fn split_name(folder: &str) -> (String, String) {
    let digits = |s: &str, n: usize| s.len() == n && s.bytes().all(|b| b.is_ascii_digit());
    let mut cut = folder.find('-').unwrap_or(folder.len());
    if digits(&folder[..cut], 8) && folder.get(cut + 1..cut + 7).is_some_and(|t| digits(t, 6)) {
        cut += 7;
    }
    let (key, rest) = folder.split_at(cut);
    if !key.contains(|c: char| c.is_ascii_digit()) {
        return (folder.into(), sentence(folder));
    }
    let rest = rest.trim_start_matches('-');
    (key.into(), sentence(if rest.is_empty() { folder } else { rest }))
}

fn sentence(slug: &str) -> String {
    let text = slug.replace(['-', '_'], " ");
    let mut letters = text.chars();
    letters.next().map_or_else(String::new, |c| c.to_uppercase().chain(letters).collect())
}

fn read(p: &Project, kit: &str, path: &str, known: &Known) -> (DocumentState, String) {
    let Ok(file) = p.read(path) else { return (DocumentState::Unreadable, String::new()) };
    if file.text.trim().is_empty() {
        return (DocumentState::Empty, String::new());
    }
    let template = at(&at(&at(kit, &SETTINGS.folder), &SETTINGS.templates), &known.template);
    let unfilled = known.unfilled.iter().all(|mark| file.text.contains(mark));
    let same = || p.read(&template).is_ok_and(|t| is_copy(&file.text, &t.text));
    (if unfilled || same() { DocumentState::Template } else { DocumentState::Written }, file.text)
}

/// The same lines, except for the ones that Spec Kit fills in when it copies the template.
fn is_copy(text: &str, template: &str) -> bool {
    let (mut a, mut b) = (text.trim().lines(), template.trim().lines());
    loop {
        match (a.next(), b.next()) {
            (None, None) => return true,
            (Some(x), Some(y)) if x.trim_end() == y.trim_end() || y.contains("[DATE]") || y.contains("$ARGUMENTS") => {}
            _ => return false,
        }
    }
}

struct Heading {
    level: HeadingLevel,
    text: String,
    at: usize,
}

struct TaskBox {
    at: usize,
    done: bool,
    text: String,
}

/// What a document says, without what is in code or in a comment.
struct Reading<'a> {
    text: &'a str,
    headings: Vec<Heading>,
    boxes: Vec<TaskBox>,
    skipped: Vec<Range<usize>>,
}

impl<'a> Reading<'a> {
    fn of(text: &'a str) -> Self {
        let mut r = Reading { text, headings: vec![], boxes: vec![], skipped: vec![] };
        let mut open: Option<Heading> = None;
        for (event, at) in Parser::new_ext(text, Options::ENABLE_YAML_STYLE_METADATA_BLOCKS | Options::ENABLE_TABLES).into_offset_iter() {
            match event {
                Event::Start(Tag::Heading { level, .. }) => open = Some(Heading { level, text: String::new(), at: at.start }),
                Event::End(TagEnd::Heading(_)) => r.headings.extend(open.take()),
                Event::Code(t) => {
                    if let Some(h) = &mut open {
                        h.text.push_str(&t);
                    }
                    r.skipped.push(at);
                }
                Event::Text(t) => {
                    if let Some(h) = &mut open {
                        h.text.push_str(&t);
                    }
                }
                Event::Start(Tag::Item) => r.boxes.extend(task(&text[at.start..], at.start)),
                Event::Start(Tag::CodeBlock(_) | Tag::MetadataBlock(_)) => r.skipped.push(at),
                Event::Start(Tag::HtmlBlock) | Event::InlineHtml(_) if text[at.clone()].trim_start().starts_with("<!--") => {
                    r.skipped.push(at)
                }
                _ => {}
            }
        }
        r
    }

    fn line(&self, at: usize) -> usize {
        self.text[..at].matches('\n').count() + 1
    }

    /// Without what goes before the name. `None` if it was left as in the template.
    fn title(&self, known: &Known) -> Option<String> {
        let whole = self.headings.iter().find(|h| h.level == HeadingLevel::H1)?.text.trim();
        let starts = |t: &&String| whole.get(..t.len()).is_some_and(|s| s.to_lowercase() == t.to_lowercase());
        let name = known.titles.iter().find(starts).map_or(whole, |t| whole[t.len()..].trim());
        (!name.is_empty() && !known.unfilled.iter().any(|m| name.contains(m.as_str()))).then(|| name.into())
    }

    fn doubts(&self, path: &str) -> Vec<Doubt> {
        let found = self.text.match_indices(SETTINGS.doubt.as_str());
        let real = found.filter(|(at, _)| !self.skipped.iter().any(|r| r.contains(at)));
        real.map(|(at, open)| {
            let rest = &self.text[at..];
            let mut depth = 0;
            let close = rest.char_indices().find_map(|(i, c)| {
                depth += i32::from(c == '[') - i32::from(c == ']');
                (depth == 0).then_some(i)
            });
            // Never closed, or closed much later: up to the end of its line.
            let end = close.filter(|i| !rest[..*i].contains("\n\n")).map_or_else(|| rest.find('\n').unwrap_or(rest.len()), |i| i + 1);
            let mark = &rest[..end];
            let text = mark[open.len()..].trim_end_matches(']').split_whitespace().collect::<Vec<_>>().join(" ");
            Doubt { path: path.into(), line: self.line(at), text, mark: mark.lines().next().unwrap_or(mark).into() }
        })
        .collect()
    }

    /// A phase is a part of the highest level that has tasks. The title of the document isn't one.
    fn tasks(&self) -> Option<TaskList> {
        if self.boxes.is_empty() {
            return None;
        }
        let alone = self.headings.iter().filter(|h| h.level == HeadingLevel::H1).count() == 1;
        let parts: Vec<&Heading> = self.headings.iter().filter(|h| !(alone && h.level == HeadingLevel::H1)).collect();
        let level = parts.iter().map(|h| h.level).min();
        let mut list = TaskList { done: 0, total: 0, phases: vec![], next: None };
        let mut current = None;
        for b in &self.boxes {
            let above = parts.iter().rfind(|h| Some(h.level) == level && h.at < b.at);
            let start = above.map(|h| h.at);
            if list.phases.is_empty() || current != start {
                current = start;
                let name = above.map(|h| h.text.trim().to_string()).unwrap_or_default();
                list.phases.push(TaskPhase { name, line: self.line(start.unwrap_or(b.at)), done: 0, total: 0 });
            }
            let phase = list.phases.len() - 1;
            list.total += 1;
            list.phases[phase].total += 1;
            if b.done {
                list.done += 1;
                list.phases[phase].done += 1;
            } else if list.next.is_none() {
                let (id, text) = task_id(&b.text);
                list.next = Some(NextTask { id, text, line: self.line(b.at), phase });
            }
        }
        Some(list)
    }
}

/// An item that starts with a box. Any sign other than an `x` is something that isn't finished, such as `[~]` or `[-]`.
fn task(item: &str, at: usize) -> Option<TaskBox> {
    let line = item.lines().next()?;
    let text = line.trim_start_matches(|c: char| c.is_ascii_digit()).strip_prefix(['-', '*', '+', '.', ')'])?.trim_start();
    let mut inside = text.strip_prefix('[')?.chars();
    let sign = inside.next()?;
    let rest = inside.as_str().strip_prefix(']')?;
    let done = matches!(sign, 'x' | 'X');
    let is_box = (done || !sign.is_alphanumeric()) && (rest.is_empty() || rest.starts_with(char::is_whitespace));
    is_box.then(|| TaskBox { at, done, text: rest.trim().into() })
}

/// `T012 [P] Do it` is `T012` and the rest. It must have letters and then a number.
fn task_id(text: &str) -> (Option<String>, String) {
    let (first, rest) = text.split_once(char::is_whitespace).unwrap_or((text, ""));
    let id = first.trim_matches(|c: char| !c.is_alphanumeric());
    let letters = id.chars().next().is_some_and(char::is_alphabetic);
    let like_one = letters && id.ends_with(|c: char| c.is_ascii_digit()) && id.chars().all(|c| c.is_alphanumeric() || "-._".contains(c));
    if like_one { (Some(id.into()), rest.trim().into()) } else { (None, text.into()) }
}
