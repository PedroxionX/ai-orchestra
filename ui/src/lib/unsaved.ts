// What would be lost if the window closed or another project opened. Each screen says what it has; the app asks before leaving.
import { useEffect, useRef, useSyncExternalStore } from "react";
import { core } from "./core";

interface Item {
  id: symbol;
  what: string;
}

let list: readonly Item[] = [];
const watchers = new Set<() => void>();

const change = (next: readonly Item[]) => {
  const before = list.length > 0;
  list = next;
  // The window can only wait for an answer if it knows that there is something to ask.
  if (before !== next.length > 0) core.setUnsaved(next.length > 0).catch(() => {});
  for (const w of watchers) w();
};

/** `what` is how the person would call it, or `null` while there is nothing to lose. */
export function useUnsaved(what: string | null) {
  const id = useRef(Symbol("unsaved"));
  useEffect(() => {
    if (what === null) return;
    const mine = id.current;
    change([...list, { id: mine, what }]);
    return () => change(list.filter((i) => i.id !== mine));
  }, [what]);
}

export const isUnsaved = () => list.length > 0;

export const useUnsavedList = () =>
  useSyncExternalStore((watch) => {
    watchers.add(watch);
    return () => void watchers.delete(watch);
  }, () => list);
