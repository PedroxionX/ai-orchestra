// One piece of a prompt with the whole screen to read it and write it. It is the same text: nothing is kept apart.
import { ArrowLeft } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { type ReactNode, useDeferredValue, useMemo, useState } from "react";
import type { MarkdownEditor } from "@/markdown/editor";
import { FormatBar } from "@/markdown/FormatBar";
import { titles } from "@/markdown/format";
import { MarkdownText } from "@/markdown/MarkdownText";
import { plural } from "@/lib/look";
import { useShown } from "@/lib/room";
import { useBackCloses, useOnPhone } from "@/phone/screens";

interface Props {
  title: string;
  /** The prompt it belongs to. */
  of: string;
  text: string;
  status: ReactNode;
  onChange: (text: string, caret: number, typed: boolean) => void;
  onClose: () => void;
}

export function BigPiece({ title, of, text, status, onChange, onClose }: Props) {
  const [editor, setEditor] = useState<MarkdownEditor | null>(null);
  const [exact, setExact] = useState(false);
  useBackCloses(useOnPhone(), onClose);
  const later = useDeferredValue(text);
  const index = useMemo(() => titles(later), [later]);
  const words = useMemo(() => later.split(/\s+/).filter(Boolean).length, [later]);
  const top = Math.min(...index.map((t) => t.level));
  const goTo = (at: number) => {
    editor?.view.dispatch({ selection: { anchor: at } });
    editor?.goTo(at);
    editor?.view.focus();
  };
  return (
    <DialogPrimitive.Root open={useShown()} onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content className="big" aria-describedby={undefined} onOpenAutoFocus={(e) => { e.preventDefault(); editor?.view.focus(); }} onCloseAutoFocus={(e) => e.preventDefault()}>
          <header>
            <button type="button" className="btn plain" onClick={onClose}><ArrowLeft className="size-4" />Volver al prompt</button>
            <div><DialogPrimitive.Title className="ellipsis font-[650]">{title}</DialogPrimitive.Title><small className="ellipsis">{of}</small></div>
            <small>{plural(words, "palabra")}, {status}</small>
          </header>
          <div className="big-bar"><FormatBar target={editor} exact={exact} onExact={setExact} /></div>
          <div className="big-body">
            <nav aria-label="En este texto">
              {index.length > 0 && <h3>En este texto</h3>}
              {index.map((t) => <button type="button" key={t.at} style={{ paddingLeft: 10 + (t.level - top) * 14 }} onClick={() => goTo(t.at)}>{t.text}</button>)}
            </nav>
            <div className="page sheet"><MarkdownText value={text} label={title} editable exact={exact} placeholder="Escribe lo que el agente debe saber." files={{ as: "block", into: () => `la pieza «${title}»` }} onChange={onChange} onReady={setEditor} /></div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
