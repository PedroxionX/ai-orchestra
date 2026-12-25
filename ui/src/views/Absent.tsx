// What is seen instead of a project: while it is read, or when its folder is not there.
import { CircleDashed, FolderSearch, RefreshCw, Unlink } from "lucide-react";
import { useState } from "react";
import { core, messageOf } from "@/lib/core";
import { GONE } from "@/lib/entries";
import { withTilde } from "@/lib/look";

export function Reading({ name }: { name: string }) {
  return <div className="absent reading" role="status"><CircleDashed className="spin" />Abriendo {name}</div>;
}

export function Absent({ name, root, home, trouble, onAgain, onWhere, onKeep, onClose }: {
  name: string;
  root: string;
  home: string;
  trouble: string;
  /** Looks for it in the same place. Whether it is there. */
  onAgain: () => Promise<boolean>;
  onWhere: (path: string) => void;
  /** Goes on with what was read of it. */
  onKeep?: () => void;
  /** Without a column, there is no other way out. */
  onClose?: () => void;
}) {
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** What is being written, where the system's dialog can't be used. */
  const [path, setPath] = useState<string | null>(null);
  const again = async () => {
    setBusy(true);
    if (!(await onAgain())) setSaid("Sigue sin aparecer. Se buscó ahora mismo.");
    setBusy(false);
  };
  const where = async () => {
    if (!core.picksFolders) return setPath(withTilde(root, home));
    try {
      const chosen = await core.chooseFolder();
      if (chosen) onWhere(chosen);
    } catch (e) {
      setSaid(messageOf(e));
    }
  };
  const gone = trouble === GONE;
  return (
    <main className="absent">
      <section className="sheet">
        <span className="tag error"><Unlink />{gone ? "No se encuentra" : "No se pudo abrir"}</span>
        <h1 className="title">{name}</h1>
        <code className="selectable">{withTilde(root, home)}</code>
        <p role="status" className="selectable">{(gone && said) || trouble}</p>
        {path !== null && (
          <form className="field-box" onSubmit={(e) => { e.preventDefault(); if (path.trim()) onWhere(path.trim()); }}>
            <input autoFocus value={path} onChange={(e) => setPath(e.target.value)} aria-label="Dónde está ahora la carpeta" autoComplete="off" spellCheck={false} className="selectable" />
            <button type="submit" className="btn small primary">Abrir ahí</button>
          </form>
        )}
        <div>
          {gone && path === null && <button type="button" className="btn primary" onClick={() => void where()}><FolderSearch className="size-4" />Decir dónde está</button>}
          <button type="button" className="btn" disabled={busy} onClick={() => void again()}><RefreshCw className="size-4" />{gone ? "Buscar otra vez" : "Intentar otra vez"}</button>
          {onKeep && <button type="button" className="btn plain" onClick={onKeep}>Ver lo que se leyó</button>}
          {onClose && <button type="button" className="btn plain" onClick={onClose}>Cerrarlo</button>}
        </div>
      </section>
    </main>
  );
}
