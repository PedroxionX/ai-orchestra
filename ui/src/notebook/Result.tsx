// What the agent receives: part by part to read it, or the exact text that gets copied.
import { Bookmark, BookmarkCheck, ChevronDown, Copy, Download, TriangleAlert } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Markdown } from "@/components/Markdown";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { plural } from "@/lib/look";
import type { Part } from "@/types/Part";
import type { Preview } from "@/types/Preview";
import { unpacked } from "./blocks";
import { COMMAND, OUTSIDE_FILE, Purpose } from "./purpose";

const NO_TARGETS = {};
const nothing = () => {};

const countOf = ({ parts, errors, blocks }: Preview) => ({
  problems: errors.length + blocks.reduce((n, b) => n + b.errors.length, 0),
  words: parts.reduce((n, p) => n + (p.text.match(/\S+/g)?.length ?? 0), 0),
});

/** How much there is to receive, or to fix. */
export function Summary({ preview }: { preview: Preview }) {
  const { problems, words } = countOf(preview);
  return problems ? <span className="tag error"><TriangleAlert />{plural(problems, "cosa")} por corregir</span> : <small>{plural(preview.parts.length, "sección", "secciones")}, {plural(words, "palabra")}</small>;
}

export const Mistakes = ({ preview }: { preview: Preview }) => preview.errors.map((e, i) => <p key={`e${i}`} className="mb-2 rounded-[9px] bg-error-soft px-3 py-2 text-[13px] text-error">{e.message} {e.fix}</p>);

export function Parts({ preview, lit }: { preview: Preview; lit?: number }) {
  if (!preview.parts.length && !preview.command && !countOf(preview).problems) return <p className="text-soft">Aquí aparece el texto completo mientras escribes.</p>;
  return (
    <>
      {preview.command && <div className="result-part" data-purpose={COMMAND}><Purpose of={COMMAND} /><p><code>{preview.command}</code></p></div>}
      {preview.parts.map((p, i) => (
        <div key={i} data-purpose={p.purpose ?? ""} className={`result-part ${light(p, lit)}`}>
          <Purpose of={p.purpose}>{p.name && p.name !== p.purpose && <i>{p.name}</i>}</Purpose>
          <Markdown text={p.purpose === OUTSIDE_FILE && p.block !== null ? unpacked(p.name ?? "", p.text) : p.text} targets={NO_TARGETS} onOpen={nothing} compact />
        </div>
      ))}
    </>
  );
}

/** The text that gets copied. The line break between two parts leaves the blank line that goes there. */
export function ExactText({ preview: { command, parts }, lit }: { preview: Preview; lit?: number }) {
  return (
    <div className="exact">
      {!parts.length && command && <div><Command of={command} /></div>}
      {parts.map((p, i) => [i > 0 && "\n", <Exact key={i} part={p} className={light(p, lit)} before={i === 0 && command ? <><Command of={command} />{" "}</> : null} />])}
    </div>
  );
}
const Command = ({ of }: { of: string }) => <span className="command">{of}</span>;

const light = (p: Part, lit: number | undefined) => (p.block !== null && p.block === lit ? "lit" : "");

/** `lit` is the block being adjusted. Nothing can be taken while `ready` is false. */
export function Result({ preview, lit, ready, used, strip, asking, onCopy, onExport, onUsed }: {
  preview: Preview;
  lit: number | undefined;
  ready: boolean;
  /** When this same text was marked: «Usado hoy 11:42». */
  used: string | null;
  /** What marking it as used asks and answers. */
  strip: ReactNode;
  /** It waits for an answer: in a short window, that matters more than copying again. */
  asking: boolean;
  onCopy: (text: string, tagged: boolean) => void;
  onExport: () => void;
  onUsed: () => void;
}) {
  const [exact, setExact] = useState(false);
  const { parts, text, plain } = preview;
  return (
    <>
      <header className="flex flex-wrap items-start gap-2 px-4 py-3.5">
        <div className="min-w-0 flex-[1_1_150px]">
          <h2 className="heading">Lo que recibe el agente</h2>
          <Summary preview={preview} />
        </div>
        <div className="seg" role="group" aria-label="Cómo verlo">
          <button type="button" aria-pressed={!exact} onClick={() => setExact(false)}>Secciones</button>
          <button type="button" aria-pressed={exact} onClick={() => setExact(true)}>Texto exacto</button>
        </div>
      </header>
      <div className="result min-h-0 flex-1 overflow-y-auto px-4 py-2" tabIndex={0} aria-label="Texto final">
        <Mistakes preview={preview} />
        {exact && (parts.length > 0 || preview.command) ? <ExactText preview={preview} lit={lit} /> : <Parts preview={preview} lit={lit} />}
      </div>
      {strip}
      <footer className={`flex flex-wrap items-center gap-2 px-4 py-3 ${asking ? "[@media(max-height:760px)]:hidden" : ""}`}>
        <span className="split">
          <button type="button" className="btn primary" disabled={!ready} onClick={() => text && onCopy(text, true)}><Copy className="size-4" />Copiar</button>
          <DropdownMenu>
            <DropdownMenuTrigger className="btn primary" disabled={!ready} aria-label="Otras formas de copiar"><ChevronDown className="size-4" /></DropdownMenuTrigger>
            <DropdownMenuContent align="start" side="top" alignOffset={-92} className="w-[290px]">
              <CopyItem name="Copiar con secciones" about="El agente distingue qué es cada parte." onSelect={() => text && onCopy(text, true)} />
              <CopyItem name="Copiar solo el texto" about="Sin etiquetas, para una persona o un chat simple." onSelect={() => plain && onCopy(plain, false)} />
            </DropdownMenuContent>
          </DropdownMenu>
        </span>
        <button type="button" className="btn" disabled={!ready} onClick={onExport}><Download className="size-4" />Guardar</button>
        <button type="button" className="btn plain" disabled={!ready} onClick={onUsed} style={used ? { color: "var(--ok)" } : undefined} title={used ? "Marcarlo otra vez" : undefined}>{used ? <BookmarkCheck className="size-4" /> : <Bookmark className="size-4" />}{used ?? "Marcar como usado"}</button>
      </footer>
    </>
  );
}

const CopyItem = ({ name, about, onSelect }: { name: string; about: string; onSelect: () => void }) => (
  <DropdownMenuItem onSelect={onSelect} className="block"><b className="block font-semibold">{name}</b><small>{about}</small></DropdownMenuItem>
);

/** Its tag is always its first line and its last one. */
function Exact({ part: { exact, purpose }, className, before }: { part: Part; className: string; before: ReactNode }) {
  const start = exact.indexOf("\n");
  const end = exact.lastIndexOf("\n");
  return (
    <div data-purpose={purpose ?? ""} className={className}>
      {before}<b>{exact.slice(0, start)}</b>{exact.slice(start, end + 1)}<b>{exact.slice(end + 1)}</b>
    </div>
  );
}
