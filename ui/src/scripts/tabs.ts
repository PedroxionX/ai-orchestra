// The terminals of one project: as many shells as the person opens, and one for each script. They live apart from the screen: they go on while
// another section or project is in front.
import type { FitAddon } from "@xterm/addon-fit";
import type { ITheme, Terminal } from "@xterm/xterm";
import type { ProjectCore } from "@/lib/core";
import { type FromTerminal, messageOf } from "@/lib/core";
import { newsOf, type Run, signalOf, wasStopped } from "./run";
import { type Named, shellName } from "./shells";

const LINES = 5000;

function colors(): ITheme {
  const all = getComputedStyle(document.documentElement);
  const c = (name: string) => all.getPropertyValue(`--${name}`).trim();
  const pairs = { red: "error", green: "ok", yellow: "warning", blue: "blue", magenta: "plum", cyan: "brand" };
  const both = Object.entries(pairs).flatMap(([name, of]) => [[name, c(of)], [`bright${name[0]!.toUpperCase()}${name.slice(1)}`, c(of)]]);
  return {
    ...Object.fromEntries(both), background: c("surface-2"), foreground: c("ink"), cursor: c("brand"), cursorAccent: c("surface-2"),
    selectionBackground: c("line-2"), black: c("line-2"), brightBlack: c("soft"), white: c("ink"), brightWhite: c("ink"),
  };
}

type Size = { cols: number; rows: number };
type Begin = (size: Size, tell: (said: FromTerminal) => void) => Promise<number>;
/** Of the end of what it writes, to know whether it asks something. */
const TAIL = 400;
/** One that ends sooner than this didn't get to open: why, it wrote it. */
const AT_ONCE = 1000;

const fresh = (stays: boolean): Run => ({ state: "starting", startedAt: Date.now(), endedAt: null, wroteAt: Date.now(), tail: "", asks: false, stopAt: null, stays, code: 0, signal: null, kept: null });

let made = 0;

export class Tab {
  /** To tell them apart on screen. */
  readonly mark = ++made;
  /** `null` until somebody opens it, so nothing of it is loaded. */
  run: Run | null = null;
  /** What the person has in their shell couldn't be read, so it runs without it. */
  bare = false;
  /** It ended, and nobody has looked at it since. */
  unseen = false;
  /** The last thing that was told of it. */
  told: string | null = null;
  /** Which one it is for the window, since it exists. */
  id: number | null = null;
  /** Of a shell: the folder where it is, if it isn't the one of the project, and what runs in it. */
  now: { folder: string | null; order: string | null } = { folder: null, order: null };
  /** The script that it runs. The one of the person has none. */
  readonly script: { id: string; title: string; stays: boolean; tests: boolean; /** An agent asked for it, not the person. */ byAgent?: boolean } | null;
  private readonly begin: Begin;
  private readonly core: ProjectCore;
  private readonly changed: () => void;
  private readonly onLeave: () => void;
  private readonly onRefused: (why: string) => void;
  /** The person left their shell. */
  private readonly onExit: () => void;
  /** Each time that one starts. What an earlier one still says is not of this one. */
  private turn = 0;
  private opened: Promise<number> | null = null;
  private typed = "";
  private sending = false;
  private reads = new TextDecoder();
  private drawing: Promise<{ term: Terminal; fit: FitAddon }> | null = null;
  private readonly box = document.createElement("div");
  private readonly look = new MutationObserver(() => void this.drawing?.then(({ term }) => { term.options.theme = colors(); }));
  private readonly room = new ResizeObserver(() => this.fit());

  constructor(of: { core: ProjectCore; script: Tab["script"]; begin: Begin; changed: () => void; onLeave: () => void; onRefused?: (why: string) => void; onExit?: () => void }) {
    this.core = of.core;
    this.script = of.script;
    this.begin = of.begin;
    this.changed = of.changed;
    this.onLeave = of.onLeave;
    this.onRefused = of.onRefused ?? (() => {});
    this.onExit = of.onExit ?? (() => {});
    this.box.className = "scr-shell";
  }

  get alive() {
    return this.run !== null && this.run.state !== "ended";
  }

  /** Puts it on screen, and starts it the first time. */
  async show(host: HTMLElement) {
    host.append(this.box);
    this.room.observe(this.box);
    const { term } = await (this.drawing ??= this.draw());
    if (!this.box.isConnected) return;
    this.fit();
    if (!this.run || (!this.script && this.run.state === "ended")) this.start(term);
    term.focus();
  }

  async focus() {
    (await this.drawing)?.term.focus();
  }

  /** Starts it where nobody is looking: whoever asked for it isn't the person, and their screen stays as it was. */
  async startAway() {
    const { term } = await (this.drawing ??= this.draw());
    if (!this.run) this.start(term);
  }

  /** Somebody has it in front. The projects that aren't on screen stay as they were, but nobody sees them. */
  get seen() {
    return this.box.isConnected && !this.box.closest("[inert]");
  }

  /** All that it wrote, without how it was drawn. */
  async written() {
    if (!this.drawing) return "";
    const { term } = await this.drawing;
    // What is still being drawn goes first.
    await new Promise<void>((done) => term.write("", done));
    const lines: string[] = [];
    // Not the screen that an editor or `less` opens on top.
    const buffer = term.buffer.normal;
    for (let i = 0; i < buffer.length; i++) {
      const line = buffer.getLine(i)!;
      const goesOn = buffer.getLine(i + 1)?.isWrapped ?? false;
      const text = line.translateToString(!goesOn);
      if (line.isWrapped && lines.length) lines[lines.length - 1] += text;
      else lines.push(text);
    }
    return lines.join("\n").trimEnd();
  }

  hide() {
    this.room.disconnect();
    this.box.remove();
  }

  /** It isn't on the list anymore. What it was running ends too. */
  end() {
    this.turn++;
    this.hide();
    this.look.disconnect();
    void this.drawing?.then(({ term }) => term.dispose());
    this.drawing = null;
    void this.opened?.then((id) => this.core.closeTerminal(id)).catch(() => {});
    this.opened = this.id = null;
    this.run = null;
  }

  /** Its folder in the terminal that the person already uses. */
  async openOutside() {
    await this.core.openOutside(this.id, this.script?.id ?? null);
  }

  stop() {
    this.asked();
    void this.opened?.then((id) => this.core.stopTerminal(id)).catch(() => {});
  }

  force() {
    void this.opened?.then((id) => this.core.forceTerminal(id)).catch(() => {});
  }

  private asked() {
    if (this.run?.state !== "on" || this.run.stopAt !== null) return;
    this.run.stopAt = Date.now();
    this.changed();
  }

  private async draw() {
    const [{ Terminal }, { FitAddon }] = await Promise.all([
      import("@xterm/xterm"), import("@xterm/addon-fit"), import("@xterm/xterm/css/xterm.css"),
      // It measures one letter, once.
      document.fonts.load('13px "JetBrains Mono Variable"'),
    ]);
    const term = new Terminal({
      scrollback: LINES, fontSize: 13, lineHeight: 1.3, fontFamily: '"JetBrains Mono Variable", ui-monospace, monospace', theme: colors(),
      // The colors that a program chooses may not be read on ours.
      minimumContrastRatio: 4.5,
      // A program can write a link that says one thing and opens another.
      linkHandler: { activate: () => {} },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(this.box);
    term.textarea?.setAttribute("aria-label", "Terminal");
    term.attachCustomKeyEventHandler((e) => this.key(e, term));
    term.onData((text) => {
      if (this.run?.state === "ended") {
        if (!this.script && text === "\r") this.start(term);
        return;
      }
      // As if it were asked to stop.
      if (this.script && text === "\x03") this.asked();
      void this.write(text);
    });
    term.onResize((size) => void this.opened?.then((id) => this.core.resizeTerminal(id, size)).catch(() => {}));
    this.look.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return { term, fit };
  }

  /** `false`: the shell doesn't get it. */
  private key(e: KeyboardEvent, term: Terminal) {
    if (!e.ctrlKey || e.metaKey || e.altKey) return true;
    if (e.code === "Tab") {
      e.preventDefault();
      return false;
    }
    if (!e.shiftKey) return true;
    const key = e.key.toLowerCase();
    if (key === "c") {
      e.preventDefault();
      if (e.type === "keydown" && term.hasSelection()) void navigator.clipboard.writeText(term.getSelection()).catch(() => {});
      return false;
    }
    if (key === "arrowup") {
      e.preventDefault();
      if (e.type === "keydown") this.onLeave();
      return false;
    }
    // The page pastes it by itself: it can't read the clipboard in any other way.
    return key !== "v";
  }

  private start(term: Terminal) {
    const turn = ++this.turn;
    term.reset();
    this.typed = "";
    this.reads = new TextDecoder();
    const run = (this.run = fresh(this.script?.stays ?? true));
    this.changed();
    const ended = (code: number, signal: string | null, why: string) => {
      if (turn !== this.turn) return;
      Object.assign(run, { state: "ended", endedAt: Date.now(), asks: false, code, signal });
      if (this.script?.tests && !wasStopped(run)) run.kept = "reading";
      this.opened = this.id = null;
      if (!this.script && !why && run.endedAt! - run.startedAt > AT_ONCE) return this.onExit();
      // Whatever it left on, as the mouse or the other screen, goes off; what it wrote stays. Leaving the other screen
      // moves the cursor, so it is only for who is in it, once all that it wrote is drawn.
      term.write("", () => {
        const other = term.buffer.active.type === "alternate" ? "\x1b[?1049l" : "";
        term.write(`${other}\x1b[?1000l\x1b[?1002l\x1b[?1003l\x1b[?2004l\x1b[0m\x1b[?25${this.script ? "l" : "h"}${this.script ? "" : `\r\n${why || "La terminal se cerró."} Presiona Enter para abrir otra.\r\n`}`);
      });
      this.changed();
    };
    const id = this.begin({ cols: term.cols, rows: term.rows }, (said) => {
      if (turn !== this.turn) return;
      if ("ended" in said) return ended(said.ended.code, said.ended.signal, "");
      if ("kept" in said) {
        if (run.kept !== null) run.kept = said.kept;
        return this.changed();
      }
      if ("asks" in said) {
        run.asks = said.asks;
        // Unless the person is writing somewhere else: a password must not end there, nor what they write here.
        if (said.asks && this.box.isConnected && !document.activeElement?.closest("input, textarea, [contenteditable=true]")) term.focus();
        return this.changed();
      }
      run.wroteAt = Date.now();
      run.tail = (run.tail + this.reads.decode(said, { stream: true })).slice(-TAIL);
      term.write(said, () => void id.then((one) => this.core.drawnTerminal(one, said.length)).catch(() => {}));
    });
    this.opened = id;
    id.then((one) => {
      if (turn !== this.turn) return;
      this.id = one;
      if (run.state !== "starting") return;
      // Asking the shell of the person what they have set up isn't of the script.
      Object.assign(run, { state: "on", startedAt: Date.now() });
      this.changed();
    }, (e) => {
      if (turn !== this.turn) return;
      if (this.script) this.onRefused(messageOf(e));
      else ended(1, null, messageOf(e));
    });
  }

  /** One after another: two at once could arrive in another order. */
  private async write(text: string) {
    this.typed += text;
    if (this.sending) return;
    this.sending = true;
    try {
      while (this.typed && this.opened) {
        const id = await this.opened;
        const now = this.typed;
        this.typed = "";
        await this.core.writeTerminal(id, now);
      }
    } catch {
      this.typed = "";
    } finally {
      this.sending = false;
    }
  }

  private fit() {
    // Out of sight it measures nothing.
    if (this.box.clientWidth > 0 && this.box.clientHeight > 0) void this.drawing?.then(({ fit }) => fit.fit());
  }
}

export class Terminals {
  /** There is always one, although nothing of it was opened yet. */
  tabs: Tab[];
  current: Tab;
  /** On screen, or kept in its bar. */
  open = false;
  height = 300;
  readonly project: string;
  /** Something happened where nobody is looking. */
  onNews: (script: string, text: string) => void = () => {};
  private readonly core: ProjectCore;
  private readonly onLeave: () => void;
  private readonly watchers = new Set<() => void>();
  private version = 0;
  private clock: ReturnType<typeof setInterval> | undefined;

  constructor(core: ProjectCore, onLeave: () => void) {
    this.core = core;
    this.project = core.root;
    this.onLeave = onLeave;
    this.current = this.shell();
    this.tabs = [this.current];
  }

  readonly watch = (watcher: () => void) => {
    this.watchers.add(watcher);
    return () => void this.watchers.delete(watcher);
  };
  readonly now = () => this.version;
  /** Another one each time that there is something new in Pruebas. */
  readonly kept = () => this.tabs.map((t) => (typeof t.run?.kept === "object" && t.run.kept?.runs ? `${t.script?.id} ${t.run.endedAt}` : "")).join("\n");

  private readonly changed = () => {
    this.version++;
    for (const t of this.tabs) this.tell(t);
    // How long each one takes, and whether it seems to wait.
    const busy = this.tabs.some((t) => t.script && t.alive);
    if (busy) this.clock ??= setInterval(this.changed, 1000);
    else {
      clearInterval(this.clock);
      this.clock = undefined;
    }
    for (const w of this.watchers) w();
  };

  /** Each thing once, and only if it isn't in front. */
  private tell(t: Tab) {
    if (!t.script || !t.run) return;
    const news = newsOf(t.script.title, t.run, Date.now());
    if (news === t.told) return;
    t.told = news;
    if (news === null || t.seen) return;
    t.unseen = !t.alive;
    this.onNews(t.script.id, news);
  }

  signal() {
    return signalOf(this.tabs.flatMap((t) => (t.script && t.run ? [{ run: t.run, unseen: t.unseen }] : [])), Date.now());
  }

  /** The chosen one is in front of the person. */
  look() {
    if (!this.current.unseen) return;
    this.current.unseen = false;
    this.changed();
  }

  private shell() {
    const tab: Tab = new Tab({ core: this.core, script: null, begin: this.core.openTerminal, changed: () => this.changed(), onLeave: this.onLeave, onExit: () => this.remove(tab) });
    return tab;
  }

  /** Another one for the person, ready to write in it. */
  another() {
    const tab = this.shell();
    // One that was never opened isn't worth a tab.
    this.tabs = [...this.tabs.filter((t) => t.script || t.run), tab];
    this.pick(tab);
  }

  /** The ones to show: one that nobody opened isn't there while there are others. */
  get listed() {
    return this.tabs.filter((t) => t.script || t.run || t === this.current);
  }

  nameOf(tab: Tab) {
    const named = new Map(this.tabs.filter((t) => !t.script).map((t): [Tab, Named] => [t, { order: t.now.order, place: t.now.folder ?? (this.project.split("/").at(-1) || "/") }]));
    return tab.script?.title ?? shellName(named.get(tab)!, [...named.values()]);
  }

  /** Where each shell is and what it runs: only the system knows it. */
  async ask() {
    if (!this.tabs.some((t) => !t.script && t.alive)) return;
    const all = await this.core.shells().catch(() => []);
    let other = false;
    for (const { id, folder, order } of all) {
      const tab = this.tabs.find((t) => t.id === id);
      if (!tab || (tab.now.folder === folder && tab.now.order === order)) continue;
      tab.now = { folder, order };
      other = true;
    }
    if (other) this.changed();
  }

  of(script: string) {
    return this.tabs.find((t) => t.script?.id === script);
  }

  /** Runs what the person saw, in a tab that opens now. `refused`: it didn't run, and why. */
  run(script: NonNullable<Tab["script"]>, seal: string, read: boolean, then: { started: () => void; refused: (why: string) => void }) {
    const before = this.of(script.id);
    if (before?.alive) return this.pick(before);
    this.pick(this.add(script, (size, tell) => this.core.runScript(script.id, seal, read, size, tell), then));
  }

  /** The one that an agent asked for. What the person has in front stays there. `false`: it didn't get to ask for it. */
  async runAsked(ask: number, script: NonNullable<Tab["script"]>) {
    if (this.of(script.id)?.alive) return false;
    let asked = false;
    const tab: Tab = this.add({ ...script, byAgent: true }, (size, tell) => {
      asked = true;
      return this.core.runAsked(ask, size, tell);
    }, { started: () => { if (!tab.seen) this.onNews(script.id, `Un agente pidió correr «${script.title}».`); }, refused: () => {} });
    this.changed();
    await tab.startAway().catch(() => this.remove(tab));
    return asked;
  }

  /** In the place of the one that it had, which comes back if this one doesn't run. */
  private add(script: NonNullable<Tab["script"]>, begin: (size: Size, tell: (said: FromTerminal) => void) => Promise<[number, boolean]>, then: { started: () => void; refused: (why: string) => void }) {
    const before = this.of(script.id);
    const [open, current] = [this.open, this.current];
    const tab: Tab = new Tab({
      core: this.core, script, changed: this.changed, onLeave: this.onLeave,
      begin: async (size, tell) => {
        const [id, whole] = await begin(size, tell);
        tab.bare = !whole;
        // Until now, what it wrote the last time could be needed.
        before?.end();
        then.started();
        return id;
      },
      onRefused: (why) => {
        // All as it was.
        tab.end();
        this.tabs = this.tabs.flatMap((t) => (t !== tab ? [t] : before ? [before] : []));
        if (this.current === tab) [this.open, this.current] = [open, this.tabs.includes(current) ? current : this.tabs[0]!];
        then.refused(why);
        this.changed();
      },
    });
    this.tabs = before ? this.tabs.map((t) => (t === before ? tab : t)) : [...this.tabs, tab];
    if (current === before) this.current = tab;
    return tab;
  }

  pick(tab: Tab) {
    this.current = tab;
    this.open = true;
    this.changed();
  }

  /** What would stop by closing it, by its name. */
  async stops(tab: Tab) {
    if (!tab.alive) return null;
    if (tab.script) return tab.script.title;
    await this.ask();
    return tab.now.order;
  }

  /** What it runs ends, and what it wrote is forgotten. The one beside it comes to the front. */
  remove(tab: Tab) {
    const at = this.tabs.indexOf(tab);
    if (at < 0) return;
    tab.end();
    this.tabs = this.tabs.filter((t) => t !== tab);
    if (!this.tabs.length) {
      this.tabs = [this.shell()];
      this.open = false;
    }
    if (this.current === tab) this.current = this.tabs[Math.min(at, this.tabs.length - 1)]!;
    this.changed();
  }

  toggle(open = !this.open) {
    this.open = open;
    this.changed();
  }

  resize(height: number) {
    this.height = height;
    this.changed();
  }

  /** The project closed. */
  end() {
    for (const t of this.tabs) t.end();
    this.current = this.shell();
    this.tabs = [this.current];
    this.open = false;
    this.changed();
  }
}
