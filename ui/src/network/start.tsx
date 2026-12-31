// The first machines of a network, and any other. In the Plano they are chosen one by one; in Carriles, one line for each.
import { useEffect, useRef } from "react";
import { type ReadLine, readLines, some } from "./facts";
import { Found, ScanAsk, ScanButton } from "./lan";
import { Badge, Head, I, Service, useNet } from "./parts";
import { PanelHead } from "./Plan.tsx";

const asNew = (l: ReadLine) => ({ name: l.name, model: l.model, address: l.address, mac: l.mac, service: l.service, ...(l.kind && { kind: l.kind }) });

export function Building() {
  const { net, desk, onPrompt } = useNet();
  const a = desk.adding;
  const name = useRef<HTMLInputElement>(null);
  useEffect(() => { if (a) name.current?.focus({ preventScroll: true }); }, [a?.kind]);
  const add = async () => {
    if (!a?.name.trim()) return name.current?.focus();
    if (await desk.addAll([{ name: a.name.trim(), kind: a.kind, address: a.address.trim() || null, service: a.service }])) desk.add(null);
  };
  const enter = (e: React.KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); void add(); } };
  const n = net.view.network.machines.length;
  return (
    <>
      <PanelHead icon={<I name="network" className="head-icon" />} title="Agrega lo que tienes" about="Esta computadora ya está" onClose={n > 1 ? () => desk.start(false) : undefined} />
      <div className="scroll body">
        <div className="kinds">{net.view.kinds.filter((k) => k.id !== "otro").map((k) => <button type="button" key={k.id} aria-pressed={a?.kind === k.id} onClick={() => desk.add({ kind: k.id })}><I name={k.icon} /><span>{k.name}</span></button>)}</div>
        {a ? (
          <div className="adding" onKeyDown={(e) => { if (e.target instanceof HTMLInputElement) enter(e); }}>
            <label>Nombre<input ref={name} className="field" value={a.name} maxLength={40} placeholder="Como tú le dices" autoComplete="off" onChange={(e) => desk.add({ name: e.target.value })} /></label>
            <label>Dirección <small>Opcional</small><input className="field" value={a.address} maxLength={60} placeholder="Si no la sabes, déjala vacía" autoComplete="off" onChange={(e) => desk.add({ address: e.target.value })} /></label>
            <span><b>Qué hace</b> <small>Opcional</small></span>
            <div className="opts">{net.view.services.map((s) => <button type="button" key={s.id} className="opt" aria-pressed={a.service === s.id} onClick={() => desk.add({ service: a.service === s.id ? null : s.id })}>{s.short}</button>)}</div>
            <div className="acts"><button type="button" className="btn small" onClick={() => desk.add(null)}>Cancelar</button><button type="button" className="btn small primary" disabled={desk.busy} onClick={() => void add()}>Agregar</button></div>
          </div>
        ) : <>
          <section><h3>¿Prefieres que lo escriba tu agente?</h3><p className="quiet">Cuéntale qué tienes. Lo propone y tú lo aceptas aquí.</p><button type="button" className="btn small" onClick={onPrompt}><I name="copy" />Copiar el prompt</button></section>
          <Found />
        </>}
      </div>
      <div className="foot-acts"><small className="fill">{some(n, "equipo")}</small><button type="button" className="btn primary" disabled={n < 2} onClick={() => desk.start(false)}>Listo</button></div>
    </>
  );
}

const EXAMPLE = "router, router, DNS\nraspi, Raspberry Pi 4, 192.168.1.10, servidor de Git\ntorre, PC, 192.168.1.20, compilar\nnube, VPS, publicar";

/** What was understood is seen while it is written. What wasn't is said, not guessed. */
export function Writing() {
  const { net, desk, onPrompt } = useNet();
  const has = new Set(net.view.network.machines.map((m) => m.id));
  const all = readLines(desk.lines, net.view);
  const kind = (id: string | null) => net.view.kinds.find((k) => k.id === id);
  const save = async () => {
    if (!(await desk.addAll(all.map(asNew), "Guardada. Solo muestra lo que anotaste: no se conecta a nada."))) return;
    desk.write("");
    desk.start(false);
  };
  return (
    <div className="write2">
      <section className="sheet col">
        <div className="head"><h1 className="title">{desk.name}</h1><small>Un renglón por equipo: cómo se llama, qué es y qué hace. Lo que no sepas, no lo pongas.</small></div>
        <textarea autoFocus value={desk.lines} spellCheck={false} aria-label="Un renglón por equipo" placeholder="raspi, Raspberry Pi 4, servidor de Git" onChange={(e) => desk.write(e.target.value)} />
        <div className="foot-acts">
          {has.size > 1 && <button type="button" className="btn plain" onClick={() => desk.start(false)}>Cancelar</button>}
          {!desk.lines && <button type="button" className="btn plain" onClick={() => desk.write(EXAMPLE)}>Poner un ejemplo</button>}
          <button type="button" className="btn" onClick={onPrompt}><I name="bot" />Que lo escriba mi agente</button>
          {desk.scan !== "ask" && <ScanButton />}
        </div>
        {desk.scan === "ask" && <div className="ask-in"><ScanAsk /></div>}
      </section>
      <section className="sheet col">
        <div className="head"><b>Así se entiende</b></div>
        <div className="scroll fill">
          <ul className="read">
            {net.view.network.machines.map((m) => <li key={m.id}><Head><Badge icon={net.kind(m).icon} /></Head><span className="fill"><b>{m.id}</b><small>{m.model}{m.id === net.here ? ". Esta computadora" : ". Ya está anotado"}</small></span></li>)}
            {all.map((l, i) => <li key={i}><Head><Badge icon={(kind(l.kind) ?? kind("pc"))?.icon ?? "box"} /></Head><span className="fill"><b>{l.name}</b><small>{l.kind ? (l.model ?? kind(l.kind)!.name) : "No se entendió qué es: queda como PC"}{l.address && <>, <code>{l.address}</code></>}{has.has(l.name) && ". Ese nombre ya está: se le agrega un número"}</small></span>{l.service ? <Service id={l.service} /> : <small>Sin servicio anotado</small>}</li>)}
          </ul>
          {net.strangers.length > 0 && <div className="found"><Found /></div>}
        </div>
        <div className="foot-acts"><button type="button" className="btn primary" disabled={!all.length || desk.busy} onClick={() => void save()}><I name="check" />Guardar {some(all.length + net.view.network.machines.length, "equipo")}</button></div>
      </section>
    </div>
  );
}
