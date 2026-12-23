// What the logbook's screens need to know about its rows. Reading and writing the file is the core's job.
import type { LogField } from "@/types/LogField";
import type { LogRow } from "@/types/LogRow";
import type { PromptRef } from "@/types/PromptRef";
import type { UsedPrompt } from "@/types/UsedPrompt";

export const cell = (row: LogRow, field: LogField) => row.cells[field] ?? "";

/** Without Markdown's marks: `código` and [enlaces](a.md) lose what is around them. */
export const plain = (text: string) => text.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/`([^`]*)`/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1");

const simple = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Every word, in any cell and in any order. */
export function matches(row: LogRow, query: string): boolean {
  const text = simple(Object.values(row.cells).map((c) => plain(c ?? "")).join(" "));
  return simple(query).split(/\s+/).every((word) => text.includes(word));
}

/** The text in three: before what was searched (all of it, or the first word it has), that, and the rest. If it is far, it starts near it. */
export function around(text: string, query: string): [string, string, string] {
  // Accents change the length only if they come separated.
  const all = text.normalize("NFC");
  const word = [query.trim(), ...query.trim().split(/\s+/)].find((w) => w && simple(all).includes(simple(w)));
  if (!word) return [all, "", ""];
  const at = simple(all).indexOf(simple(word));
  const before = at > 70 ? `…${all.slice(at - 50, at)}` : all.slice(0, at);
  return [before, all.slice(at, at + word.length), all.slice(at + word.length)];
}

/** «Hoy», «Ayer», «18 de diciembre». What is not a date stays as it was written. */
export function dayOf(text: string, now = new Date()): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return text || "Sin fecha";
  const day = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - day.getTime()) / 86_400_000);
  if (days === 0) return "Hoy";
  if (days === 1) return "Ayer";
  return day.toLocaleDateString("es-MX", { day: "numeric", month: "long", year: day.getFullYear() === now.getFullYear() ? undefined : "numeric" });
}

export const same = (a: PromptRef, b: PromptRef) => a.origin === b.origin && a.name === b.name;

/** The exact texts kept in this computer for a row's prompts: those of its day, or all if that day has none. */
export function copiesOf(row: LogRow, used: UsedPrompt[]): UsedPrompt[] {
  const mine = used.filter((u) => {
    const m = /^\d{4}-\d{2}-\d{2}-\d{4}-(.+)$/.exec(u.file);
    return row.prompts.some((p) => p.origin === u.origin && (m?.[1] === p.name || m?.[1]?.replace(/-\d+$/, "") === p.name));
  });
  const today = mine.filter((u) => u.file.startsWith(`${cell(row, "date")}-`));
  return today.length ? today : mine;
}

/** What is new in a row, between what stays the same before and after. */
export function added(before: string, after: string): [string, string, string] {
  let start = 0;
  while (start < before.length && before[start] === after[start]) start++;
  let end = 0;
  while (end < before.length - start && before.at(-1 - end) === after.at(-1 - end)) end++;
  return [after.slice(0, start), after.slice(start, after.length - end), after.slice(after.length - end)];
}
