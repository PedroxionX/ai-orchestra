// A network on screen. Its two views, its scripts and its notebook share what is chosen, what is allowed and the terminals.
import { Network, Search } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { SettingsDialog } from "@/components/SettingsDialog";
import { TopBar } from "@/components/TopBar";
import { Command, CommandDialog, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { core as every, messageOf, useCore } from "@/lib/core";
import { copy } from "@/lib/hooks";
import { useRoom } from "@/lib/room";
import { barWidth, type Section } from "@/lib/sections";
import { useUnsaved } from "@/lib/unsaved";
import { plain, wordsOf } from "@/lib/words";
import { Notebook } from "@/notebook/Notebook";
import { Proposals, useTray } from "@/proposals/Proposals";
import { batchOf } from "@/scripts/batch";
import { useSignals } from "@/scripts/running";
import { titleOf } from "@/scripts/scripts";
import { useScripts } from "@/scripts/ScriptsSection";
import { type Machines, Terminal, useTerminals } from "@/scripts/Terminal";
import { SyncBar } from "@/sync/SyncBar";
import type { SectionId } from "@/types/SectionId";
import type { Props } from "@/views/Explorer";
import { Desk, hasChange } from "./desk";
import { LEVELS, type Net, type Sign } from "./facts";
import { Lanes } from "./Lanes";
import { sshTo } from "./machine";
import { type Around, I, NetProvider } from "./parts";
import { Plan } from "./Plan.tsx";
import { NetworkScripts } from "./Scripts";

/** The ones that a network has. The others are of a project with files. */
const HAS: SectionId[] = ["project", "scripts", "notebook"];
const NAMES = { project: { name: "Red", icon: Network } };
/** Under this height, the terminal takes all the place. */
const LOW = 700;
const LINE = 36;

export function NetworkStage({ project, saved, home, recent, menu, appearance, onAppearance, sections, onSections, onOpen, onChoose, onNotice, onUpdate, settings, onSettings, version: appVersion, wanted, onLooked, onSync }: Props) {
  const core = useCore();
  const { width, shown } = useRoom();
  const narrow = width < 1180;
  const fixed = every.cannotRun !== null;
  const say = useRef(onNotice);
  say.current = onNotice;
  const [desk] = useState(() => new Desk(core, (text) => say.current(text), fixed, saved.look, project.view.name));
  useSyncExternalStore(desk.watch, desk.now);
  // Its file changed, or an agent asks for something.
  useEffect(() => { if (shown) void desk.reload(); }, [desk, project, shown]);
  const [section, setSection] = useState<Section>("project");
  const terminals = useTerminals();
  const change = useSyncExternalStore(terminals.watch, terminals.now);
  const scripts = useScripts(project, true, onNotice);
  const { tray, reload } = useTray(project, onNotice);
  useEffect(() => { if (tray) onLooked(core.root); }, [core, tray, desk.view, onLooked]);
  const version = useMemo(() => ({ project, tray }), [project, tray]);
  const [opened, setOpened] = useState<ReadonlySet<Section>>(new Set());
  const [searching, setSearching] = useState(false);
  const run = useSignals().get(project.view.root) ?? null;
  useUnsaved(hasChange(desk.draft) ? `Un cambio en ${desk.draft!.machine}` : desk.lines.trim() ? "Los equipos que estabas escribiendo" : null, "index");

  const goTo = useCallback((s: Section) => {
    setSection(s);
    setOpened((all) => new Set([...all, s]));
    if (s === "proposals") void reload();
  }, [reload]);
  useEffect(() => {
    if (wanted) goTo(wanted.at === "notebook" || wanted.at === "proposals" || wanted.at === "scripts" ? wanted.at : "project");
    // Only when it is asked for.
  }, [wanted]);

  /* Where each script runs */
  const [places, setPlaces] = useState<ReadonlyMap<string, readonly string[]>>(new Map());
  const [order, onOrder] = useState("");
  const [pick, onPick] = useState("");
  const setPlace = useCallback((id: string, machines: readonly string[]) => setPlaces((all) => new Map([...all, [id, machines]])), []);
  const latest = useRef({ places, scripts });
  latest.current = { places, scripts };

  const { net } = desk;
  useEffect(() => {
    terminals.here = desk.view?.here ?? null;
    terminals.onDone = () => void desk.reload();
    desk.runs = {
      open: (machine, another) => terminals.openIn(machine, another),
      start: ({ asked, review, wanted: from }) => {
        const script = latest.current.scripts.view?.scripts.find((s) => s.id === asked.script);
        terminals.runIn(batchOf(asked, Object.fromEntries(review.machines.map((m) => [m.machine, m.command]))), review.seal, review.script !== null && review.script.state !== "reviewed", from?.by ?? null, script?.note.marks.includes("stays_open") ?? false);
        // It was just read.
        void latest.current.scripts.reload();
      },
    };
    desk.onPlace = (id, machine) => {
      const now = latest.current.places.get(id) ?? latest.current.scripts.view?.scripts.find((s) => s.id === id)?.note.places ?? [];
      setPlace(id, [...new Set([...now, machine])]);
    };
  }, [desk, terminals, desk.view, setPlace]);
  // What isn't allowed anymore was already closed: its tabs go too.
  useEffect(() => {
    if (!net) return;
    for (const m of net.others) if (!net.allows(m).includes("term")) terminals.leave(m.id, true);
  }, [desk.view, terminals]);

  useEffect(() => {
    if (!shown) return;
    const keys = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearching((s) => !s);
      }
      if (e.key !== "Escape" || (section !== "project" && section !== "scripts") || (e.target instanceof Element && e.target.closest(".xterm, [role=dialog], [role=menu]"))) return;
      if (desk.back()) e.preventDefault();
    };
    addEventListener("keydown", keys);
    return () => removeEventListener("keydown", keys);
  }, [shown, desk, section]);

  const box = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const el = box.current!;
    const seen = new ResizeObserver(() => setHeight(el.clientHeight));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  const running = useCallback((machine: string): Sign | null => {
    const there = terminals.thereIn(machine);
    if (!there) return null;
    const what = there.order ? "una orden" : there.title;
    return { live: { tone: "brand", icon: "circle-dashed", text: `Corre: ${what}`, busy: true }, ok: { tone: "ok", icon: "circle-check", text: `Listo: ${what}` }, bad: { tone: "error", icon: "circle-x", text: `Falló: ${what}` }, gone: { tone: "error", icon: "unplug", text: `No llegó: ${what}` }, stop: { tone: "", icon: "square", text: `Detenido: ${what}` } }[there.state] as Sign;
    // Another one each time that something of them changes.
  }, [terminals, change]);
  const onAgent = async (service: string) => {
    const { act } = desk;
    if (!act?.how) return;
    try {
      const { text } = await core.networkForAgent({ machine: act.machine, command: act.review.command, how: act.how.why ?? `Corrió, pero ${service} no respondió después.`, written: act.how.said ?? "" });
      onNotice((await copy(text)) ? "Copiado, con lo que parece un secreto tapado. Pégalo en tu agente." : "No pude copiarlo.");
    } catch (e) {
      onNotice(messageOf(e));
    }
  };
  const onPrompt = async () => {
    try {
      onNotice((await copy(await core.networkPrompt())) ? "Copiado. Pégalo en tu agente, dentro de la carpeta de esta red." : "No pude copiarlo.");
    } catch (e) {
      onNotice(messageOf(e));
    }
  };

  const inBar = HAS.filter((id) => id === "project" || id === "scripts" || sections.some((s) => s.id === id && s.shown) || section === id);
  const bar = barWidth(inBar);
  const sides = menu === "none" ? -144 : 0;
  const whole = height + LINE;
  const low = whole < LOW;
  // With little height the terminal takes the whole place: going to another part puts it away, and what runs goes on.
  const place = `${section} ${desk.look}`;
  const [was, setWas] = useState(place);
  useEffect(() => {
    if (place === was) return;
    setWas(place);
    if (low && terminals.open) terminals.toggle(false);
  }, [place, was, low, terminals]);
  const tall = terminals.open && !low ? Math.max(140, Math.min(terminals.height, whole - 420)) + 12 : 0;
  const around: Around | null = net && { desk, net, terminals: fixed ? null : terminals, scripts, narrow, onNotice, onProject: onOpen, onPrompt: () => void onPrompt(), running };
  const machines: Machines | undefined = net ? {
    list: () => net.view.network.machines.filter((m) => net.enters(m) || m.id === net.here).map((m) => {
      const n = terminals.shellsIn(m.id);
      return { id: m.id, icon: net.kind(m).icon, no: net.blocked(m, "term"), about: n ? `${n === 1 ? "1 abierta" : `${n} abiertas`}. Se suma otra` : m.id === net.here ? "Esta computadora" : sshTo(m) };
    }),
    open: (id) => { desk.terminal(id, true); if (desk.perm) setSection((s) => (s === "scripts" ? s : "project")); },
    again: (tab) => void desk.review({ ...tab.batch!.asked, machines: [tab.machine!] }),
    over: section === "project",
  } : undefined;
  const terminal = net && !fixed && <Terminal all={terminals} name={project.view.name} onNotice={onNotice} {...(machines && { machines })} />;
  const goToIssue = (machine: string | null) => {
    goTo("project");
    if (machine !== null) desk.select(machine, true);
    else if (!desk.netOpen) desk.openNet(true);
  };
  const own = {
    icon: Network, names: NAMES,
    issues: (desk.view?.issues ?? []).map((i) => ({ ...i, onOpen: () => goToIssue(i.machine) })),
  };
  const line = <Line net={net} desk={desk} narrow={narrow} fixed={fixed} views={section === "project"} count={terminals.listed.filter((t) => t.run).length} open={terminals.open} onTerminal={() => terminals.toggle()} />;

  return (
    <>
      <div className="absolute inset-x-0 top-0 bottom-9 overflow-hidden" data-no-files="Aquí no se sueltan archivos.">
        <div ref={box} className="nt" data-narrow={narrow || undefined} data-low={low || undefined} style={{ ["--nt-tall" as string]: `${terminals.height}px` }} inert={section !== "project" && section !== "scripts"}>
        {around ? <NetProvider value={around}>
          {section === "project" && (desk.look === "plan" ? <Plan width={width} height={whole} taken={tall} onAgent={(s) => void onAgent(s)} /> : <Lanes onAgent={(s) => void onAgent(s)} />)}
          {section === "project" && terminal && <div className="nt-dock" data-look={desk.look} data-open={terminals.open || undefined} style={desk.look === "plan" && !low ? { right: panelOpen(desk, narrow) ? (narrow ? 304 : 360) + 32 : 16 } : undefined}>{terminal}</div>}
          {section === "scripts" && <div className="scr-desk"><NetworkScripts project={project} terminals={terminals} where={{ of: places, set: setPlace, order, onOrder, pick, onPick }} />{terminal}</div>}
        </NetProvider> : <p className="test-wait" role="status">Leyendo la red…</p>}
        </div>
        {opened.has("notebook") && <Notebook version={version} active={section === "notebook"} made={null} onMade={() => {}} onOpenFile={() => onNotice("Los archivos de una red se ven en tu editor.")} onNotice={onNotice} />}
        {opened.has("proposals") && <Proposals tray={tray} home={home} hidden={section !== "proposals"} reload={reload} onNotice={onNotice} />}
        <TopBar own={own} run={run} section={section} sections={inBar} onSettings={() => onSettings(true)} proposals={tray?.proposals.length ?? 0} waiting={{}} onSection={goTo} project={project} home={home} recent={recent} menu={menu} appearance={appearance}
          roomy={width >= Math.max(1320, bar + sides + 611)} narrow={width < bar + sides + 413} onAppearance={onAppearance} onOpen={onOpen} onChoose={onChoose} onUpdate={onUpdate} onSearch={() => setSearching(true)} onIssue={() => onNotice("Este problema se arregla en su archivo.")} />
        {settings && shown && <SettingsDialog appearance={appearance} onAppearance={onAppearance} sections={sections} onSections={onSections} name={project.view.name} specs={null} version={appVersion} onUpdate={onUpdate} onClose={() => onSettings(false)} />}
        {net && <Find net={net} open={searching} onOpenChange={setSearching} scripts={scripts.view?.scripts.map((s) => ({ id: s.id, name: titleOf(s) })) ?? []}
          onMachine={(id) => { goTo("project"); desk.select(id, true); }} onScript={(id) => { onPick(id); goTo("scripts"); }} />}
      </div>
      {every.syncs ? <SyncBar project={project} hidden={false} onNotice={onNotice} onWord={onSync} onStatus={() => {}}>{line}</SyncBar> : <footer className="sync-bar" aria-label="La red">{line}</footer>}
    </>
  );
}

const panelOpen = (desk: Desk, narrow: boolean) => !narrow || !!(desk.sel || desk.draft || desk.act || desk.starting || desk.netOpen);

/** The line at the bottom: what the application may do is always there. */
function Line({ net, desk, narrow, fixed, views, count, open, onTerminal }: { net: Net | null; desk: Desk; narrow: boolean; fixed: boolean; views: boolean; count: number; open: boolean; onTerminal: () => void }): ReactNode {
  if (!net) return <span className="flex-1" />;
  const icon = LEVELS[net.highest]![0];
  const busy = desk.checking.size > 0;
  const drawer = views && desk.look === "plan" && !desk.starting && !fixed;
  return (
    <>
      {drawer ? <button type="button" className="nt-cell strong" aria-expanded={desk.permitsOpen} onClick={() => desk.openPermits()}><I name={icon} /><span className="ellipsis">{net.allowed}</span><I name={desk.permitsOpen ? "chevron-down" : "chevron-right"} /></button>
        : <span className="nt-cell strong"><I name={icon} /><span className="ellipsis">{fixed ? "Desde aquí solo se ve" : net.allowed}</span></span>}
      {views && desk.look === "lanes" && net.highest > 0 && !fixed && <button type="button" className="nt-cell" aria-label="Quitar todos los permisos" disabled={desk.busy} onClick={() => void desk.revoke()}><I name="shield-off" />{narrow ? "Quitar" : "Quitar todo"}</button>}
      {views && net.highest > 0 && !fixed && net.at === null && <button type="button" className="nt-cell" disabled={busy} onClick={() => void desk.check()}><I name="radar" className={busy ? "beat" : ""} />{busy ? "Comprobando" : narrow ? "Comprobar" : "Comprobar ahora"}</button>}
      {views && !fixed && !desk.starting && <button type="button" className="nt-cell" aria-expanded={open} onClick={onTerminal}><I name="terminal" />Terminal{count > 0 && <span className="count">{count}</span>}</button>}
      <span className="flex-1" />
      {views && <span className="seg nt-views" role="group" aria-label="Cómo ver la red">{([["plan", "shapes", "Plano"], ["lanes", "scroll-text", "Carriles"]] as const).map(([id, name, text]) => <button type="button" key={id} aria-pressed={desk.look === id} onClick={() => desk.turnTo(id)}><I name={name} />{text}</button>)}</span>}
      {views && !narrow && <span className="flex-1" />}
    </>
  );
}

/** A machine by its name, its address or what it does, and a script by its name. */
function Find({ net, open, onOpenChange, scripts, onMachine, onScript }: { net: Net; open: boolean; onOpenChange: (open: boolean) => void; scripts: { id: string; name: string }[]; onMachine: (id: string) => void; onScript: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const words = wordsOf(query);
  const has = (...text: (string | null)[]) => { const all = plain(text.filter(Boolean).join(" ")); return words.every((w) => all.includes(w)); };
  const close = (o: boolean) => { onOpenChange(o); if (!o) setQuery(""); };
  const machines = open ? net.view.network.machines.filter((m) => has(m.id, m.address, m.model, net.kind(m).name, ...net.doing(m.id).map((s) => net.service(s.service).name))) : [];
  const found = open ? scripts.filter((s) => has(s.id, s.name)) : [];
  return (
    <CommandDialog open={open} onOpenChange={close} title="Buscar" description="Busca un equipo o un script de la red" showCloseButton={false} className="top-[22%] translate-y-0 sm:max-w-[600px]">
      <Command shouldFilter={false}>
        <CommandInput value={query} onValueChange={setQuery} placeholder="Buscar un equipo, una dirección o un script" />
        <CommandList>
          <CommandEmpty><Search className="mr-2 inline size-4" aria-hidden />Nada con ese nombre.</CommandEmpty>
          {machines.map((m) => <CommandItem key={m.id} value={`m ${m.id}`} onSelect={() => { onMachine(m.id); close(false); }}><I name={net.kind(m).icon} className="size-4 shrink-0" /><span className="shrink-0">{m.id}</span><small className="ellipsis">{m.address}</small></CommandItem>)}
          {found.map((s) => <CommandItem key={s.id} value={`s ${s.id}`} onSelect={() => { onScript(s.id); close(false); }}><I name="file-terminal" className="size-4 shrink-0" /><span className="shrink-0">{s.name}</span><small className="ellipsis">{s.id}</small></CommandItem>)}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
