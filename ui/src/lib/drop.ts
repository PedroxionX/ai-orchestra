// Files dragged from the computer. Only the places that say so take them, and none ever opens on top of the app.
// The original is only read: what a place does with its content is up to it.
import { useCallback, useRef, useSyncExternalStore } from "react";
import type { ReceivedFile } from "@/types/ReceivedFile";
import { core, messageOf } from "./core";

export interface DropZone {
  /** What happens if it is dropped here. */
  says: string;
  /** Shows where it would go. */
  over?: (x: number, y: number) => void;
  leave?: () => void;
  /** Remembers the place now, and puts them there once they are read. That answers what could not be done, or `null`. */
  drop: (x: number, y: number) => (files: ReceivedFile[]) => string | null;
}

/** `null` if it doesn't take files at this moment. */
const zones = new WeakMap<Element, () => DropZone | null>();
export const takesFiles = (el: Element, zone: () => DropZone | null) => void zones.set(el, zone);

/** Goes in the `ref` of the place. */
export function useDrop(zone: DropZone | null) {
  const latest = useRef(zone);
  latest.current = zone;
  return useCallback((el: HTMLElement | null) => { if (el) takesFiles(el, () => latest.current); }, []);
}

/** While something is being dragged: whether it can be left here, and what to know. */
export interface Dragging {
  ok: boolean;
  says: string;
}
let dragging: Dragging | null = null;
const listeners = new Set<() => void>();
const show = (next: Dragging | null) => {
  if (next?.says === dragging?.says && next?.ok === dragging?.ok) return;
  dragging = next;
  for (const l of listeners) l();
};
export const useDragging = () => useSyncExternalStore((l) => { listeners.add(l); return () => void listeners.delete(l); }, () => dragging);

const NOWHERE = "Aquí no se puede soltar un archivo.";

/** The closest place that takes it. Something closer may say why it does not. */
function find(target: EventTarget | null): { el: Element; zone: DropZone } | string {
  for (let el = target instanceof Element ? target : null; el; el = el.parentElement) {
    const zone = zones.get(el)?.();
    if (zone) return { el, zone };
    const why = el.getAttribute("data-no-files");
    if (why) return why;
  }
  return NOWHERE;
}

/** It never changes a file: it reads it once, and only if its name and its size allow it. */
async function receive(file: File): Promise<ReceivedFile> {
  await core.checkFile(file.name, file.size);
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer());
  } catch (e) {
    throw new Error(e instanceof TypeError ? `«${file.name}» no es un archivo de texto.` : `No pude leer «${file.name}».`);
  }
  return core.receiveFile(file.name, text);
}

/** Listens in the whole window. `tell` says what could not be done. */
export function listenForFiles(tell: (text: string) => void): () => void {
  let over: { el: Element; zone: DropZone } | null = null;
  const leave = () => {
    over?.zone.leave?.();
    over?.el.removeAttribute("data-drop");
    over = null;
  };
  const end = () => {
    leave();
    show(null);
    document.documentElement.removeAttribute("data-dragging");
  };
  /** Whether it can be dropped there. */
  const move = (target: EventTarget | null, x: number, y: number): boolean => {
    document.documentElement.setAttribute("data-dragging", "");
    const found = find(target);
    const next = typeof found === "string" ? null : found;
    if (next?.el !== over?.el) leave();
    over = next;
    next?.el.setAttribute("data-drop", "");
    next?.zone.over?.(x, y);
    show(typeof found === "string" ? { ok: false, says: found } : { ok: true, says: found.zone.says });
    return next !== null;
  };
  /** The place is the one it had when it was dropped, even if reading takes a while. */
  const drop = (target: EventTarget | null, x: number, y: number) => {
    const found = find(target);
    const put = typeof found === "string" ? null : found.zone.drop(x, y);
    end();
    if (!put) tell(found as string);
    return put && ((files: ReceivedFile[], problems: string[]) => {
      const more = files.length ? put(files) : null;
      const all = [...problems, ...(more ? [more] : [])];
      if (!files.length && !all.length) all.push("No pude leer lo que soltaste.");
      if (all.length) tell(all.join(" "));
    });
  };
  const stop = core.tellsOfFiles ? inWindow(move, drop, end) : inBrowser(move, drop, end);
  return () => {
    stop();
    end();
  };
}

type Move = (target: EventTarget | null, x: number, y: number) => boolean;
type Drop = (target: EventTarget | null, x: number, y: number) => ((files: ReceivedFile[], problems: string[]) => void) | null;

/** The window reads them, and says where they are. */
function inWindow(move: Move, drop: Drop, end: () => void): () => void {
  const listening = core.onFilesDragged((what) => {
    if (what.type === "left") return end();
    const target = document.elementFromPoint(what.x, what.y);
    if (what.type === "over") move(target, what.x, what.y);
    else drop(target, what.x, what.y)?.(what.files, what.problems);
  });
  listening.catch(() => {});
  return () => void listening.then((stop) => stop(), () => {});
}

function inBrowser(move: Move, drop: Drop, end: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Nobody else sees it: a text editor would paste any file, even one with secrets, and the browser would open it. */
  const mine = (then: (e: DragEvent, data: DataTransfer) => void) => (e: DragEvent) => {
    if (!e.dataTransfer?.types.includes("Files")) return;
    e.preventDefault();
    e.stopPropagation();
    clearTimeout(timer);
    then(e, e.dataTransfer);
  };
  const moved = mine((e, data) => { data.dropEffect = move(e.target, e.clientX, e.clientY) ? "copy" : "none"; });
  // Going from one element to another also says that it left.
  const left = mine(() => { timer = setTimeout(end, 400); });
  const dropped = mine(async (e, data) => {
    // After this event, they are no longer there.
    const list = [...data.items].flatMap((i) => {
      const file = i.kind === "file" ? i.getAsFile() : null;
      return file ? [{ file, folder: i.webkitGetAsEntry?.()?.isDirectory ?? false }] : [];
    });
    const put = drop(e.target, e.clientX, e.clientY);
    if (!put) return;
    const problems: string[] = [];
    const files: ReceivedFile[] = [];
    for (const { file, folder } of list) {
      try {
        if (folder) throw new Error(`«${file.name}» es una carpeta. Suelta sus archivos.`);
        files.push(await receive(file));
      } catch (e) {
        problems.push(messageOf(e));
      }
    }
    put(files, problems);
  });
  const events = { dragenter: moved, dragover: moved, dragleave: left, drop: dropped };
  for (const [name, listener] of Object.entries(events)) addEventListener(name as "drop", listener, { capture: true });
  return () => {
    clearTimeout(timer);
    for (const [name, listener] of Object.entries(events)) removeEventListener(name as "drop", listener, { capture: true });
  };
}
