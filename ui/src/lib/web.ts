// How requests travel when the UI is in a browser: over HTTP, to the program that also served the page.
import type { OpenedProject } from "@/types/OpenedProject";
import type { ProjectChange } from "@/types/ProjectChange";
import type { Startup } from "@/types/Startup";

/** The browser keeps it for this address only, port included. A cookie would reach every other server of the computer. */
const KEY = "ai-orchestra-key";
/** Each tab remembers its own: the ones that are open and, of those, the one on screen. */
const OPEN = "ai-orchestra-open";
const PROJECT = "ai-orchestra-project";
const NARROW = "ai-orchestra-narrow-column";

/** Another device of the same person, which came through Tailscale. */
export const isDevice = location.hostname !== "127.0.0.1";

/** How the request to come in is going. */
export type Entry = { state: "in" | "waiting" | "busy" | "no"; number?: number };

const deviceName = () => /iPhone|iPad|Android|Windows|Mac|Linux/.exec(navigator.userAgent)?.[0] ?? "";
const rest = () => new Promise((done) => setTimeout(done, 2000));

const isInside = (path: string, folder: string) => path === folder || (path.startsWith(folder) && /[\\/]/.test(path.charAt(folder.length)));

const askFirst = (e: BeforeUnloadEvent) => e.preventDefault();

export function connect() {
  document.documentElement.dataset.browser = "";
  const given = new URLSearchParams(location.hash.slice(1)).get("key");
  if (given) {
    localStorage.setItem(KEY, given);
    history.replaceState(null, "", location.pathname);
  }
  /** The projects that are open in this page, and the last state it knows of each one. */
  const seen = new Map<string, number>();
  let changed = (_: ProjectChange) => {};
  let following: AbortController | null = null;

  /** `null` if there was nothing to say. */
  const send = async <T>(project: string | null, name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<T | null> => {
    const headers = { authorization: `Bearer ${localStorage.getItem(KEY) ?? ""}`, "content-type": "application/json" };
    const answer = await fetch(`/api/${name}`, { method: "POST", headers, body: JSON.stringify({ project, args }), signal: signal ?? null }).catch(() => {
      throw new Error("AI Orchestra no responde. Revisa que siga abierto en la terminal: `ai-orchestra web`.");
    });
    if (answer.status === 502) throw new Error("AI Orchestra no está abierto en la computadora. Ábrelo con `ai-orchestra web --devices` y recarga la página.");
    if (answer.status === 403) throw new Error("Desde aquí no se puede entrar. Revisa que este dispositivo use tu cuenta de Tailscale.");
    if (answer.status === 401 && isDevice) throw new Error("Este dispositivo ya no tiene permiso. Recarga la página para pedirlo otra vez.");
    if (answer.status === 401) throw new Error("Esta página no tiene la llave. Abre el enlace que da `ai-orchestra web` en la terminal.");
    if (answer.status === 204) return null;
    if (!answer.ok && answer.status !== 422) throw new Error(`AI Orchestra no entendió la petición (${answer.status}).`);
    const body = await answer.json();
    if (!answer.ok) throw body;
    return body;
  };

  /** Waits for the changes of all of them at once, and only while the page is on screen: a browser allows few open requests for all its tabs. */
  const follow = async () => {
    following?.abort();
    if (!seen.size || document.hidden) return;
    const { signal } = (following = new AbortController());
    while (!signal.aborted) {
      try {
        for (const change of (await send<ProjectChange[]>(null, "changes", { seen: Object.fromEntries(seen) }, signal)) ?? []) {
          if (signal.aborted) return;
          seen.set(change.root, change.version);
          changed(change);
        }
      } catch {
        await rest();
      }
    }
  };
  document.addEventListener("visibilitychange", () => void follow());

  return {
    /** Ends when it can come in. Until then it tells how it is going. */
    enter: async (tell: (entry: Entry) => void, signal: AbortSignal) => {
      let asked = false;
      while (isDevice && !signal.aborted) {
        try {
          const body = await send<Entry & { key?: string }>(null, "enter", { name: deviceName() }, signal);
          if (body?.key) localStorage.setItem(KEY, body.key);
          if (!body || body.state === "in") return true;
          tell(body);
          if (body.state === "no") return false;
          asked = true;
        } catch (e) {
          // A phone loses the connection each time its screen goes off.
          if (!asked || signal.aborted) throw e;
        }
        await rest();
      }
      return !isDevice;
    },
    enterAgain: () => {
      localStorage.removeItem(KEY);
      location.reload();
    },
    ask: async <T>(project: string | null, name: string, args: Record<string, unknown>): Promise<T> => {
      const body = await send<T>(project, name, args);
      if (name === "startup") {
        const startup = body as Startup;
        const last = sessionStorage.getItem(PROJECT);
        // It may have been started again for another folder.
        const mine = (path: string | null) => path !== null && isInside(path, startup.within ?? "");
        startup.open = (JSON.parse(sessionStorage.getItem(OPEN) ?? "[]") as string[]).filter(mine);
        if (mine(last)) startup.project = last;
        startup.narrow_column = sessionStorage.getItem(NARROW) !== null;
      }
      return body as T;
    },
    mockupAddress: async () => {
      return `${location.origin}${await send<string>(null, "mockup_address", {})}`;
    },
    open: async (path: string, again: boolean): Promise<OpenedProject> => {
      const project = (await send<OpenedProject>(null, "open", { path, again })) as OpenedProject;
      seen.set(project.view.root, project.version);
      void follow();
      return project;
    },
    /** Only this page leaves it: another one may be looking at it. */
    close: (project: string) => {
      seen.delete(project);
      void follow();
    },
    saveOpenProjects: (open: readonly string[], current: string | null) => {
      sessionStorage.setItem(OPEN, JSON.stringify(open));
      if (current === null) sessionStorage.removeItem(PROJECT);
      else sessionStorage.setItem(PROJECT, current);
    },
    saveNarrowColumn: (narrow: boolean) => (narrow ? sessionStorage.setItem(NARROW, "") : sessionStorage.removeItem(NARROW)),
    onProjectChanged: (listener: (change: ProjectChange) => void) => {
      changed = listener;
      return () => void (changed = () => {});
    },
    /** The browser asks with its own words. */
    setUnsaved: async (unsaved: boolean) => (unsaved ? addEventListener : removeEventListener)("beforeunload", askFirst),
    download: async (name: string, content: string) => {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([content], { type: "text/markdown" }));
      link.download = `${name}.md`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      return true;
    },
  };
}
