// What would be lost if the window closed, or a project did. Each screen says what it has; the app asks before leaving.
import { useEffect, useRef, useSyncExternalStore } from "react";
import { core, useCore } from "./core";

/** Where to go to see it, inside its project. */
export interface Place {
  at: "reading" | "index" | "notebook" | "specs" | "proposals" | "mockups" | "scripts" | "work";
  /** The file it is in, if it is in one. */
  path?: string;
}

export interface Unsaved {
  id: symbol;
  what: string;
  /** The folder of its project. */
  project: string;
  place: Place;
}

let list: readonly Unsaved[] = [];
const watchers = new Set<() => void>();

const change = (next: readonly Unsaved[]) => {
  const before = list.length > 0;
  list = next;
  // The window can only wait for an answer if it knows that there is something to ask.
  if (before !== next.length > 0) core.setUnsaved(next.length > 0).catch(() => {});
  for (const w of watchers) w();
};

/** `what` is how the person would call it, or `null` while there is nothing to lose. */
export function useUnsaved(what: string | null, at: Place["at"], path?: string) {
  const project = useCore().root;
  const id = useRef(Symbol("unsaved"));
  useEffect(() => {
    if (what === null) return;
    const mine = id.current;
    change([...list, { id: mine, what, project, place: { at, ...(path !== undefined && { path }) } }]);
    return () => change(list.filter((i) => i.id !== mine));
  }, [what, project, at, path]);
}

/** Something of that project, or of any. */
export const isUnsaved = (project?: string) => (project === undefined ? list.length > 0 : list.some((i) => i.project === project));

/** The first thing of that project. */
export const unsavedOf = (project: string) => list.find((i) => i.project === project);

export const useUnsavedList = () =>
  useSyncExternalStore((watch) => {
    watchers.add(watch);
    return () => void watchers.delete(watch);
  }, () => list);
