// Choosing a project by its name, or by writing where it is.
import { useState } from "react";
import type { RecentProject } from "@/types/RecentProject";

/** The ones in `open` go last: they are still found, but there is nothing to open. */
export function useChooser(recent: readonly RecentProject[], open: readonly string[] = []) {
  const [text, setText] = useState("");
  const typed = text.trim();
  const query = typed.toLowerCase();
  const isPath = /^(~?\/|[a-z]:\\)/i.test(typed);
  const found = isPath ? [] : recent.filter((r) => `${r.name} ${r.path}`.toLowerCase().includes(query));
  const isOpen = (r: RecentProject) => open.includes(r.path);
  const shown = [...found.filter((r) => !isOpen(r)), ...found.filter(isOpen)];
  const first = shown.find((r) => r.exists);
  /** `chosen` is what Enter opens. */
  return { text, setText, query, isPath, shown, first, chosen: isPath ? typed : first?.path };
}
