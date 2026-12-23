import { ArrowRight } from "lucide-react";
import { plural } from "@/lib/look";
import { Frame, useAttempt } from "@/notebook/dialogs";
import type { Move } from "@/types/Move";

/** An earlier folder and where each file would go. Nothing moves until the user accepts it. */
export function MoveDialog({ move, onAccept, onClose }: { move: Move; onAccept: () => Promise<void>; onClose: () => void }) {
  const { error, busy, attempt } = useAttempt();
  const what = move.whose === "personal" ? "tu carpeta personal" : "la carpeta de este proyecto";
  return (
    <Frame wide title={move.blocked ? `Revisa ${what}` : `Mudar ${what}`} onClose={onClose}
      note={move.blocked ?? "La aplicación ahora se llama AI Orchestra, y sus carpetas también. Los textos no cambian. Si lo dejas para después, todo sigue abriendo igual."}>
      <p className="mb-2 text-[13px] text-soft">{move.blocked && move.files.length > 0 ? "Esto no está igual en la nueva, en" : "En"} <code className="selectable [overflow-wrap:anywhere]">{move.base}</code></p>
      {move.files.length > 0 && (
        <ul className="mb-3 min-h-0 flex-1 overflow-y-auto rounded-[9px] border border-line px-3 text-[12.5px]" aria-label={move.blocked ? "Qué no está igual" : "Qué se mueve y a dónde"} tabIndex={0}>
          {move.files.map((f) => (
            <li key={f.from} className="grid gap-x-3 border-line py-2 not-first:border-t sm:grid-cols-2">
              <code className="selectable [overflow-wrap:anywhere] text-soft">{f.from}</code>
              <span className="flex min-w-0 items-start gap-1.5"><ArrowRight className="mt-0.5 size-3.5 shrink-0 text-soft" aria-label="pasa a" /><code className="selectable min-w-0 [overflow-wrap:anywhere]">{f.to}</code></span>
            </li>
          ))}
        </ul>
      )}
      {!move.blocked && <p className="mb-4 text-[13px] text-soft">La carpeta anterior se borra al final, cuando todo quedó igual en la nueva.</p>}
      {error}
      <div className="flex justify-end gap-2 pt-1">
        {move.blocked ? <button type="button" className="btn primary" onClick={onClose}>Entendido</button> : (
          <>
            <button type="button" className="btn plain" onClick={onClose}>Ahora no</button>
            <button type="button" className="btn primary" disabled={busy} onClick={() => void attempt(onAccept)}>Mudar {plural(move.files.length, "archivo")}</button>
          </>
        )}
      </div>
    </Frame>
  );
}
