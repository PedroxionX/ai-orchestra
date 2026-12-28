// The pieces that the three views share.
import { Bookmark, EyeOff, FileCode, FileText, Plus, TriangleAlert } from "lucide-react";
import { type CSSProperties, type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { Code } from "@/components/IssueList";
import { decode, isMarkdown } from "@/components/Markdown";
import { useCore } from "@/lib/core";
import { type Loaded, useLoaded } from "@/lib/hooks";
import { plural } from "@/lib/look";
import type { Project } from "@/lib/project";
import type { MarkdownEditor } from "@/markdown/editor";
import { MarkdownText } from "@/markdown/MarkdownText";
import type { FileContent } from "@/types/FileContent";
import type { PieceView } from "@/types/PieceView";
import type { PreparedStep } from "@/types/PreparedStep";
import type { Spec } from "@/types/Spec";
import type { SpecDocument } from "@/types/SpecDocument";
import type { SpecKit } from "@/types/SpecKit";
import type { SpecsView } from "@/types/SpecsView";
import type { When } from "@/types/When";
import { CommentedText, type Comments, Waiting, type Where } from "./comments";
import type { Choices } from "./prepare";
import { type At, choiceKey, documentOf, isKnown, nameOfDocument, NOWHERE, specOf, spotsOf, STATES } from "./specs";

/** What every view receives. */
export interface ViewProps {
  view: SpecsView;
  project: Project;
  at: At;
  /** The spec being looked at, if there is one. */
  spec: Spec | null;
  onAt: (at: At) => void;
  /** Goes to a file of the project that is not of the specs. */
  onOpenFile: (path: string) => void;
  onNotice: (text: string) => void;
  choices: Choices;
  comments: Comments;
  /** The ones of the notebook. */
  pieces: PieceView[];
  onNotebook: (made: PreparedStep) => void;
  /** The cards of «Trabajo» that are linked to a spec. Without this, it is turned off. */
  stories?: { of: (folder: string) => { done: number; total: number }; onGo: (folder: string) => void };
}

/** How many of its stories are done. It says nothing of the spec: neither of them finishes the other. */
export function Stories({ of, spec }: { of: ViewProps["stories"]; spec: Spec }) {
  const count = of?.of(spec.folder);
  if (!of || !count?.total) return null;
  return <button type="button" className="spec-stories" title="Verlas en Trabajo" onClick={() => of.onGo(spec.folder)}><Bookmark aria-hidden />{count.done} de {count.total} HU {count.total === 1 ? "hecha" : "hechas"}</button>;
}

/** How far the tasks are. Each stretch is as long as its phase. */
export function Progress({ spec }: { spec: Spec }) {
  const { tasks } = spec;
  if (tasks) return <span className="spec-progress" role="img" aria-label={`${tasks.done} de ${plural(tasks.total, "tarea")}`}>{tasks.phases.map((p, n) => <i key={n} style={{ "--n": p.total, "--done": `${(100 * p.done) / p.total}%` } as CSSProperties} />)}</span>;
  return documentOf(spec, "tasks")?.state === "written" ? <span className="spec-progress unknown" role="img" aria-label="No se sabe cuánto va" /> : null;
}

export const DocumentIcon = ({ path }: { path: string }) => (isMarkdown(path) ? <FileText /> : <FileCode />);

/** A document as it is now, and how it is being read. */
export interface Open {
  path: string;
  file: Loaded<FileContent>;
  exact: boolean;
  setExact: (exact: boolean) => void;
}

export function useDocument(path: string | null, project: Project): Open | null {
  const core = useCore();
  const [exact, setExact] = useState(false);
  const file = useLoaded(async () => (path === null ? null : core.read(path)), path ?? "", [project]);
  return path === null ? null : { path, file: file as Loaded<FileContent>, exact, setExact };
}

/** With format or exactly as it is saved. What is not Markdown has only one way. */
export function Format({ open }: { open: Open }) {
  if (!isMarkdown(open.path)) return null;
  return (
    <div className="seg shrink-0" role="group" aria-label="Cómo verlo">
      <button type="button" aria-pressed={!open.exact} onClick={() => open.setExact(false)}>Con formato</button>
      <button type="button" aria-pressed={open.exact} onClick={() => open.setExact(true)}>Texto exacto</button>
    </div>
  );
}

const TIPS: Record<Exclude<SpecDocument["state"], "written">, string> = {
  template: "Es la plantilla de Spec Kit: todavía nadie la ha llenado.",
  empty: "Este documento está vacío.",
  unreadable: "No se puede leer: es muy grande o no es texto.",
};
const EMPTY_CONSTITUTION = "La constitución sigue siendo la plantilla: tu agente no encuentra ahí ninguna regla de este proyecto.";

export const Tip = ({ children }: { children: ReactNode }) => <p className="spec-tip"><TriangleAlert aria-hidden /><span>{children}</span></p>;

/** It is prepared in the place of a new spec, because it is of none. */
export function FillConstitution({ kit, choices, onAt }: { kit: SpecKit } & Pick<ViewProps, "choices" | "onAt">) {
  const go = () => {
    choices.change(choiceKey(kit, null), { step: "constitution" });
    onAt({ ...NOWHERE, fresh: kit.folder });
  };
  return <Tip>{EMPTY_CONSTITUTION} <button type="button" className="doc-link" onClick={go}>Preparar ese paso</button></Tip>;
}

/** The text of a document. It is only read: nothing here can change it. What is said about it goes somewhere else. */
export function Reader({ open, view, at, onAt, onOpenFile, onNotice, choices, comments, where, onEditor }: { open: Open; where: Where; onEditor?: (editor: MarkdownEditor | null) => void } & Omit<ViewProps, "project" | "spec">) {
  const { path, exact, file: { data, error } } = open;
  const spec = specOf(view, path);
  const [editor, setEditor] = useState<MarkdownEditor | null>(null);
  const ready = useCallback((e: MarkdownEditor | null) => { setEditor(e); onEditor?.(e); }, [onEditor]);
  const text = data?.text ?? null;
  const spots = useMemo(() => (text === null ? [] : spotsOf(text, spec, path)), [text, spec, path]);
  // Going to a line is asked for with a new `at`, not each time the document changes.
  useEffect(() => {
    if (editor && at.doc === path && at.line !== null) editor.goToLine(at.line, 60);
  }, [editor, at, path]);
  const follow = (href: string) => {
    const target = data?.link_targets[decode(href.split(/\s/)[0] ?? "")];
    if (target?.status === "missing") return onNotice(`No existe ${target.path}.`);
    if (target?.status !== "exists") return undefined;
    return isKnown(view, target.path) ? onAt({ spec: specOf(view, target.path)?.folder ?? null, doc: target.path, line: null }) : onOpenFile(target.path);
  };
  const kit = view.kits.find((k) => k.constitution?.path === path);
  const constitution = kit?.constitution;
  const state = (constitution ?? spec?.documents.find((d) => d.path === path))?.state ?? "written";
  const shown = { label: nameOfDocument(view, path), exact: exact || !isMarkdown(path), spots, onLink: follow };
  return (
    <div className="spec-reader">
      {state !== "written" && (kit && state === "template" ? <FillConstitution kit={kit} choices={choices} onAt={onAt} /> : <Tip>{TIPS[state]}</Tip>)}
      {error && state !== "unreadable" && <p className="text-soft" role="alert">{error}</p>}
      {spec && <Waiting path={path} comments={comments} />}
      {text !== null && (spec ? <CommentedText {...shown} path={path} text={text} comments={comments} where={where} editor={editor} onEditor={ready} /> : <MarkdownText {...shown} value={text} onReady={ready} />)}
    </div>
  );
}

export const Part = ({ title, count, children }: { title: string; count?: string; children: ReactNode }) => <section className="spec-part"><h3 className="heading">{title}{count && <small>{count}</small>}</h3>{children}</section>;

export function Doubts({ spec, onAt }: { spec: Spec; onAt: (at: At) => void }) {
  if (!spec.doubts.length) return null;
  return (
    <Part title="Falta aclarar" count={String(spec.doubts.length)}>
      <ul className="spec-doubts">{spec.doubts.map((d, n) => (
        <li key={n}><button type="button" onClick={() => onAt({ spec: spec.folder, doc: d.path, line: d.line })}><span>{d.text || "Sin decir qué"}</span><small>{d.path.slice(spec.folder.length + 1)}, línea {d.line}</small></button></li>
      ))}</ul>
    </Part>
  );
}

/** The tasks by phase, with the one that is next in its place. */
export function Tasks({ spec, onAt }: { spec: Spec; onAt: (at: At) => void }) {
  const { tasks } = spec;
  const doc = documentOf(spec, "tasks");
  if (!tasks || !doc) return null;
  const go = (line: number) => onAt({ spec: spec.folder, doc: doc.path, line });
  return (
    <Part title="Tareas" count={`${tasks.done} de ${tasks.total}`}>
      <ol className="spec-phases">{tasks.phases.map((p, n) => (
        <li key={n} className={p.done === p.total ? "done" : ""}>
          <button type="button" onClick={() => go(p.line)}><span>{p.name || "Sin título"}</span><small>{p.done} de {p.total}</small></button>
          {tasks.next?.phase === n && <button type="button" className="next" onClick={() => go(tasks.next?.line ?? p.line)}><span><b>Sigue {tasks.next.id ?? "esta"}</b> <Code text={tasks.next.text} /></span></button>}
        </li>
      ))}</ol>
    </Part>
  );
}

const whenText = (w: When) => (w === "at_start" ? "Al empezar" : "on_enter" in w ? `Al trabajar en ${w.on_enter}` : `Al tocar ${w.on_touch.join(", ")}`);

/** The guides that Claude Code gets while it works on this spec. */
export function Guides({ spec, project, onOpenFile }: { spec: Spec } & Pick<ViewProps, "project" | "onOpenFile">) {
  const core = useCore();
  const { data, error } = useLoaded(() => core.specGuides(spec.folder), spec.folder, [spec]);
  const read = data?.filter((g) => !g.unread_because) ?? [];
  const row = (g: { path: string; outside_project: boolean }) => (g.outside_project || !project.files.has(g.path) ? <code>{g.path}</code> : <button type="button" className="plain-link" onClick={() => onOpenFile(g.path)}><code>{g.path}</code></button>);
  return (
    <Part title="Guías que recibe Claude Code">
      {error && <p className="text-error">{error}</p>}
      {data && !read.length && <p className="text-soft">Ninguna.</p>}
      <ol className="spec-guides">
        {read.map((g, n) => <li key={g.path}><i>{n + 1}</i><span>{row(g)}<small>{whenText(g.when)}{g.imported_by && `, porque ${g.imported_by} la importa`}</small></span></li>)}
        {data?.filter((g) => g.unread_because).map((g) => <li key={g.path} className="off"><i><EyeOff aria-label="No la recibe" /></i><span>{row(g)}<small>No le llega, porque existe {g.unread_because}</small></span></li>)}
      </ol>
    </Part>
  );
}

/** What is known of the spec that helps to decide. */
export const Facts = ({ spec, project, onAt, onOpenFile }: { spec: Spec } & Pick<ViewProps, "project" | "onAt" | "onOpenFile">) => (
  <>
    <Doubts spec={spec} onAt={onAt} />
    <Tasks spec={spec} onAt={onAt} />
    <Guides spec={spec} project={project} onOpenFile={onOpenFile} />
  </>
);

/** What is said when Spec Kit is there and nobody has written a spec. */
export const NoSpecs = ({ onNew }: { onNew?: () => void }) => (
  <div className="spec-none"><h2 className="title">Spec Kit está listo y todavía no hay specs</h2><p>Cuando tu agente escriba la primera, aparece aquí sola.</p>{onNew && <button type="button" className="btn mt-3" onClick={onNew}><Plus className="size-4" />Preparar la primera</button>}</div>
);

/** A document that is of the whole project, and not of a spec. */
export function Shared({ path, name, state = "written", current, onAt }: { path: string; name: string; state?: SpecDocument["state"]; current: boolean; onAt: (at: At) => void }) {
  return (
    <button type="button" className="spec-leaf" title={path} aria-current={current || undefined} onClick={() => onAt({ spec: null, doc: path, line: null })}>
      <DocumentIcon path={path} /><span>{name}</span>{state !== "written" && <span className="tag warning" title={STATES[state]}>{state === "template" ? "Sin llenar" : STATES[state]}</span>}
    </button>
  );
}
