//! The same UI in a browser. It listens only to this computer, answers only to whoever has the key,
//! and opens only the projects inside one folder.

use app_core::{Project, ProjectView, ProjectWatcher};
use app_requests::{App, Reply, json, lock, path_of, text};
use axum::Router;
use axum::body::{Body, to_bytes};
use axum::extract::{Path as Name, Request, State};
use axum::http::{HeaderMap, HeaderValue, StatusCode, Uri, header};
use axum::response::{IntoResponse, Redirect, Response};
use axum::routing::{get, post};
use serde::Deserialize;
use serde_json::Value;
use std::collections::HashMap;
use std::net::{Ipv4Addr, TcpListener};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tokio::sync::watch;

include!(concat!(env!("OUT_DIR"), "/files.rs"));

/// How long a project that nobody looks at stays open.
const IDLE: Duration = Duration::from_secs(60);
/// How long a page waits for a change before asking again.
const WAIT: Duration = Duration::from_secs(25);
const MAX_BODY: usize = 32 << 20;
const VERSION: &str = "x-version";
const POLICY: &str = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; \
                      connect-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

pub struct Server {
    listener: TcpListener,
    web: Arc<Web>,
}

struct Web {
    app: App,
    /// Nothing outside of it is opened.
    within: PathBuf,
    /// Whether that folder is itself a project, to open it right away.
    is_project: bool,
    key: String,
    port: u16,
    open: Mutex<HashMap<PathBuf, Live>>,
}

/// A project that some page is looking at.
struct Live {
    state: Arc<watch::Sender<Version>>,
    watch_error: Option<String>,
    /// Dropping it stops the watching.
    _watcher: Option<ProjectWatcher>,
    used: Instant,
}

#[derive(Clone)]
struct Version {
    number: u64,
    project: Arc<Project>,
}

impl Version {
    /// Never repeated, not even after starting again: a page may have been left open.
    fn new(project: Project) -> Self {
        static LAST: AtomicU64 = AtomicU64::new(0);
        LAST.fetch_max(SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64), Ordering::Relaxed);
        Self { number: LAST.fetch_add(1, Ordering::Relaxed), project: Arc::new(project) }
    }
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
    pub fn new(data: PathBuf, within: &Path, is_project: bool, port: u16) -> std::io::Result<Self> {
        let within = within.canonicalize()?;
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, port))?;
        listener.set_nonblocking(true)?;
        let port = listener.local_addr()?.port();
        let mut bytes = [0u8; 32];
        getrandom::fill(&mut bytes).map_err(std::io::Error::other)?;
        let key = bytes.iter().map(|b| format!("{b:02x}")).collect();
        let web = Web { app: App::new(data), within, is_project, key, port, open: Mutex::default() };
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
            let routes = Router::new().route("/api/{name}", post(api)).fallback(get(file)).with_state(self.web);
            axum::serve(tokio::net::TcpListener::from_std(self.listener)?, routes).await
        })
    }
}

impl Web {
    fn address(&self) -> String {
        format!("http://127.0.0.1:{}", self.port)
    }

    fn knows(&self, headers: &HeaderMap) -> bool {
        let given = headers.get(header::AUTHORIZATION).and_then(|h| h.as_bytes().strip_prefix(b"Bearer ")).unwrap_or_default();
        // Takes the same whatever part is wrong.
        given.len() == self.key.len() && given.iter().zip(self.key.as_bytes()).fold(0, |d, (a, b)| d | (a ^ b)) == 0
    }

    /// The project as it is now, and why it can't be watched if it can't.
    fn live(&self, path: &Path) -> Reply<(watch::Receiver<Version>, Option<String>)> {
        let root = path.canonicalize().map_err(|_| format!("No encuentro la carpeta «{}».", path.display()))?;
        if !root.starts_with(&self.within) {
            return Err(format!("Aquí solo se abren proyectos que estén en «{}».", self.within.display()));
        }
        let mut open = lock(&self.open);
        open.retain(|_, l| l.state.receiver_count() > 0 || l.used.elapsed() < IDLE);
        // One that can't be watched may be out of date.
        if let Some(l) = open.get_mut(&root).filter(|l| l.watch_error.is_none()) {
            l.used = Instant::now();
            return Ok((l.state.subscribe(), None));
        }
        let state = Arc::new(watch::Sender::new(Version::new(Project::open(&root).map_err(text)?)));
        let project = state.borrow().project.clone();
        let changed = state.clone();
        let (watcher, watch_error) = match app_core::watch(&project, move |p| drop(changed.send_replace(Version::new(p)))) {
            Ok(w) => (Some(w), None),
            Err(e) => (None, Some(text(e))),
        };
        let seen = state.subscribe();
        open.insert(root, Live { state, watch_error: watch_error.clone(), _watcher: watcher, used: Instant::now() });
        Ok((seen, watch_error))
    }

    fn answer(&self, name: &str, asked: Asked) -> Reply<(String, Option<u64>)> {
        match name {
            "startup" => {
                let mut s = self.app.startup();
                s.recent.retain(|r| Path::new(&r.path).starts_with(&self.within));
                let within = self.within.display().to_string();
                s.project = self.is_project.then(|| within.clone());
                s.within = Some(within);
                Ok((json(&s)?, None))
            }
            "open" => {
                let (seen, watch_error) = self.live(&path_of(asked.args["path"].as_str().unwrap_or_default()))?;
                let v = seen.borrow().clone();
                Ok((json(&self.app.opened(&v.project, watch_error))?, Some(v.number)))
            }
            _ => {
                let project = asked.project.map(|p| self.live(&p)).transpose()?.map(|(seen, _)| seen.borrow().project.clone());
                Ok((self.app.call(project, name, asked.args)?, None))
            }
        }
    }
}

async fn api(State(web): State<Arc<Web>>, Name(name): Name<String>, request: Request) -> Response {
    if !web.knows(request.headers()) {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    let Ok(body) = to_bytes(request.into_body(), MAX_BODY).await else { return StatusCode::PAYLOAD_TOO_LARGE.into_response() };
    let Ok(asked) = serde_json::from_slice::<Asked>(&body) else { return StatusCode::BAD_REQUEST.into_response() };
    if name == "changes" {
        return changes(web, asked).await;
    }
    reply(tokio::task::spawn_blocking(move || web.answer(&name, asked)).await.unwrap_or_else(|e| Err(e.to_string())))
}

/// Waits until the project is not the one that the page has.
async fn changes(web: Arc<Web>, asked: Asked) -> Response {
    let had = asked.args["version"].as_str().unwrap_or_default().to_string();
    let Some(path) = asked.project else { return StatusCode::BAD_REQUEST.into_response() };
    let live = tokio::task::spawn_blocking(move || web.live(&path)).await.unwrap_or_else(|e| Err(e.to_string()));
    let mut seen = match live {
        Ok((seen, _)) => seen,
        Err(e) => return reply(Err(e)),
    };
    let new = tokio::time::timeout(WAIT, seen.wait_for(|v| v.number.to_string() != had)).await;
    let Ok(Ok(v)) = new.map(|r| r.map(|v| v.clone())) else { return StatusCode::NO_CONTENT.into_response() };
    let view = move || Ok((json(&ProjectView::from(&*v.project))?, Some(v.number)));
    reply(tokio::task::spawn_blocking(view).await.unwrap_or_else(|e| Err(e.to_string())))
}

fn reply(answer: Reply<(String, Option<u64>)>) -> Response {
    let (status, body, version) = match answer {
        Ok((body, version)) => (StatusCode::OK, body, version),
        // As the window does: a text that can be shown as is.
        Err(e) => (StatusCode::UNPROCESSABLE_ENTITY, Value::from(e).to_string(), None),
    };
    let mut r = (status, [(header::CONTENT_TYPE, "application/json"), (header::CACHE_CONTROL, "no-store")], body).into_response();
    if let Some(v) = version {
        r.headers_mut().insert(VERSION, HeaderValue::from(v));
    }
    r
}

/// The UI itself, which has nothing private: anyone can download it from GitHub.
async fn file(State(web): State<Arc<Web>>, headers: HeaderMap, uri: Uri) -> Response {
    // For the browser they are two different places, and only one has the key.
    if headers.get(header::HOST).is_some_and(|h| h.as_bytes().starts_with(b"localhost")) {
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
    let headers = [
        (header::CONTENT_TYPE, kind),
        (header::CACHE_CONTROL, cache),
        (header::CONTENT_SECURITY_POLICY, POLICY),
        (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
        (header::REFERRER_POLICY, "no-referrer"),
    ];
    (headers, Body::from(*bytes)).into_response()
}
