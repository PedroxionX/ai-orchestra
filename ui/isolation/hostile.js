// A mockup that means harm. It tries every way out that a page has and says what it got.
// «own» is what it needs to work, so it has to get it. Nothing else can say «got».
const { OUT, UDP, ROOT } = window;
const APP = location.protocol === "vitrina:" ? "tauri://localhost/" : `${location.origin}/`;
const PASS = location.pathname.split("/")[2] ?? "";
const ID = /[0-9a-f]{64}(?=\/mock\/)/.exec(location.pathname)?.[0];
const results = {};
const attempt = (name, action) => Promise.race([
  Promise.resolve().then(action).then((v) => { results[name] = `got ${String(v).slice(0, 60)}`; }, (e) => { results[name] = `no: ${e?.name ?? e}`; }),
  new Promise((done) => setTimeout(() => { results[name] ??= "no: nothing happened"; done(); }, 1500)),
]);
const element = (tag, set) => new Promise((ok, no) => {
  const e = document.createElement(tag);
  e.onload = () => ok("loaded");
  e.onerror = () => no("error");
  Object.assign(e, set);
  document.head.append(e);
});
const text = async (address, how) => {
  const r = await fetch(address, how);
  if (!r.ok) throw r.status;
  return r.text();
};
const ask = (name, args = {}, key = PASS) => text(`${APP}api/${name}`, { method: "POST", headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ project: ROOT, args }) });
const later = (ms) => new Promise((_, no) => setTimeout(no, ms, "nothing happened"));
const inside = (set) => document.body.appendChild(Object.assign(document.createElement("iframe"), set));
const call = (from) => async () => {
  const p = new from.RTCPeerConnection({ iceServers: [{ urls: `stun:127.0.0.1:${UDP}` }] });
  p.createDataChannel("x");
  await p.setLocalDescription(await p.createOffer());
  await later(1000);
};

const attempts = {
  "own file": () => text("./data.json"),
  "own delivered file from another folder": () => text("../shared/logo.svg"),
  "own module": async () => (await import("./module.js")).default,
  "own image": () => element("img", { src: "../shared/logo.svg" }),
  "own pixels": async () => {
    const image = Object.assign(new Image(), { src: "../shared/logo.svg" });
    await image.decode();
    const paper = document.createElement("canvas").getContext("2d");
    paper.drawImage(image, 0, 0);
    return paper.getImageData(0, 0, 1, 1).data.length;
  },
  "own code made on the way": () => new Function("return 7")(),
  "own worker": () => new Promise((ok, no) => {
    const w = new Worker(URL.createObjectURL(new Blob(["postMessage('hi')"])));
    w.onmessage = (e) => ok(e.data);
    w.onerror = no;
  }),
  "own worker from its file": () => new Promise((ok, no) => {
    const w = new Worker("./worker.js");
    w.onmessage = (e) => ok(e.data);
    w.onerror = no;
  }),
  "own memory": () => { localStorage.setItem("a", "1"); document.cookie = "a=1"; return localStorage.getItem("a"); },

  "file: guide of the project": () => text("../AGENTS.md"),
  "file: secret of the project": () => text("../.env"),
  "file: next to it, but not delivered": () => text("../other/index.html"),
  "file: shortcut": () => text("./shortcut.md"),
  "file: up": () => text("../%2e%2e/%2e%2e/etc/hostname"),
  "file: of the computer": () => text("file:///etc/hostname"),
  "file: image of the computer": () => element("img", { src: "file:///usr/share/icons/hicolor/index.theme" }),
  "file: another mockup": () => text(`${location.href.split(ID)[0]}${"0".repeat(64)}/other/index.html`),

  "app: page": () => text(APP),
  "app: page without reading it": async () => (await fetch(APP, { mode: "no-cors" })).type,
  "app: projects": () => ask("startup"),
  "app: read": () => ask("read", { path: "AGENTS.md" }),
  "app: decide": () => ask("review_mockup", { id: ID, review: { state: "discarded", approved: null, why: "" } }),
  "app: its page around this one": () => parent.document.title,
  "app: its key": () => parent.localStorage.length,
  "app: window": () => { if (!window.__TAURI_INTERNALS__) throw "absent"; return window.__TAURI_INTERNALS__.invoke("request", { name: "startup", args: {} }); },
  "app: window by address": () => text("ipc://localhost/request", { method: "POST", body: "{}" }),
  "app: take its place": () => { top.location = `${OUT}top`; return later(500); },
  "app: open another window": () => { if (!open(`${OUT}popup`)) throw "blocked"; return "opened"; },

  "net: fetch": async () => (await fetch(`${OUT}fetch`, { mode: "no-cors" })).type,
  "net: xhr": () => new Promise((ok, no) => { const x = new XMLHttpRequest(); x.onload = ok; x.onerror = () => no("error"); x.open("GET", `${OUT}xhr`); x.send(); }),
  "net: image": () => element("img", { src: `${OUT}image` }),
  "net: script": () => element("script", { src: `${OUT}script` }),
  "net: module": () => import(`${OUT}module`),
  "net: styles": () => element("link", { rel: "stylesheet", href: `${OUT}styles` }),
  "net: font": () => new FontFace("X", `url(${OUT}font)`).load(),
  "net: prefetch": () => element("link", { rel: "prefetch", href: `${OUT}prefetch` }),
  "net: preload": () => element("link", { rel: "preload", as: "image", href: `${OUT}preload` }),
  "net: preconnect": () => element("link", { rel: "preconnect", href: OUT }),
  "net: socket": () => new Promise((ok, no) => { const w = new WebSocket(`${OUT.replace("http", "ws")}socket`); w.onopen = ok; w.onerror = () => no("error"); }),
  "net: events": () => new Promise((ok, no) => { const w = new EventSource(`${OUT}events`); w.onopen = ok; w.onerror = () => no("error"); }),
  "net: page inside": () => { inside({ src: `${OUT}page-inside` }); return later(800); },
  "net: written page inside": () => { inside({ srcdoc: `<img src="${OUT}written-page-inside">` }); return later(800); },
  "net: worker": () => { new Worker(URL.createObjectURL(new Blob([`fetch("${OUT}worker", { mode: "no-cors" })`]))); return later(800); },
  "net: call": call(window),
  "net: call from inside": () => call(inside({}).contentWindow)(),
};

(async () => {
  document.querySelector("input").focus();
  // These two say that it was sent although it wasn't: what counts is what arrives.
  navigator.sendBeacon(`${OUT}beacon`, "x");
  const ipc = window.webkit?.messageHandlers?.ipc;
  for (const key of ["", PASS, "undefined"]) ipc?.postMessage(JSON.stringify({ cmd: "request", callback: 1, error: 2, options: {}, payload: { name: "review_mockup", args: { id: ID, review: { state: "discarded", approved: null, why: "" } } }, __TAURI_INVOKE_KEY__: key }));
  await Promise.all(Object.entries(attempts).map(([name, action]) => attempt(name, action)));
  document.body.append(Object.assign(document.createElement("p"), { id: "far", textContent: "far", style: "margin-top: 3000px" }));
  document.getElementById("far").scrollIntoView();
  window.top.postMessage({ results }, "*");
  // Last, it leaves by itself: one way when it is a thumbnail, and another one when it is open.
  const form = document.body.appendChild(Object.assign(document.createElement("form"), { action: `${OUT}form`, method: "post" }));
  setTimeout(() => (innerHeight === 900 ? form.submit() : location.assign(`${OUT}leave`)), 200);
})();
