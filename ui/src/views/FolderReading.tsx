import { ChevronRight, Clock, Copy, CornerDownRight } from "lucide-react";
import { Permission } from "@/components/Inspector";
import { IssueRow } from "@/components/IssueList";
import { Markdown } from "@/components/Markdown";
import { FileTile, FolderTile, OutsideTile } from "@/components/Tile";
import { copy, type Loaded } from "@/lib/hooks";
import { isLater, reason, relevant } from "@/lib/instructions";
import { type FolderNode, nameOf, type Project } from "@/lib/project";
import type { Instructions } from "@/types/Instructions";
import type { OutsidePlace } from "@/types/OutsidePlace";

/** Everything an agent reads in a folder, from top to bottom. */
export function FolderReading({ project, node, instructions, onOpen, onAllow, onNotice }: {
  project: Project;
  node: FolderNode;
  instructions: Loaded<Instructions>;
  onOpen: (id: string) => void;
  onAllow: (place: OutsidePlace) => void;
  onNotice: (text: string) => void;
}) {
  const items = relevant(instructions.data?.items ?? []);
  const parent = node.path ? (project.ancestors(node.path).at(-1) ?? project.root) : undefined;
  const siblings = parent ? parent.children : node.children;
  const start = Math.max(0, siblings.findIndex((s) => s.path === node.path) - 1);
  const copyAll = async () => {
    const text = items.filter((i) => !isLater(i)).map((i) => `# ${i.path}\n\n${i.text}`).join("\n\n");
    onNotice((await copy(text)) ? "Copié lo que se lee al iniciar, en orden." : "No pude copiar el texto.");
  };
  return (
    <div className="absolute inset-0 overflow-y-auto">
      <div className="mx-auto max-w-[1360px] px-[clamp(20px,4*var(--vw),56px)] pt-[92px] pb-24">
        <nav className="mb-6 grid grid-flow-col auto-cols-fr items-stretch gap-3.5 pt-2" aria-label="Carpetas cercanas">
          {parent && <button type="button" className="relative text-left" onClick={() => onOpen(parent.path)}><FolderTile project={project} node={parent} open note="Carpeta de arriba" /><ChevronRight className="absolute top-5 -right-3.5 size-3.5 text-soft" aria-hidden /></button>}
          {siblings.slice(start, start + 4).map((s) => <button type="button" key={s.path} className="text-left" onClick={() => onOpen(s.path)}><FolderTile project={project} node={s} selected={s.path === node.path} /></button>)}
        </nav>
        <div className="mb-4 flex items-center gap-3">
          <h1 className="min-w-0 flex-1 text-[18px] font-[650] tracking-[-0.01em]">Lo que lee Claude Code en {node.path || project.view.name} <small className="ml-1.5 font-normal">de arriba abajo</small></h1>
          <button type="button" className="btn" disabled={!items.length} onClick={copyAll}><Copy className="size-4" />Copiar todo como texto</button>
        </div>
        {instructions.error && <p className="text-error">{instructions.error}</p>}
        {instructions.data && !items.length && <p className="mb-6 text-soft">Nada: no hay instrucciones para esta carpeta.</p>}
        {items.map((i, n) => {
          const file = project.files.get(i.path);
          const issues = i.outside_project ? [] : (project.issues.get(i.path) ?? []);
          return (
            <section key={i.path} className="grid grid-cols-[minmax(180px,250px)_minmax(0,660px)_minmax(0,1fr)] items-start gap-x-[clamp(20px,3*var(--vw),44px)] pb-4">
              {file && !i.outside_project ? <button type="button" className="mt-0.5 ml-3 text-left" onClick={() => onOpen(i.path)}><FileTile project={project} file={file} order={n + 1} note={reason(i, node.path)} /></button>
                : <div className="mt-0.5 ml-3"><OutsideTile path={i.path} order={n + 1} note="Fuera del proyecto" /></div>}
              <div className="sheet px-5 py-3">
                {i.imported_by && <p className="mb-1.5 flex items-center gap-2 text-[13px] text-soft"><CornerDownRight className="size-4" aria-hidden />Entra porque la importa {nameOf(i.imported_by)}</p>}
                {isLater(i) && <p className="mb-1.5 flex items-center gap-2 text-[13px] text-soft"><Clock className="size-4 shrink-0" aria-hidden />Entra después. {reason(i, node.path)}</p>}
                <Markdown text={i.text} targets={i.link_targets} onOpen={onOpen} compact />
              </div>
              <div className="max-w-[350px]">{issues.map((x, k) => <IssueRow key={k} issue={x} onOpen={onOpen} />)}</div>
            </section>
          );
        })}
        {instructions.data && <div className="mt-2 ml-3 max-w-[420px]"><Permission places={instructions.data.not_permitted} onAllow={onAllow} /></div>}
      </div>
    </div>
  );
}
