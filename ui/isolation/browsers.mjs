// A Chrome and the window of the app, handled only with what the system has. Each one gives `run(code)`: what a page answers.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

export const wait = (ms) => new Promise((done) => setTimeout(done, ms));
export const has = (program) => spawnSync("which", [program], { encoding: "utf8" }).stdout.trim();
export async function until(what, action, ms = 10000) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(50)) {
    const value = await action();
    if (value) return value;
  }
  throw new Error(`It never happened: ${what}`);
}

for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => process.exit(1));

/** Closes what it opened, whatever happens. */
function start(program, args, options) {
  const p = spawn(program, args, { ...options, detached: true });
  const stop = () => { try { process.kill(-p.pid, "SIGKILL"); } catch { /* It already closed. */ } };
  process.once("exit", stop);
  const gone = new Promise((done) => p.once("exit", done));
  return { p, close: async () => { stop(); await gone; } };
}
/** Waits until it says something like that. */
export const says = (stream, what) => new Promise((ok, no) => {
  let text = "";
  stream.on("data", (d) => { text += d; const found = what.exec(text); if (found) ok(found); });
  stream.on("end", () => no(new Error(`It closed without saying ${what}: ${text.slice(-600)}`)));
});
export { start };

export async function chrome(program) {
  const profile = mkdtempSync(join(tmpdir(), "isolation-chrome-"));
  const { p, close } = start(program, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--window-size=1440,900", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const [address] = await says(p.stderr, /ws:\/\/\S+/);
  const socket = new WebSocket(address);
  await new Promise((done, no) => { socket.onopen = done; socket.onerror = no; });
  const waiting = new Map();
  let last = 0;
  socket.onmessage = ({ data }) => { const { id, ...answer } = JSON.parse(data); waiting.get(id)?.(answer); waiting.delete(id); };
  const send = (method, params = {}, sessionId) => new Promise((done) => {
    waiting.set(++last, done);
    socket.send(JSON.stringify({ id: last, method, params, ...(sessionId && { sessionId }) }));
  });
  const pages = async () => (await send("Target.getTargets")).result.targetInfos.filter((t) => t.type === "page");
  const [page] = await until("a page", async () => (await pages()).length && pages());
  const { result: { sessionId } } = await send("Target.attachToTarget", { targetId: page.targetId, flatten: true });
  return {
    go: (url) => send("Page.navigate", { url }, sessionId),
    run: async (code) => {
      const { result } = await send("Runtime.evaluate", { expression: `(() => { ${code} })()`, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
      if (!result || result.exceptionDetails) throw new Error(result?.exceptionDetails.exception?.description ?? "The page is not there");
      return result.result.value;
    },
    windows: async () => (await pages()).length,
    close: async () => {
      socket.close();
      await close();
      rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    },
  };
}

const ON_MAC = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
export const browser = has("google-chrome") || has("chromium") || has("chromium-browser") || (existsSync(ON_MAC) && ON_MAC);

/** The window of a Mac, built with the feature `driven`: it does what it reads. It is seen while the test lasts. */
async function macWindow(program, env) {
  const { p, close } = start(program, [], { stdio: ["pipe", "pipe", "ignore"], env: { ...process.env, ...env } });
  const waiting = new Map();
  let last = 0;
  let open = true;
  const closed = new Promise((done) => p.once("exit", () => { open = false; for (const { no } of waiting.values()) no(new Error("The window closed")); done(); }));
  p.stdin.on("error", () => {});
  createInterface({ input: p.stdout }).on("line", (line) => {
    if (!line.startsWith("driven ")) return;
    const answer = JSON.parse(line.slice(7));
    waiting.get(answer.id)?.ok(answer);
    waiting.delete(answer.id);
  });
  const send = (what, ms = 5000) => new Promise((ok, no) => {
    if (!open) return no(new Error("The window closed"));
    const id = ++last;
    waiting.set(id, { ok, no });
    setTimeout(() => { if (waiting.delete(id)) no(new Error(`The window didn't answer: ${JSON.stringify(what).slice(0, 80)}`)); }, ms).unref();
    p.stdin.write(`${JSON.stringify({ id, ...what })}\n`);
  });
  const run = async (code) => {
    const { said } = await send({ do: "run", code: `(() => { try { return JSON.stringify({ value: (() => { ${code} })() ?? null }); } catch (e) { return JSON.stringify({ failed: String(e) }); } })()` });
    const { value, failed } = JSON.parse(JSON.parse(said));
    if (failed) throw new Error(failed);
    return value;
  };
  // What is asked before the page is there gets lost.
  await until("the page", () => open && send({ do: "run", code: `!!document.querySelector("#root *")` }, 500).then((a) => a.said === "true", () => false), 20000)
    .catch(async (e) => { await close(); throw new Error(`${e.message}. Was it built with the feature driven?`); });
  return { run, windows: async () => (await send({ do: "count" })).windows, leave: (how) => send({ do: how }), isOpen: () => open, closed, close };
}

/** The real window, in a screen that nobody sees if there is `mutter`; otherwise, in this one. */
export async function appWindow(program, env) {
  if (process.platform === "darwin") return macWindow(program, env);
  const port = 20000 + Math.floor(Math.random() * 20000);
  const driver = ["WebKitWebDriver", `--port=${port}`];
  const hidden = has("mutter") && has("dbus-run-session");
  const [first, ...rest] = hidden ? ["dbus-run-session", "--", "mutter", "--headless", "--wayland", "--no-x11", "--virtual-monitor", "1440x900", `--wayland-display=isolation-${port}`, "--", ...driver] : driver;
  const { close } = start(first, rest, { stdio: "ignore", env: { ...process.env, ...env, TAURI_WEBVIEW_AUTOMATION: "true", ...(hidden && { GDK_BACKEND: "wayland" }) } });
  const send = async (method, path, body) => {
    const r = await fetch(`http://127.0.0.1:${port}${path}`, { method, ...(body && { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) });
    const { value } = await r.json();
    if (!r.ok) throw new Error(`${value.error}: ${value.message}`);
    return value;
  };
  await until("the driver", () => send("GET", "/status").then(() => true, () => false));
  const opened = send("POST", "/session", { capabilities: { alwaysMatch: { "webkitgtk:browserOptions": { binary: program, args: [] } } } });
  const { sessionId } = await opened.catch(async (e) => { await close(); throw e; });
  const session = `/session/${sessionId}`;
  return {
    run: (code) => send("POST", `${session}/execute/sync`, { script: code, args: [] }),
    windows: async () => (await send("GET", `${session}/window/handles`)).length,
    close: async () => {
      await send("DELETE", session).catch(() => {});
      await close();
    },
  };
}
