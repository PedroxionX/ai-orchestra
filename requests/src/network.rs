//! A network as a project: seeing it and writing it down. **Nothing connects from here**: the browser uses these requests too, and
//! only the window may reach a machine.

use super::{App, Context, Reply, text};
use app_core::Project;
use app_core::network::{
    self, Done, Found, Known, NetworkChange, NetworkView, NewMachine, Reading, RemoteOrder, RemoteReview, RemoteScript, RemoteWrote,
    RestartReview, TriedChange,
};
use app_core::scripts::AgentText;
use std::path::{Path, PathBuf};

/// Where the new ones go, inside the folder of the user.
const NETWORKS: &str = "redes";

pub(super) fn network(app: &Context) -> Reply<NetworkView> {
    let project = app.project()?;
    app.app.network_of(project)
}

/// How it would be with a change, and what would be written. Nothing is.
pub(super) fn try_network_change(app: &Context, change: NetworkChange) -> Reply<TriedChange> {
    network::try_change(app.project()?.root(), &change).map_err(text)
}

pub(super) fn note_network_change(app: &Context, change: NetworkChange) -> Reply<()> {
    network::note(app.project()?.root(), &change).map_err(text)
}

/// Returns how they are called, because a name may be taken.
pub(super) fn add_machines(app: &Context, machines: Vec<NewMachine>) -> Reply<Vec<String>> {
    network::add_machines(app.project()?.root(), &machines).map_err(text)
}

pub(super) fn readdress_machine(app: &Context, id: String, address: String) -> Reply<()> {
    let project = app.project()?;
    let recognized = app.app.network_of(project)?.moved.get(&id) == Some(&address);
    network::readdress(project.root(), &id, &address, None).map_err(text)?;
    if recognized {
        network::follow(project.root(), app.personal().folder(), &id, &address).map_err(text)?;
    }
    Ok(())
}

/// The person doesn't want what an agent asked to run.
pub(super) fn refuse_wanted(app: &Context, id: String) -> Reply<()> {
    network::answered(app.project()?.root(), &id).map(|_| ()).map_err(text)
}

/// What asks an agent to write it down.
pub(super) fn network_prompt(app: &Context) -> Reply<String> {
    network::prompt(app.project()?).map_err(text)
}

/// Not among the requests: only the window reaches a machine or decides up to where it goes. The network is read again each time,
/// because what was seen must be what is there.
impl App {
    fn network_of(&self, project: &Project) -> Reply<NetworkView> {
        let personal = self.personal();
        let others: Vec<PathBuf> =
            personal.recent().into_iter().map(|r| r.path).chain(personal.state.open_projects.clone()).map(PathBuf::from).collect();
        network::view(project, personal.folder(), &others).map_err(text)
    }

    /// Returns its folder. It starts with this computer and nothing else.
    pub fn create_network(&self, name: &str) -> Reply<String> {
        let home = app_core::personal::home().ok_or("No encuentro tu carpeta personal.")?;
        let computer = network::here();
        let root = network::create(&home.join(NETWORKS), name, &computer).map_err(text)?;
        let root = root.canonicalize().unwrap_or(root);
        network::is_here(&root, self.personal().folder(), &computer.name).map_err(text)?;
        Ok(root.display().to_string())
    }

    pub fn network_now(&self, project: &Path) -> Reply<(Project, NetworkView)> {
        let project = Project::open(project).map_err(text)?;
        let view = self.network_of(&project)?;
        Ok((project, view))
    }

    pub fn permit_machine(&self, project: &Path, id: &str, level: u8, allows: &[String]) -> Reply<()> {
        let (project, view) = self.network_now(project)?;
        network::permit(project.root(), self.personal().folder(), &view.network, id, level, allows).map_err(text)
    }

    pub fn forget_permits(&self, project: &Path) -> Reply<()> {
        let project = Project::to_read(project).map_err(text)?;
        network::forget_permits(project.root(), self.personal().folder()).map_err(text)
    }

    pub fn review_remote(&self, project: &Path, asked: &RemoteScript) -> Reply<RemoteReview> {
        let (project, view) = self.network_now(project)?;
        network::review_remote(&project, self.personal().folder(), &view.network, view.here.as_deref(), asked).map_err(text)
    }

    pub fn remote_to_run(&self, project: &Path, asked: &RemoteScript, seal: &str, read: bool) -> Reply<Vec<RemoteOrder>> {
        let (project, view) = self.network_now(project)?;
        network::reviewed_remote(&project, self.personal().folder(), &view.network, view.here.as_deref(), asked, seal, read).map_err(text)
    }

    pub fn review_restart(&self, project: &Path, id: &str, service: &str) -> Reply<RestartReview> {
        let (_, view) = self.network_now(project)?;
        network::review_restart(&view.network, &view.known, id, service).map_err(text)
    }

    /// The person accepted what an agent asked for. Says which one.
    pub fn accept_wanted(&self, project: &Path, id: &str) -> Reply<Option<String>> {
        network::answered(project, id).map_err(text)
    }

    pub fn network_for_agent(&self, project: &Path, about: &RemoteWrote) -> Reply<AgentText> {
        Ok(network::for_agent(&Project::to_read(project).map_err(text)?, about))
    }

    pub fn save_service(&self, project: &Path, id: &str, service: &str, answers: bool) -> Reply<()> {
        network::save_service(project, self.personal().folder(), id, service, answers, network::moment_now()).map_err(text)
    }

    pub fn network_known(&self, project: &Path) -> Reply<Known> {
        let project = Project::to_read(project).map_err(text)?;
        network::load(project.root(), self.personal().folder()).map_err(text)
    }

    pub fn save_reading(&self, project: &Path, reading: Reading) -> Reply<()> {
        network::save_reading(project, self.personal().folder(), reading).map_err(text)
    }

    pub fn save_found(&self, project: &Path, at: i64, found: Vec<Found>) -> Reply<()> {
        network::save_found(project, self.personal().folder(), at, found).map_err(text)
    }

    pub fn add_done(&self, project: &Path, done: Done) -> Reply<()> {
        network::add_done(project, self.personal().folder(), done).map_err(text)
    }
}
