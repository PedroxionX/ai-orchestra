// The project's BITACORA.md, to find what was done and with which prompt.
import { Check, ChevronDown, Clock, Copy, FileText, Pencil, Search, TriangleAlert } from "lucide-react";
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { Code } from "@/components/IssueList";
import { Markdown } from "@/components/Markdown";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { messageOf, useCore } from "@/lib/core";
import { copy, useLoaded } from "@/lib/hooks";
import { when } from "@/lib/when";
import { Body, Head, Row, Screen } from "@/phone/parts";
import type { FileContent } from "@/types/FileContent";
import type { LogbookView } from "@/types/LogbookView";
import type { LogChange } from "@/types/LogChange";
import type { LogField } from "@/types/LogField";
import type { LogRow } from "@/types/LogRow";
import type { LogTable } from "@/types/LogTable";
import type { PromptRef } from "@/types/PromptRef";
import type { PromptView } from "@/types/PromptView";
import type { UsedPrompt } from "@/types/UsedPrompt";
import { around, cell, copiesOf, dayOf, matches, plain, same } from "./logbook";

type Cells = Partial<Record<LogField, string>>;

interface Props {
  log: LogbookView;
  used: UsedPrompt[];
  prompts: PromptView[];
  hidden: boolean;
  /** The line of the chosen row. */
  selected: string | null;
  onSelect: (raw: string) => void;
  onOpenPrompt: (prompt: PromptRef) => void;
  onOpenFile: (path: string) => void;
  onNotice: (text: string) => void;
  /** After writing: how it is now, and the row to stay in. */
  onLog: (log: LogbookView, selected: string) => void;
  /** On a phone, which one is in sight: the list or the row. */
  at?: "list" | "row" | null;
  /** On a phone, what goes before the list. */
  above?: ReactNode;
}

/** Rows a phone shows before asking for the rest. */
const SOME = 12;

/** It stays mounted while hidden, so what was being written is not lost. */
export function Logbook({ log, used, prompts, hidden, selected, onSelect, onOpenPrompt, onOpenFile, onNotice, onLog, at, above }: Props) {
  const core = useCore();
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  /** What is being corrected, by the line it had. */
  const [edits, setEdits] = useState<ReadonlyMap<string, Cells>>(new Map());
  const { data: file } = useLoaded(async () => (log.exists ? await core.read(log.path) : null), log.path, [log]);
  const { table } = log;
  const rows = useMemo(() => table?.rows.filter((r) => matches(r, query)) ?? [], [table, query]);
  // One that changed outside is still the same row if it keeps its number.
  const last = useRef("");
  const row = table?.rows.find((r) => r.raw === selected) ?? table?.rows.find((r) => selected !== null && last.current !== "" && cell(r, "number") === last.current) ?? table?.rows[0];
  useEffect(() => {
    last.current = row ? cell(row, "number") : "";
  }, [row]);
  const edit = (raw: string, cells: Cells | null) => setEdits((all) => { const next = new Map(all); if (cells) next.set(raw, cells); else next.delete(raw); return next; });
  // Somebody else changed or removed the row that was being corrected.
  const lost = [...edits].filter(([raw, cells]) => Object.keys(cells).length > 0 && !table?.rows.some((r) => r.raw === raw));
  const frame = { style: hidden ? { visibility: "hidden" as const } : undefined, inert: hidden };
  const link = <button type="button" className="doc-link" onClick={() => onOpenFile(log.path)}>{log.path}</button>;

  const overwritten = lost.map(([raw, cells]) => (
              <div key={raw} className="notice" role="alert">
                <TriangleAlert /><p>Una fila que corregías cambió por fuera y no la toqué. Lo que escribiste: «{Object.values(cells).join(" / ")}»</p>
                <button type="button" className="btn" onClick={async () => onNotice((await copy(Object.values(cells).join("\n"))) ? "Texto copiado." : "No pude copiar el texto.")}>Copiar</button>
                <button type="button" className="btn plain" onClick={() => edit(raw, null)}>Descartar</button>
              </div>
            ));
  const side = table && row && (
            <Side key={row.raw} row={row} table={table} path={log.path} file={file} log={log} used={used} prompts={prompts} cells={edits.get(row.raw) ?? null} onEdit={(c) => edit(row.raw, c)} onOpenPrompt={onOpenPrompt} onOpenFile={onOpenFile} onNotice={onNotice}
              onSaved={async (raw) => {
                const now = await core.logbook();
                edit(row.raw, null);
                onLog(now, raw);
              }} />
  );
  const empty = !log.exists ? <p>Este proyecto todavía no tiene bitácora. Marca un prompt como usado y se crea <code>{log.path}</code> con su primera fila. Antes de escribir la ves completa.</p>
            : table ? <p>{link} todavía no tiene filas. Marca un prompt como usado para agregar la primera.</p>
            : <p><Code text={log.problem ?? ""} /> Mientras tanto solo {file ? <>muestro {link}</> : "la dejo como está"}.</p>;
  if (at !== undefined) {
    return (
      <>
        <Screen label="Cuaderno" hidden={hidden || at !== "list"}>
          <Body id="notebook">
            {above}
            <h2 className="phone-label">Bitácora</h2>
            {overwritten}
            {!table?.rows.length && <div className="text-soft">{empty}</div>}
            {table?.rows.slice(0, all ? undefined : SOME).map((r) => {
              const done = cell(r, "done");
              return <Row key={r.raw} icon={done ? Check : Clock} name={<span className="line-clamp-2">{done ? plain(done) : "Falta anotar qué se hizo"}</span>} about={dayOf(cell(r, "date"))} onClick={() => onSelect(r.raw)} />;
            })}
            {!all && (table?.rows.length ?? 0) > SOME && <button type="button" className="btn my-3 w-full" onClick={() => setAll(true)}>Ver las {table?.rows.length} filas</button>}
          </Body>
        </Screen>
        <Screen label="Fila" hidden={hidden || at !== "row"}>
          {row && <Head title={cell(row, "number") ? `Fila ${cell(row, "number")}` : "Fila"} sub={dayOf(cell(row, "date"))} />}
          <div className="wide-side">{side}</div>
        </Screen>
      </>
    );
  }

  if (!table || !table.rows.length) {
    return (
      <div {...frame}><div className="wide alone"><div className="wide-list"><section className="sheet">
        <header className="lead"><div>
          <h1>Bitácora</h1>
          {empty}
        </div></header>
        {!table && file && <div className="border-t border-line px-5 py-4"><Markdown text={file.text} targets={file.link_targets} onOpen={onOpenFile} /></div>}
      </section></div></div></div>
    );
  }

  const days = [...new Set(rows.map((r) => cell(r, "date")))];
  return (
    <div {...frame}>
      <div className="wide">
        <div className="wide-list">
          <section className="sheet" aria-label="Bitácora">
            <header className="lead"><div><h1>Bitácora</h1><p>Lo que has ido construyendo, tal como está en {link}. Lo más nuevo va arriba.</p></div></header>
            {overwritten}
            <div className="find px-5 pb-3.5"><label className="field-box"><Search className="size-4 shrink-0" /><input className="min-w-0 flex-1 bg-transparent text-ink outline-none" aria-label="Buscar en la bitácora" placeholder="Buscar por palabra, número o commit" value={query} onChange={(e) => setQuery(e.target.value)} /></label></div>
            {!rows.length && <p className="border-t border-line px-5 py-5 text-soft">Ninguna fila dice «{query.trim()}».</p>}
            {days.map((date) => (
              <div key={date}>
                <h2 className="day">{dayOf(date)}</h2>
                {rows.filter((r) => cell(r, "date") === date).map((r) => <Entry key={r.raw} row={r} query={query} on={r.raw === row?.raw} onClick={() => onSelect(r.raw)} />)}
              </div>
            ))}
          </section>
        </div>
        {row && (
          <div className="wide-side">
            {side}
          </div>
        )}
      </div>
    </div>
  );
}

function Entry({ row, query, on, onClick }: { row: LogRow; query: string; on: boolean; onClick: () => void }) {
  const marked = (text: string) => {
    const [before, found, after] = around(plain(text), query);
    return <>{before}{found && <mark>{found}</mark>}{after}</>;
  };
  const done = cell(row, "done");
  const commit = /[0-9a-f]{7,40}/.exec(cell(row, "commit"))?.[0];
  return (
    <button type="button" className="entry" aria-current={on} onClick={onClick}>
      <span className="number">{cell(row, "number")}</span>
      <b className={done ? undefined : "missing"}>{done ? marked(done) : "Falta anotar qué se hizo"}</b>
      {!done ? <span className="tag warning">Pendiente</span> : commit && <span className="tag font-mono!">{commit.slice(0, 7)}</span>}
      <small>{marked(cell(row, "asked"))}</small>
    </button>
  );
}

const SHOWN: LogField[] = ["asked", "done", "commit", "notes"];

function Side({ row, table, path, file, log, used, prompts, cells, onEdit, onOpenPrompt, onOpenFile, onNotice, onSaved }: {
  row: LogRow;
  table: LogTable;
  path: string;
  file: FileContent | null;
  log: LogbookView;
  used: UsedPrompt[];
  prompts: PromptView[];
  cells: Cells | null;
  onEdit: (cells: Cells | null) => void;
  onOpenPrompt: (prompt: PromptRef) => void;
  onOpenFile: (path: string) => void;
  onNotice: (text: string) => void;
  onSaved: (raw: string) => Promise<void>;
}) {
  const core = useCore();
  const id = useId();
  const [busy, setBusy] = useState(false);
  // One that is pending is there to be filled.
  const editing = cells !== null || !cell(row, "done");
  const change = useMemo<LogChange>(() => ({ kind: "edit", row: row.raw, cells: cells ?? {} }), [row.raw, cells]);
  const { data, error } = useLoaded(async () => ({ change, plan: editing ? await core.planLog(change) : null }), "plan", [change, editing, log]);
  const plan = data?.change === change ? data.plan : null;
  const save = async () => {
    if (!plan) return;
    setBusy(true);
    try {
      await core.saveLog(change, plan);
      await onSaved(plan.row);
      onNotice(`Guardé la fila en ${path}.`);
    } catch (e) {
      onNotice(messageOf(e));
    } finally {
      setBusy(false);
    }
  };
  const copies = copiesOf(row, used);
  const take = async (u: UsedPrompt) => {
    try {
      onNotice((await copy(await core.readUsed(u.origin, u.file))) ? "Copié el texto exacto que recibió el agente." : "No pude copiar el texto.");
    } catch (e) {
      onNotice(messageOf(e));
    }
  };
  const number = cell(row, "number");
  return (
    <section className="sheet" aria-label={number ? `Fila ${number}` : "Fila"}>
      <header><h2 className="heading">{number ? `Fila ${number}` : dayOf(cell(row, "date"))}</h2>{number && <small>{dayOf(cell(row, "date"))}</small>}</header>
      <div className="cells" tabIndex={0} aria-label="La fila completa">
        {SHOWN.map((field) => {
          const column = table.columns.find((c) => c.field === field);
          const value = cell(row, field);
          if (!column) return null;
          // Where the prompt's link is, only the file changes it.
          return editing && !(field === "asked" && row.prompts.length) ? (
            <div key={field}><label htmlFor={`${id}${field}`}>{column.title}</label><span className="grow" data-value={cells?.[field] ?? value}><textarea id={`${id}${field}`} className="selectable" rows={1} value={cells?.[field] ?? value} onChange={(e) => onEdit({ ...cells, [field]: e.target.value })} /></span></div>
          ) : value && <div key={field}><h3>{column.title}</h3><Markdown compact text={value} targets={file?.link_targets ?? {}} onOpen={onOpenFile} /></div>;
        })}
        {editing && <div><h3>Así queda en {path}</h3><div className="row-text">{error ? <span className="text-error" role="alert">{error}</span> : data?.plan?.row}</div></div>}
      </div>
      <footer>
        {editing ? <button type="button" className="btn primary" disabled={busy || !plan || plan.row === row.raw} onClick={() => void save()}>Guardar en la bitácora</button>
          : <button type="button" className="btn" onClick={() => onEdit({})}><Pencil className="size-4" />Editar</button>}
        {cells !== null && <button type="button" className="btn plain" onClick={() => onEdit(null)}>Cancelar</button>}
        {row.prompts.map((p) => <button type="button" key={`${p.origin}/${p.name}`} className="btn" title={prompts.find((x) => same(x, p))?.title} onClick={() => onOpenPrompt(p)}><FileText className="size-4" />Abrir el prompt</button>)}
        {copies.length === 1 && copies.map((u) => <button type="button" key={u.file} className="btn plain" onClick={() => void take(u)}><Copy className="size-4" />Copiar lo que recibió el agente</button>)}
        {copies.length > 1 && (
          <DropdownMenu>
            <DropdownMenuTrigger className="btn plain"><Copy className="size-4" />Copiar lo que recibió el agente<ChevronDown className="size-3.5" /></DropdownMenuTrigger>
            <DropdownMenuContent align="end" side="top">{copies.map((u) => <DropdownMenuItem key={u.file} onSelect={() => void take(u)}>El de {when(u.saved_at)}</DropdownMenuItem>)}</DropdownMenuContent>
          </DropdownMenu>
        )}
      </footer>
    </section>
  );
}
