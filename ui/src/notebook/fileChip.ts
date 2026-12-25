// A file inside a text. It looks like one, so nobody takes it for a piece nor for something the user wrote.
import { type EditorView, WidgetType } from "@codemirror/view";
import { ChevronRight, PackageOpen, X } from "lucide-react";
import { messageOf, type ProjectCore } from "@/lib/core";
import { plural } from "@/lib/look";
import { type FileBlock, readFile, removal, spans, unpacked, writeFile } from "./blocks";
import { icon } from "./drawn";
import { OUTSIDE_FILE, PROJECT_FILE, purposeIcon } from "./purpose";

export class FileChip extends WidgetType {
  readonly file: FileBlock;
  private readonly core: ProjectCore;
  constructor(file: FileBlock, core: ProjectCore) {
    super();
    this.file = file;
    this.core = core;
  }
  override eq(o: FileChip) {
    return o.file.name === this.file.name && o.file.text === this.file.text;
  }
  override toDOM(view: EditorView) {
    const { name, text } = this.file;
    const kind = text === null ? PROJECT_FILE : OUTSIDE_FILE;
    const el = document.createElement("div");
    el.className = "chip-line";
    el.innerHTML = `<div class="chip file" data-purpose="${kind}" role="group"><div class="chip-name">${icon(purposeIcon(kind))}<span class="chip-title"><b></b><span class="purpose">${text === null ? "Del proyecto" : "Externo"}</span><small></small></span><span class="file-acts"><button type="button" class="file-look" aria-expanded="false">${icon(ChevronRight)}Ver</button><button type="button" class="file-unpack" title="Lo vuelve parte del texto, y ya lo puedes cambiar">${icon(PackageOpen)}Descomprimir</button><button type="button" class="file-remove" aria-label="Quitar el archivo" title="Quitar. Tu archivo no se toca">${icon(X)}</button></span></div><pre class="file-text selectable" tabindex="0" hidden></pre></div>`;
    const find = <E extends HTMLElement>(css: string) => el.querySelector(css) as E;
    find(".chip").ariaLabel = `Archivo ${name}`;
    find("b").textContent = name;
    find("small").textContent = text === null ? "El agente lo lee de ahí" : plural(text.split("\n").length, "línea");
    const [look, unpack, content] = [find<HTMLButtonElement>(".file-look"), find<HTMLButtonElement>(".file-unpack"), find(".file-text")];
    content.ariaLabel = `Contenido de ${name}`;
    /** As it is now, if it belongs to the project. */
    const read = async () => text ?? (await this.core.read(name)).text;
    look.onclick = async () => {
      const open = content.hidden;
      if (open) content.textContent = await read().catch(messageOf);
      content.hidden = !open;
      look.ariaExpanded = String(open);
      view.requestMeasure();
    };
    unpack.onclick = async () => {
      unpack.disabled = true;
      try {
        const now = await read();
        this.change(view, el, (from, to) => ({ from, to, insert: unpacked(name, now) }));
      } catch (e) {
        content.textContent = messageOf(e);
        content.hidden = false;
        view.requestMeasure();
      }
      unpack.disabled = false;
    };
    find(".file-remove").onclick = () => this.change(view, el, (from, to) => removal(view.state.doc.toString(), { from, to, kind: "file" }));
    return el;
  }
  /** Only if it still is where it was drawn. */
  private change(view: EditorView, el: HTMLElement, how: (from: number, to: number) => { from: number; to: number; insert: string }) {
    if (!el.isConnected) return;
    const text = view.state.doc.toString();
    const from = view.posAtDOM(el);
    // From here on it is read alone: what goes before could be the header of a piece.
    const [span] = spans(text.slice(from));
    const file = span && readFile(text.slice(from, from + span.to));
    if (!file || writeFile(file) !== writeFile(this.file)) return;
    const changes = how(from, from + span.to);
    view.dispatch({ changes, selection: { anchor: changes.from + changes.insert.length }, userEvent: "input" });
    view.focus();
  }
  override ignoreEvent() {
    return true;
  }
}
