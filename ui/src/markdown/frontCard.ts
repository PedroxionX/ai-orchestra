// What a piece or a prompt says about itself, said with words.
import type { StateEffect } from "@codemirror/state";
import { type EditorView, WidgetType } from "@codemirror/view";
import { type Field, readFront } from "./front.ts";

const DATA: Record<string, string> = { nombre: "Nombre", descripcion: "Para qué sirve", proposito: "Qué es", titulo: "Título" };
const TYPES: Record<string, string> = { lista: "Lista", si_no: "Sí o no", varias: "Elegir varias", una: "Elegir una", numero: "Número", texto: "Texto", texto_largo: "Texto largo" };
/** These have their own place. */
const PLACED = ["etiqueta", "tipo", "obligatoria", "frase"];

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", css = "") => {
  const e = document.createElement(tag);
  e.textContent = text;
  if (css) e.className = css;
  return e;
};
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export class FrontCard extends WidgetType {
  readonly text: string;
  readonly editable: boolean;
  readonly open: () => StateEffect<unknown>;
  constructor(text: string, editable: boolean, open: FrontCard["open"]) {
    super();
    this.text = text;
    this.editable = editable;
    this.open = open;
  }
  override eq(o: FrontCard) {
    return o.text === this.text && o.editable === this.editable;
  }
  override ignoreEvent() {
    return true;
  }
  override toDOM(view: EditorView) {
    const front = readFront(this.text);
    const host = el("div", "", "md-front");
    const head = el("header");
    const some = (front?.options.length ?? 0) > 0;
    const button = el("button", some && this.editable ? "Cambiar opciones" : "Ver como está escrito", "plain-link");
    button.type = "button";
    button.onclick = () => view.dispatch({ effects: this.open() });
    const data = el("dl");
    for (const { key, value } of front?.data ?? []) if (key !== "formato" || value !== "1") data.append(el("dt", DATA[key] ?? key), el("dd", value));
    head.append(el("b", some ? "Opciones" : "Datos"), el("small", some ? "Se llenan cada vez que usas la pieza" : ""), button);
    host.append(data, head);
    const list = el("ul");
    for (const { name, fields } of front?.options ?? []) {
      const get = (key: string) => fields.find((f: Field) => f.key === key)?.value;
      const item = el("li");
      const type = get("tipo") ?? "";
      const more = fields.filter((f) => !PLACED.includes(f.key) || (f.key === "obligatoria" && !/^(sí|no)$/.test(f.value))).map((f) => `${f.key}: ${f.value}`);
      const says = [TYPES[type] ?? type, get("obligatoria") === "sí" ? "obligatoria" : "", ...more].filter(Boolean).join(", ");
      item.append(el("span", name, "md-option"), el("span", get("etiqueta") ?? capital(name)), el("small", says));
      const phrase = get("frase");
      if (phrase) item.append(el("p", `Escribe: «${phrase}»`));
      list.append(item);
    }
    if (some) host.append(list);
    return host;
  }
}
