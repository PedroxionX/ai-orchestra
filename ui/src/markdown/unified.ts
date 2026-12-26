// Both versions of a text as one, for a screen where they do not fit side by side.
export interface Group {
  kind: "same" | "del" | "add";
  /** Lines, or what would make no sense cut in half: a block of code, a table or the header of a file. */
  units: string[];
}

/** Comparing texts longer than this line by line would take too long. */
const MOST = 4_000_000;

export function units(text: string): string[] {
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
  const list: string[] = [];
  for (let i = 0; i < lines.length; ) {
    const line = lines[i] as string;
    const fence = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    let end = i + 1;
    if (i === 0 && (line === "+++" || line === "---") && lines.indexOf(line, 1) > 0) end = lines.indexOf(line, 1) + 1;
    else if (fence) {
      while (end < lines.length && !(lines[end]?.trim().startsWith(fence) && /^[`~]+$/.test(lines[end]?.trim() ?? ""))) end++;
      end = Math.min(lines.length, end + 1);
    } else if (line.startsWith("|")) while (lines[end]?.startsWith("|")) end++;
    list.push(lines.slice(i, end).join("\n"));
    i = end;
  }
  return list;
}

/** How many lines come in and how many leave. */
export function linesOf(groups: Group[]) {
  const count = (kind: Group["kind"]) => groups.filter((g) => g.kind === kind).flatMap((g) => g.units).reduce((n, u) => n + u.split("\n").length, 0);
  return { add: count("add"), del: count("del") };
}

export function unified(before: string | null, after: string): Group[] {
  const [a, b] = [before === null ? [] : units(before), units(after)];
  const groups: Group[] = [];
  const put = (kind: Group["kind"], list: string[]) => {
    if (!list.length) return;
    const last = groups.at(-1);
    if (last?.kind === kind) last.units.push(...list);
    else groups.push({ kind, units: [...list] });
  };
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const [x, y] = [a.slice(start, a.length - end), b.slice(start, b.length - end)];
  put("same", a.slice(0, start));
  if (x.length * y.length > MOST) {
    put("del", x);
    put("add", y);
  } else {
    // How much is the same from each pair of lines on.
    const w = y.length + 1;
    const same = new Uint32Array((x.length + 1) * w);
    for (let i = x.length - 1; i >= 0; i--) {
      for (let j = y.length - 1; j >= 0; j--) same[i * w + j] = x[i] === y[j] ? (same[(i + 1) * w + j + 1] as number) + 1 : Math.max(same[(i + 1) * w + j] as number, same[i * w + j + 1] as number);
    }
    let [i, j] = [0, 0];
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) {
        put("same", [x[i++] as string]);
        j++;
        // What leaves goes before what comes in its place.
      } else if (i < x.length && (j >= y.length || (same[(i + 1) * w + j] as number) >= (same[i * w + j + 1] as number))) put("del", [x[i++] as string]);
      else put("add", [y[j++] as string]);
    }
  }
  put("same", a.slice(a.length - end));
  return groups;
}
