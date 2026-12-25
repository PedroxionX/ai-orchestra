import { GitCompare, Pencil, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IssueRow } from "@/components/IssueList";
import { isMarkdown, Markdown } from "@/components/Markdown";
import { FileTile, FolderTile, MissingTile } from "@/components/Tile";
import { type Link, Wires } from "@/components/Wires";
import { useCore } from "@/lib/core";
import { useLoaded } from "@/lib/hooks";
import { lookOf, plural } from "@/lib/look";
import { useUnsaved } from "@/lib/unsaved";
import type { MarkdownEditor } from "@/markdown/editor";
import { FormatBar } from "@/markdown/FormatBar";
import { MarkdownText } from "@/markdown/MarkdownText";
import { nameOf, type Project } from "@/lib/project";
import { Head } from "@/phone/parts";
import { useOnPhone } from "@/phone/screens";
import type { Connection } from "@/types/Connection";
import type { ProjectFile } from "@/types/ProjectFile";
import { ReviewChanges } from "./ReviewChanges";

/** More tiles than this on one side would not fit next to the text. */
const SIDE = 9;
const IN = { imports: "Lo importa", mentions: "Lo menciona", tests: "Lo prueba", inherits: "Hereda de él", uses: "Lo usa" };

/** A document being corrected, and the fingerprint of what it was. */
export interface Edit {
  text: string;
  hash: string;
}

/** What is being corrected in each file. It is not lost by going to see something else. */
export function useEdits() {
  const [edits] = useState(() => new Map<string, Edit>());
  const [unsaved, setUnsaved] = useState<readonly string[]>([]);
  const markUnsaved = useCallback((path: string, on: boolean) => setUnsaved((l) => (l.includes(path) === on ? l : on ? [...l, path] : l.filter((p) => p !== path))), []);
  useUnsaved(unsaved.length ? unsaved.join(", ") : null, "reading", unsaved[0]);
  return { edits, markUnsaved };
}

interface Props {
  project: Project;
  file: ProjectFile;
  line: number | null;
  /** What is being corrected in each file. It stays here if the user goes to see something else. */
  edits: Map<string, Edit>;
  /** Whether what is being corrected in this file is different from what it has. */
  onUnsaved: (path: string, unsaved: boolean) => void;
  onEditing: (on: boolean) => void;
  onOpen: (id: string) => void;
  onNotice: (text: string) => void;
}

export function FileReading({ project, file, line, edits, onUnsaved, onEditing, onOpen, onNotice }: Props) {
  const core = useCore();
  const host = useRef<HTMLDivElement>(null);
  const phone = useOnPhone();
  const [times, setTimes] = useState(0);
  const { data, error } = useLoaded(() => core.read(file.path), file.path, [project, times]);
  const [edit, setEdit] = useState(() => edits.get(file.path) ?? null);
  const [exact, setExact] = useState(false);
  const [editor, setEditor] = useState<MarkdownEditor | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const change = (next: Edit | null) => {
    setEdit(next);
    if (next) edits.set(file.path, next);
    else edits.delete(file.path);
    onUnsaved(file.path, next !== null && next.text !== data?.text);
  };
  const editing = edit !== null;
  useEffect(() => {
    onEditing(editing);
    return () => onEditing(false);
  }, [editing, onEditing]);
  const stale = edit !== null && data !== null && data.hash !== edit.hash;
  const loaded = data !== null;
  useEffect(() => {
    if (loaded && line !== null) host.current?.querySelector(".at-line")?.scrollIntoView({ block: "center" });
  }, [loaded, line]);
  const look = lookOf(project, file);
  const incoming = project.incoming.get(file.path) ?? [];
  const outgoing = useMemo(() => (project.outgoing.get(file.path) ?? []).filter((c) => c.status === "exists" || c.status === "missing"), [project, file]);
  const links = useMemo<Link[]>(() => [
    ...incoming.slice(0, SIDE).map((c): Link => ({ from: `in:${c.from}:${c.kind}`, to: "sheet", ...(c.kind === "imports" ? { tone: "brand", label: "importa" } : {}) })),
    ...outgoing.slice(0, SIDE).map((c): Link => ({ from: "sheet", to: `out:${c.to}:${c.kind}`, ...(c.status === "missing" ? { tone: "error" } : c.kind === "imports" ? { tone: "brand" } : {}) })),
  ], [incoming, outgoing]);

  const tile = (path: string, c: Connection, side: "in" | "out") => {
    const other = project.files.get(path);
    const node = project.folders.get(path);
    const line = c.line === null ? "" : ` en la línea ${c.line}`;
    const note = side === "in" ? `${IN[c.kind]}${line}` : undefined;
    const key = `${side}:${path}:${c.kind}`;
    return (
      <div key={key} data-wire={key}>
        {c.status === "missing" ? <MissingTile path={path} note={`No existe. Línea ${c.line}`} /> : (
          <button type="button" className="block w-full rounded-[14px]" onClick={() => onOpen(path)}>
            {other ? <FileTile project={project} file={other} note={note} /> : node && <FolderTile project={project} node={node} />}
          </button>
        )}
      </div>
    );
  };
  const more = (n: number) => n > SIDE && <small className="block">Y {n - SIDE} más, en el panel del lienzo.</small>;

  const start = () => data && change({ text: data.text, hash: data.hash });
  const conflict = stale && (
    <div className="notice mb-3 rounded-[9px]" role="alert"><TriangleAlert aria-hidden /><p><b>Este archivo cambió por fuera y no lo toqué.</b> Si dejas el tuyo, antes de guardar verás qué cambia.</p>
      <button type="button" className="btn" onClick={start}>Cargar el de fuera</button>
      <button type="button" className="btn" onClick={() => change({ ...edit, hash: data.hash })}>Dejar el mío</button>
    </div>
  );
  const text = edit ? <MarkdownText value={edit.text} label={file.path} editable autoFocus={!phone} exact={exact} files={{ as: "text", into: () => nameOf(file.path) }} onChange={(text) => change({ ...edit, text })} onReady={setEditor} />
    : data && (isMarkdown(file.path) ? <Markdown text={data.text} targets={data.link_targets} onOpen={onOpen} /> : <pre className="selectable overflow-x-auto font-mono text-[12.5px] leading-[1.65]"><AtLine text={data.text} line={line} /></pre>);
  const decide = (
    <>
      <button type="button" className="btn plain" onClick={() => change(null)}>Cancelar</button>
      <button type="button" className="btn primary" disabled={stale} onClick={() => setReviewing(true)}><GitCompare className="size-4" />Revisar cambios</button>
    </>
  );
  const review = edit && reviewing && (
    <ReviewChanges path={file.path} edit={edit} onClose={() => { setReviewing(false); setTimes((n) => n + 1); }}
      onSaved={(path) => { setReviewing(false); change(null); setTimes((n) => n + 1); onNotice(`Guardé los cambios en ${path}.`); }} />
  );
  if (phone) {
    const importer = incoming.find((c) => c.kind === "imports");
    return (
      <>
        <Head title={nameOf(file.path)} sub={edit ? "Todavía no se escribe nada en tu proyecto" : `${look.kindName}${importer ? `, lo importa ${nameOf(importer.from)}` : ""}`}>
          {data?.editable && !edit && <button type="button" className="icon-btn" aria-label="Editar" onClick={start}><Pencil className="size-5" /></button>}
        </Head>
        {edit && <FormatBar target={editor} exact={exact} onExact={setExact} />}
        <div className="phone-body" ref={host}>
          {!edit && (project.issues.get(file.path) ?? []).map((i, n) => <div key={n} className="phone-issue"><IssueRow issue={i} onOpen={nothing} fix /></div>)}
          {conflict}
          {error && <p className="text-soft">{error}</p>}
          {text}
        </div>
        {edit && <footer className="phone-foot">{decide}</footer>}
        {review}
      </>
    );
  }

  return (
    <>
    <div className="absolute inset-0 overflow-y-auto">
      <div ref={host} className="relative mx-auto grid min-h-full max-w-[1360px] grid-cols-[minmax(170px,1fr)_minmax(0,660px)_minmax(180px,1.15fr)] items-start gap-x-[clamp(28px,6*var(--vw),100px)] px-[clamp(20px,4*var(--vw),56px)] pt-[88px] pb-24">
        <Wires host={host} links={links} />
        <div className="relative space-y-4 pt-12">
          {incoming.length > 0 && <h2 className="heading text-soft">Llega desde</h2>}
          {incoming.slice(0, SIDE).map((c) => tile(c.from, c, "in"))}
          {more(incoming.length)}
          <div className="pt-6">
            <h2 className="heading">Por qué es «{look.kindName}»</h2>
            <p className="mt-1 text-[13px] text-soft">{file.reason.level === "no_rule" ? "Ninguna regla lo reconoce." : <>Coincide con <code className="[overflow-wrap:anywhere]">{file.reason.rule}</code>, de {file.reason.level === "project" ? "los ajustes de este proyecto" : "las reglas generales"}.</>}</p>
          </div>
        </div>
        <article data-wire="sheet" data-no-files={data?.editable && !edit ? "Para poner aquí un archivo, primero toca «Editar»." : undefined} className="sheet relative min-w-0 px-[clamp(24px,3*var(--vw),44px)] pt-7 pb-8">
          <header className="mb-3 flex flex-wrap items-center gap-2">
            <span className={`tag ${file.kind === "contexto" ? "brand" : ""}`}><look.icon />{look.kindName}</span>
            <small className="selectable [overflow-wrap:anywhere]">{file.path}{data && `, ${plural(data.text.replace(/\n$/, "").split("\n").length, "línea")}`}</small>
            {data?.editable && !edit && <button type="button" className="btn ml-auto" onClick={start}><Pencil className="size-4" />Editar</button>}
          </header>
          {edit && <FormatBar target={editor} exact={exact} onExact={setExact} />}
          {conflict}
          {error && <p className="text-soft">{error}</p>}
          {text}
        </article>
        <div className="relative space-y-5">
          {outgoing.length > 0 && <h2 className="heading text-soft">Lleva a</h2>}
          {outgoing.slice(0, SIDE).map((c) => tile(c.to, c, "out"))}
          {more(outgoing.length)}
        </div>
      </div>
    </div>
    {edit && (
      <div className="glass bar read-decide" role="group" aria-label="Decidir">
        <span>Todavía no se escribe nada en tu proyecto</span>
        {decide}
      </div>
    )}
    {review}
    </>
  );
}

const nothing = () => {};

/** The text, with one line marked. */
function AtLine({ text, line }: { text: string; line: number | null }) {
  if (line === null) return text;
  const lines = text.split("\n");
  const before = lines.slice(0, line - 1);
  return <>{before.map((l) => `${l}\n`).join("")}<span className="at-line">{lines[line - 1] || " "}</span>{lines.slice(line).join("\n")}</>;
}
