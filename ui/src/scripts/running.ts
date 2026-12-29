// What runs in every open project, for whoever isn't looking at it: the bar, the column, the notices and the question
// before closing.
import { useSyncExternalStore } from "react";
import type { AgentAsks, Busy } from "@/lib/core";
import type { Signal } from "./run";
import type { Terminals } from "./tabs";

export interface News {
  project: string;
  text: string;
  script: string;
}

const all = new Set<Terminals>();
const watchers = new Set<() => void>();
const listeners = new Set<(news: News) => void>();
let signals: ReadonlyMap<string, Signal> = new Map();

const changed = () => {
  const next = new Map([...all].flatMap((t) => { const s = t.signal(); return s ? [[t.project, s] as const] : []; }));
  // The clock of each one goes on every second, and none of this says the time.
  if (next.size === signals.size && [...next].every(([root, s]) => { const b = signals.get(root); return b?.text === s.text && b.kind === s.kind; })) return;
  signals = next;
  for (const w of watchers) w();
};

/** For as long as its project is open. */
export function keep(terminals: Terminals) {
  all.add(terminals);
  const stop = terminals.watch(changed);
  terminals.onNews = (script, text) => { for (const l of listeners) l({ project: terminals.project, script, text }); };
  return () => {
    stop();
    all.delete(terminals);
    changed();
  };
}

export const useSignals = () => useSyncExternalStore((watch) => {
  watchers.add(watch);
  return () => void watchers.delete(watch);
}, () => signals);

export function onNews(listener: (news: News) => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

const tabOf = ({ project, script, id }: Pick<Busy, "project" | "script"> & { id?: number }) => {
  const terminals = [...all].find((t) => t.project === project);
  return { terminals, tab: script === null ? terminals?.tabs.find((t) => !t.script && t.id === id) : terminals?.of(script) };
};

/** How the person would call it. */
export const nameOf = (one: Busy) => (one.script === null ? one.machine ? `La terminal en ${one.machine}` : `${one.name || "Una orden"}, en la terminal` : `${tabOf(one).tab?.script?.title ?? one.script}${one.machine ? `, en ${one.machine}` : ""}`);

/** Leaves it in front, for when its section is on screen. Without a script, the shell with that `id`. */
export function bring(one: Parameters<typeof tabOf>[0]) {
  const { terminals, tab } = tabOf(one);
  if (terminals && tab) terminals.pick(tab);
}

/** Opens the tab of what an agent asked for, without taking the person there. `false` if nobody has that project here. */
export async function takeAsked({ ask, project, ...script }: AgentAsks) {
  const { terminals } = tabOf({ project, script: null });
  return terminals ? terminals.runAsked(ask, script) : false;
}
