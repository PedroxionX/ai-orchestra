import { Bot, Hand, ListFilter, Maximize, Minus, MousePointer2, Network, PanelRight, Plus, RotateCcw, ScrollText, Shapes, Signpost } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Canvas, type CanvasHandle } from "@/canvas/Canvas";
import { type Edge, edges, initialOpen, type LayoutOptions, outsideId, type Tile } from "@/canvas/layout";
import { ArchitectureSection } from "@/architecture/ArchitectureSection";
import { AgentText, FileInspector, FolderInspector, GroupInspector } from "@/components/Inspector";
import { NOTHING_SEEN, type Outline } from "@/components/StructureTree";
import { SearchDialog } from "@/components/SearchDialog";
import { SettingsDialog } from "@/components/SettingsDialog";
import { type Menu, TopBar } from "@/components/TopBar";
import { core as every, messageOf, useCore } from "@/lib/core";
import { isLater, relevant, useInstructions } from "@/lib/instructions";
import { iconNamed, toneStyle } from "@/lib/look";
import { copy } from "@/lib/hooks";
import { shows } from "@/lib/order";
import { groupId, parentOf, type Project } from "@/lib/project";
import { useRoom } from "@/lib/room";
import { barWidth, type Section } from "@/lib/sections";
import type { Word } from "@/lib/entries";
import type { Place } from "@/lib/unsaved";
import { Notebook } from "@/notebook/Notebook";
import { ProjectIndex } from "@/project-index/ProjectIndex";
import { Proposals, useTray } from "@/proposals/Proposals";
import { Showcase, useMockups } from "@/proposals/Showcase.tsx";
import { allSpecs, type At, goTo as goToFirst, specOf } from "@/specs/specs";
import { SpecNote, SpecsSection, useSpecs } from "@/specs/SpecsSection";
import { ScriptsSection, useScripts } from "@/scripts/ScriptsSection";
import { useSignals } from "@/scripts/running";
import { useTerminals } from "@/scripts/Terminal";
import { SyncBar } from "@/sync/SyncBar";
import type { SyncStatus } from "@/types/SyncStatus";
import { RunTests } from "@/tests/RunTests";
import { TestsSection, useTests } from "@/tests/TestsSection";
import { useWork } from "@/work/useWork";
import { storiesOf } from "@/work/work";
import { WorkSection } from "@/work/WorkSection";
import type { Appearance } from "@/types/Appearance";
import type { CanvasLayout } from "@/types/CanvasLayout";
import type { Issue } from "@/types/Issue";
import type { PreparedStep } from "@/types/PreparedStep";
import type { RecentProject } from "@/types/RecentProject";
import type { SectionChoice } from "@/types/SectionChoice";
import type { WorkLink } from "@/types/WorkLink";
import { FileReading, useEdits } from "./FileReading";
import { FolderReading } from "./FolderReading";
import { FolderTiles } from "./FolderTiles";

type View = "canvas" | "tiles" | "reading" | "index";
const VIEWS: Record<View, [typeof Network, string]> = { canvas: [Network, "Lienzo"], tiles: [Shapes, "Cuadros"], reading: [ScrollText, "Lectura"], index: [Signpost, "Índice"] };

/** With more connections than this, drawing them all is slow and unreadable: only the selected tile's are shown. */
const MANY_EDGES = 120;

export interface Props {
  project: Project;
  saved: CanvasLayout;
  home: string;
  recent: RecentProject[];
  menu: Menu;
  theme: string;
  appearance: Appearance;
  onAppearance: (a: Appearance) => void;
  /** The sections of the bar, in the order the person wants. */
  sections: SectionChoice[];
  onSections: (sections: SectionChoice[]) => void;
  onOpen: (path: string) => void;
  onChoose: () => void;
  onUpdate?: () => void;
  onNotice: (text: string) => void;
  settings: boolean;
  onSettings: (open: boolean) => void;
  version: string;
  /** Something that is not saved, to go and see it. Another one each time. */
  wanted: Place | null;
  /** One mockup takes the whole window, or not anymore. */
  onCover: (covered: boolean) => void;
  /** Its proposals were read again: what waits in it may be other. */
  onLooked: (root: string) => void;
  /** What Git needs of the person, to say it in the column too. */
  onSync: (root: string, word: Word | null) => void;
}

export function Explorer({ project, saved, home, recent, menu, theme, appearance, onAppearance, sections, onSections, onOpen, onChoose, onNotice, onUpdate, settings, onSettings, version: appVersion, wanted, onCover, onLooked, onSync }: Props) {
  const core = useCore();
  const canvas = useRef<CanvasHandle>(null);
  const bars = useRef<HTMLDivElement>(null);
  const { width, shown } = useRoom();
  const narrow = width < 1180;
  const panel = narrow ? 304 : 360;

  const [chosen, setSection] = useState<Section>("project");
  /** Off, or in another device, nothing is known. */
  const [git, setGit] = useState<SyncStatus | null>(null);
  const specs = useSpecs(project, shows(sections, "specs"), onNotice);
  /** A step to keep in the notebook. */
  const [made, setMade] = useState<PreparedStep | null>(null);
  // The specs may be turned off, or deleted, while looking at them.
  const showsTests = shows(sections, "tests");
  const canTest = useMemo(() => showsTests && [...project.files.values()].some((f) => f.language !== null), [showsTests, project]);
  const section = (chosen === "specs" && !specs.view) || (chosen === "tests" && !canTest) ? "project" : chosen;
  /** One that is turned off is still in the bar while something else led there, like «Abrir en el Cuaderno». */
  const inBar = useMemo(() => sections.filter((s) => (s.shown || s.id === section) && (s.id !== "specs" || specs.view) && (s.id !== "tests" || canTest)).map((s) => s.id), [sections, section, specs.view, canTest]);
  // Turned off while looking at it, it leaves.
  const off = sections.filter((s) => !s.shown).map((s) => s.id).join();
  useEffect(() => setSection((now) => (off.split(",").includes(now) ? "project" : now)), [off]);
  // The two sides of the bar take 611 with their words and 413 without them. Without the project's name, less.
  const bar = barWidth(inBar);
  const sides = menu === "none" ? -144 : 0;
  const terminals = useTerminals();
  const kept = useSyncExternalStore(terminals.watch, terminals.kept);
  // A run of its own script may end while they are on screen.
  const tests = useTests(useMemo(() => ({ project, kept }), [project, kept]), section === "tests", onNotice);
  const canRun = every.cannotRun === null;
  const scripts = useScripts(project, section === "scripts" || (canRun && section === "tests"), onNotice);
  const ofTests = useMemo(() => (canRun ? scripts.view?.scripts.filter((s) => !s.gone && s.note.marks.includes("tests")) ?? [] : []), [canRun, scripts.view]);
  const { onWant } = scripts;
  const runTests = useCallback((id: string) => { onWant(id); setSection("scripts"); }, [onWant]);
  const seeTests = () => {
    tests.onPick(null);
    if (tests.look === "tdd") tests.onLook("runs");
    setSection("tests");
  };
  const run = useSignals().get(project.view.root) ?? null;
  const work = useWork(project, shows(sections, "work") || section === "work", onNotice);
  /** What a card is linked to, to see it in its section. */
  const [linked, setLinked] = useState<WorkLink | null>(null);
  useEffect(() => { if (section !== "notebook" && section !== "mockups") setLinked(null); }, [section]);
  const [notebookOpened, setNotebookOpened] = useState(false);
  const [trayOpened, setTrayOpened] = useState(false);
  const [mockupsOpened, setMockupsOpened] = useState(false);
  const [architectureOpened, setArchitectureOpened] = useState(false);
  const { tray, reload } = useTray(project, onNotice);
  const mockups = useMockups(project, shows(sections, "mockups") || section === "mockups", onNotice);
  useEffect(() => { if (tray) onLooked(core.root); }, [core, tray, mockups.list, onLooked]);
  /** A mockup takes the whole window. */
  const [covered, setCovered] = useState(false);
  const cover = useCallback((on: boolean) => { setCovered(on); onCover(on); }, [onCover]);
  /** Another one each time the project or a notebook may have changed. */
  const version = useMemo(() => ({ project, tray }), [project, tray]);
  const [indexOpened, setIndexOpened] = useState(false);
  const [selected, setSelected] = useState("");
  const [outline, setOutline] = useState<Outline>(NOTHING_SEEN);
  const [view, setView] = useState<View>("canvas");
  const { edits, markUnsaved } = useEdits();
  /** The document on screen is being corrected: its own bar takes the place of the views. */
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(saved.open_folders ?? initialOpen(project)));
  const [moved, setMoved] = useState<CanvasLayout["moved"]>(saved.moved);
  const [uml, setUml] = useState(true);
  const [wires, setWires] = useState(true);
  const [details, setDetails] = useState(true);
  const detailsId = useId();
  const [hand, setHand] = useState(false);
  const [legend, setLegend] = useState(false);
  const [kinds, setKinds] = useState<ReadonlySet<string>>(new Set());
  const [agentText, setAgentText] = useState(false);
  const [searching, setSearching] = useState(false);

  // What was selected may have been deleted outside the app.
  const item = project.find(selected) ?? { type: "folder" as const, id: "", node: project.root };
  const folder = item.type === "folder" ? item.node.path : item.type === "file" ? parentOf(item.id) : item.group.folder;
  const { instructions, permissions, allow } = useInstructions(project, folder, onNotice);
  const steps = useMemo(() => (item.type === "folder" ? relevant(instructions.data?.items ?? []) : []), [item.type, instructions.data]);

  // The index belongs to the whole project, whatever is selected.
  const available: View[] = item.type === "folder" ? ["canvas", "tiles", "reading", "index"] : item.type === "file" ? ["canvas", "reading", "index"] : ["canvas", "index"];
  const shownView = available.includes(view) ? view : "canvas";

  // The arrangement is remembered in the user's folder, never in the project.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const timer = setTimeout(() => core.saveCanvas({ open_folders: [...open], moved, look: null }).catch((e) => onNotice(messageOf(e))), 500);
    return () => clearTimeout(timer);
  }, [core, open, moved, onNotice]);

  const toggle = useCallback((id: string, on?: boolean) => {
    setOpen((s) => {
      const next = new Set(s);
      if (on ?? !next.has(id)) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  const close = useCallback((id: string) => toggle(id, false), [toggle]);

  /** Goes to a file or folder from anywhere, opening whatever hides it. */
  const go = useCallback((path: string) => {
    const found = project.find(path);
    if (!found) return;
    setSection("project");
    setView((v) => (v === "index" ? "canvas" : v));
    setSelected(found.id);
    const group = found.type === "file" ? project.groupOf(path) : undefined;
    setOpen((s) => {
      const needed = project.ancestors(found.type === "group" ? `${found.group.folder}/x` : found.id).map((n) => n.path).concat(group ? groupId(group) : []);
      return needed.every((n) => s.has(n)) ? s : new Set([...s, ...needed]);
    });
    canvas.current?.reveal(found.id);
  }, [project]);

  /** Its text, at that line. */
  const goToLine = useCallback((path: string, line?: number) => {
    go(path);
    setOutline((o) => ({ ...o, at: line === undefined ? null : { path, line } }));
    setView("reading");
  }, [go]);

  const show = (v: View) => {
    setView(v);
    if (v === "index") setIndexOpened(true);
  };
  const goToIssue = (issue: Issue) => {
    if (issue.kind !== "stale_index" && issue.kind !== "unlisted_folder") return go(issue.path);
    setSection("project");
    show("index");
  };

  const pick = useCallback((tile: Tile | null) => {
    if (!tile) return setSelected("");
    const c = tile.content;
    if (c.type === "missing") return setSelected(c.connection.from);
    if (c.type === "outside" || c.type === "outside-box") return;
    setSelected(tile.id);
    if (c.type === "closed") toggle(tile.id, true);
  }, [toggle]);

  const activate = useCallback((tile: Tile) => {
    const c = tile.content;
    if (c.type === "file") setView("reading");
    else if (c.type === "open") close(tile.id);
    else if (c.type === "closed" || c.type === "group") toggle(tile.id, true);
  }, [close, toggle]);

  const goTo = (s: Section) => {
    setSection(s);
    if (s === "notebook") setNotebookOpened(true);
    if (s === "architecture") setArchitectureOpened(true);
    if (s === "proposals") {
      setTrayOpened(true);
      void reload();
    }
    if (s === "mockups") {
      setMockupsOpened(true);
      void mockups.reload();
    }
  };

  const goToSpec = (at: At) => {
    specs.onAt(at);
    setSection("specs");
  };
  const goToLink = async (link: WorkLink) => {
    if (link.kind === "commit") return onNotice(await copy(link.to) ? `Copié el commit ${link.to.slice(0, 7)}.` : `Es el commit ${link.to}.`);
    if (link.kind === "spec") {
      const spec = specs.view && specOf(specs.view, link.to);
      return spec ? goToSpec(goToFirst(spec)) : onNotice("Prende Specs en Ajustes para verla.");
    }
    if (link.kind === "tdd") {
      tests.onLook("tdd");
      tests.onBench({ at: "change", number: Number(link.to) });
      return goTo("tests");
    }
    setLinked({ ...link });
    goTo(link.kind === "prompt" ? "notebook" : "mockups");
  };
  /** The cards of a spec: everything else that was being looked for is left aside. */
  const goToStories = (folder: string) => {
    work.acts.open(null);
    work.set((s) => ({ look: "columns", by: { ...s.by, columns: "state" }, filter: { query: folder, epic: null, tag: null, state: null } }));
    goTo("work");
  };

  useEffect(() => {
    if (!wanted) return;
    const { at, path } = wanted;
    if (at === "index") {
      setSection("project");
      show("index");
    } else if (at === "reading" && path !== undefined) {
      go(path);
      setView("reading");
    } else if (at === "specs" && path !== undefined && specs.view) goToSpec({ spec: specOf(specs.view, path)?.folder ?? null, doc: path, line: null });
    else if (at !== "reading") goTo(at);
    // Only when it is asked for.
  }, [wanted]);

  useEffect(() => {
    if (!shown) return;
    const keys = (e: KeyboardEvent) => {
      // While writing, the same keys make a link.
      if (!e.defaultPrevented && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearching((s) => !s);
      }
    };
    addEventListener("keydown", keys);
    return () => removeEventListener("keydown", keys);
  }, [shown]);

  const options = useMemo<LayoutOptions>(() => ({
    open, moved, uml, outside: steps.filter((s) => s.outside_project).map((s) => s.path),
  }), [open, moved, uml, steps]);

  const { order, chain } = useMemo(() => {
    const ids = steps.map((s) => (s.outside_project ? outsideId(s.path) : s.path));
    return { order: new Map(ids.map((id, i) => [id, i + 1])), chain: steps.flatMap((s, i) => (isLater(s) ? [] : [ids[i] as string])) };
  }, [steps]);

  const [hiddenEdges, setHiddenEdges] = useState(0);
  const edgesOf = useCallback((tiles: Tile[]) => {
    const byId = new Map(tiles.map((t) => [t.id, t]));
    const path: Edge[] = [];
    // The path an agent follows, from one instruction file to the next.
    for (let i = 1; i < chain.length; i++) {
      const [from, to] = [byId.get(chain[i - 1] ?? ""), byId.get(chain[i] ?? "")];
      if (from && to) path.push({ from, to, kind: project.outgoing.get(from.id)?.some((c) => c.kind === "imports" && c.to === to.id) ? "imports" : "mentions", broken: false });
    }
    const all = wires ? edges(project, tiles) : [];
    const key = (e: Edge) => `${e.from.id}>${e.to.id}`;
    const inPath = new Set(path.map(key));
    const own = (e: Edge) => e.from.id === item.id || e.to.id === item.id;
    const shown = (all.length > MANY_EDGES ? all.filter((e) => own(e) || e.broken) : all).filter((e) => !inPath.has(key(e)));
    return { edges: shown.concat(wires ? path : []), strong: (e: Edge) => inPath.has(key(e)) || (item.id !== "" && own(e)), hidden: all.length > MANY_EDGES ? all.length : 0 };
  }, [project, wires, chain, item.id]);
  const report = useCallback((tiles: Tile[]) => {
    const result = edgesOf(tiles);
    // Told after rendering: the canvas asks for the edges while it renders.
    queueMicrotask(() => setHiddenEdges(result.hidden));
    return result;
  }, [edgesOf]);

  const isDimmed = useCallback((t: Tile) => {
    if (!kinds.size) return false;
    const c = t.content;
    return c.type === "file" ? !kinds.has(c.file.kind) : c.type === "group" ? !kinds.has(c.group.kind) : c.type === "missing" || c.type === "outside";
  }, [kinds]);

  /** What was prepared goes to the notebook, where it is given a name. */
  const keep = (p: PreparedStep) => { setNotebookOpened(true); setMade({ ...p }); };
  const common = { project, onOpen: go, onNotice };
  const note = specs.view && item.type !== "group" ? <SpecNote view={specs.view} path={item.id} onGo={goToSpec} /> : null;
  const hasPanel = shownView === "canvas" || shownView === "tiles";
  /** It is hidden only in the canvas, which has the button to bring it back. */
  const showPanel = hasPanel && (details || shownView !== "canvas");
  /** What the panel takes from the canvas. */
  const taken = showPanel ? panel + 16 : 0;
  const kindList = Object.entries(project.view.kinds).filter(([id]) => project.kindCounts.has(id));

  return (
    <>
    <div className={`absolute inset-x-0 top-0 overflow-hidden ${every.syncs && !covered ? "bottom-9" : "bottom-0"}`}>
      {/* Kept as it is while in the notebook: coming back finds everything in its place. */}
      <div data-no-files={shownView === "index" ? "Abre una tarea y suéltalo en «Lee antes»." : item.type === "file" ? "Aquí no se agregan archivos. Se puede soltar uno en un .md mientras lo editas." : "Aquí no se agregan archivos al proyecto: solo se corrigen sus .md."} style={section === "project" ? undefined : { visibility: "hidden" }} inert={section !== "project"}>
      {shownView === "canvas" && (
        <Canvas ref={canvas} project={project} options={options} edgesOf={report} selected={selectedTile(item.id, selected)} order={order} isDimmed={isDimmed} hand={hand} panel={taken} bottom={() => (bars.current?.offsetHeight ?? 48) + 40} theme={theme}
          onSelect={pick} onActivate={activate} onClose={close} onMove={(id, offset) => setMoved((m) => ({ ...m, [id]: offset }))} />
      )}
      {shownView === "tiles" && item.type === "folder" && <FolderTiles {...common} node={item.node} uml={uml} onUml={setUml} panel={panel} />}
      {shownView === "reading" && item.type === "folder" && <FolderReading {...common} node={item.node} instructions={instructions} onAllow={allow} />}
      {shownView === "reading" && item.type === "file" && <FileReading key={item.id} {...common} file={item.file} line={outline.at?.path === item.id ? outline.at.line : null} edits={edits} onUnsaved={markUnsaved} onEditing={setEditing} />}
      {indexOpened && <ProjectIndex project={project} hidden={shownView !== "index"} onNotice={onNotice} />}

      {hasPanel && (
        <div id={detailsId} className="side-details absolute top-20 right-4 bottom-4 z-[4]" style={{ width: panel }} inert={!showPanel}>
          {item.type === "file" ? <FileInspector {...common} extra={note} file={item.file} outline={outline} onOutline={(next) => setOutline((o) => ({ ...o, ...next }))}
              onRead={(line) => { setOutline((o) => ({ ...o, at: line === null ? null : { path: item.id, line } })); setView("reading"); }} />
            : item.type === "group" ? <GroupInspector {...common} group={item.group} />
            : <FolderInspector {...common} extra={note} home={home} node={item.node} instructions={instructions} onAllow={allow} />}
        </div>
      )}

      {shownView === "canvas" && (
        <>
          <div className="glass absolute top-1/2 left-4 z-[5] flex w-12 -translate-y-1/2 flex-col gap-1 p-1.5" role="toolbar" aria-orientation="vertical" aria-label="Herramientas del lienzo">
            <Tool icon={MousePointer2} label="Seleccionar. Arrastra el cuadro elegido para moverlo" on={!hand} onClick={() => setHand(false)} />
            <Tool icon={Hand} label="Mover el lienzo" on={hand} onClick={() => setHand(true)} />
            <Line />
            <Tool icon={ListFilter} label="Nombres de los tipos" on={legend} onClick={() => setLegend(!legend)} />
            <Tool icon={Shapes} label="Datos UML" on={uml} onClick={() => setUml(!uml)} />
            <Tool icon={Network} label="Conexiones" on={wires} onClick={() => setWires(!wires)} />
            <Tool icon={PanelRight} label="Panel de detalles" on={details} controls={detailsId} onClick={() => setDetails(!details)} />
            <Line />
            <Tool icon={Bot} label="Ver como agente" on={agentText} onClick={() => setAgentText(!agentText)} />
            <Tool icon={Maximize} label="Ver todo" onClick={() => canvas.current?.fit()} />
            {Object.keys(moved).length > 0 && <Tool icon={RotateCcw} label="Regresar los cuadros a su lugar" onClick={() => setMoved({})} />}
          </div>
          {hiddenEdges > 0 && <p className="glass absolute top-20 left-[84px] z-[4] px-3 py-1.5 text-[12.5px] text-soft">Hay {hiddenEdges.toLocaleString("es-MX")} conexiones. Se ven solo las del cuadro elegido.</p>}
        </>
      )}

      {agentText && hasPanel && (
        <div className="beside-details absolute bottom-20 z-[6] flex max-h-[60%] w-[min(520px,45%)] flex-col" style={{ right: taken + 16 }}>
          <AgentText project={project} folder={folder} onNotice={onNotice} onClose={() => setAgentText(false)} refresh={permissions} />
        </div>
      )}

      {/* One row that wraps upwards when the window is narrow or there are many kinds. */}
      <div ref={bars} className={`beside-details pointer-events-none absolute bottom-4 z-[6] flex flex-wrap-reverse items-end gap-3 [&>*]:pointer-events-auto ${shownView === "canvas" ? "left-[84px] justify-between" : "left-4 justify-center"}`} style={{ right: shownView === "index" ? "calc(clamp(320px, 33 * var(--vw), 470px) + 32px)" : taken + 16 }}>
        {shownView === "canvas" && (
          <div className={`glass flex min-w-0 flex-wrap gap-0 p-1.5 ${legend ? "max-w-[560px]" : ""}`} role="group" aria-label="Filtrar por tipo">
            {kindList.map(([id, kind]) => {
              const Icon = iconNamed(kind.icon);
              const on = kinds.has(id);
              return (
                <button type="button" key={id} className="nav gap-1! px-[7px]!" aria-pressed={on} title={kind.name} aria-label={`${kind.name}: ${project.kindCounts.get(id)}`}
                  onClick={() => setKinds((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; })}>
                  <Icon className="size-4" style={on ? undefined : { ...toneStyle(kind.color), color: "var(--tone)" }} />
                  {legend && <span>{kind.name}</span>}
                  <small className="tabular-nums" style={on ? { color: "inherit" } : undefined}>{project.kindCounts.get(id)}</small>
                </button>
              );
            })}
          </div>
        )}
        {available.length > 1 && !editing && (
          <nav className="glass bar" aria-label="Vista">
            {available.map((v) => {
              const [Icon, label] = VIEWS[v];
              return <button type="button" key={v} className="nav" aria-pressed={v === shownView} onClick={() => show(v)}><Icon className="size-4" />{label}</button>;
            })}
          </nav>
        )}
        {shownView === "canvas" && (
          <div className="glass bar ml-auto">
            <button type="button" className="icon-btn" title="Alejar" aria-label="Alejar" onClick={() => canvas.current?.zoomBy(0.8)}><Minus className="size-4" /></button>
            <button type="button" className="icon-btn" title="Acercar" aria-label="Acercar" onClick={() => canvas.current?.zoomBy(1.25)}><Plus className="size-4" /></button>
          </div>
        )}
      </div>
      <p className="sr-only" aria-live="polite">{item.id || project.view.name}</p>
      </div>
      <div className="contents" data-no-files="Suéltalo sobre el texto de un prompt.">
      {notebookOpened && <Notebook version={version} active={section === "notebook"} made={made} onMade={() => setSection("notebook")} {...(linked?.kind === "prompt" && { screen: { at: "prompt", origin: "project", name: linked.to } as const })} onOpenFile={go} onNotice={onNotice} />}
      </div>
      <div className="contents" data-no-files="El diagrama lo propone un agente. Aquí no se sueltan archivos.">
      {architectureOpened && <ArchitectureSection project={project} version={version} hidden={section !== "architecture"} onOpen={go} onNotice={onNotice} />}
      </div>
      <div className="contents" data-no-files="Las specs solo se leen. Aquí no se sueltan archivos.">
      {section === "specs" && specs.view && <SpecsSection git={git} specs={specs} view={specs.view} project={project} version={version} {...(work.view && { stories: { of: (folder: string) => storiesOf(work.view!, folder), onGo: goToStories } })} onOpenFile={go} onNotebook={keep} onNotice={onNotice} />}
      </div>
      <div className="contents" data-no-files="Los reportes se guardan desde la terminal. Aquí no se sueltan archivos.">
      {section === "tests" && <TestsSection tests={tests} run={ofTests.length ? <RunTests scripts={ofTests} terminals={terminals} onRun={runTests} /> : null} project={project} version={version} onOpenFile={goToLine} onNotebook={keep} onNotice={onNotice} />}
      </div>
      <div className="contents" data-no-files="Aquí no se sueltan archivos. Para agregar un script, usa «Escoger un archivo».">
      {section === "scripts" && <ScriptsSection scripts={scripts} terminals={terminals} project={project} onOpenFile={goToLine} onNotice={onNotice} onTests={canTest ? seeTests : undefined} />}
      </div>
      <div className="contents" data-no-files="Aquí no se sueltan archivos. En una tarjeta se enlaza lo que ya está en el proyecto.">
      {section === "work" && <WorkSection work={work} version={version} onGo={(link) => void goToLink(link)} onNotebook={keep} onNotice={onNotice} />}
      </div>
      <div className="contents" data-no-files="Las propuestas las entrega un agente. Aquí no se sueltan archivos.">
      {trayOpened && <Proposals tray={tray} home={home} hidden={section !== "proposals"} reload={reload} onNotice={onNotice} />}
      </div>
      <div className="contents" data-no-files="Los mockups los entrega un agente. Aquí no se sueltan archivos.">
      {mockupsOpened && <Showcase mockups={mockups} hidden={section !== "mockups"} wanted={linked?.kind === "mockup" ? linked : null} onNotice={onNotice} onNotebook={() => goTo("notebook")} onCover={cover} />}
      </div>
      <div className="contents" inert={covered}>
      <TopBar run={run} section={section} sections={inBar} onSettings={() => onSettings(true)} proposals={tray?.proposals.length ?? 0} waiting={{ mockups: mockups.waiting, work: work.waiting }} onSection={goTo} project={project} home={home} recent={recent} menu={menu} appearance={appearance} roomy={width >= Math.max(1320, bar + sides + 611)} narrow={narrow || width < bar + sides + 413} onAppearance={onAppearance} onOpen={onOpen} onChoose={onChoose} onUpdate={onUpdate} onSearch={() => setSearching(true)} onIssue={goToIssue} />
      </div>
      {settings && shown && <SettingsDialog appearance={appearance} onAppearance={onAppearance} sections={sections} onSections={onSections} name={project.view.name} specs={specs.view && allSpecs(specs.view).length} version={appVersion} onUpdate={onUpdate} onClose={() => onSettings(false)} />}
      <SearchDialog project={project} open={searching} onOpenChange={setSearching} onPick={go} />
    </div>
    {every.syncs && <SyncBar project={project} hidden={covered} onNotice={onNotice} onWord={onSync} onStatus={setGit} />}
    </>
  );
}

/** The root is not a tile: it only counts as selected when nothing else is. */
const selectedTile = (id: string, chosen: string) => (id === "" ? null : id || chosen);

const Line = () => <span className="mx-1.5 my-1 h-px w-[22px] bg-line-2 opacity-60" />;

function Tool({ icon: Icon, label, on, controls, onClick }: { icon: typeof Network; label: string; on?: boolean; controls?: string; onClick: () => void }): ReactNode {
  return <button type="button" className="icon-btn" title={label} aria-label={label} aria-pressed={on} aria-controls={controls} onClick={onClick}><Icon className="size-4" /></button>;
}

