// The editor draws without React, so its icons are drawn once and kept as text.
import { ChevronRight, GripVertical, type LucideIcon, Maximize2, PackageOpen, Plus, Puzzle, SlidersHorizontal, X } from "lucide-react";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { PURPOSE_ICONS } from "./purpose";

const drawn = new Map<LucideIcon, string>();
{
  const all = [...new Set([...PURPOSE_ICONS, Puzzle, ChevronRight, Plus, GripVertical, Maximize2, SlidersHorizontal, PackageOpen, X])];
  const host = document.createElement("div");
  const root = createRoot(host);
  flushSync(() => root.render(all.map((Icon, key) => createElement(Icon, { key, "aria-hidden": true }))));
  all.forEach((Icon, i) => void drawn.set(Icon, host.children[i]?.outerHTML ?? ""));
  root.unmount();
}
export const icon = (Icon: LucideIcon) => drawn.get(Icon) ?? "";
