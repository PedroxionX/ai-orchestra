// What a code file declares, as a tree. Picking something goes to its line.
import { ChevronRight, KeyRound, Lock, LockOpen } from "lucide-react";
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { useCore } from "@/lib/core";
import { useLoaded } from "@/lib/hooks";
import { toneStyle } from "@/lib/look";
import type { Project } from "@/lib/project";
import { describe, KINDS, type Row, visible } from "@/lib/structure";
import type { Visibility } from "@/types/Visibility";

/** What was being looked at. It outlives the panel: reading the file and coming back finds it the same. */
export interface Outline {
  tab: "structure" | "details";
  at: { path: string; line: number } | null;
  /** By file, the ones that were closed. */
  closed: ReadonlyMap<string, ReadonlySet<string>>;
}
export const NOTHING_SEEN: Outline = { tab: "structure", at: null, closed: new Map() };

const LOCKS: Record<Visibility, [typeof Lock, string]> = { publico: [LockOpen, "var(--ok)"], paquete: [KeyRound, "var(--ochre)"], protegido: [KeyRound, "var(--ochre)"], privado: [Lock, "var(--error)"] };
const OPEN: ReadonlySet<string> = new Set();

export function StructureTree({ project, path, outline, onOutline, onPick }: { project: Project; path: string; outline: Outline; onOutline: (next: Partial<Outline>) => void; onPick: (line: number) => void }) {
  const core = useCore();
  const host = useRef<HTMLDivElement>(null);
  const { data, error } = useLoaded(() => core.structure(path), path, [project]);
  const closed = outline.closed.get(path) ?? OPEN;
  const rows = useMemo(() => visible(data?.symbols ?? [], closed), [data, closed]);
  const line = outline.at?.path === path ? outline.at.line : null;
  /** Where the arrow keys are. */
  const [focus, setFocus] = useState<string | null>(null);
  const current = rows.find((r) => r.key === focus) ?? rows.find((r) => r.symbol.line === line) ?? rows[0];
  const loaded = data !== null;
  useEffect(() => {
    if (loaded) host.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }, [loaded]);

  const fold = (row: Row, close: boolean) => {
    const next = new Set(closed);
    if (close) next.add(row.key);
    else next.delete(row.key);
    onOutline({ closed: new Map(outline.closed).set(path, next) });
  };
  const move = (row: Row | undefined) => {
    if (!row) return;
    setFocus(row.key);
    host.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(row.key)}"]`)?.focus();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const i = rows.findIndex((r) => r.key === current?.key);
    const row = rows[i];
    if (!row) return;
    const parent = row.symbol.children.length > 0;
    const open = parent && !closed.has(row.key);
    if (e.key === "ArrowDown") move(rows[i + 1]);
    else if (e.key === "ArrowUp") move(rows[i - 1]);
    else if (e.key === "Home") move(rows[0]);
    else if (e.key === "End") move(rows.at(-1));
    else if (e.key === "ArrowRight") open ? move(rows[i + 1]) : parent && fold(row, false);
    else if (e.key === "ArrowLeft") open ? fold(row, true) : move(rows.slice(0, i).findLast((r) => r.depth < row.depth));
    else return;
    e.preventDefault();
  };

  if (error) return <p className="structure px-4! py-3.5! text-soft">{error}</p>;
  if (data && !data.symbols.length) return <p className="structure px-4! py-3.5! text-soft">Este archivo no declara clases, funciones ni valores.</p>;
  return (
    <div ref={host} className="structure" role="tree" aria-label="Estructura" onKeyDown={onKeyDown}>
      {rows.map((row) => {
        const { symbol, depth, key } = row;
        const [letter, tone] = KINDS[symbol.kind];
        const [Icon, color] = symbol.visibility ? LOCKS[symbol.visibility] : [];
        const parent = symbol.children.length > 0;
        return (
          <button type="button" key={key} data-row={key} role="treeitem" aria-level={depth + 1} aria-expanded={parent ? !closed.has(key) : undefined} aria-current={symbol.line === line} aria-label={describe(symbol)} title={describe(symbol)}
            className="symbol" style={{ paddingLeft: depth * 20 }} tabIndex={key === current?.key ? 0 : -1} onFocus={() => setFocus(key)}
            onClick={(e) => (parent && (e.target as Element).closest(".fold") ? fold(row, !closed.has(key)) : onPick(symbol.line))}>
            <span className="fold">{parent && <ChevronRight />}</span>
            <i style={toneStyle(tone)} aria-hidden>{letter}</i>
            {Icon && <Icon style={{ color }} aria-hidden />}
            <span>{symbol.label}</span>
          </button>
        );
      })}
      {data?.cut && <p className="px-3 py-2 text-soft">Hay más: solo salen las primeras 2,000.</p>}
    </div>
  );
}
