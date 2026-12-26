// The order of the sections, and which ones are shown, as the person changes them.
import type { SectionChoice } from "@/types/SectionChoice";
import type { SectionId } from "@/types/SectionId";

/** One place before or after. At the ends it stays where it is. */
export function moved(all: readonly SectionChoice[], id: SectionId, by: 1 | -1): SectionChoice[] {
  const from = all.findIndex((s) => s.id === id);
  const to = from + by;
  const next = [...all];
  if (from < 0 || to < 0 || to >= all.length) return next;
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}

/** The project always stays: there must be somewhere to be. */
export const turned = (all: readonly SectionChoice[], id: SectionId, shown: boolean): SectionChoice[] => all.map((s) => (s.id === id && id !== "project" ? { ...s, shown } : s));

export const shows = (all: readonly SectionChoice[], id: SectionId) => all.some((s) => s.id === id && s.shown);
