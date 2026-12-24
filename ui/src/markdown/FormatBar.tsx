// One bar for whatever is being written.
import { Bold, Code, Italic, Link, List, ListChecks, ListOrdered, type LucideIcon, Quote, Redo2, SquareCode, Table, Undo2 } from "lucide-react";
import type { StateCommand } from "@codemirror/state";
import { useCallback, useSyncExternalStore } from "react";
import type { Target } from "./editor.ts";
import { type Block, formatAt, insertCode, insertTable, link, setBlock, type Sign, toggle } from "./format.ts";
import { cellIn, signCell } from "./table.ts";

const STYLES: [Block, string][] = [["", "Texto"], ["#", "Título"], ["##", "Subtítulo"], ["###", "Apartado"]];
const SIGNS: [Sign | "link", LucideIcon, string][] = [["**", Bold, "Negrita (Ctrl+B)"], ["*", Italic, "Cursiva (Ctrl+I)"], ["`", Code, "Código o nombre de archivo (Ctrl+E)"], ["link", Link, "Enlace (Ctrl+K)"]];
const LISTS: [Block, LucideIcon, string][] = [["-", List, "Lista"], ["1.", ListOrdered, "Lista con números"], ["- [ ]", ListChecks, "Lista de pendientes"], [">", Quote, "Cita"]];
const never = () => () => {};

export function FormatBar({ target, exact, onExact }: { target: Target | null; exact?: boolean; onExact?: (on: boolean) => void }) {
  // A text, so it only draws again when it says something else.
  const now = useSyncExternalStore(target?.watch ?? never, () => {
    if (!target) return "off";
    if (cellIn(target.view)) return "cell";
    const { block, signs } = formatAt(target.view.state);
    return JSON.stringify([block, signs]);
  });
  const run = useCallback((command: StateCommand) => {
    if (!target) return;
    command(target.view);
    target.view.focus();
  }, [target]);
  const off = exact || now === "off";
  const cell = now === "cell";
  const [block, signs] = off || cell ? ["" as Block, [] as string[]] : (JSON.parse(now) as [Block, string[]]);
  const button = (key: string, Icon: LucideIcon, label: string, act: () => void, disabled = off, on?: boolean) => (
    // Pressing it must not take the cursor out of the text.
    <button type="button" key={key} data-key={key} title={label} aria-label={label} aria-pressed={on} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={act}><Icon className="size-4" /></button>
  );
  const sign = (s: Sign | "link") => {
    const inCell = target && cellIn(target.view);
    if (inCell) signCell(inCell, s);
    else run(s === "link" ? link : toggle(s));
  };
  return (
    <div className="md-bar" role="toolbar" aria-label="Formato">
      <select aria-label="Estilo del párrafo" disabled={off || cell} value={STYLES.some(([s]) => s === block) ? block : ""} onChange={(e) => run(setBlock(e.target.value as Block))}>
        {STYLES.map(([s, name]) => <option key={s} value={s}>{name}</option>)}
      </select>
      <i />
      {SIGNS.map(([s, Icon, label]) => button(s, Icon, label, () => sign(s), off, s === "link" ? undefined : signs.includes(s)))}
      <i />
      {LISTS.map(([b, Icon, label]) => button(b, Icon, label, () => run(setBlock(b)), off || cell, b === block))}
      {button("table", Table, "Tabla", () => run(insertTable), off || cell)}
      {button("fence", SquareCode, "Bloque de código", () => run(insertCode), off || cell)}
      <i />
      {button("undo", Undo2, "Deshacer (Ctrl+Z)", () => target?.undo(), !target)}
      {button("redo", Redo2, "Rehacer (Ctrl+Shift+Z)", () => target?.redo(), !target)}
      {onExact && <button type="button" className="as-text" aria-pressed={exact} title="Con los símbolos de Markdown, tal como se guarda" onClick={() => onExact(!exact)}>Texto exacto</button>}
    </div>
  );
}
