import { ChevronRight, Folder, FolderOpen, Layers, ListFilter, TriangleAlert } from "lucide-react";
import { Fragment, type ReactNode, useMemo, useState } from "react";
import { FileTile, FolderTile, GroupTile } from "@/components/Tile";
import { Switch } from "@/components/ui/switch";
import { lookOf, toneStyle } from "@/lib/look";
import { type FolderNode, groupId, nameOf, parentOf, type Project } from "@/lib/project";
import type { ProjectFile } from "@/types/ProjectFile";

const LIMIT = 300;

export function FolderTiles({ project, node, uml, onUml, panel, onOpen }: {
  project: Project;
  node: FolderNode;
  uml: boolean;
  onUml: (on: boolean) => void;
  panel: number;
  onOpen: (id: string) => void;
}) {
  const files = project.loose(node);
  const isCode = (f: ProjectFile) => f.kind === "codigo" || f.kind === "prueba";
  const sections: [string, ProjectFile[]][] = [
    ["Contexto", node.files.filter((f) => f.kind === "contexto")],
    ["Clases y pruebas", files.filter(isCode)],
    ["Otros archivos", files.filter((f) => f.kind !== "contexto" && !isCode(f))],
  ];
  const path = [project.root, ...project.ancestors(node.path), ...(node.path ? [node] : [])];
  return (
    <div className="absolute inset-0 flex gap-7 px-4 pt-20 pb-4" style={{ paddingRight: panel + 40 }}>
      <Tree project={project} selected={node.path} onOpen={onOpen} />
      <div className="min-w-0 flex-1 overflow-y-auto px-3 pt-1 pb-20">
        <div className="mb-4 flex items-center gap-3">
          <nav className="flex min-w-0 flex-1 flex-wrap items-center gap-[7px]" aria-label="Ruta">
            {path.map((n, i) => (
              <Fragment key={n.path}>
                {i > 0 && <ChevronRight className="size-3.5 text-soft" aria-hidden />}
                <button type="button" className={`plain-link ${i === path.length - 1 ? "font-semibold" : "text-soft"}`} onClick={() => onOpen(n.path)}>{n.name || project.view.name}</button>
              </Fragment>
            ))}
          </nav>
          <label className="flex items-center gap-2">Datos UML <Switch checked={uml} onCheckedChange={onUml} /></label>
        </div>
        {sections.map(([title, list]) => list.length > 0 && (
          <Section key={title} title={title}>
            {list.slice(0, LIMIT).map((f) => <button type="button" key={f.path} className="block w-full rounded-[14px] text-left" onClick={() => onOpen(f.path)}><FileTile project={project} file={f} members={uml ? 8 : 0} /></button>)}
            {list.length > LIMIT && <small>Y {list.length - LIMIT} más. Búscalos con Ctrl K.</small>}
          </Section>
        ))}
        {(node.children.length > 0 || node.groups.length > 0) && (
          <Section title="Carpetas">
            {node.children.map((c) => <button type="button" key={c.path} className="block w-full text-left" onClick={() => onOpen(c.path)}><FolderTile project={project} node={c} /></button>)}
            {node.groups.map((g) => <button type="button" key={groupId(g)} className="block w-full text-left" onClick={() => onOpen(groupId(g))}><GroupTile project={project} group={g} /></button>)}
          </Section>
        )}
      </div>
    </div>
  );
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mb-7">
    <h2 className="heading mb-4">{title}</h2>
    <div className="grid grid-cols-[repeat(auto-fill,minmax(204px,1fr))] items-start gap-x-4 gap-y-[18px]">{children}</div>
  </section>
);

function Tree({ project, selected, onOpen }: { project: Project; selected: string; onOpen: (id: string) => void }) {
  const [filter, setFilter] = useState("");
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  const query = filter.trim().toLowerCase();
  const matches = useMemo(() => (query ? project.view.files.filter((f) => f.path.toLowerCase().includes(query)).slice(0, LIMIT) : []), [project, query]);
  const trail = new Set([...project.ancestors(selected).map((n) => n.path), selected]);

  const fileRow = (f: ProjectFile, depth: number, full = false) => {
    const look = lookOf(project, f);
    return (
      <button type="button" key={f.path} className="tree-row" style={{ ...toneStyle(look.color), paddingLeft: 8 + depth * 16 }} title={f.path} onClick={() => onOpen(f.path)}>
        {look.badge ? <code>{look.badge}</code> : <look.icon />}
        <span className="ellipsis flex-1">{nameOf(f.path)}{full && <small> {parentOf(f.path)}</small>}</span>
        {project.issues.has(f.path) && <TriangleAlert className="size-3.5! text-error!" aria-label="Con problemas" />}
      </button>
    );
  };
  const folderRows = (node: FolderNode, depth: number): ReactNode =>
    node.children.map((c) => {
      const open = trail.has(c.path) !== toggled.has(c.path);
      const Icon = open ? FolderOpen : Folder;
      return (
        <Fragment key={c.path}>
          <button type="button" className="tree-row" style={{ paddingLeft: 8 + depth * 16 }} aria-current={c.path === selected} aria-expanded={open} title={c.path}
            onClick={() => (c.path === selected ? setToggled((s) => { const n = new Set(s); if (!n.delete(c.path)) n.add(c.path); return n; }) : onOpen(c.path))}>
            <Icon /><span className="ellipsis flex-1">{c.name}</span>
            {project.issuesUnder(c.path).length > 0 && <TriangleAlert className="size-3.5! text-error!" aria-label="Con problemas" />}
            <small className="tabular-nums">{c.total}</small>
          </button>
          {open && contents(c, depth + 1)}
        </Fragment>
      );
    });
  const contents = (node: FolderNode, depth: number): ReactNode => (
    <>
      {folderRows(node, depth)}
      {node.groups.map((g) => (
        <button type="button" key={groupId(g)} className="tree-row" style={{ ...toneStyle(project.view.kinds[g.kind]?.color), paddingLeft: 8 + depth * 16 }} onClick={() => onOpen(groupId(g))}>
          <Layers /><span className="ellipsis flex-1">{g.extension ? `Archivos .${g.extension}` : "Archivos parecidos"}</span><small className="tabular-nums">{g.count}</small>
        </button>
      ))}
      {project.loose(node).map((f) => fileRow(f, depth))}
    </>
  );

  return (
    <div className="panel flex w-64 shrink-0 flex-col p-3 max-[1180px]:w-52">
      <label className="mb-2 flex h-9 items-center gap-2 rounded-[9px] border border-line-2 bg-surface px-2.5 text-soft focus-within:border-brand focus-within:ring-3 focus-within:ring-brand-soft">
        <ListFilter className="size-4 shrink-0" aria-hidden />
        <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filtrar archivos" aria-label="Filtrar archivos" className="selectable min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-soft" />
      </label>
      <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
        {query ? (matches.length ? matches.map((f) => fileRow(f, 0, true)) : <p className="px-2 py-1 text-soft">Nada con ese nombre.</p>) : contents(project.root, 0)}
      </div>
    </div>
  );
}
