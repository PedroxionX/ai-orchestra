// The project on a phone: three sections below, and one screen on top of the other.
import { BookOpen, Boxes, ChevronDown, FileTerminal, Folder, Inbox, Search, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IssueRow } from "@/components/IssueList";
import { Permission } from "@/components/Inspector";
import { SearchDialog } from "@/components/SearchDialog";
import { ProjectMenu } from "@/components/TopBar";
import { useCore } from "@/lib/core";
import { type Loaded, useLoaded } from "@/lib/hooks";
import { isLater, reason, relevant, useInstructions } from "@/lib/instructions";
import { lookOf, plural, toneStyle, withTilde } from "@/lib/look";
import { type FolderNode, nameOf, type Project } from "@/lib/project";
import { Notebook } from "@/notebook/Notebook";
import { Proposals, useTray } from "@/proposals/Proposals";
import { MockupRows, MockupScreen, useMockups } from "@/proposals/Showcase";
import type { Instructions } from "@/types/Instructions";
import type { Issue } from "@/types/Issue";
import type { Props as ExplorerProps } from "@/views/Explorer";
import { FileReading, useEdits } from "@/views/FileReading";
import { Body, Head, Row, Screen, Seg } from "./parts";
import { Network } from "./Network";
import { Scripts } from "./Scripts";
import { type Screen as At, type Tab, useScreens } from "./screens";

/** More files than this in one folder are found by their name. */
const LIMIT = 300;

type Props = Pick<ExplorerProps, "project" | "home" | "recent" | "appearance" | "onAppearance" | "onOpen" | "onChoose" | "onNotice">;

export function Phone({ project, home, recent, appearance, onAppearance, onOpen, onChoose, onNotice }: Props) {
  const { screen, show } = useScreens(project.view.root);
  const { tray, reload } = useTray(project, onNotice);
  const mockups = useMockups(project, true, onNotice);
  const version = useMemo(() => ({ project, tray }), [project, tray]);
  const { edits, markUnsaved } = useEdits();
  const [searching, setSearching] = useState(false);
  const page = useRef<HTMLDivElement>(null);
  useSpaceOverKeyboard(page);

  const section = screen.at === "project" || screen.at === "file" || screen.at === "scripts" ? "project" : screen.at === "tray" || screen.at === "proposal" || screen.at === "mockup" ? "tray" : "notebook";
  /** The notebook and the proposals stay as they were once opened. */
  const opened = useRef(new Set<string>());
  opened.current.add(section);
  const root = screen.at === "notebook" || screen.at === "tray" || (screen.at === "project" && !screen.folder);
  const node = (screen.at === "project" ? project.folders.get(screen.folder) : undefined) ?? project.root;
  const { instructions, allow } = useInstructions(project, node.path, onNotice);

  const go = useCallback((id: string) => {
    const found = project.find(id);
    if (found?.type === "file") show({ at: "file", path: found.id });
    else if (found?.type === "folder") show({ at: "project", folder: found.id, tab: "files" });
  }, [project, show]);
  const goToIssue = (i: Issue) => (i.kind === "stale_index" || i.kind === "unlisted_folder" ? onNotice("El índice se arregla desde la computadora.") : go(i.path));

  const issues = node.path ? project.issuesUnder(node.path) : project.view.issues;
  const core = useCore();
  const isNetwork = project.view.network;
  const net = useLoaded(() => (isNetwork ? core.network() : Promise.resolve(null)), "network", [core, project]);
  const own = node.path ? [] : (net.data?.issues ?? []);
  const waiting = (tray?.proposals.length ?? 0) + mockups.waiting;
  const file = screen.at === "file" ? project.files.get(screen.path) : undefined;
  const tabs = [["project", "Proyecto", Boxes, { at: "project", folder: "", tab: "receives" }], ["notebook", "Cuaderno", BookOpen, { at: "notebook" }], ["tray", "Propuestas", Inbox, { at: "tray" }]] as const;

  return (
    <div className="phone" ref={page}>
      {root && (
        <header className="phone-head">
          <ProjectMenu className="phone-name" project={project} home={home} recent={recent} appearance={appearance} onAppearance={onAppearance} onOpen={onOpen} onChoose={onChoose}>
            <b className="ellipsis">{project.view.name}</b><ChevronDown className="size-4 shrink-0" />
          </ProjectMenu>
          <button type="button" className="icon-btn" aria-label="Buscar" onClick={() => setSearching(true)}><Search className="size-5" /></button>
        </header>
      )}
      <main className="phone-main">
        {screen.at === "project" && (
          <Screen label={node.path || project.view.name}>
            {node.path && <Head title={node.name} sub={plural(node.total, "archivo")} />}
            <Seg label="Qué ver" at={screen.tab} names={{ receives: project.view.network && !node.path ? "Red" : "Qué recibe", files: "Archivos", issues: `Problemas ${issues.length + own.length}` } satisfies Record<Tab, string>} onPick={(tab) => show({ ...screen, tab }, true)} />
            <Body id={`${node.path}/${screen.tab}`}>
              {screen.tab === "receives" && project.view.network && !node.path ? <Network view={net.data} error={net.error} />
                : screen.tab === "receives" ? <Receives project={project} home={home} node={node} instructions={instructions} onOpen={go} onAllow={allow} />
                : screen.tab === "files" ? <>
                  {!node.path && <Row icon={FileTerminal} name="Scripts" about="Los que ya tiene el proyecto, y qué hace cada uno" onClick={() => show({ at: "scripts" })} />}
                  <Files project={project} node={node} onOpen={go} />
                </>
                : issues.length + own.length ? <>
                  {own.map((i, n) => <div key={`own ${n}`} className={`issue ${i.severity}`}><TriangleAlert /><span className="min-w-0 flex-1"><p>{i.text}</p><small>{i.why}</small></span></div>)}
                  {issues.slice(0, LIMIT).map((i, n) => <IssueRow key={n} issue={i} fix onOpen={() => goToIssue(i)} />)}
                </>
                : <p className="text-soft">{isNetwork ? "Sin problemas en lo anotado." : "Sin problemas en las guías."}</p>}
            </Body>
          </Screen>
        )}
        {screen.at === "scripts" && <Scripts project={project} onOpen={go} />}
        {screen.at === "file" && (
          <Screen label={screen.path}>
            {file ? <FileReading key={file.path} project={project} file={file} line={null} edits={edits} onUnsaved={markUnsaved} onEditing={nothing} onOpen={go} onNotice={onNotice} />
              : <><Head title={nameOf(screen.path)} /><div className="phone-body"><p>Este archivo ya no está en el proyecto.</p></div></>}
          </Screen>
        )}
        {opened.current.has("notebook") && <Notebook version={version} active={section === "notebook"} onOpenFile={go} onNotice={onNotice} screen={screen} onScreen={show} />}
        {opened.current.has("tray") && <Proposals tray={tray} home={home} hidden={section !== "tray"} reload={reload} onNotice={onNotice} screen={screen} onScreen={show} more={<MockupRows mockups={mockups} onScreen={show} />} />}
        {screen.at === "mockup" && <MockupScreen id={screen.id} mockups={mockups} onNotice={onNotice} />}
      </main>
      {root && (
        <nav className="phone-tabs" aria-label="Secciones">
          {tabs.map(([id, name, Icon, to]) => (
            <button type="button" key={id} aria-current={section === id ? "page" : undefined} aria-label={id === "tray" && waiting ? `${name}: ${waiting}` : name} onClick={() => { show(to satisfies At, true); if (id === "tray") { void reload(); void mockups.reload(); } }}>
              <Icon className="size-5" />{name}{id === "tray" && waiting > 0 && <span className="phone-dot">{waiting}</span>}
            </button>
          ))}
        </nav>
      )}
      <SearchDialog project={project} open={searching} onOpenChange={setSearching} onPick={go} />
    </div>
  );
}

const nothing = () => {};

/** The keyboard goes over the page. The screen takes what is left in sight, so its buttons are not covered. */
function useSpaceOverKeyboard(page: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const seen = window.visualViewport;
    if (!seen) return;
    const fit = () => {
      // With the page made bigger, what is in sight is only a part of it.
      if (!page.current || seen.scale > 1.01) return;
      page.current.style.height = `${seen.height}px`;
      scrollTo(0, 0);
    };
    fit();
    seen.addEventListener("resize", fit);
    return () => seen.removeEventListener("resize", fit);
  }, [page]);
}

function Receives({ project, home, node, instructions, onOpen, onAllow }: { project: Project; home: string; node: FolderNode; instructions: Loaded<Instructions>; onOpen: (id: string) => void; onAllow: Parameters<typeof Permission>[0]["onAllow"] }) {
  const items = relevant(instructions.data?.items ?? []);
  if (instructions.error) return <p className="text-error">{instructions.error}</p>;
  if (!instructions.data) return null;
  return (
    <>
      {!items.length && <p className="text-soft">Nada: no hay instrucciones para esta carpeta.</p>}
      <ol className="steps phone-steps">
        {items.map((i, n) => (
          <li key={i.path} className={isLater(i) ? "later" : ""}>
            <span className="step-number">{n + 1}</span>
            <button type="button" disabled={i.outside_project || !project.files.has(i.path)} onClick={() => onOpen(i.path)}>
              <b>{i.outside_project ? withTilde(i.path, home) : nameOf(i.path)}</b><small>{isLater(i) && "Después: "}{isLater(i) ? lower(reason(i, node.path)) : reason(i, node.path)}</small>
            </button>
          </li>
        ))}
      </ol>
      <Permission places={instructions.data.not_permitted} onAllow={onAllow} />
    </>
  );
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

function Files({ project, node, onOpen }: { project: Project; node: FolderNode; onOpen: (id: string) => void }) {
  return (
    <>
      {node.children.map((c) => <Row key={c.path} icon={Folder} name={c.name} about={plural(c.total, "archivo")} onClick={() => onOpen(c.path)} />)}
      {node.files.slice(0, LIMIT).map((f) => {
        const look = lookOf(project, f);
        const issues = project.issues.get(f.path)?.length ?? 0;
        return <Row key={f.path} icon={look.icon} style={toneStyle(look.color)} name={nameOf(f.path)} about={`${look.kindName}${issues ? `, con ${plural(issues, "problema")}` : ""}`} onClick={() => onOpen(f.path)} />;
      })}
      {node.files.length > LIMIT && <p className="py-3 text-soft">Y {node.files.length - LIMIT} más. Búscalos por su nombre con la lupa.</p>}
      {!node.children.length && !node.files.length && <p className="text-soft">Esta carpeta no tiene archivos.</p>}
    </>
  );
}

