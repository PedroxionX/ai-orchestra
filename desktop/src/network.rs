//! What the window does in the machines of a network, and only when the person asks: checking, searching, running, opening a terminal
//! and restarting. None of this goes in `requests/`, which the browser uses too. What may be done is decided in the core.

use super::AppState;
use super::terminal::{sized, tell};
use ::terminal::remote::{self, Answer, Knock};
use ::terminal::{Said, Script};
use app_core::network::{
    self, Catalog, Certificate, Done, DoneEnd, Facts, Found, Machine, Network, NetworkView, Reading, RemoteReview, RemoteScript,
    RemoteTarget, RemoteWrote, RestartReview, SshFailure,
};
use app_core::scripts::AgentText;
use app_requests::{Reply, lock};
use serde::Serialize;
use serde_json::json;
use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, Manager, State};

/// How long a door has to answer.
const DOOR: Duration = Duration::from_secs(3);
/// All that is read of a machine.
const READ: Duration = Duration::from_secs(45);
/// How long a service has to answer again.
const BACK: Duration = Duration::from_secs(30);
/// Of what it wrote, what says why SSH couldn't get in.
const TAIL: usize = 4096;

/// Returns its folder.
#[tauri::command(async)]
pub fn create_network(name: String, state: State<AppState>) -> Reply<String> {
    state.app.create_network(&name)
}

/// What isn't allowed anymore closes what was using it.
#[tauri::command(async)]
pub fn permit_machine(project: PathBuf, id: String, level: u8, allows: Vec<String>, state: State<AppState>) -> Reply<()> {
    state.app.permit_machine(&project, &id, level, &allows)?;
    let may = |what: &str| level == 2 && allows.iter().any(|a| a == what);
    state.terminals.close_machine(&project, Some(&id), !may("term"), !may("scripts"));
    Ok(())
}

#[tauri::command(async)]
pub fn forget_permits(project: PathBuf, state: State<AppState>) -> Reply<()> {
    state.app.forget_permits(&project)?;
    state.terminals.close_machine(&project, None, true, true);
    Ok(())
}

fn milliseconds(d: Duration) -> f64 {
    (d.as_secs_f64() * 10_000.0).round() / 10.0
}

struct Asked<'a> {
    network: &'a Network,
    machine: &'a Machine,
    catalog: &'a Catalog,
}

impl Asked<'_> {
    fn services(&self, open: impl Fn(u16) -> bool) -> BTreeMap<String, bool> {
        let port = |s: &str| network::port_of(self.machine, s, self.catalog);
        self.network.doing(&self.machine.id).filter_map(|s| Some((s.service.clone(), open(port(&s.service)?)))).collect()
    }

    /// The same questions as in any other, without connecting.
    fn this_one(&self) -> Reading {
        let said = remote::ask(&["sh".into(), "-s".into()], network::READ_SCRIPT, READ);
        let facts = network::read_facts(&said.out, self.machine, self.network, self.catalog);
        Reading { machine: self.machine.id.clone(), ok: true, at: network::moment_now(), facts: Some(facts), ..Reading::default() }
    }

    fn reading(&self, to: &RemoteTarget) -> Reading {
        let enters = self.catalog.kind(&self.machine.kind).is_some_and(|k| k.enters);
        let mut ports: Vec<u16> = self.catalog.knocks().to_vec();
        ports.extend(self.network.doing(&self.machine.id).filter_map(|s| network::port_of(self.machine, &s.service, self.catalog)));
        ports.push(to.port);
        ports.sort_unstable();
        ports.dedup();
        let said = remote::knock_all(&to.address, &ports, DOOR);
        let open: Vec<u16> = said.iter().filter(|(_, k)| matches!(k, Knock::Open(_))).map(|(p, _)| *p).collect();
        let fastest = said.iter().filter_map(|(_, k)| if let Knock::Open(d) | Knock::Closed(d) = k { Some(*d) } else { None }).min();
        let reading = Reading { machine: self.machine.id.clone(), at: network::moment_now(), ..Reading::default() };
        // One with all its doors closed in silence may still answer.
        let ping =
            || remote::ask(&["ping", "-c", "1", "-W", "2", &to.address].map(String::from), "", Duration::from_secs(4)).code == Some(0);
        if fastest.is_none() && !ping() {
            return reading;
        }
        let mut facts = Facts::default();
        let mut closed = None;
        if enters && open.contains(&to.port) {
            let (words, input) = network::reading_order(to);
            let said = remote::ask(&words, input, READ);
            // What it says is only good if it got to the end.
            if said.code == Some(0) && said.out.contains("==end") {
                facts = network::read_facts(&said.out, self.machine, self.network, self.catalog);
            } else {
                closed = Some(why(&said, to).1);
            }
        }
        facts.ports.get_or_insert_with(|| network::knocked(&open, self.machine, self.network, self.catalog));
        facts.mac = facts.mac.or_else(|| remote::mac_of(&to.address));
        facts.ms = fastest.map(milliseconds);
        if enters {
            facts.key = remote::known_key(&to.address, to.port);
        }
        if open.contains(&443) {
            facts.certificate = remote::certificate(&to.address).map(|(name, until)| Certificate { name, until });
        }
        Reading { ok: true, closed, services: self.services(|p| open.contains(&p)), facts: Some(facts), ..reading }
    }
}

/// Why it couldn't get in.
fn why(said: &Answer, to: &RemoteTarget) -> (SshFailure, String) {
    let what = match said.code {
        None if said.late => SshFailure::Cut,
        // It got in, and what isn't there is what was asked.
        Some(code) if code != 255 => {
            return (SshFailure::Cut, format!("Contestó por SSH, pero no se pudo leer: terminó con el código {code}."));
        }
        _ => network::ssh_failure(&said.err),
    };
    (what, explained(what, to, &said.err))
}

fn explained(what: SshFailure, to: &RemoteTarget, said: &str) -> String {
    let known = (what == SshFailure::OtherKey).then(|| remote::known_key(&to.address, to.port)).flatten();
    what.text(&to.login, known.as_deref(), said)
}

fn may_get_in(view: &NetworkView, id: &str) -> Reply<()> {
    if view.moved.contains_key(id) {
        return Err(format!("{id} contestó en otra dirección. Anota la nueva antes de entrar."));
    }
    Ok(())
}

/// Asks one how it is, and keeps it in this computer. It changes nothing there.
#[tauri::command(async)]
pub fn check_machine(project: PathBuf, id: String, state: State<AppState>) -> Reply<()> {
    let (_, view) = state.app.network_now(&project)?;
    let catalog = Catalog::load().map_err(|e| e.to_string())?;
    let machine = view.network.machine(&id).ok_or_else(|| format!("No hay ningún equipo «{id}»."))?;
    let asked = Asked { network: &view.network, machine, catalog: &catalog };
    let reading = if view.here.as_deref() == Some(id.as_str()) {
        asked.this_one()
    } else {
        if !view.known.may_check(machine) {
            return Err(format!("No permitiste comprobar {id}."));
        }
        may_get_in(&view, &id)?;
        asked.reading(&network::target(&view.network, &id).map_err(|e| e.to_string())?)
    };
    state.app.save_reading(&project, reading)
}

/// Asks who is in the range of the network. It gets in nowhere. Says how many answered.
#[tauri::command(async)]
pub fn search_network(project: PathBuf, state: State<AppState>) -> Reply<usize> {
    let (_, view) = state.app.network_now(&project)?;
    let range = view.network.lan.range.as_deref().ok_or("No se sabe el rango de la red: falta anotarlo.")?;
    let all = remote::addresses(range).ok_or("Solo se busca en una red de casa, de 1,022 direcciones o menos.")?;
    if !remote::is_inside(&all) {
        return Err(format!("Esta computadora no está ahora en {range}. Desde aquí nadie contestaría."));
    }
    let found: Vec<Found> =
        remote::search(&all).into_iter().map(|n| Found { ip: n.ip, mac: Some(n.mac), host: n.host, maker: n.maker }).collect();
    let many = found.len();
    state.app.save_found(&project, network::moment_now(), found)?;
    Ok(many)
}

/// All that a person sees before it runs.
#[tauri::command(async)]
pub fn review_remote(project: PathBuf, asked: RemoteScript, state: State<AppState>) -> Reply<RemoteReview> {
    state.app.review_remote(&project, &asked)
}

/// Runs it in one of the machines that the person saw. The screen never says the order: only what was asked and the seal of all of
/// it. `by` is the agent that proposed it, if one did.
#[expect(clippy::too_many_arguments, reason = "they are the ones of the request")]
#[tauri::command(async)]
pub fn run_remote(
    project: PathBuf,
    asked: RemoteScript,
    seal: String,
    read: bool,
    machine: String,
    by: Option<String>,
    cols: u16,
    rows: u16,
    out: Channel<InvokeResponseBody>,
    app: AppHandle,
) -> Reply<u32> {
    let state = app.state::<AppState>();
    let orders = state.app.remote_to_run(&project, &asked, &seal, read)?;
    let order = orders.into_iter().find(|o| o.machine == machine).ok_or("Ese equipo no estaba en lo que viste.")?;
    let text = asked.script.unwrap_or(asked.order);
    let to = if order.here {
        None
    } else {
        Some(network::target(&state.app.network_now(&project)?.1.network, &machine).map_err(|e| e.to_string())?)
    };
    let script = Script {
        id: format!("{machine}: {text}"),
        words: order.words,
        folder: order.folder,
        machine: to.as_ref().map(|_| machine.clone()),
        input: order.input,
        adds: vec![],
    };
    let done = Done { machine, text, by, at: network::moment_now(), ..Done::default() };
    let ends = ending(out, app.clone(), project.clone(), to, done);
    state.terminals.run(&project, script, sized(cols, rows), ends).map(|(id, _)| id)
}

/// How it ended is kept; what it wrote isn't.
fn ending(
    out: Channel<InvokeResponseBody>,
    app: AppHandle,
    project: PathBuf,
    to: Option<RemoteTarget>,
    done: Done,
) -> impl Fn(Said) + Send + Sync + 'static {
    let (start, tail) = (Instant::now(), Mutex::new(Vec::<u8>::new()));
    move |said| {
        if let Said::Wrote(bytes) = &said {
            let mut tail = lock(&tail);
            tail.extend_from_slice(bytes);
            let extra = tail.len().saturating_sub(TAIL);
            tail.drain(..extra);
        }
        if let Said::Ended { code, signal, stopped } = &said {
            let (end, why) = match (&to, code) {
                _ if *stopped => (DoneEnd::Stopped, None),
                (Some(to), 255) => {
                    let said = String::from_utf8_lossy(&lock(&tail)).into_owned();
                    let what = network::ssh_failure(&said);
                    (if what == SshFailure::Cut { DoneEnd::Cut } else { DoneEnd::Fail }, Some(explained(what, to, &said)))
                }
                (_, 0) if signal.is_none() => (DoneEnd::Ok, None),
                _ => (DoneEnd::Fail, None),
            };
            let seconds = Some(start.elapsed().as_secs() as u32);
            let kept = app.state::<AppState>().app.add_done(&project, Done { end, seconds, ..done.clone() });
            let _ = out.send(InvokeResponseBody::Json(json!({ "far": { "end": end, "why": why, "error": kept.err() } }).to_string()));
        }
        tell(&out, said);
    }
}

/// To write in a machine. What it asks, like a password, is only between SSH and the person.
#[tauri::command(async)]
pub fn open_machine_terminal(
    project: PathBuf,
    id: String,
    cols: u16,
    rows: u16,
    out: Channel<InvokeResponseBody>,
    state: State<AppState>,
) -> Reply<u32> {
    let (_, view) = state.app.network_now(&project)?;
    if view.here.as_deref() == Some(id.as_str()) {
        return state.terminals.open(&project, sized(cols, rows), move |said| tell(&out, said));
    }
    if !view.network.machine(&id).is_some_and(|m| view.known.may(m, "term")) {
        return Err(format!("No permitiste abrir una terminal en {id}."));
    }
    may_get_in(&view, &id)?;
    let to = network::target(&view.network, &id).map_err(|e| e.to_string())?;
    state.terminals.open_away(&project, &id, network::shell_order(&to), sized(cols, rows), move |said| tell(&out, said))
}

#[tauri::command(async)]
pub fn review_restart(project: PathBuf, id: String, service: String, state: State<AppState>) -> Reply<RestartReview> {
    state.app.review_restart(&project, &id, &service)
}

/// How restarting ended.
#[derive(Debug, Serialize)]
pub struct Restarted {
    end: DoneEnd,
    /// It got in, although what was asked may not have worked.
    inside: bool,
    /// The order got to the machine and ran there.
    ran: bool,
    seconds: u32,
    /// What the machine said, if it didn't come back.
    said: String,
    why: Option<String>,
}

/// `ran`: the order got there and ended well. What is left is to see whether it comes back.
fn restart(review: &RestartReview, ran: impl Fn()) -> Restarted {
    let start = Instant::now();
    let to = &review.target;
    let said = remote::ask(&review.words, "", Duration::from_secs(120));
    let seconds = || start.elapsed().as_secs() as u32;
    let both = |a: &Answer| [a.out.trim(), a.err.trim()].iter().filter(|t| !t.is_empty()).copied().collect::<Vec<_>>().join("\n");
    match said.code {
        Some(0) => ran(),
        None | Some(255) => {
            let (what, text) = why(&said, to);
            let end = if what == SshFailure::Cut { DoneEnd::Cut } else { DoneEnd::Fail };
            return Restarted {
                end,
                inside: end == DoneEnd::Cut,
                ran: false,
                seconds: seconds(),
                said: said.err.trim().into(),
                why: Some(text),
            };
        }
        Some(_) => {
            // Its words change with the language of the machine.
            let asks = said.err.lines().any(|l| l.starts_with("sudo:"));
            let text = if asks {
                format!("En {} hace falta una contraseña para reiniciar, y aquí no se escribe ninguna. No se reinició.", to.machine)
            } else {
                format!("{} no pudo reiniciarlo.", to.machine)
            };
            return Restarted { end: DoneEnd::Fail, inside: true, ran: false, seconds: seconds(), said: both(&said), why: Some(text) };
        }
    }
    let status = || remote::ask(&review.status, "", Duration::from_secs(20));
    let (back, last) = match review.port {
        Some(port) => (remote::comes_back(&to.address, port, BACK), None),
        // Without a port, what its system says of it is what there is.
        None => {
            let s = status();
            (s.code == Some(0), Some(s))
        }
    };
    if back {
        return Restarted { end: DoneEnd::Ok, inside: true, ran: true, seconds: seconds(), said: String::new(), why: None };
    }
    let seconds = seconds();
    Restarted { end: DoneEnd::Fail, inside: true, ran: true, seconds, said: both(&last.unwrap_or_else(status)), why: None }
}

/// Restarts what the person saw, once, and says whether it came back. It never tries again by itself.
#[tauri::command(async)]
pub fn restart_service(
    project: PathBuf,
    id: String,
    service: String,
    seal: String,
    by: Option<String>,
    ran: Channel<bool>,
    state: State<AppState>,
) -> Reply<Restarted> {
    let review = state.app.review_restart(&project, &id, &service)?;
    if review.seal != seal {
        return Err("Algo cambió desde que lo viste. No reinicié nada: revísalo otra vez.".into());
    }
    let at = network::moment_now();
    let how = restart(&review, || drop(ran.send(true)));
    if how.ran {
        state.app.save_service(&project, &id, &service, how.end == DoneEnd::Ok)?;
    }
    let done = Done { machine: id, at, end: how.end, text: review.command, restarted: Some(service), seconds: Some(how.seconds), by };
    state.app.add_done(&project, done)?;
    Ok(how)
}

/// The person accepted what an agent asked for. Says who had asked.
#[tauri::command(async)]
pub fn accept_wanted(project: PathBuf, id: String, state: State<AppState>) -> Reply<Option<String>> {
    state.app.accept_wanted(&project, &id)
}

/// What a machine wrote, for an agent. It isn't kept anywhere.
#[tauri::command(async)]
pub fn network_for_agent(project: PathBuf, about: RemoteWrote, state: State<AppState>) -> Reply<AgentText> {
    state.app.network_for_agent(&project, &about)
}
