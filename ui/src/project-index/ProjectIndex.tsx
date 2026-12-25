// Where to work, by task: what an agent reads before touching anything.
import { ChevronRight, Copy, Plus, Save, Sparkles, Trash2, TriangleAlert } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Code } from "@/components/IssueList";
import { messageOf, useCore } from "@/lib/core";
import { type DropZone, useDrop } from "@/lib/drop";
import { copy, useLoaded } from "@/lib/hooks";
import { plural } from "@/lib/look";
import { useUnsaved } from "@/lib/unsaved";
import type { Project } from "@/lib/project";
import type { Unlisted } from "@/types/Unlisted";
import type { Zone } from "@/types/Zone";
import type { ZoneReview } from "@/types/ZoneReview";
import { type Draft, EMPTY, parts, splitPaths, wholeText } from "./draft";
import { Prepare } from "./Prepare";

/** It stays mounted while hidden, so what was being written is not lost. */
export function ProjectIndex({ project, hidden, onNotice }: { project: Project; hidden: boolean; onNotice: (text: string) => void }) {
  const core = useCore();
  const [saved, setSaved] = useState(0);
  const { data: loaded, error } = useLoaded(async () => ({ index: await core.index() }), "index", [project, saved]);
  const data = loaded?.index ?? null;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [outside, setOutside] = useState(false);

  useUnsaved(draft ? "El índice" : null, "index");
  const index = draft?.base ?? data;
  const zones = draft?.zones ?? index?.zones ?? [];
  const checked = useLoaded(async () => ({ zones: draft?.zones, reviews: draft ? await core.reviewIndex(draft.zones) : [] }), "review", [draft, project]).data;
  // What is on screen must be what would be saved.
  const ready = !draft || checked?.zones === draft.zones;
  const reviews = draft ? (checked?.reviews ?? []) : (index?.reviews ?? []);
  const changedOutside = draft !== null && (outside || (data !== null && data.hash !== draft.base.hash));

  const change = (next: Zone[]) => index && setDraft({ base: index, zones: next });
  const edit = (n: number, fields: Partial<Zone>) => change(zones.map((z, i) => (i === n ? { ...z, ...fields, detected: false, from_agent: false } : z)));
  const add = (zone: Zone) => {
    change([...zones, zone]);
    setOpen(zones.length);
  };
  const discard = () => {
    setDraft(null);
    setOpen(null);
    setOutside(false);
    setSaved((n) => n + 1);
  };
  const save = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      if ((await core.saveIndex(draft.zones, draft.base.hash)) === "changed_outside") setOutside(true);
      else {
        discard();
        onNotice("Guardé el índice.");
      }
    } catch (e) {
      onNotice(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  const frame = { style: hidden ? { visibility: "hidden" as const } : undefined, inert: hidden };
  if (preparing) return <div {...frame}><Prepare project={project} onClose={() => setPreparing(false)} onNotice={onNotice} onDone={() => { setPreparing(false); setSaved((n) => n + 1); }} /></div>;
  const prepare = <button type="button" className={`btn ${index ? "" : "primary"}`} onClick={() => setPreparing(true)}><Sparkles className="size-4" />Preparar el proyecto</button>;
  if (!index) {
    return (
      <div {...frame}>
        <div className="wide alone"><div className="wide-list"><section className="sheet"><header className="lead">
          <div>
            <h1>Dónde trabajar</h1>
            {error ? <p className="text-error!" role="alert">{error}</p> : loaded && <p>Este proyecto todavía no tiene índice. Dice a un agente a dónde entrar en cada tarea, qué leer antes y cómo se prueba. Antes de escribir algo ves cada archivo.</p>}
          </div>
          {loaded && prepare}
        </header></section></div></div>
      </div>
    );
  }

  const list = parts(index, zones, reviews);
  const unlisted = index.unlisted.filter((u) => !zones.some((z) => z.enter === u.zone.enter));
  return (
    <div {...frame}>
      <div className="wide">
        <div className="wide-list">
          <section className="sheet" aria-label="Dónde trabajar">
            <header className="lead">
              <div><h1>Dónde trabajar</h1><p>El índice que lee un agente antes de tocar algo. Va por tarea, no como lista de archivos.</p></div>
              {prepare}
            </header>
            {changedOutside && (
              <div className="notice" role="alert"><TriangleAlert aria-hidden /><p><b>El índice cambió por fuera mientras lo editabas.</b> No lo toqué. Copia lo tuyo si lo necesitas.</p>
                <button type="button" className="btn" onClick={discard}>Ver lo que hay ahora</button></div>
            )}
            {unlisted.map((u) => <NotListed key={u.folder} found={u} onAdd={() => add({ ...u.zone, detected: false })} />)}
            {zones.map((z, n) => (
              <ZoneRow key={n} zone={z} review={reviews[n]} open={open === n} onToggle={() => setOpen(open === n ? null : n)} onEdit={(fields) => edit(n, fields)}
                onRemove={() => { change(zones.filter((_, i) => i !== n)); setOpen(null); }} />
            ))}
            <div className="border-t border-line px-5 py-3"><button type="button" className="btn plain -ml-3!" onClick={() => add(EMPTY)}><Plus className="size-4" />Agregar una tarea</button></div>
          </section>
        </div>
        <div className="wide-side">
          <section className="sheet" aria-label="Así lo lee el agente">
            <header>
              <div className="flex items-center gap-2"><h2 className="heading flex-1">Así lo lee el agente</h2>{draft && <span className="tag warning">Sin guardar</span>}</div>
              <small><code>{index.path}</code>, {index.linked_from ? <>enlazado desde <code>{index.linked_from}</code></> : <span className="need">sin enlace: un agente no lo va a encontrar. Se agrega en «Preparar el proyecto».</span>}</small>
            </header>
            <div className="exact" tabIndex={0} aria-label="Texto del índice">
              {list.map((p, i) => {
                const text = p.zone !== null && p.zone === open && p.state === "same" ? <mark>{p.text}</mark> : p.text;
                // What changes is a block, so its last line is already broken.
                const gap = i === 0 ? "" : list[i - 1]?.state === "same" ? "\n\n" : "\n";
                return [gap, p.state === "changed" ? <ins key={i}>{text}</ins> : p.state === "removed" ? <del key={i}>{text}</del> : <span key={i}>{text}</span>];
              })}
            </div>
            <footer>
              {draft && <button type="button" className="btn primary" disabled={busy || !ready || changedOutside} onClick={() => void save()}><Save className="size-4" />Guardar</button>}
              {draft && <button type="button" className="btn" disabled={busy} onClick={discard}>Descartar</button>}
              <button type="button" className="btn" disabled={!ready} onClick={async () => onNotice((await copy(wholeText(list))) ? "Copié el índice." : "No pude copiar el texto.")}><Copy className="size-4" />Copiar</button>
            </footer>
          </section>
        </div>
      </div>
    </div>
  );
}

function NotListed({ found, onAdd }: { found: Unlisted; onAdd: () => void }) {
  return (
    <div className="notice"><TriangleAlert aria-hidden />
      <p><b>{found.folder ? <>Apareció <code>{found.folder}/</code></> : "Hay código en la raíz,"}</b> con {plural(found.files, "archivo")} y no está en el índice.</p>
      <button type="button" className="btn" onClick={onAdd}>Anotarla</button>
    </div>
  );
}

function ZoneRow({ zone, review, open, onToggle, onEdit, onRemove }: { zone: Zone; review: ZoneReview | undefined; open: boolean; onToggle: () => void; onEdit: (fields: Partial<Zone>) => void; onRemove: () => void }) {
  const gone = (path: string) => review?.missing.includes(path.replaceAll("`", "").trim()) ?? false;
  const paths = (list: string[]) => list.map((p, i) => (
    <span key={i}>{i > 0 && ", "}<span className={gone(p) ? "gone" : undefined}><code>{p.replaceAll("`", "")}</code>{gone(p) && " ya no existe"}</span></span>
  ));
  return (
    <article className="zone">
      <button type="button" aria-expanded={open} onClick={onToggle}>
        <h2>{zone.task || <span className="need">Sin escribir</span>}</h2>
        <dl>
          <dt>Entra a</dt><dd>{zone.enter ? paths(splitPaths(zone.enter)) : <span className="need">sin anotar</span>}</dd>
          {zone.read.length > 0 && <><dt>Lee</dt><dd>{paths(zone.read)}</dd></>}
          <dt>Prueba</dt><dd className={zone.test ? undefined : "need"}>{zone.test ? <Code text={zone.test} /> : "sin anotar"}</dd>
          {zone.limit && <><dt>Límite</dt><dd>{zone.limit}</dd></>}
        </dl>
        <ChevronRight aria-hidden />
      </button>
      {open && <ZoneForm zone={zone} onEdit={onEdit} onRemove={onRemove} />}
    </article>
  );
}

function ZoneForm({ zone, onEdit, onRemove }: { zone: Zone; onEdit: (fields: Partial<Zone>) => void; onRemove: () => void }) {
  // While writing, a comma at the end is not yet another path.
  const [read, setRead] = useState(zone.read.join(", "));
  const write = (text: string) => { setRead(text); onEdit({ read: splitPaths(text) }); };
  const latest = useRef({ read, write });
  latest.current = { read, write };
  /** Only its path: an agent reads it there. */
  const guide: DropZone = {
    says: "Suelta para anotarlo en «Lee antes». Tiene que ser de este proyecto",
    drop: () => (files) => {
      const { read, write } = latest.current;
      const list = splitPaths(read);
      const says = files.flatMap(({ name, paths }) => {
        if (!paths.length) return [`«${name}» no está en este proyecto. Aquí solo van archivos que ya están en él.`];
        if (paths.length > 1) return [`Hay ${paths.length} archivos iguales a «${name}»: ${paths.join(", ")}. Escribe la ruta del que quieras.`];
        const path = paths[0] ?? "";
        if (path.includes(",")) return [`La ruta de «${name}» tiene una coma, y aquí separan una de otra.`];
        if (!list.includes(path)) list.push(path);
        return [];
      });
      if (list.length > splitPaths(read).length) write(list.join(", "));
      return says.join(" ") || null;
    },
  };
  const origin = zone.raw === "" ? "Lo acabas de anotar" : zone.from_agent ? "Propuesto por un agente, aprobado por ti" : zone.detected ? "Detectado por la aplicación" : "Escrito a mano";
  return (
    <form onSubmit={(e) => e.preventDefault()}>
      <Field label="Para qué tarea" note={origin} full value={zone.task} onChange={(task) => onEdit({ task })} placeholder="Cambiar cómo se cobra" focus={zone.raw === ""} />
      <Field label="Entra a" value={zone.enter} onChange={(enter) => onEdit({ enter })} placeholder="Una carpeta o un archivo" />
      <Field label="Lee antes" note="separa con comas" value={read} onChange={write} placeholder="Ninguna guía" files={guide} />
      <Field label="Cómo se prueba" value={zone.test} onChange={(test) => onEdit({ test })} placeholder="Un comando o qué revisar" />
      <Field label="Límite" note="opcional" value={zone.limit} onChange={(limit) => onEdit({ limit })} placeholder="Solo si hay algo que no se debe hacer" />
      <div className="full"><button type="button" className="btn" onClick={onRemove}><Trash2 className="size-4" />Quitar del índice</button></div>
    </form>
  );
}

function Field({ label, note, full, value, onChange, placeholder, focus, files = null }: { label: string; note?: string; full?: boolean; value: string; onChange: (text: string) => void; placeholder: string; focus?: boolean; files?: DropZone | null }) {
  const id = useId();
  const drop = useDrop(files);
  return (
    <label ref={drop} className={full ? "full" : undefined} htmlFor={id}>
      <span>{label}{note && <small>{note}</small>}</span>
      <input id={id} className="field selectable" value={value} autoFocus={focus} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </label>
  );
}
