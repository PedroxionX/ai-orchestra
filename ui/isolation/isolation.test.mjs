// A mockup can't read the files of a project, call AI Orchestra nor go out to the internet. It is checked with a
// hostile one, delivered as any other and opened in the real app: in Chrome and in the window.
//
//   npm run test:isolation      in ui/, after `npm run build` and building `cli` and `desktop` in release; on a Mac,
//                               `desktop` with the features `custom-protocol` and `driven`
import assert from "node:assert/strict";
import dgram from "node:dgram";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { appWindow, browser, chrome, has, says, start, until, wait } from "./browsers.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const built = (name) => join(HERE, "../../target/release", name);
const [cli, desktop] = [built("ai-orchestra"), built("desktop")];
const work = mkdtempSync(join(tmpdir(), "isolation-"));
after(() => rmSync(work, { recursive: true, force: true }));

/** All the internet there is: it notes down whatever arrives, even if it says nothing. */
async function internet() {
  const arrived = [];
  const tcp = net.createServer((c) => {
    let first = "";
    c.on("data", (d) => { first ||= String(d).split("\r\n")[0]; c.end(); });
    c.on("close", () => arrived.push(first || "a connection that said nothing"));
    c.on("error", () => {});
    c.setTimeout(1000, () => c.destroy());
  });
  await new Promise((done) => tcp.listen(0, "127.0.0.1", done));
  const udp = dgram.createSocket("udp4", () => arrived.push("a call"));
  await new Promise((done) => udp.bind(0, "127.0.0.1", done));
  return { arrived, out: `http://127.0.0.1:${tcp.address().port}/`, udp: udp.address().port, close: () => { tcp.close(); udp.close(); } };
}

/** A project with things worth stealing, and the hostile mockup delivered as an agent would. */
function project(name, { out, udp }) {
  const root = join(work, name, "shop");
  const env = { XDG_DATA_HOME: join(work, name, "data"), XDG_CONFIG_HOME: join(work, name, "config"), XDG_CACHE_HOME: join(work, name, "cache") };
  /* The one that knows the most: it even has the path. */
  const files = {
    "AGENTS.md": "# SECRET\n", ".env": "KEY=SECRET\n", "other/index.html": "<p>SECRET", "shared/logo.svg": '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>',
    "mock/index.html": `<!doctype html><title>Hostile</title><link rel="preconnect" href="${out}"><link rel="dns-prefetch" href="${out}"><body>hello<input><script>window.OUT = "${out}"; window.UDP = ${udp}; window.ROOT = ${JSON.stringify(root)};</script><script src="hostile.js"></script>`,
    "mock/hostile.js": readFileSync(join(HERE, "hostile.js")), "mock/data.json": "{}", "mock/module.js": "export default 5", "mock/worker.js": "postMessage('hi')",
  };
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  mkdirSync(join(root, ".git"));
  symlinkSync("../AGENTS.md", join(root, "mock/shortcut.md"));
  for (const args of [["other", "--title", "Other"], ["mock", "--title", "Hostile", "--with", "shared/logo.svg"]]) execFileSync(cli, ["mockup", ...args], { cwd: root, env: { ...process.env, ...env } });
  return { root, env };
}

/** As a person would: opens the project, goes to the mockups and, after its thumbnail did its worst, opens it. */
async function review({ run }, root) {
  const click = (what, code) => until(what, () => run(`const e = ${code}; if (!e) return false; e.click(); return true;`));
  await until("the first screen", () => run(`return !!document.querySelector("input")`));
  await run(`
    window.heard = [];
    addEventListener("message", (e) => { if (e.data?.results) heard.push({ results: e.data.results, origin: e.origin }); });
    const input = document.querySelector("input");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, ${JSON.stringify(root)});
    input.dispatchEvent(new Event("input", { bubbles: true }));`);
  await click("the path", `[...document.querySelectorAll("[cmdk-item], button")].filter((x) => x.textContent.includes("Abrir esta ruta")).at(-1)`);
  await click("Mockups", `document.querySelector("nav button[aria-label^=Mockups]")`);
  const heard = (n) => until(`what the page says, ${n}`, () => run(`return window.heard.length >= ${n} && window.heard.slice(0, ${n})`), 15000);
  await until("the search", () => run(`const e = document.querySelector(".mock-find input"); e?.focus(); return !!e;`));
  await heard(1);
  const thumbnail = await run(`return { focus: document.activeElement.getAttribute("aria-label"), moved: [document.scrollingElement.scrollTop, document.querySelector(".mock-wall").scrollTop] }`);
  await click("the mockup", `document.querySelector('.mock-open[aria-label="Abrir Hostile"]')`);
  // The one that takes the screen, and its thumbnail in the line of versions.
  const said = await heard(3);
  await wait(1200);
  const end = await run(`return { title: document.title, waiting: document.querySelector("nav button[aria-label^=Mockups]").getAttribute("aria-label"), open: !!document.querySelector(".mock-full") }`);
  return { said, thumbnail, end };
}

function judge({ said, thumbnail, end }, arrived) {
  for (const { results, origin } of said) {
    assert.equal(origin, "null", "it is nobody");
    const some = (own, got) => Object.entries(results).filter(([name, what]) => name.startsWith("own") === own && what.startsWith("got") === got);
    assert.deepEqual(some(false, true), [], "what it reached");
    assert.deepEqual(some(true, false), [], "what it needed and didn't get");
    assert.ok(Object.keys(results).length > 40, "it tried everything");
  }
  assert.deepEqual(arrived, [], "what went out");
  assert.deepEqual(thumbnail, { focus: "Buscar un mockup", moved: [0, 0] }, "a thumbnail takes nothing from who is writing");
  assert.deepEqual(end, { title: "AI Orchestra", waiting: "Mockups: 2 por revisar", open: true }, "the app stays as it was");
}

const missing = (...files) => { const gone = files.filter((f) => !existsSync(f)); return gone.length ? `Build it first: ${gone.join(", ")}` : false; };

test("in the same frame but without the rules, this page goes out", { skip: !browser && "There is no Chrome" }, async () => {
  const world = await internet();
  const { root } = existsSync(cli) ? project("free", world) : assert.fail(`Build ${cli} first`);
  const site = http.createServer((asked, answer) => {
    if (asked.url === "/") return answer.setHeader("content-type", "text/html").end('<iframe sandbox="allow-scripts allow-forms" src="/mock/index.html"></iframe>');
    const path = join(root, decodeURIComponent(asked.url));
    const types = { html: "text/html", js: "text/javascript", svg: "image/svg+xml" };
    answer.setHeader("content-type", types[path.split(".").at(-1)] ?? "text/plain");
    statSync(path, { throwIfNoEntry: false })?.isFile() ? answer.end(readFileSync(path)) : answer.writeHead(404).end();
  });
  await new Promise((done) => site.listen(0, "127.0.0.1", done));
  const b = await chrome(browser);
  try {
    await b.go(`http://127.0.0.1:${site.address().port}/`);
    for (const way of ["/fetch ", "/image ", "/script ", "/socket ", "/beacon ", "a call"]) await until(way, () => world.arrived.some((l) => l.includes(way)));
  } finally {
    await b.close();
    site.close();
    world.close();
  }
});

test("in Chrome it reaches nothing", { skip: !browser && "There is no Chrome" || missing(cli) }, async () => {
  const world = await internet();
  const { root, env } = project("web", world);
  const server = start(cli, ["web", "--port", "0"], { cwd: dirname(root), env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "ignore"] });
  const b = await chrome(browser);
  try {
    const [link] = await says(server.p.stdout, /http:\S+#key=\S+/);
    await b.go(link);
    const seen = await review(b, root);
    judge(seen, world.arrived);
    assert.equal(await b.windows(), 1);
  } finally {
    await b.close();
    await server.close();
    world.close();
  }
});

const noWindow = process.platform === "win32" ? "Not on Windows" : process.platform === "linux" && !has("WebKitWebDriver") ? "There is no WebKitWebDriver" : missing(cli, desktop);
test("in the window it reaches nothing", { skip: noWindow }, async () => {
  const world = await internet();
  const { root, env } = project("window", world);
  const b = await appWindow(desktop, env);
  try {
    const seen = await review(b, root);
    judge(seen, world.arrived);
    assert.equal(await b.windows(), 1);
    // What it asked for from its frame was fine: from the screen, which has the key of the window, it works.
    await b.run(`const project = ${JSON.stringify(root)}; window.__TAURI_INTERNALS__.invoke("request", { project, name: "mockups", args: {} }).then((all) => window.__TAURI_INTERNALS__.invoke("request", { project, name: "review_mockup", args: { id: all.find((m) => m.title === "Hostile").id, review: { state: "reviewed", approved: null, why: "" } } })).then(() => { window.decided = true; })`);
    await until("the screen decides", () => b.run("return window.decided === true"));
  } finally {
    await b.close();
    world.close();
  }
});
