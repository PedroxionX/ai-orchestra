// The terminal of one project. It lives apart from the screen: it goes on while another section or project is in front.
import type { FitAddon } from "@xterm/addon-fit";
import type { ITheme, Terminal } from "@xterm/xterm";
import type { ProjectCore } from "@/lib/core";
import { messageOf } from "@/lib/core";

/** `off`: nobody opened it yet, so nothing of it is loaded. */
export type State = "off" | "on" | "ended";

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

export class Shell {
  state: State = "off";
  /** On screen, or kept in its bar. */
  open = false;
  height = 300;
  /** Each time that one starts. What an earlier one still says is not of this one. */
  private turn = 0;
  private id: Promise<number> | null = null;
  private typed = "";
  private sending = false;
  private drawing: Promise<{ term: Terminal; fit: FitAddon }> | null = null;
  private readonly box = document.createElement("div");
  private readonly look = new MutationObserver(() => void this.drawing?.then(({ term }) => { term.options.theme = colors(); }));
  private readonly room = new ResizeObserver(() => this.fit());
  private readonly watchers = new Set<() => void>();
  private version = 0;
  private readonly core: ProjectCore;
  private readonly onLeave: () => void;

  constructor(core: ProjectCore, onLeave: () => void) {
    this.core = core;
    this.onLeave = onLeave;
    this.box.className = "scr-shell";
  }

  readonly watch = (watcher: () => void) => {
    this.watchers.add(watcher);
    return () => void this.watchers.delete(watcher);
  };
  readonly now = () => this.version;
  private changed() {
    this.version++;
    for (const w of this.watchers) w();
  }

  toggle(open = !this.open) {
    this.open = open;
    this.changed();
  }

  resize(height: number) {
    this.height = height;
    this.changed();
  }

  /** Puts it on screen, and opens it the first time. */
  async show(host: HTMLElement) {
    host.append(this.box);
    this.room.observe(this.box);
    const { term } = await (this.drawing ??= this.draw());
    if (!this.box.isConnected) return;
    this.fit();
    if (this.state !== "on") this.start(term);
    term.focus();
  }

  hide() {
    this.room.disconnect();
    this.box.remove();
  }

  /** The project closed. What it was running, the window ends. */
  end() {
    this.turn++;
    this.hide();
    this.look.disconnect();
    void this.drawing?.then(({ term }) => term.dispose());
    this.drawing = null;
    this.id = null;
    this.state = "off";
    this.open = false;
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
    term.onData((text) => (this.state === "ended" ? text === "\r" && this.start(term) : void this.write(text)));
    term.onResize((size) => void this.id?.then((id) => this.core.resizeTerminal(id, size)).catch(() => {}));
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
    this.state = "on";
    this.changed();
    const ended = (why: string) => {
      if (turn !== this.turn) return;
      this.state = "ended";
      this.id = null;
      // Whatever it left on, as the mouse or the other screen, goes off; what it wrote stays.
      term.write(`\x1b[?1049l\x1b[?1000l\x1b[?1002l\x1b[?1003l\x1b[?2004l\x1b[?25h\x1b[0m\r\n${why} Presiona Enter para abrir otra.\r\n`);
      this.changed();
    };
    const id = this.core.openTerminal({ cols: term.cols, rows: term.rows }, (bytes) => {
      if (turn !== this.turn) return;
      if (!bytes) return ended("La terminal se cerró.");
      term.write(bytes, () => void id.then((one) => this.core.drawnTerminal(one, bytes.length)).catch(() => {}));
    });
    this.id = id;
    id.catch((e) => ended(messageOf(e)));
  }

  /** One after another: two at once could arrive in another order. */
  private async write(text: string) {
    this.typed += text;
    if (this.sending) return;
    this.sending = true;
    try {
      while (this.typed && this.id) {
        const id = await this.id;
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
