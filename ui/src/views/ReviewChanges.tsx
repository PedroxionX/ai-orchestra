// What would change in a document of the project, before anything is written.
import { ArrowLeft, Check } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { type Link, Wires } from "@/components/Wires";
import { messageOf, useCore } from "@/lib/core";
import { useLoaded } from "@/lib/hooks";
import { plural } from "@/lib/look";
import { nameOf } from "@/lib/project";
import { useShown } from "@/lib/room";
import type { MarkdownEditor } from "@/markdown/editor";
import { MarkdownText, useSides } from "@/markdown/MarkdownText";
import { Changes } from "@/markdown/Changes";
import { Head } from "@/phone/parts";
import { useBackCloses, useOnPhone } from "@/phone/screens";
import type { Edit } from "./FileReading";

const MAX_WIRES = 12;

export function ReviewChanges({ path, edit, onClose, onSaved }: { path: string; edit: Edit; onClose: () => void; onSaved: (path: string) => void }) {
  const core = useCore();
  const { data, error: unread } = useLoaded(() => core.reviewDocument(path, edit.text, edit.hash), path, []);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState<MarkdownEditor | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const pair = useRef<HTMLDivElement>(null);
  const sides = useSides(data?.before ?? null, data?.after ?? null);
  const links = useMemo<Link[]>(() => Array.from({ length: Math.min(data?.changes ?? 0, MAX_WIRES) }, (_, n) => ({ from: `before-${n}`, to: `after-${n}`, tone: "brand" as const })), [data]);
  useEffect(() => {
    const first = sides.after?.marks[0]?.from ?? sides.before?.marks[0]?.from;
    if (editor && page.current && first !== undefined) editor.reveal(Math.min(first, editor.view.state.doc.length), page.current);
  }, [editor, sides]);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await core.saveDocument(path, edit.text, edit.hash);
      onSaved(data?.path ?? path);
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };
  const wrong = error ?? unread;
  const phone = useOnPhone();
  const shown = useShown();
  useBackCloses(phone, onClose);
  const accept = <button type="button" className="btn primary" disabled={busy || !data?.changes} onClick={() => void save()}><Check className="size-4" />Guardar en el proyecto</button>;
  const note = data?.changes === 0 ? "No cambiaste nada" : data && data.path !== path ? `${path} lleva a este archivo. Se escribe solo en él, y solo si aceptas` : "Se escribe solo en este archivo, y solo si aceptas";
  if (phone) {
    return (
      <DialogPrimitive.Root open={shown} onOpenChange={(open) => !open && onClose()}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Content className="phone-over" aria-describedby={undefined}>
            <Head title={<DialogPrimitive.Title className="ellipsis">Qué cambia en {nameOf(data?.path ?? path)}</DialogPrimitive.Title>} sub={note} />
            {wrong && <p className="notice selectable" role="alert">{wrong}</p>}
            <div className="phone-body">{data && data.changes > 0 && <Changes before={data.before} after={data.after} />}</div>
            <footer className="phone-foot">{accept}</footer>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    );
  }
  return (
    <DialogPrimitive.Root open={shown} onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content className="big review" aria-describedby={undefined}>
          <header>
            <button type="button" className="btn plain" onClick={onClose}><ArrowLeft className="size-4" />Seguir editando</button>
            <div>
              <DialogPrimitive.Title className="font-[650] [overflow-wrap:anywhere]">Qué cambia en {data?.path ?? path}</DialogPrimitive.Title>
              <small>{note}</small>
            </div>
            {accept}
          </header>
          {wrong && <p className="notice selectable" role="alert">{wrong}</p>}
          <div className="tray-page" ref={page}>
            {sides.before && sides.after && (
              <div className="tray-pair" ref={pair}>
                <Wires host={pair} links={links} />
                <section className="sheet" aria-label="Antes">
                  <header><h2 className="heading flex-1">Antes</h2><small>Lo que hay ahora</small></header>
                  <MarkdownText value={sides.before.text} marked={sides.before} side="before" label="Lo que hay ahora" />
                </section>
                <section className="sheet proposed" aria-label="Después">
                  <header><h2 className="heading flex-1">Después</h2><span className="tag brand">{plural(data?.changes ?? 0, "cambio")}</span></header>
                  <MarkdownText value={sides.after.text} marked={sides.after} side="after" label="Lo que quedaría" onReady={setEditor} />
                </section>
              </div>
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
