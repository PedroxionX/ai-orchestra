// The terminal that the person already uses, which opens in its own window: which ones there are and the one they chose.
import { useEffect, useSyncExternalStore } from "react";
import { core, type OutsideTerminals } from "@/lib/core";

const NONE: OutsideTerminals = { names: [], chosen: null };
let known = NONE;
let asked = false;
const watchers = new Set<() => void>();

const set = (next: OutsideTerminals) => {
  known = next;
  for (const w of watchers) w();
};

const watch = (watcher: () => void) => {
  watchers.add(watcher);
  return () => void watchers.delete(watcher);
};

/** They are looked for the first time that something on screen needs them. */
export function useOutside(): OutsideTerminals {
  useEffect(() => {
    if (asked || core.cannotRun !== null) return;
    asked = true;
    core.outsideTerminals().then(set, () => { asked = false; });
  }, []);
  return useSyncExternalStore(watch, () => known);
}

export async function chooseOutside(name: string) {
  await core.chooseOutsideTerminal(name);
  set({ ...known, chosen: name });
}
