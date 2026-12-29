import { X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Column, RAIL, WIDE } from "@/column/Column";
import { Opener } from "@/column/Opener";
import { shortcut } from "@/column/shortcuts";
import { DropGuide } from "@/components/DropGuide";
import { LeaveDialog } from "@/components/LeaveDialog";
import { MoveDialog } from "@/components/MoveDialog";
import type { Menu } from "@/components/TopBar";
import { Popover, PopoverAnchor } from "@/components/ui/popover";
import { UpdateDialog } from "@/components/UpdateDialog";
import { type Busy, core, coreOf, messageOf } from "@/lib/core";
import { type Entry, GONE, placed, told, troubleOf, unread, type Word } from "@/lib/entries";
import { focusAgain, useTheme, useWindowWidth } from "@/lib/hooks";
import { placesOf } from "@/lib/names";
import { under } from "@/lib/room";
import { isUnsaved, type Place, type Unsaved, unsavedOf } from "@/lib/unsaved";
import { OnPhone, useSmallScreen } from "@/phone/screens";
import { bring, onNews, takeAsked } from "@/scripts/running";
import type { Appearance } from "@/types/Appearance";
import type { Move } from "@/types/Move";
import type { ProjectChange } from "@/types/ProjectChange";
import type { SectionChoice } from "@/types/SectionChoice";
import type { Startup } from "@/types/Startup";
import { Absent, Reading } from "@/views/Absent";
import { Stage } from "@/views/Stage";
import { StartScreen } from "@/views/StartScreen";

const DEFAULT: Appearance = { mode: "system", palette: "lagoon" };
/** Below this there is no room for the names and the project. */
const ENOUGH = 1180;

export function App() {
  const [startup, setStartup] = useState<Startup | null>(null);
  /** In the order they were opened. */
  const [opened, setOpened] = useState<readonly Entry[]>([]);
  /** The ones from the last time are already in their place. */
  const [back, setBack] = useState(false);
  /** The one on screen. */
  const [current, setCurrent] = useState<string | null>(null);
  /** The last state known of each project. */
  const [versions, setVersions] = useState<ReadonlyMap<string, number>>(new Map());
  /** How many are being opened. */
  const [opening, setOpening] = useState(0);
  const [notice, setNotice] = useState<string | { text: string; see: () => void } | null>(null);
  /** Why there is nothing to show at all. */
  const [unreachable, setUnreachable] = useState<string | null>(null);
  /** Folders with their earlier name, and the ones the user prefers to leave for another day. */
  const [moves, setMoves] = useState<Move[]>([]);
  const [later, setLater] = useState<string[]>([]);
  /** What the person asked for while something was unsaved. */
  const [leaving, setLeaving] = useState<{ verb: string; project?: string; running: readonly Busy[]; go: () => void } | null>(null);
  /** The same, asked next to the column. */
  const [closing, setClosing] = useState<{ root: string; running: readonly Busy[] } | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [settings, setSettings] = useState(false);
  const [wanted, setWanted] = useState<{ project: string; place: Place } | null>(null);
  /** The one with a mockup that takes the whole window. */
  const [covered, setCovered] = useState<string | null>(null);
  /** In a small window, the names go on top of the project until one is chosen. */
  const [over, setOver] = useState(false);
  const [updating, setUpdating] = useState(false);
  const onUpdate = useMemo(() => (core.updates ? () => { setSettings(false); setUpdating(true); } : undefined), []);
  const appearance = startup?.appearance ?? DEFAULT;
  const theme = useTheme(appearance);
  const phone = useSmallScreen();
  const width = useWindowWidth();
  const fail = useCallback((e: unknown) => setNotice(messageOf(e)), []);

  const visible = opened.find((o) => o.root === current) ?? null;
  const root = visible?.root ?? null;
  const project = visible?.project ?? null;
  /** Its folder is gone, and nobody asked to go on with what was read of it. */
  const [kept, setKept] = useState<string | null>(null);
  const absent = visible !== null && visible.trouble !== null && !(project && kept === root);
  /** The ones that were on screen some time. The rest are only read. */
  const visited = useRef(new Set<string>());
  if (project) visited.current.add(project.view.root);
  /** How each one is called, although two have the same name. */
  const names = useMemo(() => {
    const places = placesOf(opened);
    return new Map(opened.map((p) => [p.root, places.has(p.root) ? `${p.name}, de ${places.get(p.root)}` : p.name]));
  }, [opened]);
  const several = opened.length > 1 && !phone;
  const small = width < ENOUGH;
  const narrow = small || (startup?.narrow_column ?? false);
  const hidden = covered !== null && covered === root && !absent;
  const column = !several || hidden ? 0 : narrow ? RAIL : WIDE;
  const menu: Menu = !several ? "all" : narrow ? "own" : "none";

  /** What is asked for from outside of the drawing: a key, or something that took a while. */
  const latest = useRef({ opened, current, names, phone, several, hidden, choosing });
  latest.current = { opened, current, names, phone, several, hidden, choosing };

  // What is not of a project, like the dialogs, has the whole window.
  useLayoutEffect(() => void (document.documentElement.dataset.under = under(width)), [width]);
  const folders = opened.map((o) => o.root).join("\n");
  useEffect(() => { if (back) core.saveOpenProjects(latest.current.opened.map((o) => o.root), root).catch(fail); }, [back, folders, root, fail]);

  const refresh = useCallback(async () => {
    try {
      const next = await core.startup();
      setStartup(next);
      return next;
    } catch (e) {
      setUnreachable(messageOf(e));
      return null;
    }
  }, []);
  const ready = project && root;
  const findMoves = useCallback(() => core.pendingMoves(ready).then(setMoves, fail), [ready, fail]);
  useEffect(() => void findMoves(), [findMoves]);
  const keyOf = (m: Move) => `${m.base} ${m.blocked ?? ""}`;
  const move = moves.find((m) => !later.includes(keyOf(m)));

  const tell = useCallback((c: ProjectChange) => {
    setVersions((all) => ((all.get(c.root) ?? 0) < c.version ? new Map(all).set(c.root, c.version) : all));
    setOpened((all) => told(all, c));
  }, []);
  useEffect(() => {
    const listening = core.onProjectChanged(tell);
    listening.catch(fail);
    return () => void listening.then((stop) => stop(), () => {});
  }, [fail, tell]);
  /** What Git needs in one of them, to know it without going there. */
  const onSync = useCallback((root: string, sync: Word | null) => setOpened((all) => all.map((o) => (o.root === root && o.sync?.text !== sync?.text ? { ...o, sync } : o))), []);
  /** What waits in one of them may be in the personal folder, where nobody sees it change. */
  const count = useCallback((root: string) => {
    coreOf(root).news().then(tell, (e: unknown) => {
      // In the browser, the folder is looked for before anything else.
      if (troubleOf(messageOf(e)) === GONE) setOpened((all) => all.map((o) => (o.root === root ? { ...o, trouble: GONE } : o)));
    });
  }, [tell]);
  // Only the one on screen is read again. If nobody can tell its changes, each time that somebody comes to it.
  const newest = root === null ? 0 : (versions.get(root) ?? 0);
  const stale = project !== null && project.version < newest;
  const unwatched = project !== null && project.watch_error !== null;
  const lost = visible !== null && visible.trouble !== null;
  useEffect(() => {
    if (root === null || lost || !(stale || unwatched)) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let left = false;
    const read = async () => {
      try {
        const { view, version, pending } = await coreOf(root).view();
        setOpened((all) => all.map((o) => (o.root === root && o.project && o.project.version < version ? { ...o, pending, project: { ...o.project, view, version } } : o)));
      } catch {
        // A phone loses the connection each time its screen goes off.
        if (!left) timer = setTimeout(read, 2000);
      }
    };
    void read();
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [root, lost, stale, unwatched, newest]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 7000);
    return () => clearTimeout(timer);
  }, [notice]);
  /** One that comes from a project that is not on screen says which one. */
  const notify = useCallback((project: string, text: string) => {
    const { current, names } = latest.current;
    setNotice(project === current ? text : `${names.get(project) ?? project}: ${text}`);
  }, []);


  /** Where the person was in each one: writing in a text, or on a button. */
  const places = useRef(new Map<string, Element>());
  const arriving = useRef<"inside" | "column" | null>(null);
  const settle = useCallback((root: string | null, where: "inside" | "column") => {
    const before = root === null ? undefined : places.current.get(root);
    if (where === "inside" && before && focusAgain(before)) return;
    // To the column one only comes with the keyboard, also after having clicked on it.
    document.querySelector<HTMLElement>(".column [aria-selected=true]")?.focus({ preventScroll: true, ...(where === "column" && { focusVisible: true }) });
  }, []);
  useLayoutEffect(() => {
    const where = arriving.current;
    arriving.current = null;
    if (where) settle(current, where);
  }, [current, settle]);

  /** The one asked for last is the one that stays on screen, although another takes longer to open. */
  const turn = useRef(0);
  const go = useCallback((root: string, inside = true) => {
    turn.current++;
    setChoosing(false);
    setClosing(null);
    setOver(false);
    setKept(null);
    if (root === latest.current.current) return settle(root, inside ? "inside" : "column");
    arriving.current = inside ? "inside" : "column";
    setCurrent(root);
  }, [settle]);

  const forget = useCallback((root: string) => {
    setVersions((all) => new Map([...all].filter(([r]) => r !== root)));
    places.current.delete(root);
    visited.current.delete(root);
    core.close(root).catch(fail);
  }, [fail]);
  const drop = useCallback((root: string) => {
    const { opened, current } = latest.current;
    const at = opened.findIndex((o) => o.root === root);
    setClosing(null);
    if (at < 0) return;
    const rest = opened.filter((o) => o.root !== root);
    setOpened((all) => all.filter((o) => o.root !== root));
    forget(root);
    if (current !== root) return;
    const next = rest[at] ?? rest.at(-1);
    arriving.current = "inside";
    setCurrent(next ? next.root : null);
  }, [forget]);

  /** Reads one that is in the column. Whether it could. */
  const reading = useRef(new Set<string>());
  const read = useCallback(async (root: string) => {
    if (reading.current.has(root)) return false;
    reading.current.add(root);
    const there = () => latest.current.opened.some((o) => o.root === root);
    try {
      const project = await core.open(root, true);
      const found = project.view.root;
      // It was closed meanwhile.
      if (!there()) {
        if (!latest.current.opened.some((o) => o.root === found)) forget(found);
        return false;
      }
      setOpened((all) => placed(all, project, root));
      if (found !== root) setCurrent((now) => (now === root ? found : now));
      if (project.watch_error) notify(found, `${project.watch_error} Los cambios no se verán solos.`);
      return true;
    } catch (e) {
      const trouble = troubleOf(messageOf(e));
      setOpened((all) => all.map((o) => (o.root === root ? { ...o, trouble } : o)));
      return false;
    } finally {
      reading.current.delete(root);
    }
  }, [forget, notify]);
  // First the one on screen, and the others after it, one by one.
  const waiting = opened.filter((o) => !o.project && o.trouble === null);
  const next = waiting.find((o) => o.root === current) ?? (phone ? undefined : waiting[0]);
  useEffect(() => { if (next) void read(next.root); }, [next?.root, read]);
  // Meanwhile somebody may have answered a proposal in another place, or connected the disk.
  useEffect(() => {
    if (phone) return;
    const again = () => {
      for (const o of latest.current.opened) {
        if (o.trouble !== null) void read(o.root);
        // One that can't be watched would be read whole for this.
        else if (o.project && (o.root === latest.current.current || !o.project.watch_error)) count(o.root);
      }
    };
    addEventListener("focus", again);
    return () => removeEventListener("focus", again);
  }, [phone, count, read]);

  /** The person says where the folder is now. */
  const relocate = useCallback(async (from: string, path: string) => {
    setOpening((n) => n + 1);
    setNotice(null);
    try {
      const project = await core.open(path);
      const root = project.view.root;
      setOpened((all) => placed(all, project, from));
      if (root !== from) forget(from);
      setCurrent((now) => (now === from ? root : now));
      await refresh();
    } catch (e) {
      fail(e);
    } finally {
      setOpening((n) => n - 1);
    }
  }, [fail, forget, refresh]);

  const openNow = useCallback(async (path: string) => {
    if (latest.current.opened.some((o) => o.root === path)) return go(path);
    const mine = ++turn.current;
    setChoosing(false);
    setOpening((n) => n + 1);
    setNotice(null);
    try {
      const project = await core.open(path);
      const { root } = project.view;
      const before = latest.current.current;
      // A shortcut may lead to one that was already open.
      setOpened((all) => placed(all, project));
      if (mine === turn.current) {
        // Somebody already looking for another one goes on with that: this one comes on screen behind.
        if (latest.current.choosing) setCurrent(root);
        else go(root);
      }
      // On a phone there is one at a time.
      if (latest.current.phone && before !== null && before !== root) drop(before);
      if (project.watch_error) setNotice(`${project.watch_error} Los cambios no se verán solos.`);
      await refresh();
    } catch (e) {
      fail(e);
    } finally {
      setOpening((n) => n - 1);
    }
  }, [drop, fail, go, refresh]);
  useEffect(() => {
    void refresh().then((s) => {
      if (!s) return;
      const last = s.project ?? s.open[0] ?? null;
      // On a phone there is one at a time.
      const open = latest.current.phone ? [] : s.open;
      setOpened([...open, ...(last !== null && !open.includes(last) ? [last] : [])].map(unread));
      setCurrent(last);
      setBack(true);
    });
  }, [refresh]);

  const asking = useCallback(async (verb: string, go: () => void, project?: string) => {
    const running = await runningIn(project);
    if (!isUnsaved(project) && !running.length) return go();
    setLeaving({ verb, running, ...(project !== undefined && { project }), go: () => { setLeaving(null); go(); } });
  }, []);
  useEffect(() => {
    const listening = core.onCloseAsked(() => void asking("Cerrar", () => void core.closeWindow().catch(fail)));
    listening.catch(fail);
    return () => void listening.then((stop) => stop(), () => {});
  }, [asking, fail]);
  // Only a phone leaves the one that was open.
  const open = useCallback((path: string) => (latest.current.phone ? void asking("Abrir el otro", () => void openNow(path)) : void openNow(path)), [asking, openNow]);
  const close = useCallback(async (root: string) => {
    setChoosing(false);
    const { several, hidden } = latest.current;
    if (!several || hidden) return asking("Cerrar", () => drop(root), root);
    const running = await runningIn(root);
    if (!isUnsaved(root) && !running.length) return drop(root);
    setClosing({ root, running });
  }, [asking, drop]);

  const choose = useCallback(async () => {
    if (!core.picksFolders) {
      const { current, phone } = latest.current;
      return phone && current !== null ? void asking("Salir", () => drop(current)) : setChoosing(true);
    }
    try {
      const path = await core.chooseFolder();
      if (path) open(path);
    } catch (e) {
      fail(e);
    }
  }, [asking, drop, fail, open]);

  const see = useCallback(({ project, place }: Unsaved) => {
    setLeaving(null);
    go(project);
    setWanted({ project, place });
  }, [go]);
  /** Goes to where it runs. Without a script, to its shell. */
  const seeRunning = useCallback((one: Pick<Busy, "project" | "script"> & { id?: number }) => {
    setLeaving(null);
    bring(one);
    go(one.project);
    setWanted({ project: one.project, place: { at: "scripts" } });
  }, [go]);
  useEffect(() => onNews(({ project, script, text }) => {
    const { current, names } = latest.current;
    setNotice({ text: project === current ? text : `${names.get(project) ?? project}: ${text}`, see: () => { setNotice(null); seeRunning({ project, script }); } });
  }), [seeRunning]);
  useEffect(() => {
    const listening = core.onAgentAsks((asked) => void takeAsked(asked).then((taken) => { if (!taken) return core.refuseAsked(asked.ask); }).catch(() => {}));
    return () => void listening.then((stop) => stop());
  }, []);
  /** It is not closed after all. */
  const keep = useCallback(() => {
    setClosing(null);
    settle(latest.current.current, "inside");
  }, [settle]);
  const seeFirst = useCallback((root: string) => {
    const one = unsavedOf(root);
    if (one) see(one);
  }, [see]);

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const { opened, current, phone } = latest.current;
      const asked = phone || current === null ? null : shortcut(e, opened.length, core.ownsTabKeys, e.target instanceof Element && !!e.target.closest(".xterm"));
      if (!asked) return;
      e.preventDefault();
      e.stopPropagation();
      // With a dialog open, whatever is behind it stays as it is.
      if (document.querySelector(":is([role=dialog], [role=alertdialog], [role=menu]):not([data-beside])")) return;
      if (asked.do === "open") return setChoosing(true);
      if (asked.do === "close") return void close(current!);
      const at = opened.findIndex((o) => o.root === current);
      const to = asked.do === "turn" ? opened.at((at + asked.by) % opened.length) : asked.to === 9 ? opened.at(-1) : opened[asked.to - 1];
      if (to) go(to.root);
    };
    // Before the editors, which have their own.
    addEventListener("keydown", keys, { capture: true });
    return () => removeEventListener("keydown", keys, { capture: true });
  }, [close, go]);

  const setAppearance = useCallback((next: Appearance) => {
    setStartup((s) => s && { ...s, appearance: next });
    core.saveAppearance(next).catch(fail);
  }, [fail]);
  const setSections = useCallback((sections: SectionChoice[]) => {
    setStartup((s) => s && { ...s, sections });
    core.saveSections(sections).catch(fail);
  }, [fail]);
  const setWide = (wide: boolean) => {
    // Only what is chosen with room for both is remembered.
    if (small) return setOver(wide);
    setStartup((s) => s && { ...s, narrow_column: !wide });
    core.saveNarrowColumn(!wide).catch(fail);
  };

  const common = {
    home: startup?.home ?? "", recent: startup?.recent ?? NONE, version: startup?.version ?? "", sections: startup?.sections ?? NONE, menu, theme, settings, appearance,
    onLooked: count, onSync, onAppearance: setAppearance, onSections: setSections, onSettings: setSettings, onOpen: open, onChoose: choose, onUpdate, onNotify: notify, onCover: setCovered,
  };
  const off = useMemo(() => startup?.sections.filter((s) => !s.shown).map((s) => s.id) ?? NONE, [startup?.sections]);
  const opener = startup && { startup, open: opened.map((o) => o.root), onOpen: open, ...(core.picksFolders && { onChoose: () => { setChoosing(false); void choose(); } }) };

  return (
    <OnPhone value={phone}>
      <div className="frame">
        {several && opener && root !== null && (
          <Column {...opener} projects={opened} current={root} wide={small ? over : !narrow} over={small && over} hidden={hidden} off={off} opening={choosing} onOpening={setChoosing} asking={closing} onKeep={keep}
            onGo={go} onClose={(root) => void close(root)} onDrop={drop} onSee={seeFirst} onSeeRunning={seeRunning} onWide={setWide} onSettings={() => setSettings(true)} />
        )}
        <div className="stages" onPointerDownCapture={() => setOver(false)}>
          {/* The ones that are not on screen stay as they were: coming back finds everything in its place. */}
          {(phone ? opened.filter((o) => o === visible) : opened).map((o) => o.project && visited.current.has(o.root) && (
            <Stage key={o.root} {...common} opened={o.project} shown={o === visible && !absent} phone={phone} width={width - column} wanted={wanted?.project === o.root ? wanted.place : null}
              onFocus={(el) => places.current.set(o.root, el)} />
          ))}
          {visible && !project && !absent && <Reading name={visible.name} />}
          {visible && absent && (
            <Absent key={visible.root} name={names.get(visible.root) ?? visible.name} root={visible.root} home={startup?.home ?? ""} trouble={visible.trouble ?? GONE} onAgain={() => read(visible.root)}
              onWhere={(path) => void asking("Cambiar de carpeta", () => void relocate(visible.root, path), visible.root)}
              {...(project && { onKeep: () => setKept(root) })} {...(!several && { onClose: () => void close(visible.root) })} />
          )}
          {!visible && (back && startup ? <StartScreen startup={startup} busy={opening > 0} onOpen={open} onChoose={choose} onUpdate={onUpdate} />
            : unreachable && <main className="mx-auto w-[min(560px,100%-48px)] pt-[20vh]"><h1 className="mb-2 text-[22px] font-[650] tracking-[-0.02em]">No se pudo abrir</h1><p className="selectable text-soft">{unreachable}</p></main>)}
        </div>
      </div>
      {opener && visible && (!several || hidden) && !phone && (
        <Popover open={choosing} onOpenChange={setChoosing}>
          <PopoverAnchor className="fixed top-[72px] left-4" />
          <Opener {...opener} side="bottom" />
        </Popover>
      )}
      <DropGuide onNotice={setNotice} />
      {updating && <UpdateDialog onClose={() => setUpdating(false)} onReopen={() => { setUpdating(false); void asking("Abrir de nuevo", () => void core.reopen().catch(fail)); }} />}
      {leaving && <LeaveDialog verb={leaving.verb} running={leaving.running} onSeeRunning={seeRunning} {...(leaving.project !== undefined && { project: leaving.project })} names={names} onSee={see} onLeave={leaving.go} onClose={() => setLeaving(null)} />}
      {move && !opening && (
        <MoveDialog key={keyOf(move)} move={move} onClose={() => setLater((l) => [...l, keyOf(move)])}
          onAccept={async () => {
            await core.acceptMove(root, move);
            await Promise.all([findMoves(), refresh()]);
            setNotice("Listo. Quedó todo en su lugar.");
          }} />
      )}
      <div role="status" className="app-notice pointer-events-none fixed right-0 bottom-20 z-50 grid place-items-center" style={{ left: column }}>
        {(notice || (opening > 0 && visible)) && (
          <div className="glass pointer-events-auto flex max-w-[440px] items-center gap-3 py-2.5 pr-2 pl-4">
            <span className="selectable">{notice === null ? "Abriendo el proyecto…" : typeof notice === "string" ? notice : notice.text}</span>
            {notice !== null && typeof notice !== "string" && <button type="button" className="btn small" onClick={notice.see}>Ver</button>}
            {notice && <button type="button" className="icon-btn" aria-label="Cerrar aviso" onClick={() => setNotice(null)}><X className="size-4" /></button>}
          </div>
        )}
      </div>
    </OnPhone>
  );
}

const NONE: never[] = [];
/** If nobody can tell, what isn't saved is still asked about. */
const runningIn = (project?: string) => core.running(project).catch((): Busy[] => []);
