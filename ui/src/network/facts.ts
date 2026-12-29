// What a network says, without drawing it: what each machine did and when, what it answered and what is allowed. Both views take
// everything from here, so that they say the same.
import type { NetworkDepend } from "../types/NetworkDepend.ts";
import type { NetworkDone } from "../types/NetworkDone.ts";
import type { NetworkFacts } from "../types/NetworkFacts.ts";
import type { NetworkKind } from "../types/NetworkKind.ts";
import type { NetworkMachine } from "../types/NetworkMachine.ts";
import type { NetworkPermit } from "../types/NetworkPermit.ts";
import type { NetworkService } from "../types/NetworkService.ts";
import type { NetworkSpan } from "../types/NetworkSpan.ts";
import type { NetworkUse } from "../types/NetworkUse.ts";
import type { NetworkView } from "../types/NetworkView.ts";
import type { Reading } from "../types/Reading.ts";
import type { Network } from "../types/Network.ts";
import { when } from "../lib/when.ts";

export const some = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("es-MX")} ${n === 1 ? one : many}`;
export const listed = (all: readonly string[]) => (all.length < 2 ? (all[0] ?? "") : `${all.slice(0, -1).join(", ")} ${/^h?i(?![ae])/i.test(all.at(-1)!) ? "e" : "y"} ${all.at(-1)}`);
/** The folder of a network with that name, as `name_from` of the core gives it. */
export const folderOf = (name: string) => name.trim().toLowerCase().replace(/[^\p{L}\p{N}.]+/gu, "-").replace(/^[-.]+|[-.]+$/g, "");
export const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/* Dates of the file: a year, a month or a day, as it is known */
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export function day(date: string | null) {
  if (!date) return "No se sabe";
  const [y, m, d] = date.split("-");
  return `${d ? `${Number(d)} ` : ""}${m ? `${MONTHS[Number(m) - 1]} ` : ""}${y}`;
}
export const month = (date: string) => day(date.split("-").slice(0, 2).join("-"));
export const since = (date: string | null) => (date ? `Desde ${date.split("-").length === 3 ? "el " : ""}${day(date)}` : "No se sabe desde cuándo");

/* Moments of this computer: «hoy, 19:28» */
export const moment = (at: number, now = new Date()) => when(at * 1000, now).replace(/^(hoy|ayer) /, "$1, ");
/** In little room: only the hour if it was today, only the day if it wasn't. */
export const brief = (at: number, now = new Date()) => { const all = moment(at, now); return all.startsWith("hoy, ") ? all.slice(5) : all.split(",")[0]!; };

/* What it reads */
export const share = ({ used, total }: NetworkUse) => (total > 0 ? Math.round((used / total) * 100) : 0);
export const FULL = 90;
/** As disks and memories are sold. */
export function size(bytes: number) {
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  let at = 0;
  let n = bytes;
  for (; n >= 1000 && at < units.length - 1; at++) n /= 1000;
  return `${n >= 100 || Number.isInteger(n) ? Math.round(n) : n.toFixed(1)} ${units[at]}`;
}
export const speed = (mb: number) => (mb >= 1000 ? `${Number((mb / 1000).toFixed(1))} Gb/s` : `${mb} Mb/s`);
export function lasting(seconds: number) {
  const [d, h, m] = [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60];
  return d ? `${some(d, "día")}${h ? ` ${h} h` : ""}` : h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
}

export const ASSIGNED = { fixed: ["Fija", "Fija, puesta en el equipo"], kept: ["Reservada", "Reservada en el router"], lent: ["Prestada", "La presta el router"] } as const;
export const WIRES = { cable: ["cable", "Cable"], wifi: ["wifi", "Wi-Fi"] } as const;
export const LEVELS = [["eye", "Mostrar"], ["radar", "Comprobar"], ["hand", "Actuar"]] as const;
/** What it may do besides restarting: how it is called, what it means and how it is said in a list. */
export const DOES = {
  scripts: ["Correr scripts y órdenes", "Cada vez ves cuál y dónde, y lo aceptas.", "correr scripts"],
  term: ["Abrir una terminal", "Ahí escribes tú, y corre sin preguntar.", "abrir terminal"],
} as const;
export const isPlain = (what: string): what is keyof typeof DOES => what in DOES;

export type Tone = "" | "ok" | "brand" | "warning" | "error";
/** Always a shape and some words, not only a color. */
export interface Sign {
  tone: Tone;
  icon: string;
  text: string;
  busy?: boolean;
}

/** A stretch in which nothing changed. The last one is the one of today. */
export interface Stretch {
  from: string;
  to: string | null;
}
/** Words, and the name of a machine among them. */
export type Said = (string | { machine: string })[];

/** The three numbers of the start and the last one. `null` if it isn't a usual address. */
export function numbers(ip: string | null): [string, number] | null {
  const found = ip?.match(/^(\d{1,3}\.\d{1,3}\.\d{1,3}\.)(\d{1,3})$/);
  return found ? [found[1]!, Number(found[2])] : null;
}

export class Net {
  readonly view: NetworkView;
  /** The one on screen: with a change that isn't written yet, already with it. */
  readonly now: Network;
  /** A past date. `null` is today. */
  readonly at: string | null;
  readonly here: string | null;
  private readonly kinds: Map<string, NetworkKind>;
  private readonly services: Map<string, NetworkService>;

  constructor(view: NetworkView, at: string | null = null, now: Network = view.network) {
    this.view = view;
    this.at = at;
    this.now = now;
    this.here = view.here;
    this.kinds = new Map(view.kinds.map((k) => [k.id, k]));
    this.services = new Map(view.services.map((s) => [s.id, s]));
  }

  get date() { return this.at ?? this.view.today; }
  get lan() { return this.now.lan; }
  /** How the person would call this computer. */
  get mine() { return this.here ?? this.view.computer; }
  machine(id: string) { return this.now.machines.find((m) => m.id === id); }
  kind(m: NetworkMachine): NetworkKind { return this.kinds.get(m.kind) ?? { id: m.kind, name: m.kind, english: m.kind, icon: "plug", place: m.place, enters: false, words: [] }; }
  service(id: string): NetworkService { return this.services.get(id) ?? { id, name: id, short: id, english: id, icon: "box", tone: "gray", unit: null, port: null, everyone: false, words: [] }; }
  /** One can get in by SSH. */
  enters(m: NetworkMachine) { return this.kind(m).enters; }
  /** It isn't a machine of the person. */
  foreign(m: NetworkMachine) { return m.place === "out" && !this.enters(m); }
  joins(m: NetworkMachine) { return m.kind === "router"; }

  /* What each machine does, at any time */
  doing(id: string, d = this.date) { return this.now.spans.filter((s) => s.machine === id && (!s.from || s.from <= d) && (!s.to || s.to > d)); }
  before(id: string) { return this.now.spans.filter((s) => s.machine === id && s.to).sort((a, b) => (a.to! < b.to! ? 1 : -1)); }
  exists(m: NetworkMachine, d = this.date) { return !m.since || m.since <= d; }
  stretches(): Stretch[] {
    const dates = [...new Set([...this.view.network.spans.flatMap((s) => [s.from, s.to]), ...this.view.network.machines.map((m) => m.since)])].filter((d) => d !== null).sort();
    return (dates.length ? dates : [this.view.today]).map((from, i, all) => ({ from, to: all[i + 1] ?? null }));
  }
  get stretch() { return this.stretches().find((s) => s.from === this.at) ?? this.stretches().at(-1)!; }
  users(s: NetworkSpan, d = this.date) {
    if (s.everyone) return this.now.machines.filter((m) => m.place === "home" && m.id !== s.machine && this.exists(m, d)).map((m) => m.id);
    return s.users.filter((u) => { const m = this.machine(u); return m && this.exists(m, d); });
  }
  usersText(s: Pick<NetworkSpan, "everyone" | "users">) { return s.everyone ? "Toda la casa" : s.users.length ? listed(s.users) : "No se sabe quién"; }
  /** What arrived, what stopped and what started that day, each in a sentence. */
  changes(d: string): Said[] {
    const { machines, spans } = this.view.network;
    const shorts = (all: NetworkSpan[]) => listed(all.map((s) => this.service(s.service).short));
    const starts = (id: string) => spans.filter((s) => s.machine === id && s.from === d);
    const came = machines.filter((m) => m.since === d).map((m) => m.id);
    const ends = [...new Set(spans.filter((s) => s.to === d).map((s) => s.machine))];
    const begins = [...new Set(spans.filter((s) => s.from === d).map((s) => s.machine))].filter((id) => !came.includes(id) && !ends.includes(id));
    return [
      ...came.map((id): Said => ["Llega ", { machine: id }, starts(id).length ? `, con ${shorts(starts(id))}` : ""]),
      ...ends.map((id): Said => [{ machine: id }, ` deja ${shorts(spans.filter((s) => s.machine === id && s.to === d))}`, starts(id).length ? ` y empieza con ${shorts(starts(id))}` : ""]),
      ...begins.map((id): Said => [{ machine: id }, ` empieza con ${shorts(starts(id))}`]),
    ];
  }
  /** It is something of the change that isn't saved. */
  isNew(s: NetworkSpan) { return this.now !== this.view.network && !this.view.network.spans.some((o) => o.machine === s.machine && o.service === s.service && !o.to); }
  /** What it stops doing with that change. */
  leaves(id: string) { return this.now === this.view.network ? [] : this.view.network.spans.filter((s) => s.machine === id && !s.to && !this.now.spans.some((o) => o.machine === id && o.service === s.service && !o.to)); }

  /** The projects that use something of it that it still gives. */
  dependents(id: string, service?: string): NetworkDepend[] { return this.view.depends.filter((d) => d.machine === id && d.written && (!service || d.service === service)); }
  /** The ones that use something that isn't written down there. */
  odd(id?: string): NetworkDepend[] { return this.view.depends.filter((d) => !d.written && (!id || d.machine === id) && this.machine(d.machine)); }
  /** The same, in a sentence, for the first machine that has one. */
  get oddly() {
    const [first] = this.odd();
    if (!first) return null;
    const all = this.odd(first.machine).filter((d) => d.service === first.service);
    const git = first.service === "git";
    return {
      machine: first.machine,
      what: git ? `${some(all.length, "proyecto guarda", "proyectos guardan")} su repositorio en ${first.machine}` : `${some(all.length, "proyecto usa", "proyectos usan")} «${this.service(first.service).name}» de ${first.machine}`,
      rest: git && this.doing(first.machine, this.view.today).length ? "pero ahí está anotado otro servicio." : "pero no está anotado.",
      from: `Lo dice ${git ? "la configuración de Git" : "un archivo"} de ${listed(all.map((d) => d.name))}.`,
    };
  }
  get unknown(): string[] {
    const { range, gateway, dns } = this.lan;
    return [
      ...(range ? [] : ["El rango de la red"]), ...(gateway ? [] : ["Por dónde sale a internet"]), ...(dns ? [] : ["Quién resuelve los nombres"]),
      ...this.view.network.machines.flatMap((m) => [
        ...(m.since ? [] : [`Desde cuándo está ${m.id}`]), ...(m.place === "home" && !m.wire && !this.joins(m) ? [`Cómo se conecta ${m.id}`] : []), ...(m.address || this.foreign(m) ? [] : [`Qué dirección tiene ${m.id}`]),
      ]),
    ];
  }
  get count() {
    const all = this.now.machines;
    const [home, foreign] = [all.filter((m) => m.place === "home").length, all.filter((m) => this.foreign(m)).length];
    const out = all.length - home - foreign;
    return [`${some(home, "equipo")} en casa`, out && `${out} afuera`, foreign && `${some(foreign, "servicio")} de otros`].filter(Boolean).join(", ");
  }

  /* What it answered. In a past date, only what was written down is shown. */
  reading(id: string): Reading | undefined { return this.at === null ? this.view.known.readings.find((r) => r.machine === id) : undefined; }
  facts(id: string): NetworkFacts | null { return this.reading(id)?.facts ?? null; }
  moved(id: string) { return this.at === null ? this.view.moved[id] : undefined; }
  fullest(id: string) { return this.facts(id)?.disks.reduce<NetworkUse | null>((most, d) => (!most || share(d) > share(most) ? d : most), null) ?? null; }
  isFull(id: string) { const d = this.fullest(id); return !!d && share(d) >= FULL; }
  /** Its MAC: the one that it said or, if it said none, the written one. */
  mac(m: NetworkMachine) { return this.facts(m.id)?.mac ?? m.mac; }

  /* What the app may do */
  permit(m: NetworkMachine): NetworkPermit | undefined { return this.view.known.permits.find((p) => p.machine === m.id && p.address === (m.address ?? "") && p.user === (m.user ?? "") && p.port === (m.ssh_port ?? 22)); }
  level(m: NetworkMachine) { return this.permit(m)?.level ?? 0; }
  allows(m: NetworkMachine) { return this.permit(m)?.allows ?? []; }
  top(m: NetworkMachine) { return this.enters(m) ? 2 : 1; }
  get others() { return this.view.network.machines.filter((m) => m.id !== this.here); }
  unit(m: NetworkMachine, service: string) { return m.units[service] ?? this.service(service).unit; }
  port(m: NetworkMachine, service: string) { return m.ports[service] ?? this.service(service).port; }
  restartable(m: NetworkMachine) { return this.enters(m) ? this.doing(m.id, this.view.today).map((s) => s.service).filter((s) => this.unit(m, s)) : []; }
  allowedWords(m: NetworkMachine) { return listed(this.allows(m).map((a) => (isPlain(a) ? DOES[a][2] : `reiniciar ${this.service(a).short}`))); }
  /** In one line, for all of them. */
  get allowed() {
    const [checks, acts] = [1, 2].map((l) => this.others.filter((m) => this.level(m) === l).length) as [number, number];
    return !checks && !acts ? "Solo muestra lo anotado" : [checks && `Comprueba ${some(checks, "equipo")}`, acts && `${checks ? "actúa" : "Comprueba y actúa"} en ${acts}`].filter(Boolean).join(" y ");
  }
  get highest() { return Math.max(0, ...this.others.map((m) => this.level(m))); }
  /** Why something can't run there: `ask` if it is only a matter of allowing it, and nothing if it can. */
  blocked(m: NetworkMachine, what: "scripts" | "term" = "scripts") {
    if (m.id === this.here) return "";
    if (!this.enters(m)) return "Ahí no se entra por SSH";
    if (!m.address) return "No se sabe su dirección";
    if (this.now.machines.some((o) => o.id !== m.id && o.address === m.address)) return "Otro equipo tiene su dirección";
    if (this.view.moved[m.id]) return "Cambió de dirección";
    const read = this.view.known.readings.find((r) => r.machine === m.id);
    if (read && !read.ok) return "No responde";
    return this.level(m) === 2 && this.allows(m).includes(what) ? "" : "ask";
  }
  /** Why a service can't be restarted now. */
  whyNot(m: NetworkMachine, service: string) {
    if (this.view.moved[m.id]) return `No se puede reiniciar: ${m.id} cambió de dirección.`;
    if (this.reading(m.id)?.ok === false) return `No se puede reiniciar: ${m.id} no responde.`;
    if (this.level(m) < 2) return "Reiniciar no está permitido en este equipo.";
    return this.allows(m).includes(service) ? "" : `Reiniciar ${this.service(service).short} no está permitido.`;
  }

  /** Whether it is written down or checked, and what was seen. */
  sign(m: NetworkMachine, checking: ReadonlySet<string> = new Set(), now = new Date()): Sign {
    if (this.at !== null) return this.changedThen(m) ? { tone: "brand", icon: "rotate-ccw-clock", text: "Cambió entonces" } : { tone: "", icon: "pencil-line", text: "Anotado" };
    if (checking.has(m.id)) return { tone: "", icon: "circle-dashed", text: "Comprobando", busy: true };
    const r = this.reading(m.id);
    if (m.id === this.here) return this.isFull(m.id) ? this.fullSign(m.id) : { tone: "", icon: "laptop", text: "Esta computadora" };
    const moved = this.moved(m.id);
    if (r && !r.ok && !moved) return { tone: "error", icon: "unplug", text: `No responde, ${brief(r.at, now)}` };
    const bad = r && this.doing(m.id).find((s) => r.services[s.service] === false);
    if (bad && !moved) return { tone: "error", icon: "triangle-exclamation-point", text: `${this.service(bad.service).short} no responde` };
    if (moved) return { tone: "warning", icon: "map-pin", text: `Contestó en ${numbers(moved)?.[0] === numbers(m.address)?.[0] ? `.${numbers(moved)![1]}` : moved}` };
    if (!r) return this.level(m) ? { tone: "", icon: "circle-dashed", text: "Sin comprobar" } : { tone: "", icon: "pencil-line", text: "Solo anotado" };
    if (this.isFull(m.id)) return this.fullSign(m.id);
    return moment(r.at, now).startsWith("hoy") ? { tone: "ok", icon: "circle-check", text: `Responde, ${brief(r.at, now)}` } : { tone: "", icon: "rotate-ccw-clock", text: `Respondió ${brief(r.at, now)}` };
  }
  private fullSign(id: string): Sign { return { tone: "warning", icon: "hard-drive", text: `Disco al ${share(this.fullest(id)!)} %` }; }
  private changedThen(m: NetworkMachine) { return m.since === this.at || this.now.spans.some((s) => s.machine === m.id && (s.from === this.at || s.to === this.at)); }

  done(id: string): NetworkDone[] { return this.view.known.done.filter((d) => d.machine === id); }

  /* The addresses */
  /** Of 256 in 256: a bigger network has several blocks. Each one is how its addresses start. */
  get blocks(): string[] {
    const found = this.lan.range?.match(/^(\d+)\.(\d+)\.(\d+)\.\d+\/(\d+)$/);
    if (!found) return [];
    const [a, b, c, bits] = found.slice(1).map(Number) as [number, number, number, number];
    if (bits < 16 || bits > 30) return [];
    const many = bits >= 24 ? 1 : 2 ** (24 - bits);
    return Array.from({ length: many }, (_, i) => `${a}.${b}.${(c & ~(many - 1)) + i}.`);
  }
  /** Whether an address is one of the network, and not one of its two ends. */
  private inside(base: string, last: number) {
    const [ip, bits] = this.lan.range!.split("/") as [string, string];
    const all = 2 ** (32 - Number(bits));
    const value = (x: string) => x.split(".").reduce((n, part) => n * 256 + Number(part), 0);
    const first = Math.floor(value(ip) / all) * all;
    const at = value(`${base}${last}`);
    return at > first && at < first + all - 1;
  }
  get strangers() { return this.at === null ? this.view.strangers : []; }
  map(base: string) {
    const lends = this.lendsIn(base);
    return Array.from({ length: 256 }, (_, i) => {
      const ip = `${base}${i}`;
      const m = this.now.machines.find((x) => x.address === ip);
      const odd = this.strangers.find((s) => s.ip === ip);
      const now = this.at === null && Object.keys(this.view.moved).find((id) => this.view.moved[id] === ip);
      return m ? { is: "used", who: m.id } : odd ? { is: "odd", who: odd.host ?? "sin nombre" } : now ? { is: "odd", who: now }
        : !this.inside(base, i) ? { is: "edge", who: "no se usa" } : lends && i >= lends[0] && i <= lends[1] ? { is: "lent", who: "la presta el router" } : { is: "", who: "libre" };
    });
  }
  lendsIn(base: string) { return base === this.blocks[0] || this.lan.gateway?.startsWith(base) ? this.lan.lends : null; }
  /** The next one for a machine that needs a fixed one. The first numbers are usually for the router. */
  free(base: string) {
    const at = this.map(base).findIndex((c, i) => i >= 10 && c.is === "" && `${base}${i}` !== this.lan.gateway);
    return at < 0 ? null : `${base}${at}`;
  }
  /** Everything that somebody from outside can reach, and how it is known. */
  get world() {
    if (this.at !== null) return [];
    const { internet, opens } = this.lan;
    return [
      ...opens.map((o) => ({ from: `${internet?.ip ? `${internet.ip}:` : ""}${o.from}`, to: `${o.machine}:${o.port}`, why: o.why || "No se anotó para qué", read: null as number | null })),
      ...this.view.network.machines.flatMap((m) => (this.facts(m.id)?.ports ?? []).filter((p) => p.reach === "world")
        .map((p) => ({ from: `${m.address}:${p.port}`, to: `${m.id}${p.process ? `, ${p.process}` : ""}`, why: p.name ?? "No se sabe qué es", read: this.reading(m.id)!.read }))),
    ];
  }
}

/** How a line written by hand is understood. What isn't understood is said, not guessed. */
export function readLines(text: string, view: Pick<NetworkView, "kinds" | "services">) {
  const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const has = (s: string, words: readonly string[]) => words.some((w) => new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u").test(s));
  return text.split("\n").map((l) => l.trim()).filter(Boolean).map((line) => {
    const [name, ...rest] = line.split(",").map((x) => x.trim());
    const kindIn = (s: string) => view.kinds.find((k) => has(plain(s), k.words));
    // What it is goes first; what it does may use some of the same words.
    const at = rest.findIndex((r) => kindIn(r));
    const kind = at < 0 ? undefined : kindIn(rest[at]!);
    const service = rest.filter((_, i) => i !== at).map((r) => view.services.find((s) => has(plain(r), s.words))).find(Boolean);
    const all = rest.join(", ");
    return {
      name: name!, kind: kind?.id ?? null, service: service?.id ?? null, model: kind ? upper(rest[at]!) : null,
      address: all.match(/(?<![\d.])\d{1,3}(?:\.\d{1,3}){3}(?![\d.])/)?.[0] ?? null, mac: all.match(/\b[0-9a-f]{2}(?:[:-][0-9a-f]{2}){5}\b/i)?.[0] ?? null,
    };
  });
}
export type ReadLine = ReturnType<typeof readLines>[number];
