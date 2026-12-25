import { X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DropGuide } from "@/components/DropGuide";
import { LeaveDialog } from "@/components/LeaveDialog";
import { MoveDialog } from "@/components/MoveDialog";
import { UpdateDialog } from "@/components/UpdateDialog";
import { core, coreOf, InProjectProvider, messageOf } from "@/lib/core";
import { useTheme } from "@/lib/hooks";
import { Project } from "@/lib/project";
import { Phone } from "@/phone/Phone";
import { OnPhone, useSmallScreen } from "@/phone/screens";
import { isUnsaved } from "@/lib/unsaved";
import type { Appearance } from "@/types/Appearance";
import type { Move } from "@/types/Move";
import type { OpenedProject } from "@/types/OpenedProject";
import type { Startup } from "@/types/Startup";
import { Explorer } from "@/views/Explorer";
import { StartScreen } from "@/views/StartScreen";

const DEFAULT: Appearance = { mode: "system", palette: "lagoon" };

export function App() {
  const [startup, setStartup] = useState<Startup | null>(null);
  const [opened, setOpened] = useState<OpenedProject | null>(null);
  /** The one that was opened last. */
  const current = useRef<string | null>(null);
  /** The last state known of each project. */
  const [versions, setVersions] = useState<ReadonlyMap<string, number>>(new Map());
  const [opening, setOpening] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  /** Why there is nothing to show at all. */
  const [unreachable, setUnreachable] = useState<string | null>(null);
  /** Folders with their earlier name, and the ones the user prefers to leave for another day. */
  const [moves, setMoves] = useState<Move[]>([]);
  const [later, setLater] = useState<string[]>([]);
  /** What the person asked for while something was unsaved. */
  const [leaving, setLeaving] = useState<{ verb: string; go: () => void } | null>(null);
  const [updating, setUpdating] = useState(false);
  const onUpdate = core.updates ? () => setUpdating(true) : undefined;
  const appearance = startup?.appearance ?? DEFAULT;
  const theme = useTheme(appearance);
  const phone = useSmallScreen();
  const fail = useCallback((e: unknown) => setNotice(messageOf(e)), []);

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
  const root = opened?.view.root ?? null;
  const findMoves = useCallback(() => core.pendingMoves(root).then(setMoves, fail), [root, fail]);
  useEffect(() => void findMoves(), [findMoves]);
  const keyOf = (m: Move) => `${m.base} ${m.blocked ?? ""}`;
  const move = moves.find((m) => !later.includes(keyOf(m)));

  useEffect(() => {
    const listening = core.onProjectChanged((c) => setVersions((all) => new Map(all).set(c.root, c.version)));
    listening.catch(fail);
    return () => void listening.then((stop) => stop(), () => {});
  }, [fail]);
  // Only the one on screen is read again.
  const newest = root === null ? 0 : (versions.get(root) ?? 0);
  const stale = opened !== null && opened.version < newest;
  useEffect(() => {
    if (root === null || !stale) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let left = false;
    const read = async () => {
      try {
        const now = await coreOf(root).view();
        setOpened((o) => (o?.view.root === root && o.version < now.version ? { ...o, ...now } : o));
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
  }, [root, stale, newest]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 7000);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    const listening = core.onCloseAsked(() => setLeaving({ verb: "Cerrar", go: () => void core.closeWindow().catch(fail) }));
    listening.catch(fail);
    return () => void listening.then((stop) => stop(), () => {});
  }, [fail]);

  const openNow = useCallback(async (path: string) => {
    setOpening(true);
    setNotice(null);
    try {
      const project = await core.open(path);
      const before = current.current;
      current.current = project.view.root;
      setOpened(project);
      if (before !== null && before !== project.view.root) core.close(before).catch(fail);
      if (project.watch_error) setNotice(`${project.watch_error} Los cambios no se verán solos.`);
      await refresh();
    } catch (e) {
      fail(e);
    } finally {
      setOpening(false);
    }
  }, [fail, refresh]);
  useEffect(() => {
    void refresh().then((s) => {
      if (s?.project) void openNow(s.project);
    });
  }, [refresh, openNow]);

  const asking = useCallback((verb: string, go: () => void) => {
    if (!isUnsaved()) return go();
    setLeaving({ verb, go: () => { setLeaving(null); go(); } });
  }, []);
  const open = useCallback(async (path: string) => asking("Abrir el otro", () => void openNow(path)), [asking, openNow]);

  const choose = useCallback(async () => {
    if (!core.picksFolders) return asking("Salir", () => {
      if (current.current !== null) core.close(current.current).catch(fail);
      current.current = null;
      setOpened(null);
    });
    try {
      const path = await core.chooseFolder();
      if (path) await open(path);
    } catch (e) {
      fail(e);
    }
  }, [asking, fail, open]);

  const setAppearance = (next: Appearance) => {
    setStartup((s) => s && { ...s, appearance: next });
    core.saveAppearance(next).catch(fail);
  };

  const setShowSpecs = (show: boolean) => {
    setStartup((s) => s && { ...s, show_specs: show });
    core.saveShowSpecs(show).catch(fail);
  };

  const project = useMemo(() => opened && new Project(opened.view), [opened]);
  const common = { home: startup?.home ?? "", recent: startup?.recent ?? [], appearance, onAppearance: setAppearance, onOpen: open, onChoose: choose, onNotice: setNotice, onUpdate };

  return (
    <OnPhone value={phone}>
      {project && opened ? (
        <InProjectProvider key={project.view.root} value={coreOf(project.view.root)}>
          {phone ? <Phone {...common} project={project} /> : <Explorer {...common} project={project} saved={opened.canvas} theme={theme} showSpecs={startup?.show_specs ?? false} onShowSpecs={setShowSpecs} />}
        </InProjectProvider>
      ) : (
        startup ? <StartScreen startup={startup} busy={opening} onOpen={open} onChoose={choose} onUpdate={onUpdate} />
          : unreachable && <main className="mx-auto w-[min(560px,100%-48px)] pt-[20vh]"><h1 className="mb-2 text-[22px] font-[650] tracking-[-0.02em]">No se pudo abrir</h1><p className="selectable text-soft">{unreachable}</p></main>
      )}
      <DropGuide onNotice={setNotice} />
      {updating && <UpdateDialog onClose={() => setUpdating(false)} onReopen={() => { setUpdating(false); asking("Abrir de nuevo", () => void core.reopen().catch(fail)); }} />}
      {leaving && <LeaveDialog verb={leaving.verb} onLeave={leaving.go} onClose={() => setLeaving(null)} />}
      {move && !opening && (
        <MoveDialog key={keyOf(move)} move={move} onClose={() => setLater((l) => [...l, keyOf(move)])}
          onAccept={async () => {
            await core.acceptMove(root, move);
            await Promise.all([findMoves(), refresh()]);
            setNotice("Listo. Quedó todo en su lugar.");
          }} />
      )}
      <div role="status" className="pointer-events-none fixed inset-x-0 bottom-20 z-50 grid place-items-center">
        {(notice || (opening && project)) && (
          <div className="glass pointer-events-auto flex max-w-[440px] items-center gap-3 py-2.5 pr-2 pl-4">
            <span className="selectable">{notice ?? "Abriendo el proyecto…"}</span>
            {notice && <button type="button" className="icon-btn" aria-label="Cerrar aviso" onClick={() => setNotice(null)}><X className="size-4" /></button>}
          </div>
        )}
      </div>
    </OnPhone>
  );
}
