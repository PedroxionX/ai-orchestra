// How a script that runs is going, without drawing it.

import type { Outcome } from "@/types/Outcome";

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
  /** Of one of tests that ended by itself: how many runs of it are in Pruebas now. */
  kept: "reading" | { runs: number; error: string | null } | null;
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
export const wasStopped = (r: Run) => (r.stopAt !== null && r.state === "ended") || r.code === 130;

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

/** What became of its report. When there is none, it says so: how it ended isn't how its tests came out. */
export function keptOf({ kept }: Run): { text: string; there: boolean } | null {
  if (kept === null) return null;
  if (kept === "reading") return { text: "Leyendo cómo salieron las pruebas…", there: false };
  if (kept.error !== null) return { text: `No pude guardar cómo salieron. ${kept.error}`, there: false };
  if (kept.runs > 0) return { text: kept.runs === 1 ? "Ya está en Pruebas." : `Ya están en Pruebas: ${kept.runs} corridas.`, there: true };
  return { text: "No dejó un reporte que sepa leer, así que en Pruebas no hay nada nuevo.", there: false };
}

/** What an agent is told of how it went. */
export function outcomeOf(r: Run): Outcome {
  if (r.state !== "ended") return { state: "running" };
  if (wasStopped(r)) return { state: "stopped" };
  return r.code === 0 && r.signal === null ? { state: "good" } : { state: "failed", code: r.code, signal: r.signal };
}

/** What deserves telling whoever isn't looking at it. What they stopped, they already know. */
export function newsOf(title: string, r: Run, now: number): string | null {
  const { tone, text, more } = sayOf(r, now);
  if (tone === "good") return `«${title}» terminó bien.`;
  if (tone === "bad") return `«${title}» falló${r.signal === null ? " " : ": "}${more}.`;
  return tone === "waits" ? `«${title}»: ${text[0]!.toLowerCase()}${text.slice(1)}.` : null;
}

export interface Signal {
  kind: "waits" | "failed" | "running" | "ended";
  count: number;
  text: string;
}

/** All the ones of a project in one word: first what needs the person. `unseen` is that it ended while nobody looked. */
export function signalOf(all: readonly { run: Run; unseen: boolean }[], now: number): Signal | null {
  const tones = all.map(({ run, unseen }) => ({ tone: sayOf(run, now).tone, alive: run.state !== "ended", stays: run.stays, unseen }));
  const waits = tones.filter((t) => t.tone === "waits").length;
  if (waits) return { kind: "waits", count: waits, text: waits === 1 ? "1 te espera" : `${waits} te esperan` };
  const failed = tones.filter((t) => t.tone === "bad" && t.unseen).length;
  if (failed) return { kind: "failed", count: failed, text: failed === 1 ? "1 falló" : `${failed} fallaron` };
  const alive = tones.filter((t) => t.alive);
  if (alive.length) return { kind: "running", count: alive.length, text: alive.every((t) => t.stays) ? `${alive.length} abierto${alive.length === 1 ? "" : "s"}` : `${alive.length} corriendo` };
  const ended = tones.filter((t) => t.tone === "good" && t.unseen).length;
  return ended ? { kind: "ended", count: ended, text: ended === 1 ? "1 terminó" : `${ended} terminaron` } : null;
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
