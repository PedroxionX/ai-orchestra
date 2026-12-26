// What the showcase decides without a screen: what is found, why, and what a mockup says about itself.
import type { Mockup } from "@/types/Mockup";
import type { MockupPoint } from "@/types/MockupPoint";
import type { MockupState } from "@/types/MockupState";
import { plain, wordsOf } from "../lib/words.ts";

/** In their order. The last mark of an earlier app, «Revisados», is only there if something has it. */
export const SHELVES: [MockupState, string][] = [["pending", "Por revisar"], ["waiting", "En corrección"], ["approved", "Aprobados"], ["reviewed", "Revisados"], ["discarded", "Descartados"]];

/** It can still be commented on. */
export const isOpen = (m: Mockup) => m.state === "pending" || m.state === "reviewed";
const notesOf = (m: Mockup) => m.versions.flatMap((v) => v.notes.map((n) => n.text));

const has = (text: string, words: string[]) => words.every((w) => plain(text).includes(w));

export const matches = (m: Mockup, query: string) => has([m.title, m.about, m.project, m.file, m.why, ...m.options, ...notesOf(m)].join("\n"), wordsOf(query));

/** If it wasn't found by what its card already says, what it was found by. */
export function foundBy(m: Mockup, query: string): string | null {
  const left = wordsOf(query).filter((w) => !plain(m.title).includes(w));
  if (!left.length) return null;
  const some = (text: string) => left.some((w) => plain(text).includes(w));
  const option = m.options.find(some);
  if (option) return `Opción: ${option}`;
  const note = notesOf(m).find(some);
  if (note) return `Comentario: ${note}`;
  if (some(m.why)) return `La descartaste: ${m.why}`;
  if (some(m.about)) return m.about;
  return some(m.file) ? `Archivo: ${m.file}` : null;
}

/** With only one, nobody needs to be told which. */
export const projectsOf = (all: Mockup[]) => [...new Set(all.map((m) => m.project))].sort((a, b) => a.localeCompare(b, "es", { sensitivity: "base" }));

/** «.fig», or the whole name if it has no ending. */
export const endingOf = (file: string) => /[^/](\.[^./]+)$/.exec(file)?.[1] ?? file.slice(file.lastIndexOf("/") + 1);

/** What the page of a mockup says. It is somebody else's code: it can say anything. */
export type Said =
  | { mockup: "ready" | "here" | "escape" }
  /** This one the page can't say: it isn't there anymore. */
  | { mockup: "gone" }
  | { mockup: "empty"; why: string }
  | { mockup: "blocked"; what: string; from: string }
  | { mockup: "missing"; from?: string; font?: string }
  /** What a person pointed at. */
  | { mockup: "that"; point: MockupPoint }
  /** Where the things that were pointed at are now, in its own pixels. `null` for what is not in sight. */
  | { mockup: "places"; at: ([number, number] | null)[] };

const MOST = 200;
const percent = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : null);
export function heard(data: unknown): Said | null {
  if (typeof data !== "object" || data === null) return null;
  const said = data as Record<string, unknown>;
  const text = (key: string) => (typeof said[key] === "string" ? (said[key] as string).slice(0, MOST) : "");
  switch (said.mockup) {
    case "ready": case "here": case "escape": return { mockup: said.mockup };
    case "empty": return { mockup: "empty", why: text("why") };
    case "that": {
      const [x, y] = [percent(said.x), percent(said.y)];
      return x === null || y === null ? null : { mockup: "that", point: { x, y, on: text("on").slice(0, 60), path: typeof said.path === "string" && said.path.length <= 500 ? said.path : "" } };
    }
    case "places": {
      if (!Array.isArray(said.at)) return null;
      const place = (p: unknown): [number, number] | null => (Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) ? [p[0] as number, p[1] as number] : null);
      return { mockup: "places", at: said.at.slice(0, MOST).map(place) };
    }
    case "blocked": return { mockup: "blocked", what: text("what"), from: text("from") };
    case "missing": return text("from") ? { mockup: "missing", from: text("from") } : text("font") ? { mockup: "missing", font: text("font") } : null;
    default: return null;
  }
}

const THINGS: [RegExp, string][] = [
  [/^font/, "letras"], [/^style/, "estilos"], [/^img/, "imágenes"], [/^media/, "sonidos o videos"], [/^(script|worker)/, "programas"], [/^connect/, "datos"], [/^(frame|child)/, "otras páginas"],
];
const thing = (what: string, from: string) => (/^https?:\/\/fonts\./.test(from) ? "letras" : THINGS.find(([like]) => like.test(what))?.[1] ?? "cosas");
const list = (all: string[]) => (all.length < 2 ? all.join("") : `${all.slice(0, -1).join(", ")} ${/^i/.test(all.at(-1)!) ? "e" : "y"} ${all.at(-1)}`);

/** What it asked for and didn't get, so nobody thinks that it was made that way. `own` is where its files are. */
export function lacks(said: Said[], own: string): string | null {
  const things = new Set<string>();
  const files = new Set<string>();
  const fonts = new Set<string>();
  let link = "";
  const origin = /^https?:\/\/[^/]+/.exec(own)?.[0];
  for (const s of said) {
    if (s.mockup === "missing") s.font ? fonts.add(s.font.replace(/^["']|["']$/g, "")) : files.add(s.from!);
    if (s.mockup !== "blocked" || s.what === "form-action") continue;
    if (s.what === "link") {
      link = s.from;
      continue;
    }
    if (origin && (s.from === origin || s.from.startsWith(`${origin}/`))) files.add(s.from.slice(origin.length));
    // Of other addresses the browser only says how they start.
    else if (/^https?:/.test(s.from) || /^wss?$|^wss?:/.test(s.from)) things.add(thing(s.what, s.from));
  }
  if (things.has("letras")) fonts.clear();
  const missing = [...files, ...[...fonts].map((f) => `la letra ${f}`)];
  const parts = [
    things.size > 0 && `Pide ${list([...things])} de internet, y aquí no se conecta.`,
    missing.length > 0 && `No encontró ${missing.length > 3 ? `${list(missing.slice(0, 2)).replace(/ [ye] /, ", ")} y otros ${missing.length - 2}` : list(missing)}.`,
    (things.size > 0 || missing.length > 0) && "Puede verse distinto.",
    link && `El enlace a ${link} no se abre aquí: solo lo que entregó el agente.`,
  ].filter(Boolean);
  return parts.length ? parts.join(" ") : null;
}
