// One thing that runs in several machines of a network: a single tab with all of them. Without drawing it.
import type { NetworkDoneEnd } from "../types/NetworkDoneEnd.ts";
import type { RemoteScript } from "../types/RemoteScript.ts";
import type { Run } from "./run.ts";

/** How it ended in another machine, as SSH tells it. */
export interface Far {
  end: NetworkDoneEnd;
  /** Why it couldn't get in. */
  why: string | null;
}

export interface Batch {
  asked: RemoteScript;
  /** What it is called in its tab. */
  title: string;
  /** The order of each machine, as the person saw it. */
  commands: Readonly<Record<string, string>>;
}

/** A script by its file, and an order by itself. */
export const orderName = (id: string) => id.split("/").at(-1) ?? id;
export const batchOf = (asked: RemoteScript, commands: Batch["commands"]): Batch => ({ asked, title: asked.script === null ? asked.order : orderName(asked.script), commands });

export type There = "live" | "ok" | "bad" | "gone" | "stop";
/** `gone`: it didn't get in, or it was lost. */
export function stateOf(run: Run, far: Far | null): There {
  if (run.state !== "ended") return "live";
  if (far?.end === "stopped" || run.stopAt !== null || run.code === 130) return "stop";
  if (far?.end === "cut" || (far?.why && far.end === "fail")) return "gone";
  return run.code === 0 && run.signal === null ? "ok" : "bad";
}
export const THERE: Record<There, readonly [tone: "" | "ok" | "brand" | "error", icon: string, text: string]> = {
  live: ["brand", "circle-dashed", "Corriendo"], ok: ["ok", "circle-check", "Listo"], bad: ["error", "circle-x", "Falló"], gone: ["error", "unplug", "No llegó"], stop: ["", "square", "Detenido"],
};

const some = (n: number, one: string, many: string) => n > 0 && `${n} ${n === 1 ? one : many}`;
/** All of them in a few words. */
export function allOf(states: readonly There[]): string {
  if (states.length === 1) return THERE[states[0]!][2];
  const n = (...of: There[]) => states.filter((s) => of.includes(s)).length;
  return [some(n("live"), "corriendo", "corriendo"), some(n("ok"), "listo", "listos"), some(n("bad", "gone"), "falló", "fallaron"), some(n("stop"), "detenido", "detenidos")].filter(Boolean).join(", ");
}
/** The one that stands for all: first the ones that go on, then what went wrong. */
export const worst = (states: readonly There[]): There => (["live", "bad", "gone", "stop"] as const).find((s) => states.includes(s)) ?? "ok";

/** How it went, for whoever reads it as text. */
export function howOf(run: Run, far: Far | null): string {
  const state = stateOf(run, far);
  const why = far?.why ? ` ${far.why}` : "";
  return state === "live" ? "Sigue corriendo." : state === "ok" ? "Terminó bien." : state === "stop" ? "Se detuvo antes de terminar." : state === "bad" ? `Falló, con el código ${run.code}.${why}` : `No llegó a correr, o se perdió.${why}`;
}
