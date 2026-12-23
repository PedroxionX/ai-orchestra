// What the user is changing in the index, before saving it.
import type { IndexView } from "../types/IndexView.ts";
import type { Zone } from "../types/Zone.ts";
import type { ZoneReview } from "../types/ZoneReview.ts";

export interface Draft {
  /** The index as it was when the first change was made. */
  base: IndexView;
  zones: Zone[];
}

export const EMPTY: Zone = { task: "", enter: "", read: [], test: "", limit: "", extra: "", raw: "", detected: false, from_agent: false };

export const splitPaths = (text: string) => text.split(",").map((p) => p.trim()).filter(Boolean);

export type PartState = "same" | "changed" | "removed";
export interface Part {
  text: string;
  state: PartState;
  /** Which task it is, among the ones that stay. */
  zone: number | null;
}

/** The whole file, part by part, with what changes. What is removed stays where it was, crossed out. */
export function parts(index: IndexView, zones: Zone[], reviews: ZoneReview[]): Part[] {
  const list: Part[] = index.head ? [{ text: index.head, state: "same", zone: null }] : [];
  const kept = new Set(zones.map((z) => z.raw));
  const gone = index.zones.map((z, i) => ({ raw: z.raw, i })).filter((z) => !kept.has(z.raw));
  const at = (raw: string) => index.zones.findIndex((z) => z.raw === raw);
  const takeGone = (before: number) => {
    while (gone[0] && gone[0].i < before) list.push({ text: gone.shift()?.raw ?? "", state: "removed", zone: null });
  };
  zones.forEach((z, n) => {
    takeGone(z.raw ? at(z.raw) : Infinity);
    const text = reviews[n]?.text ?? z.raw;
    list.push({ text, state: text === z.raw ? "same" : "changed", zone: n });
  });
  takeGone(Infinity);
  if (!zones.length) list.push({ text: index.when_empty, state: index.zones.length ? "changed" : "same", zone: null });
  return list;
}

/** Exactly what the file has, or will have. */
export const wholeText = (list: Part[]) => `${list.filter((p) => p.state !== "removed").map((p) => p.text).join("\n\n")}\n`;
