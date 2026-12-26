//! The same UI in a browser. It listens only to this computer, answers only to whoever has a key,
//! and opens only the projects inside one folder.
//!
//! Other devices arrive through Tailscale, which runs here and passes on what they ask, saying who they are.
//! Each one has its own key, which works after a person accepts it on this computer.

use app_core::fingerprint;
use app_core::personal::Device;
use app_requests::{App, ProjectChange, Reply, json as to_json, lock, path_of};
use axum::Router;
use axum::body::{Body, to_bytes};
use axum::extract::{Path as Name, Request, State};
use axum::http::{HeaderMap, HeaderValue, StatusCode, Uri, header};
use axum::response::{IntoResponse, Redirect, Response};
use axum::routing::{get, post};
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::HashMap;
use std::net::{Ipv4Addr, TcpListener};
use std::path::{Component, Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tokio::sync::watch;

include!(concat!(env!("OUT_DIR"), "/files.rs"));

/// How long a page waits for a change before asking again.
const WAIT: Duration = Duration::from_secs(25);
const MAX_BODY: usize = 32 << 20;
/// What goes after it in the page's own policy is where its frames can be: only mockups, and they can't go anywhere else.
const POLICY: &str = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; \
                      connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; frame-src";
const MOCKUPS: &str = "/mockup/";

/// Asks the person whether a device can come in. It may take as long as they need.
pub type Ask = Box<dyn Fn(&Visitor) -> bool + Send + Sync>;

pub struct Server {
    listener: TcpListener,
    web: Arc<Web>,
}

/// A device that wants to come in.
#[derive(Debug, Clone)]
pub struct Visitor {
    pub name: String,
    pub user: String,
    /// It shows the same one, so the person knows that it is theirs.
    pub number: u16,
    /// Fingerprint of the key it was given, which is useless until then.
    key: String,
}

struct Web {
    app: App,
    /// Nothing outside of it is opened.
    within: PathBuf,
    /// Whether that folder is itself a project, to open it right away.
    is_project: bool,
    key: String,
    port: u16,
    /// `None` if only this computer can come in.
    ask: Option<Ask>,
    /// One at a time: the person is looking at a single question.
    waiting: Mutex<Option<Visitor>>,
    /// Wakes the pages that wait, each time some project changes.
    changed: Arc<watch::Sender<()>>,
}

#[derive(Deserialize)]
struct Asked {
    /// The one on that page: each one may have its own.
    project: Option<PathBuf>,
    #[serde(default)]
    args: Value,
}

/// Whether the program was compiled with the UI inside.
pub fn has_ui() -> bool {
    !FILES.is_empty()
}

impl Server {
    /// `data` is where the system keeps what programs save for this user. With port 0, it picks a free one.
    pub fn new(data: PathBuf, within: &Path, is_project: bool, port: u16, ask: Option<Ask>) -> std::io::Result<Self> {
        let within = within.canonicalize()?;
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, port))?;
        listener.set_nonblocking(true)?;
        let port = listener.local_addr()?.port();
        let changed = Arc::new(watch::Sender::new(()));
        let wake = changed.clone();
        let app = App::new(data, false, Arc::new(move |_| wake.send_replace(())));
        let web = Web { app, within, is_project, key: new_key()?, port, ask, waiting: Mutex::default(), changed };
        Ok(Self { listener, web: Arc::new(web) })
    }

    pub fn within(&self) -> &Path {
        &self.web.within
    }

    /// With the key after `#`: browsers keep that part and never send it.
    pub fn link(&self) -> String {
        format!("{}/#key={}", self.web.address(), self.web.key)
    }

    /// Answers until the program ends.
    pub fn run(self) -> std::io::Result<()> {
        let runtime = tokio::runtime::Builder::new_multi_thread().worker_threads(2).enable_all().build()?;
        runtime.block_on(async {
            let routes = Router::new().route("/api/{name}", post(api)).route("/mockup/{*asked}", get(mockup)).fallback(get(file));
            let routes = routes.with_state(self.web);
            axum::serve(tokio::net::TcpListener::from_std(self.listener)?, routes).await
        })
    }
}

/// Nobody can guess it.
fn new_key() -> std::io::Result<String> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(std::io::Error::other)?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

/// A frame can't send a key, so the address of a mockup has this instead. It comes from the key and only works for that.
fn pass_of(print: &str) -> String {
    fingerprint(format!("{print} mockups").as_bytes())
}

/// Where a request comes from.
enum Origin {
    Here,
    /// Through Tailscale, with the account of the device.
    Device(String),
}

/// Only what is safe to show in a terminal, and not too long.
fn plain(text: &str) -> String {
    text.chars().filter(|c| c.is_alphanumeric() || " .,-_@+()".contains(*c)).take(60).collect::<String>().trim().into()
}

impl Web {
    fn address(&self) -> String {
        format!("http://127.0.0.1:{}", self.port)
    }

    /// `None` for whoever is neither this computer nor one of the user's devices: for example, a page that
    /// disguises its address as this one, or the internet, if somebody turned on Tailscale's Funnel.
    fn origin(&self, headers: &HeaderMap) -> Option<Origin> {
        let get = |name: &str| headers.get(name).and_then(|h| h.to_str().ok());
        let here = [format!("127.0.0.1:{}", self.port), format!("localhost:{}", self.port)];
        if get("x-forwarded-host").is_none() {
            return get("host").filter(|h| here.iter().any(|x| x == h)).map(|_| Origin::Here);
        }
        self.ask.as_ref()?;
        // Nobody else can have a name like that, so a page can't pass itself off as this address either.
        get("host").filter(|h| h.split(':').next().is_some_and(|name| name.ends_with(".ts.net")))?;
        // Tailscale removes this header if somebody else wrote it.
        get("tailscale-user-login").map(plain).filter(|u| !u.is_empty()).map(Origin::Device)
    }

    fn knows(&self, origin: &Origin, key: &str) -> bool {
        match origin {
            // Takes the same whatever part is wrong.
            Origin::Here => key.len() == self.key.len() && key.bytes().zip(self.key.bytes()).fold(0, |d, (a, b)| d | (a ^ b)) == 0,
            Origin::Device(user) => self.app.has_device(&fingerprint(key.as_bytes()), user),
        }
    }

    /// Stops working when the device can no longer come in.
    fn has_pass(&self, origin: &Origin, pass: &str) -> bool {
        match origin {
            Origin::Here => pass == pass_of(&fingerprint(self.key.as_bytes())),
            Origin::Device(user) => self.app.device_keys(user).iter().any(|print| pass == pass_of(print)),
        }
    }

    /// How the browser calls this program. `None` if the name could not be one.
    fn seen_as(&self, origin: &Origin, headers: &HeaderMap) -> Option<String> {
        match origin {
            Origin::Here => Some(self.address()),
            Origin::Device(_) => {
                let host = headers.get(header::HOST)?.to_str().ok()?;
                let valid = host.chars().all(|c| c.is_ascii_alphanumeric() || ".-:".contains(c));
                valid.then(|| format!("https://{host}"))
            }
        }
    }

    /// A device asks to come in, or how its request is going.
    fn enter(self: &Arc<Self>, user: String, key: &str, name: &str) -> Reply<Value> {
        let print = fingerprint(key.as_bytes());
        if self.app.has_device(&print, &user) {
            return Ok(json!({ "state": "in" }));
        }
        let mut waiting = lock(&self.waiting);
        match &*waiting {
            Some(v) if v.key == print && v.user == user => return Ok(json!({ "state": "waiting", "number": v.number })),
            // It was not accepted, or it no longer is.
            _ if !key.is_empty() => return Ok(json!({ "state": "no" })),
            Some(_) => return Ok(json!({ "state": "busy" })),
            None => {}
        }
        let key = new_key().map_err(|e| e.to_string())?;
        let mut two = [0u8; 2];
        getrandom::fill(&mut two).map_err(|e| e.to_string())?;
        let name = Some(plain(name)).filter(|n| !n.is_empty()).unwrap_or_else(|| "Device".into());
        let visitor = Visitor { name, user, number: 1000 + u16::from_le_bytes(two) % 9000, key: fingerprint(key.as_bytes()) };
        *waiting = Some(visitor.clone());
        let (web, number) = (self.clone(), visitor.number);
        std::thread::spawn(move || {
            if web.ask.as_ref().is_some_and(|ask| ask(&visitor)) {
                let added_at = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64);
                let device = Device { name: visitor.name, user: visitor.user, key: visitor.key, added_at };
                if let Err(e) = web.app.add_device(device) {
                    eprintln!("{e}");
                }
            }
            *lock(&web.waiting) = None;
        });
        Ok(json!({ "state": "waiting", "number": number, "key": key }))
    }

    /// The real folder of a project, only if it can be opened from here.
    fn allowed(&self, path: &Path) -> Reply<PathBuf> {
        let root = path.canonicalize().map_err(|_| format!("No encuentro la carpeta «{}».", path.display()))?;
        if !root.starts_with(&self.within) {
            return Err(format!("Aquí solo se abren proyectos que estén en «{}».", self.within.display()));
        }
        Ok(root)
    }

    fn answer(&self, name: &str, asked: Asked) -> Reply<String> {
        if name == "startup" {
            let mut s = self.app.startup();
            s.recent.retain(|r| Path::new(&r.path).starts_with(&self.within));
            let within = self.within.display().to_string();
            // What the window has open is not of any page.
            s.open = vec![];
            s.project = self.is_project.then(|| within.clone());
            s.within = Some(within);
            return to_json(&s);
        }
        if name == "open" {
            let root = self.allowed(&path_of(asked.args["path"].as_str().unwrap_or_default()))?;
            return to_json(&self.app.open(&root, asked.args["again"] == true)?);
        }
        let project = asked.project.map(|p| self.allowed(&p)).transpose()?;
        self.app.call(project.as_deref(), name, asked.args)
    }

    /// The projects of a page that are not as it has them.
    fn changes(&self, seen: &HashMap<PathBuf, u64>) -> Vec<ProjectChange> {
        // One that is no longer there can't be checked. It says so if it was open, and nothing if it wasn't.
        let gone = |path: &Path| path.starts_with(&self.within) && !path.exists() && path.components().all(|c| c != Component::ParentDir);
        let root = |path: &PathBuf| self.allowed(path).ok().or_else(|| gone(path).then(|| path.clone()));
        let seen = seen.iter().filter_map(|(path, had)| Some((root(path)?, *had))).collect();
        self.app.changed(&seen)
    }
}

async fn api(State(web): State<Arc<Web>>, Name(name): Name<String>, request: Request) -> Response {
    let Some(origin) = web.origin(request.headers()) else { return StatusCode::FORBIDDEN.into_response() };
    let given = request.headers().get(header::AUTHORIZATION).and_then(|h| h.to_str().ok()?.strip_prefix("Bearer "));
    let key = given.unwrap_or_default().to_string();
    if !web.knows(&origin, &key) {
        let Origin::Device(user) = origin else { return StatusCode::UNAUTHORIZED.into_response() };
        if name != "enter" {
            return StatusCode::UNAUTHORIZED.into_response();
        }
        // From somebody who is not known yet, only a name is read.
        let Ok(body) = to_bytes(request.into_body(), 1024).await else { return StatusCode::PAYLOAD_TOO_LARGE.into_response() };
        let Ok(asked) = serde_json::from_slice::<Asked>(&body) else { return StatusCode::BAD_REQUEST.into_response() };
        let answer = web.enter(user, &key, asked.args["name"].as_str().unwrap_or_default());
        return reply(answer.map(|a| a.to_string()));
    }
    if name == "enter" {
        return reply(Ok(json!({ "state": "in" }).to_string()));
    }
    if name == "mockup_address" {
        let pass = pass_of(&fingerprint(key.as_bytes()));
        return reply(Ok(json!(format!("{MOCKUPS}{pass}/")).to_string()));
    }
    let Ok(body) = to_bytes(request.into_body(), MAX_BODY).await else { return StatusCode::PAYLOAD_TOO_LARGE.into_response() };
    let Ok(asked) = serde_json::from_slice::<Asked>(&body) else { return StatusCode::BAD_REQUEST.into_response() };
    if name == "changes" {
        return changes(web, asked).await;
    }
    // It uses the Git session of this computer, so it is handled only from here.
    if name.starts_with("sync") && matches!(origin, Origin::Device(_)) {
        return reply(Err("Git se maneja solo desde la computadora donde está el proyecto.".into()));
    }
    reply(tokio::task::spawn_blocking(move || web.answer(&name, asked)).await.unwrap_or_else(|e| Err(e.to_string())))
}

/// Waits until some project is not as the page has it. It asks for all of its own at once: a browser allows few open requests.
async fn changes(web: Arc<Web>, asked: Asked) -> Response {
    let Ok(seen) = serde_json::from_value::<HashMap<PathBuf, u64>>(asked.args["seen"].clone()) else {
        return StatusCode::BAD_REQUEST.into_response();
    };
    let seen = Arc::new(seen);
    // From before looking, so that nothing is missed in between.
    let mut wake = web.changed.subscribe();
    let until = tokio::time::Instant::now() + WAIT;
    loop {
        let (web, seen) = (web.clone(), seen.clone());
        let changes = tokio::task::spawn_blocking(move || web.changes(&seen)).await.unwrap_or_default();
        if !changes.is_empty() {
            return reply(to_json(&changes));
        }
        if !matches!(tokio::time::timeout_at(until, wake.changed()).await, Ok(Ok(()))) {
            return StatusCode::NO_CONTENT.into_response();
        }
    }
}

fn reply(answer: Reply<String>) -> Response {
    let (status, body) = match answer {
        Ok(body) => (StatusCode::OK, body),
        // As the window does: a text that can be shown as is.
        Err(e) => (StatusCode::UNPROCESSABLE_ENTITY, Value::from(e).to_string()),
    };
    (status, [(header::CONTENT_TYPE, "application/json"), (header::CACHE_CONTROL, "no-store")], body).into_response()
}

/// What a frame sees. It isn't an answer for the app: whoever made the mockup is a stranger.
async fn mockup(State(web): State<Arc<Web>>, headers: HeaderMap, uri: Uri) -> Response {
    let Some(origin) = web.origin(&headers) else { return StatusCode::FORBIDDEN.into_response() };
    let asked = uri.path().strip_prefix(MOCKUPS).and_then(|p| p.split_once('/'));
    let Some((pass, asked)) = asked.filter(|(pass, _)| web.has_pass(&origin, pass)) else {
        return StatusCode::UNAUTHORIZED.into_response();
    };
    let Some(address) = web.seen_as(&origin, &headers).map(|a| format!("{a}{MOCKUPS}{pass}/")) else {
        return StatusCode::FORBIDDEN.into_response();
    };
    let asked = asked.to_string();
    let file = tokio::task::spawn_blocking(move || web.app.mockup_file(&address, &asked)).await.unwrap_or_default();
    let Some((rules, bytes)) = file else { return StatusCode::NOT_FOUND.into_response() };
    let mut r = Body::from(bytes).into_response();
    for (name, value) in rules {
        let Ok(value) = HeaderValue::from_str(&value) else { return StatusCode::NOT_FOUND.into_response() };
        r.headers_mut().insert(name, value);
    }
    r
}

/// The UI itself, which has nothing private: anyone can download it from GitHub.
async fn file(State(web): State<Arc<Web>>, headers: HeaderMap, uri: Uri) -> Response {
    let Some(origin) = web.origin(&headers) else { return StatusCode::FORBIDDEN.into_response() };
    // For the browser they are two different places, and only one has the key.
    let by_name = headers.get(header::HOST).is_some_and(|h| h.as_bytes().starts_with(b"localhost"));
    if matches!(origin, Origin::Here) && by_name {
        return Redirect::temporary(&format!("{}{}", web.address(), uri.path())).into_response();
    }
    let path = if uri.path() == "/" { "/index.html" } else { uri.path() };
    let Some((name, bytes)) = FILES.iter().find(|(n, _)| *n == path) else { return StatusCode::NOT_FOUND.into_response() };
    let kind = match name.rsplit('.').next() {
        Some("html") => "text/html; charset=utf-8",
        Some("js") => "text/javascript; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("woff2") => "font/woff2",
        Some("svg") => "image/svg+xml",
        Some("png") => "image/png",
        _ => "application/octet-stream",
    };
    // The names of the others change with what they hold.
    let cache = if *name == "/index.html" { "no-cache" } else { "max-age=31536000, immutable" };
    let Some(address) = web.seen_as(&origin, &headers) else { return StatusCode::FORBIDDEN.into_response() };
    let policy = format!("{POLICY} {address}{MOCKUPS}");
    let headers = [
        (header::CONTENT_TYPE, kind),
        (header::CACHE_CONTROL, cache),
        (header::CONTENT_SECURITY_POLICY, &policy),
        (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
        (header::REFERRER_POLICY, "no-referrer"),
    ];
    (headers, Body::from(*bytes)).into_response()
}
