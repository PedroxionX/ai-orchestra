// How requests travel when the UI is in a browser: over HTTP, to the program that also served the page.
import type { OpenedProject } from "@/types/OpenedProject";
import type { ProjectView } from "@/types/ProjectView";
import type { Startup } from "@/types/Startup";

/** The browser keeps it for this address only, port included. A cookie would reach every other server of the computer. */
const KEY = "ai-orchestra-key";
/** Each tab remembers its own, so reloading the page stays in it. */
const PROJECT = "ai-orchestra-project";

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
  let root: string | null = null;
  /** Which state of the project is on screen. */
  let version = "";
  let changed = (_: ProjectView) => {};
  let following: AbortController | null = null;

  const send = async <T>(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<{ body: T | null; version: string }> => {
    const headers = { authorization: `Bearer ${localStorage.getItem(KEY) ?? ""}`, "content-type": "application/json" };
    const answer = await fetch(`/api/${name}`, { method: "POST", headers, body: JSON.stringify({ project: root, args }), signal: signal ?? null }).catch(() => {
      throw new Error("AI Orchestra no responde. Revisa que siga abierto en la terminal: `ai-orchestra web`.");
    });
    if (answer.status === 502) throw new Error("AI Orchestra no está abierto en la computadora. Ábrelo con `ai-orchestra web --devices` y recarga la página.");
    if (answer.status === 403) throw new Error("Desde aquí no se puede entrar. Revisa que este dispositivo use tu cuenta de Tailscale.");
    if (answer.status === 401 && isDevice) throw new Error("Este dispositivo ya no tiene permiso. Recarga la página para pedirlo otra vez.");
    if (answer.status === 401) throw new Error("Esta página no tiene la llave. Abre el enlace que da `ai-orchestra web` en la terminal.");
    if (answer.status === 204) return { body: null, version };
    if (!answer.ok && answer.status !== 422) throw new Error(`AI Orchestra no entendió la petición (${answer.status}).`);
    const body = await answer.json();
    if (!answer.ok) throw body;
    return { body, version: answer.headers.get("x-version") ?? "" };
  };

  /** Waits for changes only while the page is on screen: a browser allows few open requests for all its tabs. */
  const follow = async () => {
    following?.abort();
    if (!root || document.hidden) return;
    const { signal } = (following = new AbortController());
    while (!signal.aborted) {
      try {
        const next = await send<ProjectView>("changes", { version }, signal);
        if (signal.aborted || !next.body) continue;
        version = next.version;
        changed(next.body);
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
          const { body } = await send<Entry & { key?: string }>("enter", { name: deviceName() }, signal);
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
    ask: async <T>(name: string, args: Record<string, unknown>): Promise<T> => {
      const { body } = await send<T>(name, args);
      if (name === "startup") {
        const startup = body as Startup;
        const last = sessionStorage.getItem(PROJECT);
        // It may have been started again for another folder.
        if (last && isInside(last, startup.within ?? "")) startup.project = last;
      }
      return body as T;
    },
    mockupAddress: async () => {
      const { body } = await send<string>("mockup_address", {});
      return `${location.origin}${body}`;
    },
    open: async (path: string): Promise<OpenedProject> => {
      const opened = await send<OpenedProject>("open", { path });
      const project = opened.body as OpenedProject;
      root = project.view.root;
      version = opened.version;
      sessionStorage.setItem(PROJECT, root);
      void follow();
      return project;
    },
    leave: () => {
      root = null;
      sessionStorage.removeItem(PROJECT);
      following?.abort();
    },
    onProjectChanged: (listener: (view: ProjectView) => void) => {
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
