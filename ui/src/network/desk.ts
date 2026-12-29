// What the person is doing with a network: what they look at, what they write down and what they are asked. Both views share it,
// so that going from one to the other leaves everything as it was.
import type { ProjectCore, Restarted } from "../lib/core.ts";
import type { NetworkChange } from "../types/NetworkChange.ts";
import type { NetworkView } from "../types/NetworkView.ts";
import type { NetworkWanted } from "../types/NetworkWanted.ts";
import type { NewMachine } from "../types/NewMachine.ts";
import type { RemoteReview } from "../types/RemoteReview.ts";
import type { RemoteScript } from "../types/RemoteScript.ts";
import type { RestartReview } from "../types/RestartReview.ts";
import type { TriedChange } from "../types/TriedChange.ts";
import { Net } from "./facts.ts";

export type Look = "plan" | "lanes";
export type Tab = "today" | "net" | "system" | "run";
export type Layer = "uses" | "cables";

/** A change that isn't written yet. */
export interface Draft {
  machine: string;
  stops: string[];
  starts: { service: string; users: string[] }[];
  /** By service: a machine, `nobody` or `unknown`. */
  heirs: Record<string, string>;
  when: "today" | "date" | "unknown";
  date: string;
  why: string;
}

/** What the person is about to allow. `then`: what they had asked for, to go on with it. */
export interface Permission {
  machine: string;
  to: number;
  allow: ReadonlySet<string>;
  then: { ask: RemoteScript; wanted: NetworkWanted | null } | { term: true } | { place: string } | null;
}

/** What is asked before something runs. `wanted`: an agent proposed it. */
export interface Asked {
  asked: RemoteScript;
  review: RemoteReview;
  wanted: NetworkWanted | null;
}

export interface Restart {
  machine: string;
  service: string;
  review: RestartReview;
  wanted: NetworkWanted | null;
  phase: "review" | "running" | "done";
  /** The order got there. */
  ran: boolean;
  how: Restarted | null;
  at: number;
}

export interface Adding {
  kind: string;
  name: string;
  address: string;
  service: string | null;
}

/** What runs in the machines, told by the terminals. */
export interface Runs {
  start: (asked: Asked) => void;
  open: (machine: string, another: boolean) => void;
}

type Needs = Pick<ProjectCore, "network" | "tryNetworkChange" | "noteNetworkChange" | "addMachines" | "readdressMachine" | "refuseWanted" | "permitMachine" | "forgetPermits" | "checkMachine" | "searchNetwork" | "reviewRemote" | "reviewRestart" | "restartService" | "acceptWanted" | "saveCanvas">;

/** How many are asked at once. */
const AT_ONCE = 6;

export const changeOf = (d: Draft, today: string): NetworkChange => ({
  machine: d.machine, why: d.why, date: d.when === "unknown" ? null : d.when === "today" ? today : d.date,
  stops: d.stops.map((service) => ({ service, heir: d.heirs[service] ?? "" })), starts: d.starts.map((s) => ({ service: s.service, users: [...s.users] })),
});
export const hasChange = (d: Draft | null) => !!d && d.stops.length + d.starts.length > 0;

export class Desk {
  view: NetworkView | null = null;
  look: Look;
  sel: string | null = null;
  tab: Tab = "today";
  at: string | null = null;
  layer: Layer = "uses";
  /** The network itself is open, and not one of its machines. */
  netOpen = false;
  addressesOpen = false;
  permitsOpen = false;
  draft: Draft | null = null;
  tried: TriedChange | null = null;
  perm: Permission | null = null;
  ask: Asked | null = null;
  act: Restart | null = null;
  /** Its machines are being written down. */
  starting = false;
  adding: Adding | null = null;
  lines = "";
  scan: "ask" | "busy" | null = null;
  checking: ReadonlySet<string> = new Set();
  /** How far the person moved the drawing. */
  pan: { x: number; y: number } | null = null;
  /** Something is being written, and it can't be asked twice. */
  busy = false;
  runs: Runs = { start: () => {}, open: () => {} };
  /** Nothing of a machine is reached from here. */
  readonly fixed: boolean;
  /** How the project is called. */
  readonly name: string;
  private readonly core: Needs;
  private readonly say: (text: string) => void;
  private readonly watchers = new Set<() => void>();
  private version = 0;
  private turn = 0;
  private trying = 0;
  private made: { of: readonly unknown[]; net: Net } | null = null;

  constructor(core: Needs, say: (text: string) => void, fixed: boolean, look: string | null = null, name = "") {
    this.name = name;
    this.core = core;
    this.say = say;
    this.fixed = fixed;
    this.look = look === "lanes" ? "lanes" : "plan";
  }

  readonly watch = (w: () => void) => { this.watchers.add(w); return () => void this.watchers.delete(w); };
  readonly now = () => this.version;
  readonly changed = () => {
    this.version++;
    for (const w of this.watchers) w();
  };

  /** What is on screen: today, a past date, or how it would be with the change. */
  get net(): Net | null {
    if (!this.view) return null;
    const shown = this.draft && this.tried ? this.tried.network : this.view.network;
    const of = [this.view, this.at, shown];
    if (!this.made || of.some((x, i) => x !== this.made!.of[i])) this.made = { of, net: new Net(this.view, this.at, shown) };
    return this.made.net;
  }

  readonly reload = async () => {
    const mine = ++this.turn;
    try {
      const view = await this.core.network();
      if (mine !== this.turn) return;
      const first = this.view === null;
      this.view = view;
      if (first) this.starting = view.network.machines.length <= 1 && !view.network.spans.length;
      // It may be gone from the file.
      const there = (id: string | undefined) => id !== undefined && view.network.machines.some((m) => m.id === id);
      if (this.sel && !there(this.sel)) this.sel = null;
      if (this.perm && !there(this.perm.machine)) this.perm = null;
      if (this.draft && !there(this.draft.machine)) this.draft = null;
      if (this.at && !new Net(view).stretches().some((s) => s.from === this.at)) this.at = null;
      if (this.draft) void this.retry();
      this.changed();
      // It only asks its own system. It doesn't connect.
      if (first && view.here && !this.fixed) void this.check([view.here], true);
    } catch (e) {
      this.fail(e);
    }
  };

  private fail(e: unknown) { this.say(typeof e === "string" ? e : e instanceof Error ? e.message : "Algo salió mal."); }
  /** Does it, reads again and says so. `false` if it couldn't. */
  private async doing(what: () => Promise<unknown>, said?: string | (() => string)) {
    if (this.busy) return false;
    this.busy = true;
    this.changed();
    try {
      await what();
      await this.reload();
      if (said) this.say(typeof said === "string" ? said : said());
      return true;
    } catch (e) {
      this.fail(e);
      return false;
    } finally {
      this.busy = false;
      this.changed();
    }
  }

  /* Looking */
  /** Nothing that was asked is left without an answer behind another thing. */
  private clear() {
    this.perm = this.ask = null;
    if (this.act?.phase !== "running") this.act = null;
  }
  private get held() {
    if (this.act?.phase === "running") return "Espera a que termine de reiniciar.";
    return this.draft ? "Primero guarda o cancela el cambio." : null;
  }
  select(id: string | null, stay = false) {
    if (this.held) return this.say(this.held);
    this.clear();
    this.addressesOpen = this.netOpen = false;
    if (this.sel !== id) this.tab = "today";
    this.sel = this.sel === id && !stay ? null : id;
    this.pan = null;
    const m = id === null ? null : this.view?.network.machines.find((x) => x.id === id);
    if (m && this.at && m.since && m.since > this.at) this.at = null;
    this.changed();
  }
  show(tab: Tab) {
    this.tab = tab;
    this.perm = this.ask = null;
    this.changed();
  }
  openNet(open = !this.netOpen) {
    if (open && this.held) return this.say(this.held);
    this.netOpen = open;
    if (open) { this.sel = null; this.clear(); }
    this.changed();
  }
  goTo(at: string | null) {
    if (this.held) return this.say(this.held);
    const all = new Net(this.view!).stretches();
    this.at = at === null || at === all.at(-1)!.from ? null : at;
    this.clear();
    const m = this.sel === null ? null : this.view!.network.machines.find((x) => x.id === this.sel);
    if (this.at && m?.since && m.since > this.at) this.sel = null;
    this.changed();
  }
  setLayer(layer: Layer) {
    this.layer = layer;
    this.addressesOpen = false;
    this.changed();
  }
  openAddresses(open = !this.addressesOpen) {
    this.addressesOpen = open;
    if (open) this.permitsOpen = this.netOpen = false;
    this.changed();
  }
  openPermits(open = !this.permitsOpen) {
    this.permitsOpen = open;
    this.addressesOpen = this.netOpen = false;
    this.perm = null;
    this.changed();
  }
  /** The other view, on the same thing. */
  turnTo(look: Look) {
    if (look === this.look) return;
    if (this.perm) this.sel = this.perm.machine;
    this.look = look;
    this.permitsOpen = this.addressesOpen = false;
    this.pan = null;
    this.changed();
    this.core.saveCanvas({ open_folders: null, moved: {}, look }).catch((e) => this.fail(e));
  }
  move(pan: { x: number; y: number } | null) {
    this.pan = pan;
    this.changed();
  }
  /** What Escape closes: the last thing that was opened. `false` if there is nothing. */
  back() {
    if (this.ask) this.ask = null;
    else if (this.scan === "ask") this.scan = null;
    else if (this.perm) this.perm = null;
    else if (this.addressesOpen) this.addressesOpen = false;
    else if (this.permitsOpen) this.permitsOpen = false;
    else if (this.act) { if (this.act.phase === "running") return false; this.act = null; }
    else if (this.adding) this.adding = null;
    // What the person wrote isn't lost with a key.
    else if (this.draft) { if (hasChange(this.draft) || this.draft.why) return false; this.draft = null; }
    else if (this.sel) this.sel = this.pan = null;
    else if (this.netOpen) this.netOpen = false;
    else return false;
    this.changed();
    return true;
  }

  /* The first machines, and any other */
  start(on = true) {
    if (on && this.held) return this.say(this.held);
    this.starting = on;
    this.adding = this.scan = null;
    if (on) { this.sel = this.at = null; this.clear(); this.addressesOpen = this.permitsOpen = this.netOpen = false; }
    this.changed();
  }
  add(some: Partial<Adding> | null) {
    this.adding = some && { kind: "pc", name: "", address: "", service: null, ...this.adding, ...some };
    this.changed();
  }
  write(lines: string) {
    this.lines = lines;
    this.changed();
  }
  /** Returns how they are called. */
  async addAll(all: Partial<NewMachine>[], said?: string) {
    let names: string[] = [];
    const whole = all.map((m) => ({ name: "", kind: "pc", model: null, address: null, assigned: null, mac: null, service: null, ...m }));
    return (await this.doing(async () => { names = await this.core.addMachines(whole); }, said && (() => said.replace("{}", names.join(", "))))) ? names : null;
  }
  async readdress(id: string) {
    const to = this.view?.moved[id];
    if (to) await this.doing(() => this.core.readdressMachine(id, to), `Anotada la dirección nueva de ${id}.`);
  }

  /* Writing down a change */
  begin(machine?: string) {
    if (this.act?.phase === "running") return this.say(this.held!);
    const { network, here, today } = this.view!;
    const id = machine ?? this.sel ?? network.machines.find((m) => m.id !== here)?.id ?? network.machines[0]?.id;
    if (!id) return;
    this.clear();
    this.netOpen = this.permitsOpen = this.addressesOpen = false;
    this.at = null;
    this.sel = id;
    this.draft = { machine: id, stops: [], starts: [], heirs: {}, when: "today", date: today, why: "" };
    this.tried = null;
    void this.retry();
    this.changed();
  }
  edit(change: (d: Draft) => Draft) {
    if (!this.draft) return;
    this.draft = change(this.draft);
    this.sel = this.draft.machine;
    this.changed();
    void this.retry();
  }
  /** One of another machine, by dragging it there. */
  startWith(service: string, machine?: string) {
    const d = this.draft;
    if (!d) return;
    const on = machine ?? d.machine;
    if (on !== d.machine && hasChange(d)) return this.say(`Primero termina el cambio de ${d.machine}.`);
    if (new Net(this.view!).doing(on).some((s) => s.service === service)) return this.say(`${on} ya hace eso.`);
    this.edit((x) => ({ ...x, machine: on, starts: x.starts.some((s) => s.service === service) ? x.starts : [...x.starts, { service, users: [] }] }));
  }
  cancel() {
    this.draft = this.tried = null;
    this.changed();
  }
  /** How it would be. An answer that arrives late is of another change. */
  private async retry() {
    const mine = ++this.trying;
    const d = this.draft!;
    try {
      const tried = await this.core.tryNetworkChange(changeOf(d, this.view!.today));
      if (mine !== this.trying || !this.draft) return;
      this.tried = tried;
      this.changed();
    } catch (e) {
      if (mine === this.trying) this.fail(e);
    }
  }
  async save() {
    const d = this.draft;
    if (!d || !hasChange(d) || this.tried?.problem !== "") return;
    if (await this.doing(() => this.core.noteNetworkChange(changeOf(d, this.view!.today)))) {
      this.cancel();
      this.say("Anotado. Todavía no se ha comprobado.");
    }
  }

  /* What the app may do. Going up asks first; going down happens at once. */
  async level(id: string, to: number) {
    const net = new Net(this.view!);
    const m = net.machine(id)!;
    const now = net.level(m);
    if (this.held) return this.say(this.held);
    if (to === now) { this.perm = null; return this.changed(); }
    if (to < now) {
      this.perm = null;
      return void (await this.doing(() => this.core.permitMachine(id, to, []), to ? `Ya no actúa en ${id}. Todavía puede comprobarlo.` : `Ya no se conecta a ${id}.`));
    }
    if (!m.address) return this.say(`No se sabe la dirección de ${id}: primero hay que anotarla.`);
    this.perm = { machine: id, to, allow: new Set([...net.allows(m), ...net.restartable(m)]), then: null };
    // In the table, the question opens in its own row.
    if (!this.permitsOpen) this.sel = id;
    this.ask = null;
    this.changed();
  }
  /** Something that isn't allowed was asked for: the question comes with only that marked. */
  want(id: string, what: string, then: Permission["then"] = null) {
    const net = new Net(this.view!);
    this.perm = { machine: id, to: 2, allow: new Set([...net.allows(net.machine(id)!), what]), then };
    this.ask = null;
    this.permitsOpen = this.addressesOpen = this.netOpen = false;
    this.sel = id;
    this.tab = "run";
    this.changed();
  }
  /** Which ones it may do there, before leaving. */
  allow(what: string) {
    if (!this.perm) return;
    const allow = new Set(this.perm.allow);
    if (!allow.delete(what)) allow.add(what);
    this.perm = { ...this.perm, allow };
    this.changed();
  }
  noPermit() {
    this.perm = null;
    this.changed();
  }
  async permit() {
    const p = this.perm;
    if (!p) return;
    const said = p.to === 2 ? `Ya puede actuar en ${p.machine}, si tú lo aceptas cada vez.` : `Ya puede comprobar ${p.machine}. Todavía no se conecta: eso lo pides tú.`;
    if (!(await this.doing(() => this.core.permitMachine(p.machine, p.to, p.to === 2 ? [...p.allow] : []), said))) return;
    this.perm = null;
    this.changed();
    if (!p.then) return;
    if ("term" in p.then) { if (p.allow.has("term")) this.runs.open(p.machine, false); }
    else if (!p.allow.has("scripts")) return;
    else if ("ask" in p.then) await this.review(p.then.ask, p.then.wanted);
    else this.onPlace(p.then.place, p.machine);
  }
  /** One more machine for a script, once it is allowed there. */
  onPlace: (script: string, machine: string) => void = () => {};
  async revoke() {
    this.perm = null;
    await this.doing(() => this.core.forgetPermits(), "Solo muestra lo anotado. Ya no se conecta a ningún equipo.");
  }

  /* Reaching them */
  async check(ids?: readonly string[], quiet = false) {
    if (!this.view || this.fixed) return;
    const net = new Net(this.view);
    const mine = (ids ?? [...(net.here ? [net.here] : []), ...net.others.filter((m) => net.level(m) && !net.moved(m.id)).map((m) => m.id)]).filter((id) => !this.checking.has(id));
    if (!mine.length) return;
    if (!quiet) this.checking = new Set([...this.checking, ...mine]);
    this.changed();
    const waiting = [...mine];
    const one = async () => {
      for (let id = waiting.shift(); id !== undefined; id = waiting.shift()) {
        try {
          await this.core.checkMachine(id);
        } catch (e) {
          if (!quiet) this.fail(e);
        }
        await this.reload();
        const rest = new Set(this.checking);
        rest.delete(id);
        this.checking = rest;
        this.changed();
      }
    };
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, mine.length) }, one));
  }
  search(step: "ask" | "no" | "go") {
    if (step !== "go") {
      this.scan = step === "ask" ? "ask" : null;
      return this.changed();
    }
    this.scan = "busy";
    this.changed();
    void this.core.searchNetwork().then(() => this.reload()).then(() => {
      const odd = this.view!.strangers.length;
      this.say(odd ? `${odd === 1 ? "Contestó 1 que no está anotado" : `Contestaron ${odd} que no están anotados`}.` : "Todos los que contestaron están anotados.");
    }, (e) => this.fail(e)).finally(() => {
      this.scan = null;
      this.changed();
    });
  }

  /* Running something */
  /** Shows all that would run, or asks for what isn't allowed yet. */
  async review(asked: RemoteScript, wanted: NetworkWanted | null = null) {
    if (this.held) return this.say(this.held);
    const net = new Net(this.view!);
    for (const id of asked.machines) {
      const m = net.machine(id);
      const no = m ? net.blocked(m) : "Ya no está anotado";
      if (no === "ask") return this.want(id, "scripts", { ask: asked, wanted });
      if (no) return this.say(`${id}: ${no.charAt(0).toLowerCase()}${no.slice(1)}.`);
    }
    try {
      const review = await this.core.reviewRemote(asked);
      this.act = this.perm = null;
      this.ask = { asked, review, wanted };
      this.sel = asked.machines[0] ?? null;
      this.tab = "run";
      this.at = null;
      this.addressesOpen = this.permitsOpen = this.netOpen = false;
      this.changed();
    } catch (e) {
      this.fail(e);
    }
  }
  noAsk() {
    this.ask = null;
    this.changed();
  }
  async accept() {
    const ask = this.ask;
    if (!ask) return;
    this.ask = null;
    this.changed();
    if (ask.wanted) await this.core.acceptWanted(ask.wanted.id).catch((e) => this.fail(e));
    this.runs.start(ask);
  }
  terminal(id: string, another = false) {
    const net = new Net(this.view!);
    const no = net.blocked(net.machine(id)!, "term");
    if (no === "ask") return this.want(id, "term", { term: true });
    if (no) return this.say(`${id}: ${no.charAt(0).toLowerCase()}${no.slice(1)}.`);
    this.runs.open(id, another);
  }
  /** What an agent left, to see it whole. */
  async see(w: NetworkWanted) {
    if (w.restart) return this.restart(w.machines[0]!, w.restart, w);
    await this.review({ script: w.script, order: "", machines: w.machines }, w);
  }
  async refuse(w: NetworkWanted) {
    if (this.ask?.wanted?.id === w.id) this.ask = null;
    if (this.act?.wanted?.id === w.id && this.act.phase === "review") this.act = null;
    await this.doing(() => this.core.refuseWanted(w.id), "No corrió nada. Ya no está en la lista.");
  }

  /* Restarting a service */
  async restart(machine: string, service: string, wanted: NetworkWanted | null = null) {
    if (this.held) return this.say(this.held);
    const net = new Net(this.view!);
    const m = net.machine(machine);
    if (!m) return this.say(`No hay ningún equipo «${machine}».`);
    // An agent may ask for what the person hasn't allowed.
    if (!net.allows(m).includes(service)) return this.want(machine, service);
    const no = net.whyNot(m, service);
    if (no) return this.say(no);
    try {
      const review = await this.core.reviewRestart(machine, service);
      this.act = { machine, service, review, wanted, phase: "review", ran: false, how: null, at: 0 };
      this.sel = machine;
      this.at = this.perm = this.ask = null;
      this.permitsOpen = this.addressesOpen = this.netOpen = false;
      this.changed();
    } catch (e) {
      this.fail(e);
    }
  }
  noAct() {
    if (this.act?.phase === "running") return;
    this.act = null;
    this.changed();
  }
  async run() {
    const act = this.act;
    if (act?.phase !== "review") return;
    this.act = { ...act, phase: "running" };
    this.changed();
    try {
      if (act.wanted) await this.core.acceptWanted(act.wanted.id);
      const how = await this.core.restartService(act.machine, act.service, act.review.seal, act.wanted?.by ?? null, () => {
        if (this.act?.phase === "running") this.act = { ...this.act, ran: true };
        this.changed();
      });
      this.act = { ...act, phase: "done", ran: how.ran, how, at: Math.floor(Date.now() / 1000) };
    } catch (e) {
      this.act = null;
      this.fail(e);
    }
    await this.reload();
    this.changed();
  }
  /** After it was lost, somebody checked and it answers. */
  get answersAfterAll() {
    const { act, view } = this;
    if (act?.phase !== "done" || act.how?.end !== "cut" || !view) return false;
    const r = view.known.readings.find((x) => x.machine === act.machine);
    return !!r && r.ok && r.at > act.at && r.services[act.service] !== false;
  }
}
