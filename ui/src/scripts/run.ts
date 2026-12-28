// How a script that runs is going, without drawing it.

/** Quiet for this long, with its last line half written, it may be waiting for an answer. */
const QUIET = 8000;
/** What it has to stop by itself before it can be forced. */
const PATIENCE = 5000;

export interface Run {
  /** `starting` until its program exists. */
  state: "starting" | "on" | "ended";
  startedAt: number;
  endedAt: number | null;
  /** The last time that it wrote something. */
  wroteAt: number;
  /** The end of what it wrote. */
  tail: string;
  /** It asks for something that must not be seen. */
  asks: boolean;
  /** When the person asked it to stop. */
  stopAt: number | null;
  /** It doesn't finish by itself, like a server. */
  stays: boolean;
  code: number;
  /** What ended it, if something did. */
  signal: string | null;
}

export type Tone = "busy" | "open" | "waits" | "good" | "bad" | "stopped";
export interface Said {
  tone: Tone;
  text: string;
  /** What else is known of it. */
  more?: string;
}

/** Without colors nor what moves the cursor. */
// eslint-disable-next-line no-control-regex
const written = (text: string) => text.replace(/\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[@-Z\\-_])/g, "");

/** Whether its last line has something and doesn't end, as a question does. */
export const isHalfWritten = (tail: string) => written(tail).split("\n").at(-1)!.split("\r").at(-1)!.trim() !== "";

/** Nobody can be sure of this one: that is why it says that it seems so. */
export const seemsToWait = (r: Run, now: number) => r.state === "on" && !r.asks && !r.stays && r.stopAt === null && now - r.wroteAt >= QUIET && isHalfWritten(r.tail);

export const mayForce = (r: Run, now: number) => r.state === "on" && r.stopAt !== null && now - r.stopAt >= PATIENCE;

/** A shell says 130 for what Control C ended. */
const wasStopped = (r: Run) => (r.stopAt !== null && r.state === "ended") || r.code === 130;

export function sayOf(r: Run, now: number): Said {
  if (r.state === "starting") return { tone: "busy", text: "Preparándolo" };
  if (r.state === "ended") {
    if (wasStopped(r)) return { tone: "stopped", text: "Lo detuviste" };
    if (r.signal !== null) return { tone: "bad", text: "Falló", more: `algo lo terminó: ${r.signal}` };
    return r.code === 0 ? { tone: "good", text: "Terminó bien" } : { tone: "bad", text: "Falló", more: `con el código ${r.code}` };
  }
  if (r.stopAt !== null) return { tone: "busy", text: mayForce(r, now) ? "No se detiene" : "Deteniéndolo" };
  if (r.asks) return { tone: "waits", text: "Pide tu contraseña" };
  if (seemsToWait(r, now)) return { tone: "waits", text: "Parece que espera respuesta" };
  return r.stays ? { tone: "open", text: "Abierto" } : { tone: "busy", text: "Corriendo" };
}

/** How long it took, or takes: 0:07, 1:02:07. */
export function clock(r: Run, now: number) {
  const s = Math.max(0, Math.floor(((r.endedAt ?? now) - r.startedAt) / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

/** So that nothing hides in what has to be read: what isn't seen, or changes the order of what is, shows its code. */
export const inPlainSight = (text: string) =>
  text.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, (c) => `⟨${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}⟩`);
