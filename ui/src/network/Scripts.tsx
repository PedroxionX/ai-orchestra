// The scripts of a network: the same ones of any project, plus where each one runs, and an order without a script.
import { Bot, PencilLine } from "lucide-react";
import { useState } from "react";
import { messageOf, useCore } from "@/lib/core";
import { useLoaded } from "@/lib/hooks";
import type { Project } from "@/lib/project";
import { SourceOf } from "@/scripts/parts";
import { groupsOf, MARKS, saysOf, shelves, titleOf } from "@/scripts/scripts";
import { Edit } from "@/scripts/ScriptsSection";
import { ThereSign, useChanges } from "@/scripts/Terminal";
import type { Terminals } from "@/scripts/tabs";
import type { Script } from "@/types/Script";
import type { ScriptNote } from "@/types/ScriptNote";
import { Kept, PermitForm, useAsk, Wanted } from "./ask";
import { listed } from "./facts";
import { sshTo } from "./machine";
import { I, Sign, useNet } from "./parts";
import { PanelHead } from "./Plan.tsx";

/** Where each one is going to run, and the order that is being written. By the file of each script; the order is `""`. */
export interface Where {
  of: ReadonlyMap<string, readonly string[]>;
  set: (id: string, machines: readonly string[]) => void;
  order: string;
  onOrder: (order: string) => void;
  pick: string;
  onPick: (id: string) => void;
}
const ORDER = "";

export function NetworkScripts({ project, where, terminals }: { project: Project; where: Where; terminals: Terminals }) {
  const { net, desk, scripts } = useNet();
  useChanges(terminals);
  const { view } = scripts;
  const all = view?.scripts.filter((s) => !s.gone) ?? [];
  const chosen = all.find((s) => s.id === where.pick) ?? null;
  const placesOf = (s: Script | null) => (where.of.get(s?.id ?? ORDER) ?? s?.note.places ?? []).filter((id) => net.machine(id));
  const row = (s: Script | null) => {
    const id = s?.id ?? ORDER;
    const on = placesOf(s);
    // The last one of this that is still there.
    const last = terminals.tabs.findLast((t) => t.batch && t.batch.asked.script === (s?.id ?? null))?.batch;
    const how = last && terminals.stateOfAll(last);
    const places = !on.length ? "Sin escoger dónde" : on.length > 3 ? `En ${on.length} equipos` : `En ${listed(on)}`;
    return (
      <div key={id} className="scr-row" data-on={where.pick === id || undefined}>
        <button type="button" aria-pressed={where.pick === id} onClick={() => { desk.noAsk(); desk.noPermit(); where.onPick(id); }}>
          <span><b>{s ? titleOf(s) : "Una orden, sin script"}</b><small>{s ? places : "La escribes y la mandas a los equipos que quieras."}</small></span>
          {s?.note.marks.includes("careful") && <span className="tag warning"><I name="triangle-exclamation-point" />Delicado</span>}
          {how ? <ThereSign state={how.state} text={how.text} /> : s && s.review !== "reviewed" && <small className="unread">{s.review === "changed" ? "Cambió" : "Sin leer"}</small>}
        </button>
      </div>
    );
  };
  return (
    <>
      <section className="sheet scr-list" aria-label="Scripts de la red">
        <div className="scr-head"><h1 className="title">Scripts</h1><small className="flex items-center gap-1.5"><Bot className="size-3.5" aria-hidden />Un agente puede proponer correr uno. Tú lo aceptas cada vez.</small></div>
        <div className="scr-scroll">
          <Wanted className="mx-4 mt-3" />
          <section><h2 className="scr-shelf">Al momento</h2>{row(null)}</section>
          {shelves(all).map((shelf) => <section key={`${shelf.own} ${shelf.name}`}><h2 className="scr-shelf">{shelf.name}</h2>{shelf.scripts.map(row)}</section>)}
          {!view ? <p className="test-wait" role="status">Buscando los scripts…</p> : !all.length && <p className="none-yet">Esta red no tiene scripts. Los que pongas en <code>scripts/</code> salen aquí.</p>}
        </div>
      </section>
      <aside className="panel scr-panel inspect" aria-label="El script elegido"><Chosen key={chosen?.id ?? ORDER} script={chosen} project={project} where={where} places={placesOf(chosen)} /></aside>
    </>
  );
}

function Chosen({ script, project, where, places }: { script: Script | null; project: Project; where: Where; places: readonly string[] }) {
  const { net, desk, scripts, onNotice } = useNet();
  const core = useCore();
  const ask = useAsk(desk.ask);
  const id = script?.id ?? ORDER;
  const { data: source } = useLoaded(async () => (script ? core.scriptSource(script.id) : []), id, [core, project]);
  const [busy, setBusy] = useState(false);
  if (desk.perm) return <><PanelHead title="Falta tu permiso" about={`Se guarda en ${net.mine}, no en el proyecto`} /><div className="scroll body"><PermitForm /><Kept /></div></>;
  if (ask) return <><PanelHead title={ask.title} about={ask.about} onClose={() => desk.noAsk()} /><div className="scroll body">{ask.body}</div><div className="foot-acts">{ask.foot}</div></>;
  const draft = script && scripts.drafts.get(script.id);
  if (script && draft) return (
    <Edit script={script} draft={draft} groups={groupsOf(scripts.view!.scripts)} travels={scripts.view!.travels} onDraft={(n) => scripts.onDraft(script.id, n)}
      onSave={async (n: ScriptNote) => { await core.noteScript(script.id, n); await scripts.reload(); scripts.onDraft(script.id, null); }} />
  );
  const order = where.order.trim();
  const ready = places.filter((m) => !net.blocked(net.machine(m)!));
  const run = async () => {
    setBusy(true);
    try {
      // The next time, and in the other computer, it already knows where.
      if (script && [...places].sort().join() !== [...(script.note.places ?? [])].sort().join()) {
        await core.noteScript(script.id, { ...script.note, places: [...places] });
        await scripts.reload();
      }
    } catch (e) {
      onNotice(messageOf(e));
    }
    await desk.review({ script: script?.id ?? null, order: script ? "" : order, machines: [...ready] });
    setBusy(false);
  };
  const says = script && saysOf(script);
  return (
    <>
      <PanelHead title={script ? titleOf(script) : "Una orden, sin script"} about={script ? <code>{script.file}</code> : "No se guarda en el proyecto"}>
        {script && <button type="button" className="icon-btn edit" title="Cambiar nombre, grupo y qué hace" aria-label="Cambiar nombre, grupo y qué hace" onClick={() => scripts.onDraft(script.id, script.note)}><PencilLine className="size-4" /></button>}
      </PanelHead>
      <div className="scroll body">
        {script ? <>
          {script.note.marks.length > 0 && <p className="scr-tags">{script.note.marks.map((m) => <span key={m} className={m === "careful" ? "tag warning" : "tag"} title={MARKS[m].about}>{m === "careful" && <I name="triangle-exclamation-point" />}{MARKS[m].name}</span>)}</p>}
          <p className="selectable">{says ? says.text : "Su archivo no dice qué hace."}</p>
        </> : <section><label><b>La orden</b><input className="field mono" value={where.order} autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={2000} placeholder="df -h /" onChange={(e) => where.onOrder(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && order && ready.length && !desk.fixed) { e.preventDefault(); void run(); } }} /></label></section>}
        <Places id={id} places={places} onChange={(next) => where.set(id, next)} />
        {script ? source && <details><summary>Ver el script completo</summary><SourceOf file={script.file} source={source} /></details>
          : order && ready.length > 0 && <section><h3>Lo que se manda</h3><pre className="exact orders selectable">{ready.map((m) => (m === net.here ? order : `${sshTo(net.machine(m)!)} -- ${order}`)).join("\n")}</pre></section>}
      </div>
      {!desk.fixed && <div className="foot-acts"><button type="button" className="btn primary" disabled={busy || desk.busy || !ready.length || (!script && !order)} onClick={() => void run()}><I name="play" />{ready.length ? `Correr en ${ready.length === 1 ? ready[0] : `${ready.length} equipos`}` : "Escoge un equipo"}</button></div>}
    </>
  );
}

function Places({ id, places, onChange }: { id: string; places: readonly string[]; onChange: (next: readonly string[]) => void }) {
  const { net, desk, running } = useNet();
  const all = net.view.network.machines;
  const inside = all.filter((m) => net.enters(m) || m.id === net.here);
  const out = all.filter((m) => !inside.includes(m)).map((m) => m.id);
  if (desk.fixed) return null;
  return (
    <section><h3>¿Dónde?</h3>
      <ul className="places">{inside.map((m) => {
        const no = net.blocked(m);
        const on = places.includes(m.id) && !no;
        return (
          <li key={m.id} className={no ? "off" : ""}>
            <label><input type="checkbox" checked={on} disabled={no !== ""} onChange={() => onChange(on ? places.filter((p) => p !== m.id) : [...places, m.id])} /><span className="fill"><b className="ellipsis">{m.id}</b><small><code>{m.address}</code></small></span></label>
            {no === "ask" ? <button type="button" className="btn small" aria-label={`Permitir correr en ${m.id}`} onClick={() => desk.want(m.id, "scripts", { place: id })}><I name="lock" />Permitir</button> : no ? <small>{no}</small> : <Sign sign={running(m.id) ?? net.sign(m, desk.checking)} />}
          </li>
        );
      })}</ul>
      {out.length > 0 && <small>En {listed(out)} no: ahí no se entra por SSH.</small>}
    </section>
  );
}
