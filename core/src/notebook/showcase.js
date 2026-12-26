// Goes first in every page of a mockup. It only helps: what keeps a mockup apart doesn't depend on it.
(() => {
  const base = new URL("..", document.currentScript.src).href;
  // A page inside another one of the same mockup says nothing: the one around it is not ours.
  const framed = window !== top && parent === top;
  const tell = (mockup, more) => framed && parent.postMessage({ mockup, ...more }, "*");

  // Without an identity there is nowhere to save, and just looking at these throws an error.
  for (const name of ["localStorage", "sessionStorage"]) {
    try {
      void window[name];
      continue;
    } catch { /* It gets one that is forgotten when it closes. */ }
    const kept = new Map();
    const store = {
      getItem: (k) => kept.get(String(k)) ?? null,
      setItem: (k, v) => void kept.set(String(k), String(v)),
      removeItem: (k) => void kept.delete(String(k)),
      clear: () => kept.clear(),
      key: (n) => [...kept.keys()][n] ?? null,
      get length() { return kept.size; },
    };
    const value = new Proxy(store, {
      get: (t, k) => (k in t ? t[k] : kept.get(k)),
      set: (_, k, v) => { kept.set(String(k), String(v)); return true; },
      deleteProperty: (_, k) => { kept.delete(k); return true; },
      has: (t, k) => k in t || kept.has(k),
    });
    Object.defineProperty(window, name, { value, configurable: true });
  }
  try {
    void document.cookie;
  } catch {
    Object.defineProperty(document, "cookie", { get: () => "", set: () => {}, configurable: true });
  }
  // Its own files look like somebody else's to it. Asked for this way, it can also read them: the pixels of an image, for
  // example. What is already written in the page comes like this from the app.
  for (const kind of [HTMLImageElement, HTMLMediaElement, HTMLScriptElement]) {
    const src = Object.getOwnPropertyDescriptor(kind.prototype, "src");
    Object.defineProperty(kind.prototype, "src", { ...src, set(to) { this.crossOrigin ??= "anonymous"; src.set.call(this, to); } });
  }
  // The same goes for a worker, which only starts from something of its own.
  const { Worker } = window;
  window.Worker = class extends Worker {
    constructor(from, how) {
      const { href } = new URL(from, document.baseURI);
      const start = how?.type === "module" ? `import ${JSON.stringify(href)};` : `importScripts(${JSON.stringify(href)});`;
      super(href.startsWith(base) ? URL.createObjectURL(new Blob([start], { type: "text/javascript" })) : from, how);
    }
  };
  // Video calls are the only way out that the policy of a page doesn't cover in every browser.
  for (const name of ["RTCPeerConnection", "webkitRTCPeerConnection"]) delete window[name];

  // It can only open what was delivered. Trying anything else would change the page for one that says nothing.
  addEventListener("click", (e) => {
    const link = e.target.closest?.("a, area");
    const to = link?.getAttribute("href") ?? link?.getAttribute("xlink:href");
    if (e.defaultPrevented || to == null || !URL.canParse(to, document.baseURI)) return;
    const { href, protocol } = new URL(to, document.baseURI);
    if (href.startsWith(base) || /^(javascript|blob|data):$/.test(protocol)) return;
    e.preventDefault();
    tell("blocked", { what: "link", from: to });
  });
  addEventListener("submit", (e) => e.preventDefault());
  // Without an identity some browsers don't let it change its address, and it goes on just the same.
  for (const name of ["pushState", "replaceState"]) {
    const change = history[name];
    history[name] = function (...how) {
      try {
        change.apply(this, how);
      } catch (e) {
        if (e.name !== "SecurityError") throw e;
      }
    };
  }

  let failure = "";
  document.addEventListener("securitypolicyviolation", (e) => tell("blocked", { what: e.effectiveDirective, from: e.blockedURI }));
  addEventListener("error", (e) => {
    const from = e.target?.src || e.target?.href;
    if (typeof from !== "string") failure ||= e.message ?? "";
    else if (from.startsWith(base)) tell("missing", { from: decodeURI(from.slice(base.length)) });
  }, true);
  addEventListener("unhandledrejection", (e) => { failure ||= String(e.reason?.message ?? e.reason); });
  document.fonts?.addEventListener("loadingerror", (e) => tell("missing", { font: e.fontfaces?.[0]?.family ?? "" }));

  // The page goes first: it may use the key for something else.
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !e.defaultPrevented) tell("escape"); });

  // In Firefox this also moves whatever is around the frame, so there it stays inside.
  if (CSS.supports("-moz-appearance", "none")) {
    Element.prototype.scrollIntoView = function (how) {
      const { behavior = "auto", block = how === false ? "end" : "start", inline = "nearest" } = how && typeof how === "object" ? how : {};
      const page = document.scrollingElement;
      const moved = { top: 0, left: 0 };
      const target = this.getBoundingClientRect();
      const move = (from, to, start, end, where) => {
        const [atStart, atEnd] = [from - start, to - end];
        if (where === "start") return atStart;
        if (where === "end") return atEnd;
        if (where === "center") return (atStart + atEnd) / 2;
        return atStart < 0 ? Math.max(atStart, atEnd) === atEnd ? atStart : Math.min(atStart, atEnd) : atEnd > 0 ? Math.min(atStart, atEnd) : 0;
      };
      for (let box = this.parentElement; box; box = box.parentElement) {
        const whole = box === page;
        if (!whole && !/auto|scroll|hidden/.test(getComputedStyle(box).overflow)) continue;
        const r = whole ? { top: 0, left: 0, bottom: innerHeight, right: innerWidth } : box.getBoundingClientRect();
        const top = move(target.top - moved.top, target.bottom - moved.top, r.top, r.bottom, block);
        const left = move(target.left - moved.left, target.right - moved.left, r.left, r.right, inline);
        const before = [box.scrollTop, box.scrollLeft];
        const room = [box.scrollHeight - box.clientHeight, box.scrollWidth - box.clientWidth];
        box.scrollBy({ top, left, behavior });
        moved.top += Math.min(Math.max(before[0] + top, 0), room[0]) - before[0];
        moved.left += Math.min(Math.max(before[1] + left, 0), room[1]) - before[1];
      }
    };
  }

  // A person points at something, and what is around it has to be found again later, even if the page moved.
  const wayTo = (el) => {
    const steps = [];
    for (let at = el; at && at !== document.documentElement; at = at.parentElement) {
      if (at.id && /^[\w-]+$/.test(at.id) && document.querySelectorAll(`[id="${at.id}"]`).length === 1) {
        steps.unshift(`[id="${at.id}"]`);
        break;
      }
      const same = [...(at.parentElement?.children ?? [])].filter((x) => x.localName === at.localName);
      steps.unshift(CSS.escape(at.localName) + (same.length > 1 ? `:nth-of-type(${same.indexOf(at) + 1})` : ""));
    }
    return steps.join(" > ");
  };
  const found = (path) => { try { return document.querySelector(path); } catch { return null; } };
  const saysOf = (el) => {
    const short = (text) => { const t = (text ?? "").trim().replace(/\s+/g, " "); return t && t.length <= 60 ? t : ""; };
    const named = (e) => short(e.innerText) || ["aria-label", "alt", "title", "placeholder"].map((a) => short(e.getAttribute(a))).find(Boolean) || "";
    return named(el) || (el.closest("button, a, label, [aria-label]") ? named(el.closest("button, a, label, [aria-label]")) : "");
  };
  let followed = [];
  let told = "";
  const where = () => {
    const at = followed.map(({ path, x, y }) => {
      const r = found(path)?.getBoundingClientRect();
      return r && r.width && r.height ? [Math.round(r.left + (r.width * x) / 100), Math.round(r.top + (r.height * y) / 100)] : null;
    });
    if (told === (told = JSON.stringify(at))) return;
    tell("places", { at });
  };
  /** The app only asks while there is something to point at. */
  let watching = 0;
  const ASKED = {
    "there?": () => tell("here"),
    "what?": ({ x, y }) => {
      const el = document.elementFromPoint(x, y);
      const r = el?.getBoundingClientRect();
      if (!r?.width || !r.height || el === document.documentElement) return tell("that", { path: "", on: "", x: (x / innerWidth) * 100, y: (y / innerHeight) * 100 });
      tell("that", { path: wayTo(el), on: saysOf(el), x: ((x - r.left) / r.width) * 100, y: ((y - r.top) / r.height) * 100 });
    },
    follow: ({ points }) => {
      followed = Array.isArray(points) ? points : [];
      told = "";
      clearInterval(watching);
      if (!followed.length) return;
      where();
      watching = setInterval(where, 250);
    },
    move: ({ x, y, dx, dy }) => {
      for (let box = document.elementFromPoint(x, y); box; box = box.parentElement) {
        const whole = box === document.scrollingElement;
        if (!whole && !/auto|scroll/.test(getComputedStyle(box).overflow)) continue;
        const before = [box.scrollLeft, box.scrollTop];
        box.scrollBy({ left: dx, top: dy, behavior: "instant" });
        if (box.scrollLeft !== before[0] || box.scrollTop !== before[1]) return;
      }
    },
  };
  for (const kind of ["scroll", "resize"]) addEventListener(kind, () => { if (followed.length) requestAnimationFrame(where); }, true);

  const SEEN = "img,svg,canvas,video,picture,object,embed,iframe,input,button";
  const drawn = () => {
    const { body } = document;
    if (!body) return false;
    return body.innerText.trim() !== "" || body.querySelector(SEEN) !== null || [...body.querySelectorAll("*")].some((e) => e.shadowRoot || getComputedStyle(e).backgroundImage !== "none");
  };
  addEventListener("DOMContentLoaded", () => tell("ready"));
  // The app asks each time something loads in the frame: whoever doesn't answer is not a page of the mockup.
  addEventListener("message", (e) => {
    if (!framed || e.source !== parent || !Object.hasOwn(ASKED, e.data?.mockup)) return;
    e.stopImmediatePropagation();
    ASKED[e.data.mockup](e.data);
  });
  addEventListener("load", () => setTimeout(() => {
    if (drawn()) return;
    tell("empty", { why: failure });
    // It may only be slow.
    const wait = setInterval(() => {
      if (!drawn()) return;
      clearInterval(wait);
      tell("ready");
    }, 500);
  }, 2500));
})();
