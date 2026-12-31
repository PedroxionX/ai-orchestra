import { BookOpen, Bot, Clock, Copy, House, Lock, Terminal, Unlink, X } from "lucide-react";
import type { ReactNode } from "react";
import { useCore } from "@/lib/core";
import { copy, type Loaded, useLoaded } from "@/lib/hooks";
import { isLater, placesOf, reason, relevant, splitIssues } from "@/lib/instructions";
import { iconNamed, lookOf, plural, toneStyle, withTilde } from "@/lib/look";
import { type FolderNode, nameOf, parentOf, type Project } from "@/lib/project";
import type { Connection } from "@/types/Connection";
import type { FileGroup } from "@/types/FileGroup";
import type { Instructions } from "@/types/Instructions";
import type { OutsidePlace } from "@/types/OutsidePlace";
import type { ProjectFile } from "@/types/ProjectFile";
import { Code, IssueRow } from "./IssueList";
import { isMarkdown, Markdown } from "./Markdown";
import { type Outline, StructureTree } from "./StructureTree";

interface Common {
  project: Project;
  onOpen: (id: string) => void;
  onNotice: (text: string) => void;
  /** What another part of the app says about it. */
  extra?: ReactNode;
}

function Panel({ title, note, tag, tabs, children, footer }: { title: string; note: string; tag: ReactNode; tabs?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <aside className="panel flex h-full flex-col overflow-hidden" aria-label="Detalles">
      <header className="border-b border-line px-4 py-3.5">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="title selectable">{title}</h2>
            <small className="block [overflow-wrap:anywhere]">{note}</small>
          </div>
          {tag}
        </div>
        {tabs}
      </header>
      {children}
      {footer && <footer className="flex gap-2 border-t border-line bg-surface-2 px-4 py-3">{footer}</footer>}
    </aside>
  );
}

const Body = ({ children }: { children: ReactNode }) => <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3.5">{children}</div>;

export const Section = ({ title, count, children }: { title: string; count?: number; children: ReactNode }) => (
  <section>
    <h3 className="heading mb-1 flex items-center gap-2">{title}{count !== undefined && <span className="font-normal text-soft tabular-nums">{count}</span>}</h3>
    {children}
  </section>
);

const VERBS: Record<Connection["kind"], [string, string]> = {
  imports: ["Importa", "Lo importa"], mentions: ["Menciona", "Lo menciona"], tests: ["Prueba", "Lo prueba"], inherits: ["Hereda de", "Hereda de él"], uses: ["Usa", "Lo usa"],
};
const STATUS = { exists: "", missing: "No existe", outside: "Fuera del proyecto", hidden: "Oculto: puede tener secretos" };
const LIMIT = 60;

function Links({ project, list, incoming, onOpen }: { project: Project; list: Connection[]; incoming?: boolean; onOpen: (id: string) => void }) {
  const kinds = (Object.keys(VERBS) as Connection["kind"][]).filter((k) => list.some((c) => c.kind === k));
  return kinds.map((kind) => {
    const links = list.filter((c) => c.kind === kind).sort((a, b) => Number(b.status === "missing") - Number(a.status === "missing"));
    return (
      <Section key={kind} title={VERBS[kind][incoming ? 1 : 0]} count={links.length}>
        {links.slice(0, LIMIT).map((c) => {
          const path = incoming ? c.from : c.to;
          const file = project.files.get(path);
          const look = file && lookOf(project, file);
          const Icon = c.status === "missing" ? Unlink : (look?.icon ?? iconNamed("folder"));
          const text = [STATUS[c.status], c.line !== null && `Línea ${c.line}`].filter(Boolean).join(". ");
          return (
            <button type="button" key={path} className="link-row" disabled={c.status !== "exists"} onClick={() => onOpen(path)} title={path}
              style={c.status === "missing" ? toneStyle("rojo") : toneStyle(look?.color)}>
              <Icon />
              <span className="min-w-0 flex-1"><b className="block font-medium [overflow-wrap:anywhere]">{nameOf(path) || project.view.name}</b><small>{text}</small></span>
            </button>
          );
        })}
        {links.length > LIMIT && <small>Y {links.length - LIMIT} más.</small>}
      </Section>
    );
  });
}

export function FileInspector({ project, file, extra, outline, onOutline, onOpen, onNotice, onRead }: Common & { file: ProjectFile; outline: Outline; onOutline: (next: Partial<Outline>) => void; onRead: (line: number | null) => void }) {
  const core = useCore();
  const look = lookOf(project, file);
  const { data, error } = useLoaded(() => core.read(file.path), file.path, [project]);
  const issues = project.issues.get(file.path) ?? [];
  const { level, rule } = file.reason;
  const structured = file.language !== null && project.view.languages[file.language]?.structure === true;
  const tab = structured ? outline.tab : "details";
  return (
    <Panel title={nameOf(file.path)} note={parentOf(file.path) || project.view.name}
      tag={<span className={`tag ${file.kind === "contexto" ? "brand" : ""}`}><look.icon />{look.kindName}</span>}
      tabs={structured && (
        <div className="seg mt-3 flex!" role="tablist" aria-label="Qué ver del archivo">
          {(["structure", "details"] as const).map((t) => <button type="button" role="tab" key={t} className="flex-1" aria-selected={t === tab} aria-pressed={t === tab} onClick={() => onOutline({ tab: t })}>{t === "structure" ? "Estructura" : "Detalles"}</button>)}
        </div>
      )}
      footer={<>
        <button type="button" className="btn flex-1" onClick={() => onRead(null)}><BookOpen className="size-4" />Leer completo</button>
        <button type="button" className="btn" onClick={async () => onNotice((await copy(file.path)) ? "Ruta copiada." : "No pude copiar la ruta.")}><Copy className="size-4" />Copiar ruta</button>
      </>}>
      {tab === "structure" ? <StructureTree key={file.path} project={project} path={file.path} outline={outline} onOutline={onOutline} onPick={onRead} /> : <Body>
      {extra}
      {issues.length > 0 && <div>{issues.map((i, n) => <IssueRow key={n} issue={i} onOpen={onOpen} fix />)}</div>}
      <Section title={`Por qué es «${look.kindName}»`}>
        <p className="text-soft">
          {level === "no_rule" ? "Ninguna regla lo reconoce. Puedes agregar una en los ajustes del proyecto." : <>Coincide con <code>{rule}</code>, de {level === "project" ? "los ajustes de este proyecto" : "las reglas generales"}.</>}
          {file.points_to && <> Es un acceso directo a <code>{file.points_to}</code>.</>}
          {file.ignored_by_git && <> Git lo ignora, pero un agente sí lo recibe.</>}
        </p>
      </Section>
      <Links project={project} list={project.incoming.get(file.path) ?? []} incoming onOpen={onOpen} />
      <Links project={project} list={project.outgoing.get(file.path) ?? []} onOpen={onOpen} />
      <Section title="Contenido">
        {error ? <p className="text-soft">{error}</p> : data && (
          <div className="mt-2 max-h-[340px] overflow-hidden rounded-[9px] border border-line px-3 py-2.5 [mask-image:linear-gradient(#000_75%,transparent)]">
            {isMarkdown(file.path) ? <Markdown text={data.text.slice(0, 4000)} targets={data.link_targets} onOpen={onOpen} compact /> : <pre className="selectable overflow-hidden font-mono text-[12px] leading-[1.6]">{data.text.slice(0, 3000)}</pre>}
          </div>
        )}
      </Section>
      </Body>}
    </Panel>
  );
}

export function Permission({ instructions, onAllow }: { instructions: Instructions; onAllow: (place: OutsidePlace) => void }) {
  const places = placesOf(instructions);
  if (!places.length) return null;
  return (
    <div className="rounded-[9px] bg-surface-2 px-3 py-2.5">
      <p className="flex items-center gap-2 font-semibold"><Lock className="size-4" aria-hidden />Falta mirar fuera del proyecto</p>
      <small className="mb-1 block">Claude Code también lee estos lugares. Si das permiso, se muestran en solo lectura. Se pide una vez.</small>
      {places.map(({ place, name, what }) => (
        <div key={place} className="flex items-center gap-2 py-1">
          <span className="min-w-0 flex-1 leading-tight"><b className="font-medium">{name}</b><small className="block">{what}</small></span>
          <button type="button" className="btn small" aria-label={`Permitir ${name}`} onClick={() => onAllow(place)}>Permitir</button>
        </div>
      ))}
    </div>
  );
}

export function FolderInspector({ project, home, node, extra, instructions, onOpen, onAllow }: Common & { home: string; node: FolderNode; instructions: Loaded<Instructions>; onAllow: (place: OutsidePlace) => void }) {
  const items = relevant(instructions.data?.items ?? []);
  const [near, far] = splitIssues(project, node.path, items);
  return (
    <Panel title={node.path || project.view.name} note={plural(node.total, "archivo") + (node.path || !project.view.hidden_files ? "" : `. ${plural(project.view.hidden_files, "oculto")} por posibles secretos`)}
      tag={<span className="tag"><Terminal />Claude Code</span>}>
      <Body>
      {extra}
      <Section title="Lo que recibe un agente aquí, en orden">
        {instructions.error && <p className="text-error">{instructions.error}</p>}
        {instructions.data && !items.length && <p className="text-soft">Nada: no hay instrucciones para esta carpeta.</p>}
        <ol className="steps">
          {items.map((i, n) => (
            <li key={i.path} className={isLater(i) ? "later" : ""}>
              <span className="step-number">{n + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  {i.outside_project ? <b className="[overflow-wrap:anywhere]">{withTilde(i.path, home)}</b> : <button type="button" className="plain-link text-left font-semibold [overflow-wrap:anywhere]" onClick={() => onOpen(i.path)}>{i.path}</button>}
                  {i.outside_project && <span className="tag"><House />Fuera del proyecto</span>}
                  {isLater(i) && <span className="tag"><Clock />Después</span>}
                </div>
                <small className="[overflow-wrap:anywhere]">{reason(i, node.path)}</small>
              </div>
            </li>
          ))}
        </ol>
      </Section>
      {instructions.data && <Permission instructions={instructions.data} onAllow={onAllow} />}
      {near.length > 0 && <Section title={node.path ? "Problemas que le afectan" : "Problemas"} count={near.length}>{near.slice(0, LIMIT).map((i, n) => <IssueRow key={n} issue={i} onOpen={onOpen} />)}</Section>}
      {far.length > 0 && <Section title="En el resto del proyecto" count={far.length}>{far.slice(0, 8).map((i, n) => <IssueRow key={n} issue={i} onOpen={onOpen} />)}</Section>}
      <small className="block">Es lo que hace Claude Code de fábrica. Sus ajustes pueden cambiarlo.</small>
      </Body>
    </Panel>
  );
}

export function GroupInspector({ project, group, onOpen }: Common & { group: FileGroup }) {
  const files = project.filesIn(group);
  const kind = project.view.kinds[group.kind];
  return (
    <Panel title={group.folder || project.view.name} note={`${plural(group.count, "archivo")}${group.extension ? ` .${group.extension}` : ""} parecidos, juntos en un cuadro`} tag={<span className="tag">{kind?.name}</span>}>
      <Body><Section title="Archivos" count={files.length}>
        {files.slice(0, 200).map((f) => <button type="button" key={f.path} className="link-row" onClick={() => onOpen(f.path)}><span className="[overflow-wrap:anywhere]">{nameOf(f.path)}</span></button>)}
        {files.length > 200 && <small>Y {files.length - 200} más. Búscalos por nombre con Ctrl K.</small>}
      </Section></Body>
    </Panel>
  );
}

/** The same thing the screen shows, as an agent would read it. */
export function AgentText({ project, folder, onNotice, onClose, refresh }: { project: Project; folder: string; onNotice: (text: string) => void; onClose: () => void; refresh: number }) {
  const core = useCore();
  const { data, error } = useLoaded(() => core.outline(folder), folder, [project, refresh]);
  return (
    <section className="panel flex max-h-full flex-col overflow-hidden" aria-label="Así lo lee un agente">
      <header className="flex items-center gap-2 border-b border-line py-1.5 pr-2 pl-4">
        <Bot className="size-4" aria-hidden /><h2 className="heading flex-1">Así lo lee un agente</h2>
        <button type="button" className="btn plain" disabled={!data} onClick={async () => data && onNotice((await copy(data)) ? "Texto copiado." : "No pude copiar el texto.")}><Copy className="size-4" />Copiar</button>
        <button type="button" className="icon-btn" aria-label="Cerrar" onClick={onClose}><X className="size-4" /></button>
      </header>
      <pre className="agent-text selectable m-3 min-h-0 overflow-y-auto">{error ? <Code text={error} /> : data}</pre>
    </section>
  );
}
