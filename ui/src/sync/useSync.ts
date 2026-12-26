import { useCallback, useEffect, useRef, useState } from "react";
import { messageOf, useCore } from "@/lib/core";
import type { Project } from "@/lib/project";
import { useShown } from "@/lib/room";
import { isUnsaved } from "@/lib/unsaved";
import type { SyncMode } from "@/types/SyncMode";
import type { SyncProblem } from "@/types/SyncProblem";
import type { SyncView } from "@/types/SyncView";
import { type Busy, keyOf, settled, uploads } from "./sync";

const EVERY = 5 * 60_000;
const QUIET = 60_000;
/** What comes by itself waits while something of the project isn't saved. */
const RETRY = 5_000;

export function useSync(project: Project) {
  const core = useCore();
  const shown = useShown();
  const [view, setView] = useState<SyncView | null>(null);
  /** From the last time that it connected. */
  const [problem, setProblem] = useState<SyncProblem | null>(null);
  /** Why it isn't even known how it is here. */
  const [local, setLocal] = useState<SyncProblem | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const gone = useRef(false);
  useEffect(() => { gone.current = false; return () => { gone.current = true; }; }, []);

  /** One at a time: each answer is of how it was after the one before. */
  const inLine = useCallback(<T,>(doing: Busy, ask: () => Promise<T>): Promise<T> => {
    const mine = line.current.then(async () => {
      if (doing) setBusy(doing);
      try {
        return await ask();
      } finally {
        if (doing) setBusy(null);
      }
    });
    line.current = mine.catch(() => {});
    return mine;
  }, []);

  const show = useCallback((v: SyncView) => {
    setView(v);
    setLocal(v.status || !v.settings.on ? null : v.problem);
    if (!v.settings.on) setProblem(null);
  }, []);
  /** Without connecting. */
  const refresh = useCallback(async () => {
    try {
      show(await inLine(null, core.sync));
    } catch (e) {
      setLocal({ kind: "other", text: messageOf(e) });
    }
  }, [core, inLine, show]);
  const connect = useCallback(async (did: "check" | "pull" | "push") => {
    if (gone.current) return;
    const ask = { check: core.syncCheck, pull: core.syncPull, push: core.syncPush }[did];
    try {
      const v = await inLine(did, ask);
      show(v);
      if (v.settings.on) setProblem((before) => settled(before, did, v.problem));
    } catch (e) {
      setProblem({ kind: "other", text: messageOf(e) });
    }
  }, [core, inLine, show]);

  // Whatever is saved in the project may be of the folder.
  useEffect(() => {
    if (!shown) return;
    const again = () => void refresh();
    again();
    addEventListener("focus", again);
    return () => removeEventListener("focus", again);
  }, [project, shown, refresh]);

  const on = view?.settings.on ?? false;
  const pull = view?.settings.pull;
  const push = view?.settings.push;
  useEffect(() => {
    if (!on || pull === "never") return;
    let soon: ReturnType<typeof setTimeout> | undefined;
    const look = () => {
      clearTimeout(soon);
      if (pull === "auto" && isUnsaved(core.root)) soon = setTimeout(look, RETRY);
      else void connect("check");
    };
    look();
    const timer = setInterval(look, EVERY);
    addEventListener("online", look);
    return () => {
      clearTimeout(soon);
      clearInterval(timer);
      removeEventListener("online", look);
    };
  }, [core, on, pull, connect]);

  /** When what is only here goes up by itself. */
  const [due, setDue] = useState<number | null>(null);
  const going = uploads(view, problem ?? local);
  const key = keyOf(view?.status?.outgoing ?? []);
  useEffect(() => {
    if (!going) return;
    setDue(Date.now() + QUIET);
    const timer = setTimeout(() => void connect("push"), QUIET);
    return () => {
      clearTimeout(timer);
      setDue(null);
    };
  }, [going, key, connect]);
  // If nothing looks for what is new, nothing else would find out that it can connect again.
  const stuck = on && push === "auto" && (pull === "never" ? problem?.kind === "offline" || problem?.kind === "other" : false);
  useEffect(() => {
    if (!stuck) return;
    const again = () => void connect("push");
    const timer = setInterval(again, EVERY);
    addEventListener("online", again);
    return () => {
      clearInterval(timer);
      removeEventListener("online", again);
    };
  }, [stuck, connect]);

  return {
    view, busy, due, connect,
    problem: local ?? problem,
    /** They throw what went wrong, to say it where it was asked. */
    turnOn: useCallback(async (pull: SyncMode, push: SyncMode) => {
      const v = await inLine("on", () => core.syncOn(pull, push));
      show(v);
      setProblem(v.problem);
    }, [core, inLine, show]),
    turnOff: useCallback(async () => show(await inLine(null, core.syncOff)), [core, inLine, show]),
    choose: useCallback(async (pull: SyncMode, push: SyncMode) => {
      show(await inLine(null, () => core.syncSet(pull, push)));
      if (push === "never") setProblem((p) => (p?.kind === "no_push" ? null : p));
    }, [core, inLine, show]),
    seen: useCallback(async () => show(await inLine(null, core.syncSeen)), [core, inLine, show]),
    allow: useCallback(async (prints: string[]) => show(await inLine(null, () => core.syncAllow(prints))), [core, inLine, show]),
    clean: useCallback(async (branches: string[]) => {
      const done = await inLine(null, () => core.syncClean(branches));
      await refresh();
      return done;
    }, [core, inLine, refresh]),
  };
}

export type Sync = ReturnType<typeof useSync>;
