import { Check, ChevronDown, CircleArrowUp, FolderOpen, Inbox, Lock, type LucideIcon, Search, Settings2, TriangleAlert } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { withTilde } from "@/lib/look";
import type { Project } from "@/lib/project";
import { type Section, SECTIONS } from "@/lib/sections";
import type { Appearance } from "@/types/Appearance";
import type { Palette } from "@/types/Palette";
import type { Issue } from "@/types/Issue";
import type { RecentProject } from "@/types/RecentProject";
import type { SectionId } from "@/types/SectionId";
import type { ThemeMode } from "@/types/ThemeMode";
import { Sign } from "@/column/Column";
import type { Signal } from "@/scripts/run";
import { IssueRow } from "./IssueList";

export const MODES: Record<ThemeMode, string> = { system: "Como el sistema", light: "Claro", dark: "Oscuro" };
export const PALETTES: Record<Palette, [string, string]> = { lagoon: ["Laguna", "#00726f"], cobalt: ["Cobalto", "#2450bd"], plum: ["Ciruela", "#86285f"], graphite: ["Grafito", "#5b676b"] };
/** What the column doesn't have: all of it without a column, and nothing if it shows the names. */
export type Menu = "all" | "own" | "none";

/** What a network says in its own words. */
export interface OwnBar {
  icon: LucideIcon;
  names: Partial<Record<SectionId, { name: string; icon: LucideIcon }>>;
  issues: { severity: "error" | "warning"; text: string; why: string; onOpen: () => void }[];
}

export function TopBar({ project, home, recent, menu, own, appearance, roomy, narrow, section, sections, proposals, waiting: waits, run, onSection, onAppearance, onSettings, onOpen, onChoose, onSearch, onIssue, onUpdate }: {
  project: Project;
  home: string;
  recent: RecentProject[];
  menu: Menu;
  own?: OwnBar;
  appearance: Appearance;
  /** There is room for everything. Otherwise, the first to lose their words are the sides. */
  roomy: boolean;
  /** There is no room for the names of the sections either. */
  narrow: boolean;
  section: Section;
  /** The ones in the bar, in their order. */
  sections: SectionId[];
  /** How many wait for an answer. */
  proposals: number;
  /** How many wait to be seen in each section. */
  waiting: Partial<Record<SectionId, number>>;
  /** What its scripts are doing. */
  run: Signal | null;
  onSection: (s: Section) => void;
  onAppearance: (a: Appearance) => void;
  onSettings: () => void;
  onOpen: (path: string) => void;
  onChoose: () => void;
  onSearch: () => void;
  onIssue: (issue: Issue) => void;
  onUpdate?: () => void;
}) {
  const [showIssues, setShowIssues] = useState(false);
  const { name } = project.view;
  // What the file of a network has wrong is already among its own.
  const issues = own ? project.view.issues.filter((i) => i.kind !== "invalid_network") : project.view.issues;
  const found = issues.length + (own?.issues.length ?? 0);
  const errors = [...issues, ...(own?.issues ?? [])].some((i) => i.severity === "error");
  const Place = own?.icon ?? FolderOpen;
  return (
    <header className="pointer-events-none absolute inset-x-4 top-4 z-[7] grid grid-cols-[1fr_auto_1fr] items-center gap-3 [&>*]:pointer-events-auto">
      {menu === "none" ? <span /> : <ProjectMenu className="glass bar max-w-full justify-self-start gap-2! pl-3!" project={project} home={home} recent={recent} alone={menu === "all"} appearance={appearance} onAppearance={onAppearance} onSettings={onSettings} onOpen={onOpen} onChoose={onChoose} onUpdate={onUpdate}>
        <Place className="size-4 shrink-0" /><b className="ellipsis">{name}</b><ChevronDown className="size-4 shrink-0" />
        {roomy && <span className="tag"><Lock />Solo lectura</span>}
      </ProjectMenu>}

      <nav className="glass bar" aria-label="Secciones">
        {sections.map((id) => {
          const { name, icon: Icon } = own?.names[id] ?? SECTIONS[id];
          const waiting = waits[id] ?? 0;
          const signal = id === "scripts" ? run : null;
          return (
            <button type="button" key={id} className="nav" title={narrow ? name : undefined} aria-current={section === id ? "page" : undefined} aria-label={waiting ? `${name}: ${waiting} por revisar` : signal ? `${name}: ${signal.text}` : name} onClick={() => onSection(id)}>
              <Icon className="size-4" />{(!narrow || section === id) && name}{waiting > 0 && <span className="count brand">{waiting}</span>}
              {signal && <span className="run-sign" data-kind={signal.kind} title={signal.text}><Sign kind={signal.kind} />{signal.count}</span>}
            </button>
          );
        })}
      </nav>

      <div className="glass bar justify-self-end">
        <button type="button" className="nav" onClick={onSearch} title="Buscar" aria-label="Buscar"><Search className="size-4" /> <kbd>Ctrl K</kbd></button>
        <Popover open={showIssues} onOpenChange={setShowIssues}>
          <PopoverTrigger className="nav px-2!" title="Problemas" aria-label={`Problemas: ${found}`}>
            {found ? <TriangleAlert className="size-4" /> : <Check className="size-4" />}<span className={`count ${errors ? "error" : ""}`}>{found}</span>
          </PopoverTrigger>
          <PopoverContent align="end" className="max-h-[70vh] w-[400px] overflow-y-auto px-4 py-2">
            {own?.issues.map((i, n) => <button type="button" key={n} className={`issue ${i.severity}`} onClick={() => { setShowIssues(false); i.onOpen(); }}><TriangleAlert /><span className="min-w-0 flex-1"><p>{i.text}</p><small>{i.why}</small></span></button>)}
            {found ? issues.slice(0, 200).map((i, n) => <IssueRow key={n} issue={i} fix onOpen={() => { setShowIssues(false); onIssue(i); }} />) : <p className="py-2">{own ? "Sin problemas en lo anotado." : "Sin problemas en las guías."}</p>}
          </PopoverContent>
        </Popover>
        <button type="button" className={roomy ? "nav" : "nav px-2!"} title="Propuestas de texto de tus agentes" aria-label={`Propuestas: ${proposals}`} aria-current={section === "proposals" ? "page" : undefined} onClick={() => onSection("proposals")}>
          <Inbox className="size-4" />{roomy && "Propuestas"}{proposals > 0 && <span className="count brand">{proposals}</span>}
        </button>
      </div>
    </header>
  );
}

/** The other projects and the settings. Without `onSettings`, as on a phone, how the app looks is chosen right here. */
export function ProjectMenu({ project, home, recent, alone = true, appearance, className, children, onAppearance, onSettings, onOpen, onChoose, onUpdate }: {
  project: Project;
  home: string;
  recent: RecentProject[];
  /** There is no column to open another. */
  alone?: boolean;
  appearance: Appearance;
  className: string;
  children: ReactNode;
  onAppearance: (a: Appearance) => void;
  onSettings?: () => void;
  onOpen: (path: string) => void;
  onChoose: () => void;
  /** Not in the browser. */
  onUpdate?: () => void;
}) {
  const { root } = project.view;
  const others = recent.filter((r) => r.path !== root && r.exists).slice(0, 6);
  /** Another panel opens instead: the keyboard stays there. */
  const away = useRef(false);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={className} title={withTilde(root, home)}>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-[280px]" onCloseAutoFocus={(e) => { if (away.current) e.preventDefault(); away.current = false; }}>
        {alone ? <>
          {/* On a phone there is only one at a time. */}
          {others.length > 0 && <DropdownMenuLabel>{onSettings ? "Abrir otro, sin cerrar este" : "Otros proyectos"}</DropdownMenuLabel>}
          {others.map((r) => <DropdownMenuItem key={r.path} title={r.path} onSelect={() => onOpen(r.path)}><span className="ellipsis">{r.name}</span></DropdownMenuItem>)}
          <DropdownMenuItem onSelect={() => { away.current = true; onChoose(); }}><FolderOpen />Abrir otra carpeta</DropdownMenuItem>
        </> : <DropdownMenuLabel className="[overflow-wrap:anywhere]"><b className="block text-ink">{project.view.name}</b>{withTilde(root, home)}</DropdownMenuLabel>}
        <DropdownMenuSeparator />
        {onSettings ? <DropdownMenuItem onSelect={onSettings}><Settings2 />Ajustes</DropdownMenuItem> : <>
        <DropdownMenuLabel>Modo</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={appearance.mode} onValueChange={(mode) => onAppearance({ ...appearance, mode: mode as ThemeMode })}>
          {Object.entries(MODES).map(([id, label]) => <DropdownMenuRadioItem key={id} value={id}>{label}</DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Paleta</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={appearance.palette} onValueChange={(palette) => onAppearance({ ...appearance, palette: palette as Palette })}>
          {Object.entries(PALETTES).map(([id, [label, color]]) => <DropdownMenuRadioItem key={id} value={id}><span className="size-3 rounded-full" style={{ background: color }} />{label}</DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
        </>}
        {onUpdate && <>{!onSettings && <DropdownMenuSeparator />}<DropdownMenuItem onSelect={onUpdate}><CircleArrowUp />Actualizar AI Orchestra</DropdownMenuItem></>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
