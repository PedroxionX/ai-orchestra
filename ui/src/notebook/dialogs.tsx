import { Copy, FolderLock, Puzzle } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { messageOf, useCore } from "@/lib/core";
import { copy, useLoaded } from "@/lib/hooks";
import { useUnsaved } from "@/lib/unsaved";
import { MarkdownBox } from "@/markdown/MarkdownText";
import type { Diagnostic } from "@/types/Diagnostic";
import type { Origin } from "@/types/Origin";
import type { PreparedStep } from "@/types/PreparedStep";
import type { PieceView } from "@/types/PieceView";
import type { UsedPrompt } from "@/types/UsedPrompt";
import type { Receives } from "./files";
import { PurposePicker } from "./purpose";

export function Frame({ title, note, wide, onClose, children }: { title: string; note: ReactNode; wide?: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={`flex max-h-[88vh] flex-col gap-0 rounded-[14px] p-5 ${wide ? "sm:max-w-[760px]" : "sm:max-w-[480px]"}`}>
        <DialogTitle className="title pr-8">{title}</DialogTitle>
        <DialogDescription className="mt-1 mb-4 text-[13px] text-soft">{note}</DialogDescription>
        {children}
      </DialogContent>
    </Dialog>
  );
}

const PLACES: [Origin, string, string][] = [["project", "Del proyecto", "Se guarda dentro de su carpeta"], ["personal", "Personal", "Lo ves en todos tus proyectos"]];

function Place({ value, onChange }: { value: Origin; onChange: (o: Origin) => void }) {
  return (
    <fieldset className="mb-4 grid grid-cols-2 gap-2">
      <legend className="mb-1.5 text-[13px] font-semibold">Dónde se guarda</legend>
      {PLACES.map(([id, name, note]) => (
        <button type="button" key={id} className="choice h-auto! flex-col items-start! gap-0! py-2! text-left" aria-pressed={value === id} onClick={() => onChange(id)}><b>{name}</b><small>{note}</small></button>
      ))}
    </fieldset>
  );
}

const Buttons = ({ label, disabled, onClose }: { label: string; disabled?: boolean; onClose: () => void }) => (
  <div className="flex justify-end gap-2 pt-1">
    <button type="button" className="btn plain" onClick={onClose}>Cancelar</button>
    <button type="submit" className="btn primary" disabled={disabled}>{label}</button>
  </div>
);

/** Runs something that may fail and keeps the dialog open to explain it. */
export function useAttempt() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const attempt = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };
  return { error: error && <p className="selectable mb-3 whitespace-pre-line rounded-[9px] bg-error-soft px-3 py-2 text-[13px] text-error" role="alert">{error}</p>, busy, attempt };
}

/** Asked once per project, before the first thing written in it. */
export function ApproveDialog({ folder, onApprove, onClose }: { folder: string; onApprove: () => Promise<void>; onClose: () => void }) {
  const { error, busy, attempt } = useAttempt();
  return (
    <Frame title="Activar el cuaderno del proyecto" note="El proyecto está en solo lectura. Con tu permiso, la aplicación podrá guardar en esta carpeta y en ninguna otra. Se pide una vez." onClose={onClose}>
      <div className="mb-3 flex items-start gap-3 rounded-[9px] bg-surface-2 px-3 py-2.5">
        <FolderLock className="mt-0.5 size-4 shrink-0" aria-hidden />
        <div className="min-w-0"><code className="selectable [overflow-wrap:anywhere]">{folder}/</code>
          <ul className="mt-1.5 text-[13px] text-soft"><li><code>prompts/</code> tus prompts</li><li><code>piezas/</code> las piezas de este proyecto</li><li><code>usados/</code> el texto exacto de los que marques como usados</li></ul>
        </div>
      </div>
      <p className="mb-4 text-[13px] text-soft">Dentro de ella guarda solo lo que hagas aquí, sin preguntar cada vez.</p>
      {error}
      <form onSubmit={(e) => { e.preventDefault(); void attempt(onApprove); }}><Buttons label="Permitir y continuar" disabled={busy} onClose={onClose} /></form>
    </Frame>
  );
}

/** `made` is one that is already written: it only lacks a place. */
export function NewPromptDialog({ made, onCreate, onClose }: { made?: PreparedStep; onCreate: (origin: Origin, title: string) => Promise<void>; onClose: () => void }) {
  const [title, setTitle] = useState(made?.title ?? "");
  const [origin, setOrigin] = useState<Origin>("project");
  const { error, busy, attempt } = useAttempt();
  return (
    <Frame title={made ? "Guardar en el Cuaderno" : "Nuevo prompt"} note="El título es para encontrarlo. Quien recibe el texto no lo ve." onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void attempt(() => onCreate(origin, title)); }}>
        <label className="mb-1.5 block text-[13px] font-semibold" htmlFor="title">Título</label>
        <input id="title" autoFocus className="field selectable mb-4" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Por ejemplo: Mejorar la pantalla de inicio" />
        <Place value={origin} onChange={setOrigin} />
        {error}
        <Buttons label={made ? "Guardar y abrir" : "Crear"} disabled={busy || !title.trim()} onClose={onClose} />
      </form>
    </Frame>
  );
}

const INTO_PIECE: Receives = { as: "block", into: () => "el texto de la pieza" };

const slug = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-/, "");

export interface NewPiece {
  name: string;
  description: string;
  purpose: string;
  content: string;
}

/** From a selected text, or from a piece that only existed in one prompt. */
export function NewPieceDialog({ from, onCreate, onClose }: { from: { text: string; purpose?: string; title?: string }; onCreate: (origin: Origin, piece: NewPiece) => Promise<void>; onClose: () => void }) {
  const [name, setName] = useState(slug(from.title ?? ""));
  const [description, setDescription] = useState(from.title ?? "");
  const [purpose, setPurpose] = useState(from.purpose ?? "contexto");
  const [content, setContent] = useState(from.text);
  const [origin, setOrigin] = useState<Origin>("personal");
  const { error, busy, attempt } = useAttempt();
  const clean = name.replace(/-+$/, "");
  return (
    <Frame title={from.purpose ? "Guardar para usarla en otros prompts" : "Convertir en pieza"} note={from.purpose ? "En este prompt queda la pieza guardada, y el resultado no cambia." : "Se toman los párrafos completos. En su lugar queda la pieza, y el resultado no cambia."} onClose={onClose}>
      <form className="-mr-3 min-h-0 overflow-y-auto pr-3 pl-0.5" onSubmit={(e) => { e.preventDefault(); void attempt(() => onCreate(origin, { name: clean, description, purpose, content })); }}>
        <label className="mb-1.5 block text-[13px] font-semibold" htmlFor="name">Nombre</label>
        <input id="name" autoFocus className="field selectable mb-3 font-mono" value={name} onChange={(e) => setName(slug(e.target.value))} placeholder="primer-mensaje" />
        <label className="mb-1.5 block text-[13px] font-semibold" htmlFor="description">Para qué sirve</label>
        <input id="description" className="field selectable mb-3" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Qué contestar antes de empezar" />
        <div className="mb-3"><PurposePicker value={purpose} onChange={setPurpose} /></div>
        <h3 className="mb-1.5 text-[13px] font-semibold">Texto</h3>
        <div className="mb-3"><MarkdownBox small files={INTO_PIECE} label="Texto de la pieza" value={content} onChange={setContent} /></div>
        <Place value={origin} onChange={setOrigin} />
        {error}
        <Buttons label={from.purpose ? "Guardar pieza" : "Convertir"} disabled={busy || !clean || !description.trim() || !content.trim()} onClose={onClose} />
      </form>
    </Frame>
  );
}

/** The piece as it is in its file: text and options. It says who it affects before saving. */
export function EditPieceDialog({ piece, onSaved, onClose }: { piece: PieceView; onSaved: () => void; onClose: () => void }) {
  const core = useCore();
  const { data, error: unread } = useLoaded(() => core.readPiece(piece.origin, piece.name), `${piece.origin}/${piece.name}`, []);
  const [text, setText] = useState<string | null>(null);
  const [found, setFound] = useState<Diagnostic[]>([]);
  const { error, busy, attempt } = useAttempt();
  const content = text ?? data?.text ?? "";
  useUnsaved(text !== null && text !== data?.text ? `La pieza ${piece.name}` : null, "notebook");
  useEffect(() => {
    if (!content) return;
    let current = true;
    const timer = setTimeout(() => core.checkPiece(content).then((d) => current && setFound(d), () => {}), 120);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [core, content]);
  const purpose = /^proposito\s*=\s*"([^"]*)"/m.exec(content.split("\n+++")[0] ?? "")?.[1] ?? null;
  const broken = found.some((d) => d.severity === "error");
  const save = async () => {
    const result = await core.savePiece(piece.origin, piece.name, content, data?.hash ?? null);
    if (result === "changed_outside") throw new Error("La pieza cambió por fuera mientras la editabas. No la toqué. Copia tu texto, cierra y vuelve a abrirla.");
    onSaved();
  };
  return (
    <Frame wide title={`Editar ${piece.name}`} onClose={onClose}
      note={piece.uses.length ? <>Si la cambias, cambia el resultado de: {piece.uses.map((u) => u.name).join(", ")}. Los usados no cambian.</> : "Ningún prompt la usa todavía."}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={(e) => { e.preventDefault(); void attempt(save); }}>
        {unread && <p className="text-error">{unread}</p>}
        {data && <div className="mb-3"><PurposePicker value={purpose} onChange={(p) => void core.setPurpose(content, p).then((t) => t && setText(t), () => {})} /></div>}
        {data && <MarkdownBox files={INTO_PIECE} label="Texto y opciones de la pieza" value={content} onChange={setText} />}
        <div className="my-3 max-h-28 overflow-y-auto text-[13px]" role="status">
          {found.length === 0 ? <p className="text-ok">Está bien escrita.</p> : found.map((d, i) => <p key={i} className={d.severity === "error" ? "text-error" : "text-warning"}>{d.line !== null && `Línea ${d.line}: `}{d.message} {d.fix}</p>)}
        </div>
        {error}
        <Buttons label="Guardar pieza" disabled={busy || broken || text === null} onClose={onClose} />
      </form>
    </Frame>
  );
}

export function UsedDialog({ used, onNotice, onClose }: { used: UsedPrompt; onNotice: (text: string) => void; onClose: () => void }) {
  const core = useCore();
  const { data, error } = useLoaded(() => core.readUsed(used.origin, used.file), used.file, []);
  return (
    <Frame wide title={used.file} note="Es el texto exacto que usaste. No cambia aunque cambien sus piezas." onClose={onClose}>
      <div className="min-h-0 flex-1 overflow-y-auto rounded-[9px] border border-line px-4 py-3">{error ? <p className="text-error">{error}</p> : data && <div className="exact">{data}</div>}</div>
      <div className="flex justify-end pt-4"><button type="button" className="btn primary" disabled={!data} onClick={async () => data && onNotice((await copy(data)) ? "Texto copiado." : "No pude copiar el texto.")}><Copy className="size-4" />Copiar</button></div>
    </Frame>
  );
}

export const EmptyState = ({ onNew }: { onNew: () => void }) => (
  <div className="px-6 py-14 text-center">
    <Puzzle className="mx-auto mb-3 size-6 text-piece" aria-hidden />
    <h2 className="title">Arma tu primer prompt</h2>
    <p className="mx-auto mt-1 mb-4 max-w-[320px] text-soft">Escribe lo que quieres y agrega piezas. Al lado ves el texto completo que recibe el agente.</p>
    <button type="button" className="btn primary" onClick={onNew}>Nuevo prompt</button>
  </div>
);
