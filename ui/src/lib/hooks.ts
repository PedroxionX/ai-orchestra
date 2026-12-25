import { EditorView } from "@codemirror/view";
import { type DependencyList, useEffect, useState } from "react";
import type { Appearance } from "@/types/Appearance";
import { messageOf } from "./core";

export type Loaded<T> = { data: T | null; error: string | null };

/** Asks again when something changes, keeps the previous answer meanwhile and ignores late ones. */
export function useLoaded<T>(load: () => Promise<T>, key: string, deps: DependencyList): Loaded<T> {
  const [state, setState] = useState<Loaded<T> & { key: string }>({ data: null, error: null, key });
  useEffect(() => {
    let current = true;
    load().then(
      (data) => current && setState({ data, error: null, key }),
      (e: unknown) => current && setState({ data: null, error: messageOf(e), key }),
    );
    return () => {
      current = false;
    };
  }, [key, ...deps]);
  // An answer for something else must never be shown as if it were for this.
  return state.key === key ? state : { data: null, error: null };
}

/** Applies the theme to the page and returns a name that changes with it. */
export function useTheme({ mode, palette }: Appearance): string {
  const [systemDark, setSystemDark] = useState(() => matchMedia("(prefers-color-scheme: dark)").matches);
  useEffect(() => {
    const query = matchMedia("(prefers-color-scheme: dark)");
    const update = () => setSystemDark(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const theme = `${mode === "dark" || (mode === "system" && systemDark) ? "dark" : "light"} ${palette}`;
  // Set while rendering: the canvas reads the colors in the same pass.
  if (document.documentElement.className !== theme) document.documentElement.className = theme;
  return theme;
}

export function useWindowWidth(): number {
  const [width, setWidth] = useState(innerWidth);
  useEffect(() => {
    const update = () => setWidth(innerWidth);
    addEventListener("resize", update);
    return () => removeEventListener("resize", update);
  }, []);
  return width;
}

/** Goes back to where the person was. `false` if it is no longer there. */
export function focusAgain(el: Element): boolean {
  if (!el.isConnected || el.closest("[inert]")) return false;
  // An editor also knows in which letter.
  const editor = el instanceof HTMLElement && el.closest(".cm-editor") ? EditorView.findFromDOM(el) : null;
  if (editor) editor.focus();
  else (el as HTMLElement).focus({ preventScroll: true });
  return document.activeElement === el;
}

export async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
