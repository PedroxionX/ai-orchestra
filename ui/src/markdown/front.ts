// What a piece or a prompt says about itself, between two `+++`. Only to show it: the core is who understands it.

export interface Front {
  /** Where the text starts. */
  end: number;
  data: Field[];
  options: { name: string; fields: Field[] }[];
}
export interface Field {
  key: string;
  value: string;
}

/** `null` if there is none. If any line is not understood, `data` and `options` are empty: better as it is written than incomplete. */
export function readFront(text: string): Front | null {
  const whole = /^\+\+\+[ \t]*\n(?:([\s\S]*?)\n)?\+\+\+[ \t]*(?=\n|$)/.exec(text);
  if (!whole) return null;
  const front: Front = { end: whole[0].length, data: [], options: [] };
  const raw: Front = { ...front, data: [], options: [] };
  let into = front.data;
  let rest = whole[1] ?? "";
  while (rest) {
    const blank = /^[ \t]*(?:\n|$)/.exec(rest);
    const section = /^\[opciones\.([\w-]+)\][ \t]*(?:\n|$)/.exec(rest);
    const field = /^([\w-]+)[ \t]*=[ \t]*("""[\s\S]*?"""|"(?:[^"\\\n]|\\.)*"|'[^'\n]*'|\[(?:[^\]"]|"(?:[^"\\\n]|\\.)*")*\]|[\w.+-]+)[ \t]*(?:\n|$)/.exec(rest);
    const found = blank ?? section ?? field;
    if (!found?.[0]) return raw;
    if (section) front.options.push({ name: section[1] ?? "", fields: (into = []) });
    if (field && into.some((f) => f.key === field[1])) return raw;
    if (field) into.push({ key: field[1] ?? "", value: plain(field[2] ?? "") });
    rest = rest.slice(found[0].length);
  }
  return front;
}

function plain(value: string): string {
  if (value.startsWith('"""')) return value.slice(3, -3).trim();
  if (value.startsWith("[")) return [...value.matchAll(/"((?:[^"\\\n]|\\.)*)"|([\w.+-]+)/g)].map((m) => unescape(m[1] ?? m[2] ?? "")).join(", ");
  return value.startsWith('"') ? unescape(value.slice(1, -1)) : value.startsWith("'") ? value.slice(1, -1) : value === "true" ? "sí" : value === "false" ? "no" : value;
}
const unescape = (s: string) => s.replace(/\\(["\\])/g, "$1").replaceAll("\\n", " ");
