// The scripts that the project already has: which ones there are, what each one says and what the person says of it.
import { FileTerminal, FolderSearch, FolderOpen, Monitor, PencilLine, ShieldAlert, TriangleAlert } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { SearchDialog } from "@/components/SearchDialog";
import { core as every, messageOf, useCore } from "@/lib/core";
import { useLoaded } from "@/lib/hooks";
import { useLatest } from "@/lib/latest";
import type { Project } from "@/lib/project";
import { useUnsaved } from "@/lib/unsaved";
import type { Script } from "@/types/Script";
import type { ScriptMark } from "@/types/ScriptMark";
import type { ScriptNote } from "@/types/ScriptNote";
import type { ScriptsView } from "@/types/ScriptsView";
import type { Shell } from "./shell";
import { Terminal } from "./Terminal";
import { EMPTY, groupsOf, linesOf, MARKS, same, saysOf, shelves, titleOf, turned } from "./scripts";

type Drafts = ReadonlyMap<string, ScriptNote>;

/** Coming back to the section finds the same one, and what was being written. */
export interface Scripts {
  view: ScriptsView | null;
  pick: string | null;
  onPick: (id: string | null) => void;
  /** What is being written of each one, before saving it. */
  drafts: Drafts;
  onDraft: (id: string, note: ScriptNote | null) => void;
  reload: () => Promise<void>;
}

/** They are looked for only while the section is on screen. */
export function useScripts(version: unknown, on: boolean, onNotice: (text: string) => void): Scripts {
  const core = useCore();
  const last = useRef<ScriptsView | null>(null);
  const read = useCallback(async () => (on ? (last.current = await core.scripts()) : last.current), [core, on]);
  const { value: view, reload } = useLatest(read, version, onNotice);
  const [pick, onPick] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Drafts>(new Map());
  const onDraft = useCallback((id: string, note: ScriptNote | null) => setDrafts((all) => {
    const next = new Map(all);
    if (note) next.set(id, note);
    else next.delete(id);
    return next;
  }), []);
  const changed = view?.scripts.filter((s) => { const d = drafts.get(s.id); return d && !same(d, s.note); }) ?? [];
  useUnsaved(changed.length === 0 ? null : changed.length === 1 ? `La ficha de «${titleOf(changed[0]!)}»` : `${changed.length} fichas de scripts`, "scripts");
  return { view, pick, onPick, drafts, onDraft, reload };
}

interface Props {
  scripts: Scripts;
  shell: Shell;
  project: Project;
  onOpenFile: (path: string, line?: number) => void;
  onNotice: (text: string) => void;
}

export function ScriptsSection({ scripts, shell, project, onOpenFile, onNotice }: Props) {
  const core = useCore();
  const { view, pick, onPick, drafts, onDraft, reload } = scripts;
  const [choosing, setChoosing] = useState(false);
  const list = useMemo(() => (view ? shelves(view.scripts) : []), [view]);
  if (!view) return <div className="spec-section"><p className="test-wait" role="status">Buscando los scripts…</p></div>;
  const chosen = view.scripts.find((s) => s.id === pick) ?? null;
  const choose = async (path: string) => {
    try {
      const id = await core.chooseScript(path);
      await reload();
      onPick(id);
    } catch (e) {
      onNotice(messageOf(e));
    }
  };
  const save = async (id: string, note: ScriptNote) => {
    await core.noteScript(id, note);
    await reload();
    onDraft(id, null);
  };
  const forget = async (id: string) => {
    await core.forgetScript(id);
    onDraft(id, null);
    await reload();
  };
  const search = <SearchDialog project={project} open={choosing} onOpenChange={setChoosing} onPick={(path) => void choose(path)} only="files" title="Escoger un script" />;
  const terminal = every.cannotRun === null && <Terminal shell={shell} name={project.view.name} />;
  if (!view.scripts.length) return (
    <div className="spec-section">
      <div className="scr-desk">
        <section className="sheet test-blank scr-none">
          <FileTerminal aria-hidden />
          <h1 className="title">No encontré scripts en {project.view.name}</h1>
          <p>Busqué {view.looked_for.map((f, i) => <span key={f}>{i > 0 && (i === view.looked_for.length - 1 ? " y " : ", ")}<code>{f}</code></span>)}. Si alguno es otro archivo, dime cuál.</p>
          <button type="button" className="btn" onClick={() => setChoosing(true)}><FolderSearch className="size-4" />Escoger un archivo</button>
          <Warnings view={view} />
        </section>
        {terminal}
      </div>
      {search}
    </div>
  );
  return (
    <div className="spec-section">
      <div className="scr-desk">
        <section className="sheet scr-list" aria-label="Scripts del proyecto">
          <h1 className="title">Scripts</h1>
          <div className="scr-scroll">
            {every.cannotRun && <p className="scr-note"><Monitor aria-hidden /><span><b>Desde aquí no se corren</b>{every.cannotRun === "browser" ? "Solo desde la ventana de AI Orchestra, en la computadora donde está el proyecto." : "En Windows todavía no se puede."} Aquí ves cuáles hay y qué hacen.</span></p>}
            <Warnings view={view} />
            {list.map((shelf) => (
              <section key={`${shelf.own} ${shelf.name}`}>
                <h2 className="scr-shelf">{shelf.name}</h2>
                {shelf.scripts.map((s) => <Row key={s.id} script={s} own={shelf.own} on={s.id === pick} pending={drafts.has(s.id) && !same(drafts.get(s.id)!, s.note)} onPick={() => onPick(s.id)} />)}
              </section>
            ))}
            <button type="button" className="scr-more" onClick={() => setChoosing(true)}>¿Falta alguno? Escoger un archivo</button>
          </div>
        </section>
        <aside className="panel scr-panel" aria-label="El script elegido">
          {!chosen ? <div className="scr-blank"><FileTerminal aria-hidden /><p>Elige un script para ver qué hace.</p></div>
            : drafts.has(chosen.id)
              ? <Edit key={chosen.id} script={chosen} draft={drafts.get(chosen.id)!} groups={groupsOf(view.scripts)} travels={view.travels} onDraft={(n) => onDraft(chosen.id, n)} onSave={(n) => save(chosen.id, n)} />
              : <Card key={chosen.id} script={chosen} project={project} onEdit={() => onDraft(chosen.id, chosen.note)} onForget={() => forget(chosen.id)} onOpenFile={onOpenFile} onNotice={onNotice} />}
        </aside>
        {terminal}
      </div>
      {search}
    </div>
  );
}

function Warnings({ view }: { view: ScriptsView }) {
  return (
    <>
      {view.unread.map((file) => <p key={file} className="scr-note"><TriangleAlert aria-hidden /><span>No entendí <code>{file}</code>, así que sus scripts no están aquí. Revisa que esté bien escrito.</span></p>)}
      {view.notes_error && <p className="scr-note"><TriangleAlert aria-hidden /><span>{view.notes_error}</span></p>}
    </>
  );
}

function Row({ script, own, on, pending, onPick }: { script: Script; own: boolean; on: boolean; pending: boolean; onPick: () => void }) {
  const says = saysOf(script);
  return (
    <button type="button" className="scr-row" aria-pressed={on} onClick={onPick}>
      <span>
        <b>{titleOf(script)}</b>
        <small>{script.gone ? "Ya no está en el proyecto" : says ? (says.from === "order" ? <code>{says.text}</code> : says.text) : "Su archivo no dice qué hace"}</small>
      </span>
      {pending && <span className="tag">Sin guardar</span>}
      {script.note.marks.includes("careful") && <span className="tag warning"><ShieldAlert />Delicado</span>}
      {/* In the other shelves, their name already says it. */}
      {(own || script.note.title) && <small className="scr-from">{script.id === script.file ? script.file : `${script.file}: ${script.name}`}</small>}
    </button>
  );
}

const Head = ({ script, children }: { script: Script; children?: React.ReactNode }) => (
  <header>
    <div>
      <h2 className="title">{titleOf(script)}</h2>
      <small><code>{script.file}</code></small>
    </div>
    {children}
  </header>
);

function Card({ script, project, onEdit, onForget, onOpenFile, onNotice }: { script: Script; project: Project; onEdit: () => void; onForget: () => Promise<void>; onOpenFile: Props["onOpenFile"]; onNotice: Props["onNotice"] }) {
  const core = useCore();
  const [asking, setAsking] = useState(false);
  const { data: source, error } = useLoaded(async () => (script.gone ? [] : core.scriptSource(script.id)), script.id, [core, project, script.gone]);
  const { note } = script;
  const said = !same(note, EMPTY);
  const forget = () => void onForget().catch((e) => onNotice(messageOf(e)));
  return (
    <>
      <Head script={script}>
        <button type="button" className="icon-btn" title="Cambiar nombre, grupo y qué hace" aria-label="Cambiar nombre, grupo y qué hace" onClick={onEdit}><PencilLine className="size-4" /></button>
      </Head>
      <div className="scr-body">
        {(note.marks.length > 0 || script.gone) && (
          <p className="scr-tags">
            {script.gone && <span className="tag error">Ya no está</span>}
            {note.marks.map((m) => <span key={m} className={m === "careful" ? "tag warning" : "tag"}>{m === "careful" && <ShieldAlert />}{MARKS[m].name}</span>)}
          </p>
        )}
        {script.gone && <p>No encuentro este script en <code>{script.file}</code>. Lo que escribiste de él se conserva.</p>}
        <section>
          <h3>Qué hace</h3>
          {note.about ? <p className="scr-words selectable">{note.about}</p> : <p className="text-soft">Todavía no lo has escrito. <button type="button" className="scr-link" onClick={onEdit}>Escribirlo</button></p>}
        </section>
        {!script.gone && (
          <>
            {/* One that is only declared has nowhere to say it. */}
            {script.runs === null && <section>
              <h3>Qué dice su archivo</h3>
              {script.comment ? <blockquote className="scr-words selectable">{script.comment}</blockquote> : <p className="text-soft">Nada: no tiene un comentario{script.id === script.file ? " al principio" : " junto a él"}.</p>}
            </section>}
            <section>
              <h3>La orden</h3>
              <div className="scr-order"><code className="selectable">{script.command}</code><small><FolderOpen aria-hidden />{script.folder ? `En ${script.folder}/` : "En la carpeta del proyecto"}</small></div>
            </section>
            <section>
              <h3>Su contenido</h3>
              {error && <p className="text-error">{error}</p>}
              {source?.[0] && (
                <div className="scr-source">
                  <button type="button" onClick={() => onOpenFile(script.file, source[0]!.line)}><code>{script.file}</code><small>Verlo en el archivo</small></button>
                  <ol className="selectable">{linesOf(source).map(([n, text]) => <li key={n} data-line={n}>{text || " "}</li>)}</ol>
                </div>
              )}
              {source && <small>Es solo lo de este archivo. Si llama a otros, no se ven aquí.</small>}
            </section>
          </>
        )}
      </div>
      {(script.chosen || script.gone) && (
        <footer>
          {asking ? <>
            <p>Se borra lo que escribiste de él. El archivo no se toca.</p>
            <button type="button" className="btn small text-error!" onClick={forget}>Borrarlo</button>
            <button type="button" className="btn plain small" autoFocus onClick={() => setAsking(false)}>Cancelar</button>
          </> : <button type="button" className="btn small" onClick={() => (said ? setAsking(true) : forget())}>Quitar de la lista</button>}
        </footer>
      )}
    </>
  );
}

function Edit({ script, draft, groups, travels, onDraft, onSave }: { script: Script; draft: ScriptNote; groups: string[]; travels: boolean; onDraft: (note: ScriptNote | null) => void; onSave: (note: ScriptNote) => Promise<void> }) {
  const id = useId();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => first.current?.focus(), []);
  const change = (some: Partial<ScriptNote>) => onDraft({ ...draft, ...some });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      // When it goes well, this form leaves.
      await onSave(draft);
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };
  return (
    <form className="scr-form" onSubmit={(e) => void submit(e)}>
      <Head script={script} />
      <div className="scr-body">
        <label>Nombre<input ref={first} className="field" value={draft.title} maxLength={80} placeholder={script.name} onChange={(e) => change({ title: e.target.value })} /></label>
        <label>Grupo<input className="field" value={draft.group} maxLength={80} placeholder="Por ejemplo, Cada día" list={`${id}-groups`} onChange={(e) => change({ group: e.target.value })} /></label>
        <datalist id={`${id}-groups`}>{groups.map((g) => <option key={g} value={g} />)}</datalist>
        <label>Qué hace, con tus palabras<textarea className="field" rows={5} value={draft.about} maxLength={2000} placeholder="Qué hace, cuándo lo usas y qué hay que saber antes." onChange={(e) => change({ about: e.target.value })} /></label>
        <fieldset>
          <legend>Cómo es</legend>
          {(Object.entries(MARKS) as [ScriptMark, { name: string; about: string }][]).map(([mark, { name, about }]) => (
            <label key={mark} className="scr-check"><input type="checkbox" checked={draft.marks.includes(mark)} onChange={() => change({ marks: turned(draft.marks, mark) })} /><span><b>{name}</b><small>{about}</small></span></label>
          ))}
        </fieldset>
        <small>{travels ? <>Se guarda en <code>.ai-orchestra/</code> y viaja con ella. El script no cambia.</> : <>Este proyecto no tiene <code>.ai-orchestra/</code>, así que se guarda solo en esta computadora. El script no cambia.</>}</small>
        {error && <p className="text-error" role="alert">{error}</p>}
      </div>
      <footer>
        <button type="submit" className="btn primary" disabled={busy}>Guardar</button>
        <button type="button" className="btn plain" onClick={() => onDraft(null)}>Cancelar</button>
      </footer>
    </form>
  );
}
