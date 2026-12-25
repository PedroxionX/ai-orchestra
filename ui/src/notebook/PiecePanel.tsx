import { ChevronLeft, Folder, Pencil, PencilLine, Plus, Puzzle, Search, TriangleAlert, User } from "lucide-react";
import { type RefObject, useEffect, useId, useState } from "react";
import { plural } from "@/lib/look";
import { plain, wordsOf } from "@/lib/words";
import { Sheet } from "@/phone/parts";
import { useOnPhone } from "@/phone/screens";
import type { BlockView } from "@/types/BlockView";
import type { OfferedPiece } from "@/types/OfferedPiece";
import type { Origin } from "@/types/Origin";
import type { PieceView } from "@/types/PieceView";
import type { Own } from "./blocks";
import { PieceForm } from "./PieceForm";
import { Purpose, PurposePicker, purposeIcon, purposeOrder } from "./purpose";

export type Panel =
  | { mode: "list" }
  /** A piece chosen but not in the text yet. */
  | { mode: "insert"; block: BlockView; at: number }
  /** One that is already in the text. */
  | { mode: "adjust"; block: BlockView; at: number }
  /** One that exists only in this prompt. */
  | { mode: "own"; at: number };

export function OriginTag({ origin }: { origin: Origin }) {
  return origin === "project" ? <span className="tag"><Folder />Del proyecto</span> : <span className="tag"><User />Personal</span>;
}

export function PiecePanel({ pieces, offered, panel, own, search, disabled, onPick, onChange, onInsert, onCancel, onRemove, onDone, onEdit, onOwn, onNewOwn, onLocal, onSave, onDrag, onOffered }: {
  pieces: PieceView[];
  /** Pieces that came with a later version than the notebook. */
  offered: OfferedPiece[];
  onOffered: (add: boolean) => void;
  panel: Panel;
  /** The one being adjusted, if it exists only in this prompt. */
  own: Own | null;
  search: RefObject<HTMLInputElement | null>;
  disabled: boolean;
  onPick: (name: string) => void;
  onChange: (values: BlockView["values"]) => void;
  onInsert: () => void;
  onCancel: () => void;
  onRemove: () => void;
  onDone: () => void;
  onEdit: (piece: PieceView) => void;
  onOwn: (own: Own) => void;
  onNewOwn: () => void;
  /** Turns the one being adjusted into one of this prompt only. `null` while it cannot. */
  onLocal: (() => void) | null;
  onSave: () => void;
  onDrag: (name: string, e: React.PointerEvent) => void;
}) {
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const words = wordsOf(query);
  const active = pieces.filter((p) => !p.overridden);
  /** The project has its own version of a personal piece. */
  const replaces = (name: string) => pieces.some((p) => p.overridden && p.name === name);
  const rank = (p: PieceView) => (words.every((w) => plain(p.name).includes(w)) ? 0 : 1);
  const matches = active.filter((p) => words.every((w) => plain(`${p.name} ${p.description} ${p.purpose ?? ""}`).includes(w)));
  // Together by what they are. While searching, the best match goes first.
  const best = (p: PieceView) => Math.min(...matches.filter((o) => o.purpose === p.purpose).map(rank));
  const found = matches.sort((a, b) => best(a) - best(b) || purposeOrder(a.purpose) - purposeOrder(b.purpose) || (a.purpose ?? "").localeCompare(b.purpose ?? "") || rank(a) - rank(b));
  const chosen = panel.mode === "insert" || panel.mode === "adjust" ? active.find((p) => p.name === panel.block.piece) : undefined;
  useEffect(() => setCursor(0), [query]);
  useEffect(() => {
    if (panel.mode === "list") setQuery("");
  }, [panel.mode]);

  const phone = useOnPhone();
  const back = (
    <header className="border-b border-line p-3">
      <button type="button" className="flex h-9 items-center gap-2 font-[550] text-soft hover:text-ink" onClick={onDone}><ChevronLeft className="size-4" />Todas las piezas</button>
    </header>
  );
  const remove = <button type="button" className="btn plain text-error" onClick={onRemove}>Quitar</button>;
  const done = <button type="button" className="btn primary" onClick={onDone}>Listo</button>;
  if (panel.mode === "own" && own) {
    const what = (
      <>
          <div>
            <TitleField key={panel.at} value={own.title} onChange={(title) => onOwn({ ...own, title })} />
          </div>
          <PurposePicker key={panel.at} value={own.purpose} onChange={(purpose) => onOwn({ ...own, purpose })} />
          <p className="text-[13px] text-soft">Solo existe en este prompt. El agente la recibe como <code>{`<${own.purpose}>`}</code></p>
      </>
    );
    const keep = <button type="button" className="btn wrap w-full" disabled={!own.text.trim()} onClick={onSave}><Puzzle className="size-4 shrink-0" />Guardar para usarla en otros prompts</button>;
    if (phone) return <Sheet key={panel.at} label="Pieza" head={<><Named name={own.title || "Pieza de este prompt"} about="Su texto se escribe atrás" />{done}</>} onClose={onDone}><div className="space-y-4">{what}{keep}{remove}</div></Sheet>;
    return (
      <>
        {back}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">{what}</div>
        <footer className="flex flex-wrap gap-2 border-t border-line p-3">
          {keep}
          {remove}
          <button type="button" className="btn primary flex-1" onClick={onDone}>Listo</button>
        </footer>
      </>
    );
  }

  if (panel.mode === "adjust") {
    const local = chosen && (
            <div className="mt-5">
              <button type="button" className="btn wrap" disabled={!onLocal} onClick={() => onLocal?.()}><PencilLine className="size-4 shrink-0" />Cambiar solo en este prompt</button>
              <small className="mt-1.5 block">Se vuelve una pieza propia, con su texto a la vista. La original no cambia.</small>
            </div>
    );
    const form = chosen && chosen.options.length > 0 && <PieceForm key={panel.at} options={chosen.options} values={panel.block.values} onChange={onChange} />;
    if (phone) {
      return (
        <Sheet key={panel.at} label={`Pieza ${panel.block.piece ?? ""}`} head={<><Named name={panel.block.piece ?? ""} about="Los cambios se ven atrás" />{done}</>} onClose={onDone}>
          <Errors block={panel.block} />
          {!chosen && <p className="text-soft">Esta pieza no existe en tus cuadernos.</p>}
          {form}{local}<div className="mt-5">{remove}</div>
        </Sheet>
      );
    }
    const Icon = purposeIcon(chosen?.purpose ?? null);
    const uses = chosen?.uses.filter((u) => u.kind === "prompt").length ?? 0;
    return (
      <>
        {back}
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <div className="flex flex-wrap items-center gap-2" data-purpose={chosen?.purpose}><Icon className="size-4 shrink-0 text-piece" /><h2 className="title flex-1 whitespace-nowrap">{panel.block.piece}</h2>{chosen && <OriginTag origin={chosen.origin} />}</div>
          {chosen ? (
            <p className="mt-1.5 mb-4 text-[13px] text-soft">
              <span className="mb-1 block">{chosen.purpose ? <Purpose of={chosen.purpose} /> : "Todavía no dice qué es. Puedes decirlo al editarla."}</span>
              {chosen.description}. {chosen.showcase && "Lo que haga el agente se ve en Propuestas, en Mockups. "} {uses > 0 && `La ${uses === 1 ? "usa" : "usan"} ${plural(uses, "prompt")}.`}{" "}
              <button type="button" className="plain-link inline-flex items-center gap-1 text-brand" onClick={() => onEdit(chosen)}><Pencil className="size-3" />Editar la pieza</button>
            </p>
          ) : <p className="mt-1.5 mb-4 text-[13px] text-soft">Esta pieza no existe en tus cuadernos.</p>}
          {panel.block.piece && replaces(panel.block.piece) && <p className="-mt-2.5 mb-4 text-[13px] text-brand">También tienes una personal con este nombre. Aquí se usa la del proyecto.</p>}
          <Errors block={panel.block} />
          {form}
          {local}
        </div>
        <footer className="flex gap-2 border-t border-line p-3">
          {remove}
          <button type="button" className="btn primary flex-1" onClick={onDone}>Listo</button>
        </footer>
      </>
    );
  }

  if (phone && panel.mode === "insert") {
    return (
      <Sheet label={`Pieza ${panel.block.piece ?? ""}`} head={<><Named name={panel.block.piece ?? ""} about="Todavía no está en el prompt" /><button type="button" className="btn primary" onClick={onInsert}>Insertar</button></>} onClose={onCancel}>
        <Errors block={panel.block} />
        {chosen && <><p className="mb-4 text-soft">{chosen.description}.</p><PieceForm key={chosen.name} options={chosen.options} values={panel.block.values} onChange={onChange} /></>}
      </Sheet>
    );
  }

  const pick = (p: PieceView | undefined) => p && !p.errors.length && !disabled && onPick(p.name);
  const find = (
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
          {!phone && <kbd>{panel.mode === "insert" || query ? "Esc" : "/"}</kbd>}
        </label>
  );
  const list = (
      <>
        {panel.mode !== "insert" && (
          <button type="button" className="new-own" disabled={disabled} onClick={onNewOwn}>
            <PencilLine className="mt-0.5 size-4 shrink-0" /><span><b>Escribir una pieza aquí</b><small className="block">Tú dices qué es y qué dice. Sin campos.</small></span>
          </button>
        )}
        {panel.mode === "list" && !query && offered.length > 0 && (
          <section className="border-b border-line bg-brand-soft px-4 py-3" aria-label="Piezas nuevas">
            <b>{offered.length === 1 ? "Hay una pieza nueva" : `Hay ${offered.length} piezas nuevas`}</b>
            <ul className="mt-1 space-y-0.5 text-[13px]">{offered.map((p) => <li key={p.name}><b className="font-[550]">{p.name}:</b> {p.description}</li>)}</ul>
            <small className="mt-1.5 block">Vienen con la aplicación y no están en tu cuaderno. Las tuyas no cambian.</small>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button type="button" className="btn primary" onClick={() => onOffered(true)}><Plus className="size-4" />{offered.length === 1 ? "Agregarla" : "Agregarlas"}</button>
              <button type="button" className="btn plain" onClick={() => onOffered(false)}>No, gracias</button>
            </div>
          </section>
        )}
        <ul className="p-2" aria-label="Piezas">
          {(panel.mode === "insert" && !query ? found.filter((p) => p === chosen) : found).map((p, i, list) => (
            <li key={`${p.origin}/${p.name}`} data-purpose={p.purpose}>
              {panel.mode !== "insert" && (i === 0 || list[i - 1]?.purpose !== p.purpose) && <h3 className="px-2.5 pt-2.5 pb-1">{p.purpose ? <Purpose of={p.purpose} /> : <span className="purpose">No dicen qué son</span>}</h3>}
              <button type="button" className="piece-row" aria-current={panel.mode === "insert" ? p === chosen : query !== "" && i === cursor} disabled={disabled}
                onClick={() => (p.errors.length ? onEdit(p) : pick(p))} onPointerDown={(e) => !phone && !p.errors.length && onDrag(p.name, e)}>
                <Puzzle className="mt-0.5 size-4 shrink-0 text-piece" />
                <span className="min-w-0 flex-[1_1_125px]"><b className="[overflow-wrap:anywhere]">{p.name}</b><small className="block">{p.errors.length ? "Tiene errores. Tócala para corregirla." : p.description}</small>{replaces(p.name) && <small className="block text-brand">Se usa esta, no la personal</small>}</span>
                {p.errors.length ? <span className="tag error"><TriangleAlert />Con errores</span> : <OriginTag origin={p.origin} />}
              </button>
            </li>
          ))}
          {!found.length && <li className="px-2.5 py-2 text-soft">Ninguna pieza se llama así.</li>}
        </ul>
      </>
  );
  if (phone) return <Sheet label="Piezas" start={2} head={find} onClose={onCancel}><div className="-mx-4">{list}</div></Sheet>;
  return (
    <>
      <header className="border-b border-line p-3">{find}</header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {list}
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
          <small className="flex-1">Toca una para insertarla donde está el cursor, o arrástrala.</small>
        )}
      </footer>
    </>
  );
}

const Named = ({ name, about }: { name: string; about: string }) => <div className="min-w-0 flex-1"><b className="ellipsis block">{name}</b><small className="ellipsis block">{about}</small></div>;

function Errors({ block }: { block: BlockView }) {
  if (!block.errors.length) return null;
  return (
    <div className="mb-4 rounded-[9px] bg-error-soft px-3 py-2 text-[13px] text-error">
      {block.errors.map((e, i) => <p key={i}>{e.piece ? `En la pieza ${e.piece}: ` : ""}{e.message} {e.fix}</p>)}
    </div>
  );
}

/** What is written keeps the space at the end while typing; the file does not have it. */
function TitleField({ value, onChange }: { value: string; onChange: (title: string) => void }) {
  const id = useId();
  const [typed, setTyped] = useState(value);
  return (
    <>
      <label htmlFor={id} className="mb-1.5 flex items-baseline gap-1.5 text-[13px] font-semibold">Título<small className="font-normal">opcional</small></label>
      <input id={id} className="field selectable" value={typed.trim() === value ? typed : value} placeholder="Por ejemplo: Lo que ya intenté"
        onChange={(e) => {
          const text = e.target.value.replaceAll("`", "");
          setTyped(text);
          onChange(text);
        }} />
    </>
  );
}
