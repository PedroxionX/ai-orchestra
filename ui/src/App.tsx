import { X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Column, type InColumn, RAIL, WIDE } from "@/column/Column";
import { Opener } from "@/column/Opener";
import { shortcut } from "@/column/shortcuts";
import { DropGuide } from "@/components/DropGuide";
import { LeaveDialog } from "@/components/LeaveDialog";
import { MoveDialog } from "@/components/MoveDialog";
import type { Menu } from "@/components/TopBar";
import { Popover, PopoverAnchor } from "@/components/ui/popover";
import { UpdateDialog } from "@/components/UpdateDialog";
import { core, coreOf, messageOf } from "@/lib/core";
import { focusAgain, useTheme, useWindowWidth } from "@/lib/hooks";
import { placesOf } from "@/lib/names";
import { under } from "@/lib/room";
import { isUnsaved, type Place, type Unsaved, unsavedOf } from "@/lib/unsaved";
import { OnPhone, useSmallScreen } from "@/phone/screens";
import type { Appearance } from "@/types/Appearance";
import type { Move } from "@/types/Move";
import type { OpenedProject } from "@/types/OpenedProject";
import type { Startup } from "@/types/Startup";
import { Stage } from "@/views/Stage";
import { StartScreen } from "@/views/StartScreen";

const DEFAULT: Appearance = { mode: "system", palette: "lagoon" };
/** Below this there is no room for the names and the project. */
const ENOUGH = 1180;

const rootOf = (o: OpenedProject) => o.view.root;

export function App() {
  const [startup, setStartup] = useState<Startup | null>(null);
  /** In the order they were opened. */
  const [opened, setOpened] = useState<readonly OpenedProject[]>([]);
  /** The one on screen. */
  const [current, setCurrent] = useState<string | null>(null);
  /** The last state known of each project. */
  const [versions, setVersions] = useState<ReadonlyMap<string, number>>(new Map());
  /** How many are being opened. */
  const [opening, setOpening] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  /** Why there is nothing to show at all. */
  const [unreachable, setUnreachable] = useState<string | null>(null);
  /** Folders with their earlier name, and the ones the user prefers to leave for another day. */
  const [moves, setMoves] = useState<Move[]>([]);
  const [later, setLater] = useState<string[]>([]);
  /** What the person asked for while something was unsaved. */
  const [leaving, setLeaving] = useState<{ verb: string; project?: string; go: () => void } | null>(null);
  /** The same, asked next to the column. */
  const [closing, setClosing] = useState<string | null>(null);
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

  const visible = opened.find((o) => rootOf(o) === current) ?? null;
  const root = visible && rootOf(visible);
  const projects = useMemo<InColumn[]>(() => opened.map((o) => ({ root: rootOf(o), name: o.view.name })), [opened]);
  /** How each one is called, although two have the same name. */
  const names = useMemo(() => {
    const places = placesOf(projects);
    return new Map(projects.map((p) => [p.root, places.has(p.root) ? `${p.name}, de ${places.get(p.root)}` : p.name]));
  }, [projects]);
  const several = opened.length > 1 && !phone;
  const small = width < ENOUGH;
  const narrow = small || (startup?.narrow_column ?? false);
  const hidden = covered !== null && covered === root;
  const column = !several || hidden ? 0 : narrow ? RAIL : WIDE;
  const menu: Menu = !several ? "all" : narrow ? "own" : "none";

  /** What is asked for from outside of the drawing: a key, or something that took a while. */
  const latest = useRef({ opened, current, names, phone, several, hidden, choosing });
  latest.current = { opened, current, names, phone, several, hidden, choosing };

  // What is not of a project, like the dialogs, has the whole window.
  useLayoutEffect(() => void (document.documentElement.dataset.under = under(width)), [width]);
  useEffect(() => { if (startup) core.show(root); }, [startup, root]);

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
  const findMoves = useCallback(() => core.pendingMoves(root).then(setMoves, fail), [root, fail]);
  useEffect(() => void findMoves(), [findMoves]);
  const keyOf = (m: Move) => `${m.base} ${m.blocked ?? ""}`;
  const move = moves.find((m) => !later.includes(keyOf(m)));

  useEffect(() => {
    const listening = core.onProjectChanged((c) => setVersions((all) => new Map(all).set(c.root, c.version)));
    listening.catch(fail);
    return () => void listening.then((stop) => stop(), () => {});
  }, [fail]);
  // Only the one on screen is read again. If nobody can tell its changes, each time that somebody comes to it.
  const newest = root === null ? 0 : (versions.get(root) ?? 0);
  const stale = visible !== null && visible.version < newest;
  const unwatched = visible !== null && visible.watch_error !== null;
  useEffect(() => {
    if (root === null || !(stale || unwatched)) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let left = false;
    const read = async () => {
      try {
        const now = await coreOf(root).view();
        setOpened((all) => all.map((o) => (rootOf(o) === root && o.version < now.version ? { ...o, ...now } : o)));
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
  }, [root, stale, unwatched, newest]);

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

  useEffect(() => {
    const listening = core.onCloseAsked(() => setLeaving({ verb: "Cerrar", go: () => void core.closeWindow().catch(fail) }));
    listening.catch(fail);
    return () => void listening.then((stop) => stop(), () => {});
  }, [fail]);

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
    if (root === latest.current.current) return settle(root, inside ? "inside" : "column");
    arriving.current = inside ? "inside" : "column";
    setCurrent(root);
  }, [settle]);

  const drop = useCallback((root: string) => {
    const { opened, current } = latest.current;
    const at = opened.findIndex((o) => rootOf(o) === root);
    setClosing(null);
    if (at < 0) return;
    const rest = opened.filter((o) => rootOf(o) !== root);
    setOpened((all) => all.filter((o) => rootOf(o) !== root));
    setVersions((all) => new Map([...all].filter(([r]) => r !== root)));
    places.current.delete(root);
    core.close(root).catch(fail);
    if (current !== root) return;
    const next = rest[at] ?? rest.at(-1);
    arriving.current = "inside";
    setCurrent(next ? rootOf(next) : null);
  }, [fail]);

  const openNow = useCallback(async (path: string) => {
    if (latest.current.opened.some((o) => rootOf(o) === path)) return go(path);
    const mine = ++turn.current;
    setChoosing(false);
    setOpening((n) => n + 1);
    setNotice(null);
    try {
      const project = await core.open(path);
      const root = rootOf(project);
      const before = latest.current.current;
      // A shortcut may lead to one that was already open.
      setOpened((all) => (all.some((o) => rootOf(o) === root) ? all.map((o) => (rootOf(o) === root && o.version < project.version ? project : o)) : [...all, project]));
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
      if (s?.project) void openNow(s.project);
    });
  }, [refresh, openNow]);

  const asking = useCallback((verb: string, go: () => void, project?: string) => {
    if (!isUnsaved(project)) return go();
    setLeaving({ verb, ...(project !== undefined && { project }), go: () => { setLeaving(null); go(); } });
  }, []);
  // Only a phone leaves the one that was open.
  const open = useCallback((path: string) => (latest.current.phone ? asking("Abrir el otro", () => void openNow(path)) : void openNow(path)), [asking, openNow]);
  const close = useCallback((root: string) => {
    const { several, hidden } = latest.current;
    setChoosing(false);
    if (!several || hidden || !isUnsaved(root)) return asking("Cerrar", () => drop(root), root);
    setClosing(root);
  }, [asking, drop]);

  const choose = useCallback(async () => {
    if (!core.picksFolders) {
      const { current, phone } = latest.current;
      return phone && current !== null ? asking("Salir", () => drop(current)) : setChoosing(true);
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
      const asked = phone || current === null ? null : shortcut(e, opened.length, core.ownsTabKeys);
      if (!asked) return;
      e.preventDefault();
      e.stopPropagation();
      // With a dialog open, whatever is behind it stays as it is.
      if (document.querySelector(":is([role=dialog], [role=alertdialog], [role=menu]):not([data-beside])")) return;
      if (asked.do === "open") return setChoosing(true);
      if (asked.do === "close") return close(current!);
      const at = opened.findIndex((o) => rootOf(o) === current);
      const to = asked.do === "turn" ? opened.at((at + asked.by) % opened.length) : asked.to === 9 ? opened.at(-1) : opened[asked.to - 1];
      if (to) go(rootOf(to));
    };
    // Before the editors, which have their own.
    addEventListener("keydown", keys, { capture: true });
    return () => removeEventListener("keydown", keys, { capture: true });
  }, [close, go]);

  const setAppearance = useCallback((next: Appearance) => {
    setStartup((s) => s && { ...s, appearance: next });
    core.saveAppearance(next).catch(fail);
  }, [fail]);
  const setShowSpecs = useCallback((show: boolean) => {
    setStartup((s) => s && { ...s, show_specs: show });
    core.saveShowSpecs(show).catch(fail);
  }, [fail]);
  const setWide = (wide: boolean) => {
    // Only what is chosen with room for both is remembered.
    if (small) return setOver(wide);
    setStartup((s) => s && { ...s, narrow_column: !wide });
    core.saveNarrowColumn(!wide).catch(fail);
  };

  const common = {
    home: startup?.home ?? "", recent: startup?.recent ?? NONE, version: startup?.version ?? "", showSpecs: startup?.show_specs ?? false, menu, theme, settings, appearance,
    onAppearance: setAppearance, onShowSpecs: setShowSpecs, onSettings: setSettings, onOpen: open, onChoose: choose, onUpdate, onNotify: notify, onCover: setCovered,
  };
  const opener = startup && { startup, open: opened.map(rootOf), onOpen: open, ...(core.picksFolders && { onChoose: () => { setChoosing(false); void choose(); } }) };

  return (
    <OnPhone value={phone}>
      <div className="frame">
        {several && opener && root !== null && (
          <Column {...opener} projects={projects} current={root} wide={small ? over : !narrow} over={small && over} hidden={hidden} opening={choosing} onOpening={setChoosing} asking={closing} onKeep={keep}
            onGo={go} onClose={close} onDrop={drop} onSee={seeFirst} onWide={setWide} onSettings={() => setSettings(true)} />
        )}
        <div className="stages" onPointerDownCapture={() => setOver(false)}>
          {/* The ones that are not on screen stay as they were: coming back finds everything in its place. */}
          {(phone ? opened.filter((o) => o === visible) : opened).map((o) => (
            <Stage key={rootOf(o)} {...common} opened={o} shown={o === visible} phone={phone} width={width - column} wanted={wanted?.project === rootOf(o) ? wanted.place : null}
              onFocus={(el) => places.current.set(rootOf(o), el)} />
          ))}
          {!visible && (startup ? <StartScreen startup={startup} busy={opening > 0} onOpen={open} onChoose={choose} onUpdate={onUpdate} />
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
      {updating && <UpdateDialog onClose={() => setUpdating(false)} onReopen={() => { setUpdating(false); asking("Abrir de nuevo", () => void core.reopen().catch(fail)); }} />}
      {leaving && <LeaveDialog verb={leaving.verb} {...(leaving.project !== undefined && { project: leaving.project })} names={names} onSee={see} onLeave={leaving.go} onClose={() => setLeaving(null)} />}
      {move && !opening && (
        <MoveDialog key={keyOf(move)} move={move} onClose={() => setLater((l) => [...l, keyOf(move)])}
          onAccept={async () => {
            await core.acceptMove(root, move);
            await Promise.all([findMoves(), refresh()]);
            setNotice("Listo. Quedó todo en su lugar.");
          }} />
      )}
      <div role="status" className="pointer-events-none fixed right-0 bottom-20 z-50 grid place-items-center" style={{ left: column }}>
        {(notice || (opening > 0 && visible)) && (
          <div className="glass pointer-events-auto flex max-w-[440px] items-center gap-3 py-2.5 pr-2 pl-4">
            <span className="selectable">{notice ?? "Abriendo el proyecto…"}</span>
            {notice && <button type="button" className="icon-btn" aria-label="Cerrar aviso" onClick={() => setNotice(null)}><X className="size-4" /></button>}
          </div>
        )}
      </div>
    </OnPhone>
  );
}

const NONE: never[] = [];
