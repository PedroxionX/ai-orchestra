// On a phone each thing is a screen of its own, and the phone's back button goes to the one before.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { isUnsaved } from "@/lib/unsaved";
import type { Origin } from "@/types/Origin";

/** Also lying down. The window of the app never gets this small. */
const SMALL = "(max-width: 639px), (max-height: 480px) and (pointer: coarse)";

export const OnPhone = createContext(false);
export const useOnPhone = () => useContext(OnPhone);

export function useSmallScreen(): boolean {
  const [small, setSmall] = useState(() => matchMedia(SMALL).matches);
  useEffect(() => {
    // The other arrangement starts over, so it waits while there is something unsaved.
    const update = () => isUnsaved() || setSmall(matchMedia(SMALL).matches);
    addEventListener("resize", update);
    return () => removeEventListener("resize", update);
  }, []);
  useEffect(() => {
    document.documentElement.toggleAttribute("data-phone", small);
  }, [small]);
  return small;
}

export type Tab = "receives" | "files" | "issues";
export type Screen =
  | { at: "project"; folder: string; tab: Tab }
  | { at: "file"; path: string }
  | { at: "scripts" }
  | { at: "notebook" }
  | { at: "prompt"; origin: Origin; name: string }
  | { at: "row"; raw: string }
  | { at: "tray" }
  | { at: "proposal"; key: string }
  | { at: "mockup"; id: string };

const HOME: Screen = { at: "project", folder: "", tab: "receives" };

/** What the browser keeps for each step back. `over` counts the panels and dialogs on top of the screen. */
interface Step {
  root: string;
  screen: Screen;
  over?: number;
}
const now = () => history.state as Step | null;
const over = () => now()?.over ?? 0;

/** Going back takes a moment, and nothing can be added meanwhile. */
let returning: Promise<void> | null = null;
const whenBack = (action: () => void) => (returning ? void returning.then(action) : action());

/** The screens of a project. Reloading the page stays in the same one. */
export function useScreens(root: string) {
  const current = useCallback((): Screen => {
    const step = now();
    return step?.root === root ? step.screen : HOME;
  }, [root]);
  const [screen, setScreen] = useState(current);
  useEffect(() => {
    if (now()?.root !== root) history.replaceState({ root, screen: HOME } satisfies Step, "");
    const back = () => setScreen(current());
    addEventListener("popstate", back);
    return () => removeEventListener("popstate", back);
  }, [root, current]);
  /** `instead` leaves no step to come back to this one. */
  const show = useCallback((next: Screen, instead = false) => whenBack(() => {
    history[instead || over() ? "replaceState" : "pushState"]({ root, screen: next } satisfies Step, "");
    setScreen(next);
  }), [root]);
  return { screen, show };
}

export const goBack = () => history.back();

/** While something is open over the screen, going back closes it. */
export function useBackCloses(open: boolean, close: () => void) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!open) return;
    let level = 0;
    let gone = false;
    whenBack(() => {
      if (gone) return;
      level = over() + 1;
      history.pushState({ ...now(), over: level }, "");
    });
    const back = () => {
      if (!level || over() >= level) return;
      level = 0;
      latest.current();
    };
    addEventListener("popstate", back);
    return () => {
      gone = true;
      removeEventListener("popstate", back);
      // It was closed some other way: its step is not needed anymore.
      if (!level || over() < level || returning) return;
      returning = new Promise((done) => addEventListener("popstate", () => { returning = null; done(); }, { once: true }));
      history.go(level - over() - 1);
    };
  }, [open]);
}
