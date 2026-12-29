//! What the UI can ask for, the same from the window and from the browser. It has no rules of its own.

mod network;
mod open;
mod scripts;
mod sync;
mod work;

use app_core::architecture::{self, ArchitectureView};
use app_core::claude::{Instructions, OutsidePlace, instructions};
use app_core::documents::{self, DocumentReview};
use app_core::index::{self, IndexView, Zone, ZoneReview};
use app_core::logbook::{self, LogChange, LogPlan, LogbookView, PromptRef};
use app_core::model::Error;
use app_core::notebook::showcase::{self, Mockup, MockupNote, MockupReview, Place, Rules};
use app_core::notebook::{
    BlockView, Diagnostic, Document, Kind, NotebookView, Notebooks, OfferedPiece, Origin, Piece, Preview, PromptDocument, PromptState,
    Proposal, ProposalRef, SaveResult, Tray, Undo, Values, check_piece, piece_from_text, preview, with_purpose,
};
use app_core::personal::{Appearance, CanvasLayout, Device, Personal, RecentProject, SectionChoice, home};
use app_core::places::{self, Move};
use app_core::prepare::{self, Plan, PlannedFile};
use app_core::received::{self, DroppedFiles, ReceivedFile};
use app_core::runs::{self, CareZone, NewTddChange, TddChange, TddUpdate, TestsRequest, TestsView};
use app_core::specs::{self, Comment, CommentChange, FixRequest, NewComment, PreparedStep, SpecGuide, SpecsView, StepRequest};
use app_core::structure::Structure;
use app_core::work::WorkUndo;
use app_core::{FileContent, Pending, Project, ProjectView, fingerprint};
use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::Value;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{SystemTime, UNIX_EPOCH};
use ts_rs::TS;

use network::*;
pub use open::{OnChange, ProjectChange};
use open::{OpenProjects, Version};
use scripts::*;
use sync::*;
use work::*;

/// Errors reach the UI as text that can be shown as is.
pub type Reply<T> = Result<T, String>;

#[derive(Serialize, TS)]
#[ts(export)]
pub struct Startup {
    pub recent: Vec<RecentProject>,
    pub appearance: Appearance,
    /// The sections of the bar, in the order the user wants, and which ones they want to see.
    pub sections: Vec<SectionChoice>,
    /// The column with the open projects shows only their initials.
    pub narrow_column: bool,
    /// The user's home folder, so paths can be shown with `~`.
    pub home: String,
    pub version: String,
    /// The folders of the ones that were open. In the browser, each tab remembers its own.
    pub open: Vec<String>,
    /// The one to show right away, if it was already chosen.
    pub project: Option<String>,
    /// In the browser, the folder that projects must be in.
    pub within: Option<String>,
}

#[derive(Serialize, TS)]
#[ts(export)]
pub struct OpenedProject {
    pub view: ProjectView,
    /// Which state of the project this is.
    version: u64,
    canvas: CanvasLayout,
    pending: Pending,
    /// Why the project could not be watched, if it could not.
    watch_error: Option<String>,
}

/// The project as it is now.
#[derive(Serialize, TS)]
#[ts(export)]
pub struct CurrentView {
    view: ProjectView,
    version: u64,
    pending: Pending,
}

const NOTHING_OPEN: &str = "No hay ningún proyecto abierto.";

pub fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

pub fn text(e: Error) -> String {
    e.to_string()
}

/// A path as a person writes it.
pub fn path_of(written: &str) -> PathBuf {
    match (written.trim().strip_prefix("~/"), home()) {
        (Some(rest), Some(home)) => home.join(rest),
        _ => PathBuf::from(written.trim()),
    }
}

/// What is common to every project, and the ones that are open.
pub struct App {
    projects: OpenProjects,
    /// The window says when it closes one. A browser may just leave.
    says_when_it_closes: bool,
    /// Where the system keeps what programs save for this user.
    data: PathBuf,
    personal: Mutex<Personal>,
    /// The mockups that were on some screen, by the name they have in its address.
    shown: Mutex<HashMap<String, Place>>,
    /// So that nobody can guess those names.
    secret: [u8; 32],
    /// The last thing decided about a proposal in each project, to take it back.
    decided: Mutex<HashMap<PathBuf, Undo>>,
    /// The last thing done with the cards of each project.
    worked: Mutex<HashMap<PathBuf, WorkUndo>>,
}

impl App {
    /// `on_change` is told each time an open project changes outside.
    pub fn new(data: PathBuf, says_when_it_closes: bool, on_change: OnChange) -> Self {
        let mut secret = [0; 32];
        getrandom::fill(&mut secret).expect("the system gives random numbers");
        let folder = places::personal(&data);
        Self {
            projects: OpenProjects::new(folder.clone(), on_change),
            says_when_it_closes,
            personal: Mutex::new(Personal::open(folder)),
            data,
            shown: Mutex::default(),
            secret,
            decided: Mutex::default(),
            worked: Mutex::default(),
        }
    }

    /// Read again each time: the window, the browser and the terminal may be open at once, and none must undo what another saved.
    fn personal(&self) -> MutexGuard<'_, Personal> {
        let mut p = lock(&self.personal);
        *p = Personal::open(places::personal(&self.data));
        p
    }

    pub fn startup(&self) -> Startup {
        let p = self.personal();
        Startup {
            recent: p.recent(),
            appearance: p.state.appearance.clone(),
            sections: p.state.sections(),
            narrow_column: p.state.narrow_column,
            home: home().map(|c| c.display().to_string()).unwrap_or_default(),
            version: env!("CARGO_PKG_VERSION").into(),
            open: p.state.open_projects.clone(),
            project: p.state.current_project.clone(),
            within: None,
        }
    }

    /// What the UI needs of a project that it opens. It becomes the most recent one, unless it was open and is only read `again`.
    pub fn open(&self, path: &Path, again: bool) -> Reply<OpenedProject> {
        let (Version { project, number, .. }, watch_error) = self.projects.open(path, self.says_when_it_closes)?;
        let view = ProjectView::from(&*project);
        let mut personal = self.personal();
        if !again {
            app_core::bring_home(&project, personal.folder());
        }
        let pending = Pending::of(&project, personal.folder());
        let recent = RecentProject {
            path: view.root.clone(),
            name: view.name.clone(),
            files: view.files.len(),
            issues: view.issues.len(),
            opened_at: SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64),
            exists: true,
        };
        if again {
            personal.refresh(recent)
        } else {
            personal.remember(recent)
        }
        // Failing to remember it must not prevent opening it.
        let _ = personal.save();
        Ok(OpenedProject { view, version: number, canvas: personal.canvas(project.root()), pending, watch_error })
    }

    /// The projects that are not as they were seen, with the state that was seen of each one.
    pub fn changed(&self, seen: &HashMap<PathBuf, u64>) -> Vec<ProjectChange> {
        self.projects.changed(seen)
    }

    /// Files that a person dropped on the screen of a project. The original is only read.
    pub fn dropped(&self, project: &Path, paths: &[PathBuf]) -> Reply<DroppedFiles> {
        let project = self.projects.now(project)?.project;
        let mut all = DroppedFiles::default();
        for path in paths {
            match received::read(&project, path) {
                Ok(f) => all.files.push(f),
                Err(e) => all.problems.push(text(e)),
            }
        }
        Ok(all)
    }

    /// A name for its address, the same while the program is open.
    fn show(&self, place: &Place) -> String {
        let secret: String = self.secret.iter().map(|b| format!("{b:02x}")).collect();
        let name = fingerprint(format!("{secret} {}", place.key()).as_bytes());
        lock(&self.shown).insert(name.clone(), place.clone());
        name
    }

    fn shown(&self, name: &str) -> Reply<Place> {
        lock(&self.shown).get(name).cloned().ok_or("Ese mockup ya no está. Vuelve a abrir Mockups.".into())
    }

    /// A file of a mockup, for its frame: this is all that a frame can ask for. `asked` is `<name>/<file>`, and `address`
    /// what goes before. It comes with the rules that the browser must follow.
    pub fn mockup_file(&self, address: &str, asked: &str) -> Option<(Rules, Vec<u8>)> {
        let (name, path) = asked.split_once('/')?;
        let file = showcase::serve(&self.shown(name).ok()?, path)?;
        let mut headers = showcase::rules(&format!("{address}{name}/"));
        headers.push(("content-type", file.media));
        Some((headers, file.bytes))
    }

    pub fn has_device(&self, key: &str, user: &str) -> bool {
        self.personal().state.devices.iter().any(|d| d.key == key && d.user == user)
    }

    /// The fingerprints of the keys that somebody's devices have.
    pub fn device_keys(&self, user: &str) -> Vec<String> {
        self.personal().state.devices.iter().filter(|d| d.user == user).map(|d| d.key.clone()).collect()
    }

    pub fn add_device(&self, d: Device) -> Reply<()> {
        let mut p = self.personal();
        p.add_device(d);
        p.save().map_err(text)
    }

    /// Answers with JSON. `project` is the folder of the one it is about: each request says its own.
    pub fn call(&self, project: Option<&Path>, name: &str, args: Value) -> Reply<String> {
        let mut args = Args(args);
        match (name, project) {
            ("startup", _) => json(&self.startup()),
            ("open", _) => {
                json(&self.open(&path_of(&args.take::<String>("path")?), args.take::<Option<bool>>("again")?.unwrap_or_default())?)
            }
            // Another page of the browser may be looking at it.
            ("close", Some(root)) if self.says_when_it_closes => json(&self.projects.close(root)),
            _ => {
                let project = project.map(|p| self.projects.now(p)).transpose()?;
                answer(&Context { app: self, project }, name, args)
            }
        }
    }
}

struct Context<'a> {
    app: &'a App,
    project: Option<Version>,
}

impl Context<'_> {
    fn personal(&self) -> MutexGuard<'_, Personal> {
        self.app.personal()
    }

    fn project(&self) -> Reply<&Project> {
        self.project.as_ref().map(|v| &*v.project).ok_or(NOTHING_OPEN.into())
    }

    fn notebooks(&self) -> Reply<Notebooks> {
        let project = self.project()?;
        Ok(self.personal().notebooks(project.root()))
    }

    fn remember(&self, undo: Undo) -> Reply<()> {
        lock(&self.app.decided).insert(self.project()?.root().to_path_buf(), undo);
        Ok(())
    }

    /// With the project as it is now: what is accepted must be what was seen.
    fn with_tray<T>(&self, action: impl FnOnce(&Tray, &Notebooks) -> Result<T, Error>) -> Reply<T> {
        let project = Project::open(self.project()?.root()).map_err(text)?;
        let notebooks = self.notebooks()?;
        action(&Tray::new(&notebooks, Some(&project)), &notebooks).map_err(text)
    }
}

struct Args(Value);

impl Args {
    fn take<T: DeserializeOwned>(&mut self, name: &str) -> Reply<T> {
        let value = self.0.get_mut(name).map(Value::take).unwrap_or_default();
        serde_json::from_value(value).map_err(|e| format!("La petición no se entiende: `{name}`: {e}"))
    }
}

pub fn json<T: Serialize>(value: &T) -> Reply<String> {
    serde_json::to_string(value).map_err(|e| e.to_string())
}

/// Each request is a function with the same name, and its arguments are the function's.
macro_rules! requests {
    ($($name:ident($($arg:ident),*),)*) => {
        #[cfg(test)]
        const REQUESTS: &[(&str, &[&str])] = &[$((stringify!($name), &[$(stringify!($arg)),*]),)*];

        fn answer(cx: &Context, name: &str, #[allow(unused_mut)] mut args: Args) -> Reply<String> {
            match name {
                $(stringify!($name) => json(&$name(cx, $(args.take(stringify!($arg))?),*)?),)*
                _ => Err(format!("No existe la petición `{name}`.")),
            }
        }
    };
}

requests! {
        view(),
        news(),
        read(path),
        review_document(path, content, expected),
        save_document(path, content, expected),
        structure(path),
        check_file(name, size),
        receive_file(name, content),
        received_instructions(folder),
        outline(folder),
        set_permission(place, allowed),
        save_appearance(appearance),
        save_sections(sections),
        save_narrow_column(narrow),
        save_open_projects(open, current),
        save_canvas(canvas),
        notebook(),
        add_pieces(names),
        decline_pieces(names),
        pending_moves(),
        accept_move(seen),
        project_index(),
        review_index(zones),
        save_index(zones, expected),
        project_architecture(),
        specs(),
        spec_guides(folder),
        prepare_step(asked),
        comments(),
        add_comment(asked),
        change_comment(id, change),
        prepare_fix(asked),
        tests(),
        run_report(folder, file),
        prepare_tests(asked),
        add_tdd_change(asked),
        update_tdd_change(number, update),
        scripts(),
        script_source(id),
        note_script(id, note),
        choose_script(path),
        forget_script(id),
        work(),
        work_targets(),
        add_card(card),
        edit_card(id, before, after),
        move_card(id, to),
        remove_card(id),
        accept_card(id),
        renumber_card(id),
        add_epic(title),
        edit_epic(id, before, after),
        remove_epic(id),
        save_work_board(board, hash),
        start_sprint(sprint),
        end_sprint(backlog),
        undo_work(),
        network(),
        try_network_change(change),
        note_network_change(change),
        add_machines(machines),
        readdress_machine(id, address),
        network_prompt(),
        refuse_wanted(id),
        prepare_card(id),
        preparation(),
        accept_preparation(seen),
        proposals(),
        accept_proposal(tray, id, seen, others),
        reject_proposal(tray, id),
        undo_proposal(),
        edit_proposal(tray, id, content, seen),
        mockups(),
        review_mockup(id, review),
        note_mockup(id, version, notes),
        approve_notebook(),
        read_prompt(origin, name),
        create_prompt(origin, title, command, body),
        save_prompt(origin, name, title, body, expected),
        set_prompt_state(origin, name, state),
        preview_prompt(command, body, prompt),
        new_block(piece),
        edit_block(raw, values),
        read_piece(origin, name),
        check_piece_text(content),
        save_piece(origin, name, content, expected),
        create_piece(origin, name, description, purpose, content),
        set_purpose(content, purpose),
        mark_used(origin, name, content, when),
        logbook(),
        plan_log(change),
        save_log(change, seen),
        mark_in_log(change, seen, content, when),
        read_used(origin, file),
        sync(),
        sync_plan(),
        sync_on(pull, push),
        sync_off(),
        sync_set(pull, push),
        sync_check(),
        sync_pull(),
        sync_push(),
        sync_seen(),
        sync_text(list, path),
        sync_clean(branches),
        sync_allow(fingerprints),
}

fn view(app: &Context) -> Reply<CurrentView> {
    let ProjectChange { version, pending, .. } = news(app)?;
    Ok(CurrentView { view: ProjectView::from(app.project()?), version, pending })
}

/// The little that is told of a project that is not on screen.
fn news(app: &Context) -> Reply<ProjectChange> {
    let folder = app.personal().folder().to_path_buf();
    app.project.as_ref().map(|v| v.change(&folder)).ok_or(NOTHING_OPEN.into())
}

fn read(app: &Context, path: String) -> Reply<FileContent> {
    app.project()?.content(&path).map_err(text)
}

/// What would change in a document of the project. Nothing is written.
fn review_document(app: &Context, path: String, content: String, expected: String) -> Reply<DocumentReview> {
    documents::review(app.project()?, &path, &content, &expected).map_err(text)
}

fn save_document(app: &Context, path: String, content: String, expected: String) -> Reply<()> {
    documents::save(app.project()?, &path, &content, &expected).map_err(text)
}

fn structure(app: &Context, path: String) -> Reply<Structure> {
    app.project()?.structure(&path).map_err(text)
}

/// Whether a file that was dropped can be read, before reading it.
fn check_file(app: &Context, name: String, size: u64) -> Reply<()> {
    received::check(app.project()?, &name, size).map_err(text)
}

fn receive_file(app: &Context, name: String, content: String) -> Reply<ReceivedFile> {
    received::receive(app.project()?, &name, &content).map_err(text)
}

fn received_instructions(app: &Context, folder: String) -> Reply<Instructions> {
    let permissions = app.personal().permissions();
    Ok(instructions(app.project()?, &folder, &permissions))
}

fn outline(app: &Context, folder: String) -> Reply<String> {
    let permissions = app.personal().permissions();
    Ok(app_core::outline::outline(app.project()?, &folder, &permissions))
}

fn set_permission(app: &Context, place: OutsidePlace, allowed: bool) -> Reply<()> {
    let mut p = app.personal();
    p.set_permission(place, allowed);
    p.save().map_err(text)
}

fn save_appearance(app: &Context, appearance: Appearance) -> Reply<()> {
    let mut p = app.personal();
    p.state.appearance = appearance;
    p.save().map_err(text)
}

fn save_sections(app: &Context, sections: Vec<SectionChoice>) -> Reply<()> {
    let mut p = app.personal();
    p.state.set_sections(sections);
    p.save().map_err(text)
}

fn save_narrow_column(app: &Context, narrow: bool) -> Reply<()> {
    let mut p = app.personal();
    p.state.narrow_column = narrow;
    p.save().map_err(text)
}

/// So that the window comes back with the same ones.
fn save_open_projects(app: &Context, open: Vec<String>, current: Option<String>) -> Reply<()> {
    let mut p = app.personal();
    (p.state.open_projects, p.state.current_project) = (open, current);
    p.save().map_err(text)
}

fn save_canvas(app: &Context, canvas: CanvasLayout) -> Reply<()> {
    let project = app.project()?;
    app.personal().save_canvas(project.root(), &canvas).map_err(text)
}

#[derive(Serialize, TS)]
#[ts(export)]
pub struct NotebookState {
    view: NotebookView,
    /// Whether the user allowed writing in the project's notebook.
    approved: bool,
    /// Where the project's notebook is, or would be.
    folder: String,
    /// Pieces that came with a later version than the user's notebook.
    offered: Vec<OfferedPiece>,
}

fn notebook(app: &Context) -> Reply<NotebookState> {
    let approved = app.personal().approved(app.project()?.root());
    let notebooks = app.notebooks()?;
    let folder = notebooks.base(Origin::Project).map(|f| f.display().to_string()).unwrap_or_default();
    let offered = app.personal().offered(&notebooks);
    Ok(NotebookState { view: NotebookView::from(&notebooks), approved, folder, offered })
}

fn add_pieces(app: &Context, names: Vec<String>) -> Reply<()> {
    app.notebooks()?.add_missing(&names).map_err(text)
}

/// They are not offered again.
fn decline_pieces(app: &Context, names: Vec<String>) -> Reply<()> {
    let mut personal = app.personal();
    personal.decline(names);
    personal.save().map_err(text)
}

/// The folders that still have their earlier name: the user's and the open project's.
fn pending_moves(app: &Context) -> Reply<Vec<Move>> {
    let personal = places::pending(Origin::Personal, &app.app.data);
    let project = app.project().ok().and_then(|p| places::pending(Origin::Project, p.root()));
    Ok(personal.into_iter().chain(project).collect())
}

/// Called with what the user saw and accepted.
fn accept_move(app: &Context, seen: Move) -> Reply<()> {
    // Nothing is saved there meanwhile.
    let _personal = app.personal();
    let mine = match seen.whose {
        Origin::Personal => Some(app.app.data.clone()),
        Origin::Project => app.project().ok().map(|p| p.root().to_path_buf()),
    };
    if mine.as_ref() != Some(&seen.base) {
        return Err("Esa carpeta no es la tuya ni la del proyecto abierto.".into());
    }
    places::accept(&seen).map_err(text)
}

/// Where to work, by task. `None` if the project has no index yet.
fn project_index(app: &Context) -> Reply<Option<IndexView>> {
    let mut view = index::view(app.project()?).map_err(text)?;
    if let Some(v) = &mut view {
        app.personal().mark_tasks(&mut v.zones);
    }
    Ok(view)
}

/// How the tasks would be written, while the user edits them.
fn review_index(app: &Context, zones: Vec<Zone>) -> Reply<Vec<ZoneReview>> {
    Ok(index::review(app.project()?, &zones))
}

/// Called after the user saw the whole file and accepted.
fn save_index(app: &Context, zones: Vec<Zone>, expected: String) -> Reply<SaveResult> {
    index::save(app.project()?, &zones, &expected).map_err(text)
}

fn project_architecture(app: &Context) -> Reply<ArchitectureView> {
    architecture::view(app.project()?).map_err(text)
}

fn specs(app: &Context) -> Reply<SpecsView> {
    Ok(specs::view(app.project()?))
}

fn spec_guides(app: &Context, folder: String) -> Reply<Vec<SpecGuide>> {
    let permissions = app.personal().permissions();
    specs::guides(app.project()?, &folder, &permissions).map_err(text)
}

/// The next step of a spec, or another one, as a prompt. Nothing is saved.
fn prepare_step(app: &Context, asked: StepRequest) -> Reply<PreparedStep> {
    specs::prepare(app.project()?, &app.notebooks()?.library(), &asked).map_err(text)
}

/// What the user said about the documents of the specs. It is saved in their folder, not in the project.
fn comments(app: &Context) -> Reply<Vec<Comment>> {
    let personal = app.personal();
    specs::comments(app.project()?, personal.folder()).map_err(text)
}

fn add_comment(app: &Context, asked: NewComment) -> Reply<()> {
    let personal = app.personal();
    specs::add_comment(app.project()?, personal.folder(), &asked).map_err(text)
}

fn change_comment(app: &Context, id: String, change: CommentChange) -> Reply<()> {
    let personal = app.personal();
    specs::change_comment(app.project()?, personal.folder(), &id, &change).map_err(text)
}

/// A document to correct with its comments, as a prompt. Nothing is saved.
fn prepare_fix(app: &Context, asked: FixRequest) -> Reply<PreparedStep> {
    let library = app.notebooks()?.library();
    let personal = app.personal();
    specs::prepare_fix(app.project()?, personal.folder(), &library, &asked).map_err(text)
}

#[derive(Serialize, TS)]
#[ts(export)]
pub struct TestsState {
    view: TestsView,
    /// Which tests look after each file.
    care: Vec<CareZone>,
    /// What is built with tests first.
    changes: Vec<TddChange>,
    /// Why they couldn't be read. The rest is still worth seeing.
    changes_error: Option<String>,
}

/// How the tests came out, from the reports that were saved. They are never run from here.
fn tests(app: &Context) -> Reply<TestsState> {
    let personal = app.personal().folder().to_path_buf();
    let view = runs::view(app.project()?, &personal).map_err(text)?;
    let care = runs::care(app.project()?, &view).map_err(text)?;
    let (changes, changes_error) = match runs::tdd_changes(app.project()?, &personal, &view) {
        Ok(list) => (list, None),
        Err(e) => (vec![], Some(e.to_string())),
    };
    Ok(TestsState { view, care, changes, changes_error })
}

/// Returns its number.
fn add_tdd_change(app: &Context, asked: NewTddChange) -> Reply<u32> {
    let personal = app.personal();
    runs::add_tdd_change(app.project()?, personal.folder(), &asked).map_err(text)
}

fn update_tdd_change(app: &Context, number: u32, update: TddUpdate) -> Reply<()> {
    let personal = app.personal();
    runs::update_tdd_change(app.project()?, personal.folder(), number, &update).map_err(text)
}

/// One run as a document. Without `file`, the one that a tool left and nobody has saved.
fn run_report(app: &Context, folder: String, file: Option<String>) -> Reply<String> {
    let personal = app.personal().folder().to_path_buf();
    runs::report(app.project()?, &personal, &folder, file.as_deref()).map_err(text)
}

/// Something to ask for about the tests, as a prompt. Nothing is saved.
fn prepare_tests(app: &Context, asked: TestsRequest) -> Reply<PreparedStep> {
    let library = app.notebooks()?.library();
    let personal = app.personal().folder().to_path_buf();
    runs::prepare(app.project()?, &personal, &library, &asked).map_err(text)
}

fn preparation(app: &Context) -> Reply<Plan> {
    // As it is now: the last change may not have been noticed yet.
    prepare::plan(&Project::open(app.project()?.root()).map_err(text)?, None).map_err(text)
}

/// Called with the files the user saw and accepted.
fn accept_preparation(app: &Context, seen: Vec<PlannedFile>) -> Reply<()> {
    prepare::accept(app.project()?.root(), &seen, None).map_err(text)
}

#[derive(Serialize, TS)]
#[ts(export)]
pub struct TrayState {
    proposals: Vec<Proposal>,
    /// How many wait for other projects.
    elsewhere: usize,
    /// Where the project's notebook is, or would be.
    folder: String,
}

/// What agents have proposed for this project and for the personal notebook.
fn proposals(app: &Context) -> Reply<TrayState> {
    app.with_tray(|tray, notebooks| {
        let (proposals, elsewhere) = tray.list();
        let folder = notebooks.base(Origin::Project).map(|f| f.display().to_string()).unwrap_or_default();
        Ok(TrayState { proposals, elsewhere, folder })
    })
}

/// Called with the fingerprint of what the user saw, and the others for the same file that leave with it. Says whether an earlier
/// version was replaced.
fn accept_proposal(app: &Context, tray: Origin, id: String, seen: String, others: Vec<ProposalRef>) -> Reply<bool> {
    let done = app.with_tray(|t, _| t.accept(tray, &id, &seen, &others))?;
    app.remember(done.undo)?;
    if !done.tasks.is_empty() {
        let mut p = app.personal();
        p.remember_tasks(done.tasks);
        // The index is already saved: not remembering who wrote it is not a failure.
        let _ = p.save();
    }
    Ok(done.replaced)
}

fn reject_proposal(app: &Context, tray: Origin, id: String) -> Reply<()> {
    app.remember(app.with_tray(|t, _| t.reject(tray, &id))?)
}

/// Takes back the last decision. Says which proposal is there again.
fn undo_proposal(app: &Context) -> Reply<Option<ProposalRef>> {
    let last = lock(&app.app.decided).remove(app.project()?.root()).ok_or("Ya no hay nada que deshacer.")?;
    app.with_tray(|t, _| t.undo(&last))
}

fn edit_proposal(app: &Context, tray: Origin, id: String, content: String, seen: String) -> Reply<()> {
    app.with_tray(|t, _| t.edit(tray, &id, &content, &seen))
}

/// The ones of the open project and of any other in its folder. Each one brings the name it has in its address.
fn mockups(app: &Context) -> Reply<Vec<Mockup>> {
    let personal = app.personal().folder().to_path_buf();
    let mut list = showcase::list(&personal, app.project()?);
    for m in &mut list {
        m.id = app.app.show(&m.place);
        for v in &mut m.versions {
            v.id = app.app.show(&m.place.at(v.number));
        }
    }
    Ok(list)
}

/// What a person decided. The agent's files are not touched.
fn review_mockup(app: &Context, id: String, review: MockupReview) -> Reply<()> {
    showcase::set_review(&app.app.shown(&id)?, &review).map_err(text)
}

/// What a person asks to change in the last version: all of it, each time.
fn note_mockup(app: &Context, id: String, version: u32, notes: Vec<MockupNote>) -> Reply<()> {
    showcase::set_notes(&app.app.shown(&id)?, version, notes).map_err(text)
}

/// Called after the user saw which folder it is and accepted.
fn approve_notebook(app: &Context) -> Reply<()> {
    let project = app.project()?;
    let mut p = app.personal();
    p.approve(project.root());
    p.save().map_err(text)
}

fn read_prompt(app: &Context, origin: Origin, name: String) -> Reply<PromptDocument> {
    app.notebooks()?.prompt(origin, &name).map_err(text)
}

fn create_prompt(app: &Context, origin: Origin, title: String, command: Option<String>, body: String) -> Reply<String> {
    app.notebooks()?.create_prompt(origin, &title, command.as_deref(), &body).map_err(text)
}

fn save_prompt(app: &Context, origin: Origin, name: String, title: String, body: String, expected: String) -> Reply<SaveResult> {
    app.notebooks()?.save_prompt(origin, &name, &title, &body, &expected).map_err(text)
}

fn set_prompt_state(app: &Context, origin: Origin, name: String, state: PromptState) -> Reply<()> {
    app.notebooks()?.set_prompt_state(origin, &name, state).map_err(text)
}

/// `prompt` is where it is kept: with it, the text also asks the agent to archive it.
fn preview_prompt(app: &Context, command: Option<String>, body: String, prompt: Option<PromptRef>) -> Reply<Preview> {
    let notebooks = app.notebooks()?;
    let shown = preview(command.as_deref(), &body, &notebooks.library());
    Ok(match prompt.and_then(|p| notebooks.closing(p.origin, &p.name)) {
        Some(closing) => shown.with_closing(&closing),
        None => shown,
    })
}

fn new_block(app: &Context, piece: String) -> Reply<Option<BlockView>> {
    Ok(app.notebooks()?.library().new_block(&piece))
}

fn edit_block(app: &Context, raw: String, values: Values) -> Reply<Option<BlockView>> {
    Ok(app.notebooks()?.library().edit_block(&raw, &values))
}

fn read_piece(app: &Context, origin: Origin, name: String) -> Reply<Document> {
    app.notebooks()?.read(origin, Kind::Piece, &name).map_err(text)
}

/// What is wrong with a piece while it is being written.
fn check_piece_text(app: &Context, content: String) -> Reply<Vec<Diagnostic>> {
    let library = app.notebooks()?.library();
    Ok(match Piece::parse(&content) {
        Ok(p) => check_piece(&p, &library).into_iter().chain(p.warnings).collect(),
        Err(errors) => errors,
    })
}

fn save_piece(app: &Context, origin: Origin, name: String, content: String, expected: Option<String>) -> Reply<SaveResult> {
    app.notebooks()?.save_piece(origin, &name, &content, expected.as_deref()).map_err(text)
}

fn create_piece(app: &Context, origin: Origin, name: String, description: String, purpose: String, content: String) -> Reply<SaveResult> {
    app.notebooks()?.save_piece(origin, &name, &piece_from_text(&name, &description, &purpose, &content), None).map_err(text)
}

/// The text of a piece, saying what it is.
fn set_purpose(_: &Context, content: String, purpose: String) -> Reply<Option<String>> {
    Ok(with_purpose(&content, &purpose))
}

fn mark_used(app: &Context, origin: Origin, name: String, content: String, when: String) -> Reply<String> {
    let notebooks = app.notebooks()?;
    let file = notebooks.mark_used(origin, &name, &content, &when).map_err(text)?;
    // Its text is already kept: if this fails, the list still shows it as active.
    let _ = notebooks.archive(origin, &name);
    Ok(file)
}

fn logbook(app: &Context) -> Reply<LogbookView> {
    Ok(logbook::view(app.project()?, &app.notebooks()?))
}

/// The row as it would be written, to see it before accepting.
fn plan_log(app: &Context, change: LogChange) -> Reply<LogPlan> {
    logbook::plan(app.project()?, &app.notebooks()?, &change).map_err(text)
}

fn save_log(app: &Context, change: LogChange, seen: LogPlan) -> Reply<()> {
    logbook::save(app.project()?, &app.notebooks()?, &change, &seen).map_err(text)
}

/// Keeps the exact text of the prompt too.
fn mark_in_log(app: &Context, change: LogChange, seen: LogPlan, content: String, when: String) -> Reply<()> {
    let notebooks = app.notebooks()?;
    logbook::mark(app.project()?, &notebooks, &change, &seen, &content, &when).map_err(text)?;
    if let LogChange::Add { prompt, .. } | LogChange::Link { prompt, .. } = &change {
        // The row is already written: if this fails, the list still shows it as active.
        let _ = notebooks.archive(prompt.origin, &prompt.name);
    }
    Ok(())
}

fn read_used(app: &Context, origin: Origin, file: String) -> Reply<String> {
    app.notebooks()?.read_used(origin, &file).map_err(text)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_browser_cannot_run_anything_even_asking_by_hand() {
        let d = tempfile::tempdir().unwrap();
        let app = App::new(d.path().to_path_buf(), false, std::sync::Arc::new(|_| ()));
        for name in ["run_script", "review_script", "run_asked", "let_agents", "open_terminal", "write_terminal", "open_outside"] {
            let said = app.call(Some(d.path()), name, serde_json::json!({ "project": d.path(), "id": "run.sh" })).unwrap_err();
            assert!(said.contains("No existe la petición"), "{name}: {said}");
        }
    }

    #[test]
    fn the_sections_stay_as_they_were_left() {
        let d = tempfile::tempdir().unwrap();
        let new = || App::new(d.path().into(), true, std::sync::Arc::new(|_| {}));
        let said = || new().startup().sections.iter().map(|s| format!("{:?} {}", s.id, s.shown)).collect::<Vec<_>>().join(", ");
        assert_eq!(said(), "Project true, Notebook true, Architecture true, Specs true, Tests true, Mockups true, Scripts true, Work true");
        // Whatever is missing goes last, nothing is twice, and the project can't be turned off.
        let sections = serde_json::json!([
            { "id": "mockups", "shown": true }, { "id": "project", "shown": false }, { "id": "tests", "shown": false }, { "id": "mockups", "shown": false },
        ]);
        new().call(None, "save_sections", serde_json::json!({ "sections": sections })).unwrap();
        assert_eq!(
            said(),
            "Mockups true, Project true, Tests false, Notebook true, Architecture true, Specs true, Scripts true, Work true"
        );
    }

    #[test]
    fn what_an_earlier_version_turned_off_stays_off() {
        let d = tempfile::tempdir().unwrap();
        let state = app_core::places::personal(d.path()).join("state.toml");
        std::fs::create_dir_all(state.parent().unwrap()).unwrap();
        let app = || App::new(d.path().into(), true, std::sync::Arc::new(|_| {}));
        let off = || app().startup().sections.iter().filter(|s| !s.shown).map(|s| format!("{:?}", s.id)).collect::<Vec<_>>().join(", ");
        std::fs::write(&state, "hide_tests = true\nnarrow_column = true\n").unwrap();
        assert_eq!(off(), "Tests");
        // Also once something else is saved.
        app().call(None, "save_narrow_column", serde_json::json!({ "narrow": false })).unwrap();
        assert_eq!(off(), "Tests");
        // A section of a later version doesn't make it forget the rest.
        std::fs::write(
            &state,
            "narrow_column = true\n[[sections]]\nid = \"garden\"\nshown = true\n[[sections]]\nid = \"specs\"\nshown = false\n",
        )
        .unwrap();
        assert_eq!((off().as_str(), app().startup().narrow_column), ("Specs", true));
    }

    #[test]
    fn the_column_stays_as_it_was_left() {
        let d = tempfile::tempdir().unwrap();
        let new = || App::new(d.path().into(), true, std::sync::Arc::new(|_| {}));
        assert!(!new().startup().narrow_column);
        for narrow in [true, false] {
            new().call(None, "save_narrow_column", serde_json::json!({ "narrow": narrow })).unwrap();
            assert_eq!(new().startup().narrow_column, narrow);
        }
    }

    #[test]
    fn the_window_comes_back_with_the_same_projects() {
        let d = tempfile::tempdir().unwrap();
        let roots = ["one", "two", "three"].map(|n| d.path().join(n)).map(|r| {
            std::fs::create_dir(&r).unwrap();
            r.canonicalize().unwrap().display().to_string()
        });
        let new = || App::new(d.path().join("data"), true, std::sync::Arc::new(|_| {}));
        let app = new();
        assert!(app.startup().open.is_empty() && app.startup().project.is_none());
        for r in &roots {
            app.call(None, "open", serde_json::json!({ "path": r, "again": false })).unwrap();
        }
        app.call(None, "save_open_projects", serde_json::json!({ "open": &roots[..2], "current": roots[0] })).unwrap();
        let recent = |app: &App| app.startup().recent.into_iter().map(|r| (r.path, r.opened_at)).collect::<Vec<_>>();
        let before = recent(&app);

        let back = new();
        assert_eq!((back.startup().open, back.startup().project), (roots[..2].to_vec(), Some(roots[0].clone())));
        back.call(None, "open", serde_json::json!({ "path": roots[0], "again": true })).unwrap();
        assert_eq!(recent(&back), before, "nobody opened it now");
        // The UI knows by its first words that the folder is not there.
        std::fs::remove_dir(&roots[1]).unwrap();
        let error = back.call(None, "open", serde_json::json!({ "path": roots[1], "again": true })).unwrap_err();
        let words = "No encuentro la carpeta";
        assert!(
            error.starts_with(words) && include_str!("../../ui/src/lib/entries.ts").contains(&format!("startsWith(\"{words}\")")),
            "{error}"
        );
        back.call(None, "save_open_projects", serde_json::json!({ "open": [], "current": null })).unwrap();
        assert!(new().startup().open.is_empty() && new().startup().project.is_none());
    }

    /// The UI writes the names by hand. Whatever is not here is answered by the window or by the server.
    #[test]
    fn the_ui_asks_for_what_exists() {
        let ui = include_str!("../../ui/src/lib/core.ts").split_once("export const core").unwrap().1;
        let mut asked: Vec<(String, Vec<String>)> = ui
            .match_indices("ask<")
            .filter_map(|(i, _)| {
                let call = ui[i..].lines().next()?.split_once(">(\"")?.1;
                let (name, rest) = call.split_once('"')?;
                let args = rest.split_once('{').and_then(|(_, r)| r.split_once('}')).map_or("", |(a, _)| a);
                Some((name.into(), args.split(',').map(|a| a.trim().to_string()).filter(|a| !a.is_empty()).collect()))
            })
            .filter(|(name, _): &(String, _)| !["startup", "open", "close"].contains(&name.as_str()))
            .collect();
        let mut known: Vec<(String, Vec<String>)> =
            REQUESTS.iter().map(|(n, args)| (n.to_string(), args.iter().map(|a| a.to_string()).collect())).collect();
        for list in [&mut asked, &mut known] {
            list.iter_mut().for_each(|(_, args)| args.sort());
            list.sort();
        }
        assert_eq!(asked, known);
    }
}
