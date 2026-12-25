// The editor inside React. What it says is up to whoever uses it.
import { type MouseEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Stretch } from "@/types/Stretch";
import { MarkdownEditor, type Target } from "./editor.ts";
import { FormatBar } from "./FormatBar";
import type { Below, Mark, Spot } from "./look.ts";
import { marksOf } from "./marks.ts";

const NONE: readonly never[] = [];

interface Props {
  value: string;
  label: string;
  editable?: boolean;
  exact?: boolean;
  /** What changes from one version to the other, with the text it is about. */
  marked?: { text: string; marks: readonly Mark[] };
  side?: "before" | "after";
  bars?: boolean;
  /** What to look at. The same list while it is about the same places. */
  spots?: readonly Spot[];
  /** What goes between its lines. The same list while it is the same. */
  below?: readonly Below[];
  /** Somebody chose a link, with its address as it is written. */
  onLink?: (href: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  onChange?: (text: string, caret: number, typed: boolean) => void;
  /** Hands over the editor while it exists. */
  onReady?: (editor: MarkdownEditor | null) => void;
}

export function MarkdownText({ value, label, editable = false, exact = false, marked, side, bars = false, spots = NONE, below = NONE, onLink, placeholder, autoFocus, onChange, onReady }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<MarkdownEditor | null>(null);
  const latest = useRef({ onChange, onReady });
  latest.current = { onChange, onReady };
  useLayoutEffect(() => {
    if (!host.current) return;
    const ed = new MarkdownEditor(host.current, {
      text: value, label, look: { editable, exact, bars, side: side ?? null, spots, below }, ...(placeholder ? { placeholder } : {}),
      onChange: (...now) => latest.current.onChange?.(...now),
    });
    editor.current = ed;
    latest.current.onReady?.(ed);
    return () => {
      latest.current.onReady?.(null);
      editor.current = null;
      ed.destroy();
    };
    // Everything else is told to the same editor, so the cursor is not lost.
  }, [label]);
  useLayoutEffect(() => editor.current?.set(value), [value]);
  useLayoutEffect(() => editor.current?.show({ editable, exact, bars, side: side ?? null }), [editable, exact, bars, side]);
  useLayoutEffect(() => editor.current?.show({ spots, below }), [spots, below]);
  useLayoutEffect(() => { if (editable && autoFocus) editor.current?.view.focus(); }, [editable, autoFocus]);
  useLayoutEffect(() => { if (marked) editor.current?.mark(marked.text, marked.marks); }, [marked]);
  const follow = (e: MouseEvent) => {
    const link = (e.target as HTMLElement).closest<HTMLElement>(".md-link[title]");
    // Choosing some of its text to copy it is not going there.
    if (link && getSelection()?.isCollapsed !== false) onLink?.(link.title);
  };
  return <div ref={host} className={onLink ? "md-host follows" : "md-host"} onClick={onLink && follow} />;
}

/** Both versions of a text, the same ones while they say the same. */
export function useSides(before: Stretch[] | null, after: Stretch[] | null) {
  return useMemo(() => ({ before: before && marksOf(before), after: after && marksOf(after) }), [JSON.stringify([before, after])]);
}

/** A box to write in, with its bar. */
export function MarkdownBox({ value, label, small, onChange }: { value: string; label: string; small?: boolean; onChange: (text: string) => void }) {
  const [target, setTarget] = useState<Target | null>(null);
  const [exact, setExact] = useState(false);
  return (
    <div className={`md-box${small ? " small" : ""}`}>
      <FormatBar target={target} exact={exact} onExact={setExact} />
      <MarkdownText value={value} label={label} editable exact={exact} onChange={onChange} onReady={setTarget} />
    </div>
  );
}
