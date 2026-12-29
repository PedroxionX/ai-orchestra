// What the list of scripts says, without drawing it. Nothing here guesses what a script does: it is what a person wrote or what its file says.
import type { Script } from "../types/Script.ts";
import type { ScriptMark } from "../types/ScriptMark.ts";
import type { ScriptNote } from "../types/ScriptNote.ts";
import type { ScriptSource } from "../types/ScriptSource.ts";

export const MARKS: Record<ScriptMark, { name: string; about: string }> = {
  careful: { name: "Es delicado", about: "Puede borrar o cambiar algo que no se recupera. Desde aquí, un agente nunca lo corre." },
  stays_open: { name: "Se queda abierto", about: "No termina solo, como un servidor." },
  tests: { name: "Es de pruebas", about: "Corre las pruebas del proyecto." },
};

export const EMPTY: ScriptNote = { title: "", group: "", about: "", marks: [] };

export const titleOf = (s: Script) => s.note.title || s.name;

/** The line under its name, and whose words they are. */
export function saysOf(s: Script): { text: string; from: "person" | "file" | "order" } | null {
  const line = (t: string | null) => t?.split("\n").find((l) => l.trim())?.trim();
  const [person, file, order] = [line(s.note.about), line(s.comment), line(s.runs)];
  return person ? { text: person, from: "person" } : file ? { text: file, from: "file" } : order ? { text: order, from: "order" } : null;
}

export interface Shelf {
  name: string;
  /** The person made it. In the others, the name says where they come from. */
  own: boolean;
  scripts: Script[];
}

/** The groups of the person go first, by their name; the rest, by the file that has several or by their folder. */
export function shelves(all: readonly Script[]): Shelf[] {
  const found = new Map<string, Shelf>();
  for (const s of all) {
    const own = s.note.group !== "";
    const folder = s.file.includes("/") ? s.file.slice(0, s.file.lastIndexOf("/") + 1) : "";
    const name = own ? s.note.group : s.id === s.file ? folder || "Carpeta del proyecto" : s.file;
    const key = `${own ? "own" : "from"} ${name}`;
    const shelf = found.get(key) ?? { name, own, scripts: [] };
    shelf.scripts.push(s);
    found.set(key, shelf);
  }
  const [mine, rest] = [[...found.values()].filter((s) => s.own), [...found.values()].filter((s) => !s.own)];
  return [...mine.sort((a, b) => a.name.localeCompare(b.name, "es", { numeric: true })), ...rest];
}

export const groupsOf = (all: readonly Script[]) => shelves(all).filter((s) => s.own).map((s) => s.name);

/** Each line with its number in the file. The parts may be far from each other. */
export const linesOf = (parts: readonly ScriptSource[]) =>
  parts.flatMap((p) => p.text.replace(/\n$/, "").split("\n").map((text, n): [number, string] => [p.line + n, text]));

/** Whether there would be something to save. */
export const same = (a: ScriptNote, b: ScriptNote) =>
  a.title.trim() === b.title.trim() && a.group.trim() === b.group.trim() && a.about.trim() === b.about.trim() && [...a.marks].sort().join() === [...b.marks].sort().join();

export const turned = (marks: readonly ScriptMark[], mark: ScriptMark): ScriptMark[] => (marks.includes(mark) ? marks.filter((m) => m !== mark) : [...marks, mark]);
