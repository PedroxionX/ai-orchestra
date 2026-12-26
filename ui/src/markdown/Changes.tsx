// What changes in a text, in a single column: what leaves, and in its place what comes in.
import { useMemo, useState } from "react";
import { Markdown } from "@/components/Markdown";
import { plural } from "@/lib/look";
import type { Stretch } from "@/types/Stretch";
import { unified } from "./unified.ts";

/** What is shown around each change, and how many equal lines are worth hiding. */
const AROUND = 2;
const MANY = 6;
const NO_TARGETS = {};
const nothing = () => {};
const textOf = (list: Stretch[]) => list.map((s) => s.text).join("");
const NAMES = { same: undefined, del: "Sale", add: "Entra" };

export function Changes({ before, after, whole = false, exact = false }: {
  before: Stretch[] | null;
  after: Stretch[];
  /** With all that stays the same. */
  whole?: boolean;
  /** As it is written: it isn't a text to read. */
  exact?: boolean;
}) {
  const groups = useMemo(() => unified(before && textOf(before), textOf(after)), [before, after]);
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  return (
    <div className="changes selectable">
      {groups.map((g, i) => {
        const [start, end] = [i > 0 ? AROUND : 0, g.units.length - (i < groups.length - 1 ? AROUND : 0)];
        const hidden = g.kind === "same" && groups.length > 1 && !whole && !open.has(i) ? g.units.slice(start, end) : [];
        const lines = hidden.join("\n").split("\n").length;
        if (!hidden.length || lines < MANY) return <Block key={i} kind={g.kind} units={g.units} exact={exact} />;
        return (
          <div key={i}>
            <Block kind="same" units={g.units.slice(0, start)} exact={exact} />
            <button type="button" className="changes-more" onClick={() => setOpen(new Set([...open, i]))}>Ver {plural(lines, "línea igual", "líneas iguales")}</button>
            <Block kind="same" units={g.units.slice(end)} exact={exact} />
          </div>
        );
      })}
    </div>
  );
}

function Block({ kind, units, exact }: { kind: "same" | "del" | "add"; units: string[]; exact: boolean }) {
  if (!units.some((u) => u.trim())) return null;
  const front = /^(\+\+\+|---)\n/.test(units[0] ?? "") ? units[0] : null;
  const rest = (front ? units.slice(1) : units).join("\n");
  if (exact) return <div className={kind} role={kind === "same" ? undefined : "group"} aria-label={NAMES[kind]}><pre className="exact">{units.join("\n")}</pre></div>;
  return (
    <div className={kind} role={kind === "same" ? undefined : "group"} aria-label={NAMES[kind]}>
      {front && <pre className="exact">{front}</pre>}
      {rest.trim() && <Markdown text={rest} targets={NO_TARGETS} onOpen={nothing} compact />}
    </div>
  );
}
