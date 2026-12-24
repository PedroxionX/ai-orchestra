// The titles of a text, with the same reading as the editor.
import { markdownLanguage } from "@codemirror/lang-markdown";
import { FRONT_MATTER } from "./look.ts";

export interface Heading {
  level: number;
  text: string;
  /** The first one is 1. */
  line: number;
}

export function headingsOf(source: string): Heading[] {
  const text = source.replace(/\r\n?/g, "\n");
  const begin = FRONT_MATTER.exec(text)?.[0].length ?? 0;
  const list: Heading[] = [];
  let line = 1;
  let seen = 0;
  markdownLanguage.parser.parse(text).iterate({ enter: ({ name, from, to, node }) => {
    const level = /^(?:ATX|Setext)Heading(\d)$/.exec(name)?.[1];
    if (!level) return name === "Document";
    if (from < begin) return false;
    line += text.slice(seen, from).split("\n").length - 1;
    seen = from;
    // Its signs are not part of what it says.
    let said = "";
    let at = from;
    node.cursor().iterate((n) => {
      if (!/Mark$/.test(n.name)) return;
      said += text.slice(at, n.from);
      at = n.to;
    });
    said += text.slice(at, to);
    list.push({ level: Number(level), text: said.trim(), line });
    return false;
  } });
  return list;
}
