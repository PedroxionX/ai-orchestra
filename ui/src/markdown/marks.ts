import type { Stretch } from "@/types/Stretch";
import type { Mark } from "./look.ts";

/** One of the versions as a text and where it is not like the other one. The editor counts every line ending as one letter. */
export function marksOf(list: readonly Stretch[]): { text: string; marks: Mark[] } {
  let text = "";
  const marks: Mark[] = [];
  list.forEach((s, i) => {
    const whole = s.text.replace(/\r\n/g, "\n");
    const split = whole.endsWith("\r") && list[i + 1]?.text.startsWith("\n");
    const from = text.length;
    text += (split ? whole.slice(0, -1) : whole).replaceAll("\r", "\n");
    if (s.change !== null && text.length > from) marks.push({ from, to: text.length, change: s.change });
  });
  return { text, marks };
}
