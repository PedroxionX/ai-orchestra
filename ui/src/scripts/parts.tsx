// What the card of a script and its review have in common.
import { FolderOpen } from "lucide-react";
import type { ReactNode } from "react";
import type { Script } from "@/types/Script";
import type { ScriptSource } from "@/types/ScriptSource";
import { inPlainSight } from "./run";
import { linesOf, titleOf } from "./scripts";

export const Head = ({ script, children }: { script: Script; children?: ReactNode }) => (
  <header>
    <div>
      <h2 className="title">{titleOf(script)}</h2>
      <small><code>{script.file}</code></small>
    </div>
    {children}
  </header>
);

export const OrderOf = ({ command, folder, adds }: { command: string; folder: string; adds: string[] }) => (
  <section>
    <h3>La orden</h3>
    <div className="scr-order"><code className="selectable">{inPlainSight(command)}</code><small><FolderOpen aria-hidden />{folder ? `En ${folder}/` : "En la carpeta del proyecto"}</small></div>
    {adds.length > 0 && <div className="scr-adds"><small>Y le agrego esto, para saber cómo salen las pruebas:</small>{adds.map((a) => <code key={a} className="selectable">{a}</code>)}</div>}
  </section>
);

export function SourceOf({ file, source, fresh = [], onOpenFile }: { file: string; source: ScriptSource[]; fresh?: number[]; /** Nothing, where files aren't read. */ onOpenFile?: (path: string, line?: number) => void }) {
  const [first] = source;
  return (
    <section>
      <h3>Su contenido</h3>
      {first && (
        <div className="scr-source">
          {onOpenFile ? <button type="button" onClick={() => onOpenFile(file, first.line)}><code>{file}</code><small>Verlo en el archivo</small></button> : <header><code>{file}</code></header>}
          <ol className="selectable">{linesOf(source).map(([n, text]) => <li key={n} data-line={fresh.includes(n) ? `+ ${n}` : n} className={fresh.includes(n) ? "fresh" : undefined}>{fresh.includes(n) && <span className="sr-only">Nuevo: </span>}{inPlainSight(text) || " "}</li>)}</ol>
        </div>
      )}
      <small>Es solo lo de este archivo. Si llama a otros, no se ven aquí.</small>
    </section>
  );
}
