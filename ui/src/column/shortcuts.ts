// The keys to go from one project to another.

export type Shortcut = { do: "open" } | { do: "close" } | { do: "turn"; by: 1 | -1 } | { do: "go"; to: number };

/** `owned` is whether Ctrl T, Ctrl W and Ctrl Tab are free: a browser keeps them for its own tabs. */
export function shortcut(e: Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey" | "repeat">, projects: number, owned: boolean, shell = false): Shortcut | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  // A shell needs its own Ctrl W, and all the others. Command is of the application.
  if (shell && !e.metaKey && e.code !== "Tab") return null;
  // With Shift, the window on Linux doesn't know what key it is: only where it is.
  if (owned && e.code === "Tab") return projects > 1 ? { do: "turn", by: e.shiftKey ? -1 : 1 } : null;
  if (e.shiftKey) return null;
  // Holding it down must not close them all.
  const letter = owned && !e.repeat && e.key.toLowerCase();
  if (letter === "t") return { do: "open" };
  if (letter === "w") return { do: "close" };
  // The 9 is the last one, as in a browser.
  return projects > 1 && /^[1-9]$/.test(e.key) ? { do: "go", to: Number(e.key) } : null;
}
