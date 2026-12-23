import { ChevronLeft, Folder, Pencil, Plus, Puzzle, Search, TriangleAlert, User } from "lucide-react";
import { type RefObject, useEffect, useState } from "react";
import { plural } from "@/lib/look";
import type { BlockView } from "@/types/BlockView";
import type { Origin } from "@/types/Origin";
import type { PieceView } from "@/types/PieceView";
import { PieceForm } from "./PieceForm";

export type Panel =
  | { mode: "list" }
  /** A piece chosen but not in the text yet. */
  | { mode: "insert"; block: BlockView; at: number }
  /** One that is already in the text. */
  | { mode: "adjust"; block: BlockView; at: number };

export const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function OriginTag({ origin }: { origin: Origin }) {
  return origin === "project" ? <span className="tag"><Folder />Del proyecto</span> : <span className="tag"><User />Personal</span>;
}

export function PiecePanel({ pieces, panel, search, disabled, onPick, onChange, onInsert, onCancel, onRemove, onDone, onEdit, onNew, onDrag }: {
  pieces: PieceView[];
  panel: Panel;
  search: RefObject<HTMLInputElement | null>;
  disabled: boolean;
  onPick: (name: string) => void;
  onChange: (values: BlockView["values"]) => void;
  onInsert: () => void;
  onCancel: () => void;
  onRemove: () => void;
  onDone: () => void;
  onEdit: (piece: PieceView) => void;
  onNew: () => void;
  onDrag: (name: string, e: React.PointerEvent) => void;
}) {
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const words = plain(query).split(/\s+/).filter(Boolean);
  const active = pieces.filter((p) => !p.overridden);
  /** The project has its own version of a personal piece. */
  const replaces = (name: string) => pieces.some((p) => p.overridden && p.name === name);
  const rank = (p: PieceView) => (words.every((w) => plain(p.name).includes(w)) ? 0 : 1);
  const found = active.filter((p) => words.every((w) => plain(`${p.name} ${p.description}`).includes(w))).sort((a, b) => rank(a) - rank(b));
  const chosen = panel.mode === "list" ? undefined : active.find((p) => p.name === panel.block.piece);
  useEffect(() => setCursor(0), [query]);
  useEffect(() => {
    if (panel.mode === "list") setQuery("");
  }, [panel.mode]);

  if (panel.mode === "adjust") {
    const uses = chosen?.uses.filter((u) => u.kind === "prompt").length ?? 0;
    return (
      <>
        <header className="border-b border-line p-3">
          <button type="button" className="flex h-9 items-center gap-2 font-[550] text-soft hover:text-ink" onClick={onDone}><ChevronLeft className="size-4" />Todas las piezas</button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <div className="flex flex-wrap items-center gap-2"><Puzzle className="size-4 shrink-0 text-piece" /><h2 className="title flex-1 whitespace-nowrap">{panel.block.piece}</h2>{chosen && <OriginTag origin={chosen.origin} />}</div>
          {chosen ? (
            <p className="mt-1.5 mb-4 text-[13px] text-soft">
              {chosen.description}. {uses > 0 && `La ${uses === 1 ? "usa" : "usan"} ${plural(uses, "prompt")}.`}{" "}
              <button type="button" className="plain-link inline-flex items-center gap-1 text-brand" onClick={() => onEdit(chosen)}><Pencil className="size-3" />Editar la pieza</button>
            </p>
          ) : <p className="mt-1.5 mb-4 text-[13px] text-soft">Esta pieza no existe en tus cuadernos.</p>}
          {replaces(panel.block.piece) && <p className="-mt-2.5 mb-4 text-[13px] text-brand">También tienes una personal con este nombre. Aquí se usa la del proyecto.</p>}
          <Errors block={panel.block} />
          {chosen && <PieceForm key={panel.at} options={chosen.options} values={panel.block.values} onChange={onChange} />}
        </div>
        <footer className="flex gap-2 border-t border-line p-3">
          <button type="button" className="btn plain text-error" onClick={onRemove}>Quitar</button>
          <button type="button" className="btn primary flex-1" onClick={onDone}>Listo</button>
        </footer>
      </>
    );
  }

  const pick = (p: PieceView | undefined) => p && !p.errors.length && !disabled && onPick(p.name);
  return (
    <>
      <header className="border-b border-line p-3">
        <label className="field-box">
          <Search className="size-4 shrink-0" aria-hidden />
          <input ref={search} className="selectable min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-soft" value={query} placeholder="Buscar pieza" aria-label="Buscar pieza" onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") setCursor((c) => Math.min(found.length - 1, c + 1));
              else if (e.key === "ArrowUp") setCursor((c) => Math.max(0, c - 1));
              else if (e.key === "Enter") pick(found[cursor]);
              else return;
              e.preventDefault();
            }} />
          <kbd>{panel.mode === "insert" || query ? "Esc" : "/"}</kbd>
        </label>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <ul className="p-2" aria-label="Piezas">
          {(panel.mode === "insert" && !query ? found.filter((p) => p === chosen) : found).map((p, i) => (
            <li key={`${p.origin}/${p.name}`} className="group relative">
              <button type="button" className="piece-row" aria-current={panel.mode === "insert" ? p === chosen : query !== "" && i === cursor} disabled={disabled}
                onClick={() => (p.errors.length ? onEdit(p) : pick(p))} onPointerDown={(e) => !p.errors.length && onDrag(p.name, e)}>
                <Puzzle className="mt-0.5 size-4 shrink-0 text-piece" />
                <span className="min-w-0 flex-[1_1_125px]"><b className="[overflow-wrap:anywhere]">{p.name}</b><small className="block">{p.errors.length ? "Tiene errores. Tócala para corregirla." : p.description}</small>{replaces(p.name) && <small className="block text-brand">Se usa esta, no la personal</small>}</span>
                {p.errors.length ? <span className="tag error"><TriangleAlert />Con errores</span> : <OriginTag origin={p.origin} />}
              </button>
            </li>
          ))}
          {!found.length && <li className="px-2.5 py-2 text-soft">Ninguna pieza se llama así.</li>}
        </ul>
        {panel.mode === "insert" && chosen && (
          <div className="border-t border-line p-4">
            <h2 className="heading mb-3">Opciones de {chosen.name}</h2>
            <PieceForm key={chosen.name} options={chosen.options} values={panel.block.values} onChange={onChange} />
          </div>
        )}
      </div>
      <footer className="flex items-center gap-2 border-t border-line p-3">
        {panel.mode === "insert" ? (
          <>
            <button type="button" className="btn plain" onClick={onCancel}>Cancelar</button>
            <button type="button" className="btn primary flex-1" onClick={onInsert}>Insertar pieza</button>
          </>
        ) : (
          <>
            <small className="flex-1">Toca una para insertarla donde está el cursor, o arrástrala.</small>
            <button type="button" className="btn plain h-8! px-2!" onClick={onNew}><Plus className="size-4" />Nueva</button>
          </>
        )}
      </footer>
    </>
  );
}

function Errors({ block }: { block: BlockView }) {
  if (!block.errors.length) return null;
  return (
    <div className="mb-4 rounded-[9px] bg-error-soft px-3 py-2 text-[13px] text-error">
      {block.errors.map((e, i) => <p key={i}>{e.piece ? `En la pieza ${e.piece}: ` : ""}{e.message} {e.fix}</p>)}
    </div>
  );
}
