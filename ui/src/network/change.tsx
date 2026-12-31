// Writing down a change: who keeps what stops and who uses what starts. The Plano asks it in its panel; Carriles, in a sentence.
import { type PointerEvent, type ReactNode, useEffect, useRef } from "react";
import { type Draft, hasChange } from "./desk";
import { listed } from "./facts";
import { I, Service, tone, useNet } from "./parts";
import { PanelHead } from "./Plan.tsx";

const Pick = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) => <button type="button" className="opt" aria-pressed={on} onClick={onClick}>{children}</button>;

/** What both of them need of the change that is being written. */
function useChange() {
  const { net, desk } = useNet();
  const d = desk.draft!;
  // What it does today, and not with the change.
  const now = desk.view!.network.spans.filter((s) => s.machine === d.machine && !s.to);
  const homes = net.now.machines.filter((m) => m.place === "home" && m.id !== d.machine);
  return {
    net, desk, d, now, homes,
    keepers: homes.filter((m) => m.id !== net.here), users: homes.filter((m) => !net.joins(m)),
    free: net.view.services.filter((s) => !now.some((x) => x.service === s.id) && !d.starts.some((x) => x.service === s.id)),
    problem: hasChange(d) ? (desk.tried?.problem ?? "…") : "",
    ready: hasChange(d) && desk.tried?.problem === "",
    set: (some: Partial<Draft>) => desk.edit((x) => ({ ...x, ...some })),
    heir: (service: string, who: string) => desk.edit((x) => ({ ...x, heirs: { ...x.heirs, [service]: who } })),
    uses: (service: string, who: string) => desk.edit((x) => ({ ...x, starts: x.starts.map((s) => (s.service !== service ? s : { ...s, users: s.users.includes(who) ? s.users.filter((u) => u !== who) : [...s.users, who] })) })),
  };
}
type Change = ReturnType<typeof useChange>;

const Lines = ({ c, children }: { c: Change; children?: ReactNode }) => (hasChange(c.d) && c.desk.tried?.lines ? <details><summary>Qué se escribe en <code>.ai-orchestra/red.toml</code></summary><pre className="exact selectable">{c.desk.tried.lines}</pre>{children}</details> : null);
const Acts = ({ c }: { c: Change }) => <>{c.problem && <small className="fill" role="status">{c.problem}</small>}<button type="button" className="btn plain" onClick={() => c.desk.cancel()}>Cancelar</button><button type="button" className="btn primary" disabled={!c.ready || c.desk.busy} onClick={() => void c.desk.save()}><I name="check" />Anotar</button></>;

/** A service that is dragged to the machine that will give it, or that is touched. */
function Chip({ id, onPick }: { id: string; onPick: (machine?: string) => void }) {
  const { net } = useNet();
  const s = net.service(id);
  const moved = useRef(false);
  const drag = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    const [chip, x, y] = [e.currentTarget, e.clientX, e.clientY];
    const gone = new AbortController();
    let [ghost, over]: [HTMLElement | null, Element | null] = [null, null];
    chip.setPointerCapture(e.pointerId);
    chip.addEventListener("pointermove", (m: globalThis.PointerEvent) => {
      if (!ghost) {
        if (Math.hypot(m.clientX - x, m.clientY - y) < 6) return;
        ghost = chip.cloneNode(true) as HTMLElement;
        ghost.classList.add("ghost");
        chip.closest(".nt")!.append(ghost);
      }
      const box = chip.closest(".nt")!.getBoundingClientRect();
      ghost.style.transform = `translate(${m.clientX - box.x + 8}px,${m.clientY - box.y + 8}px)`;
      const to = document.elementFromPoint(m.clientX, m.clientY)?.closest("[data-machine]") ?? null;
      if (to !== over) {
        over?.classList.remove("over");
        to?.classList.add("over");
        over = to;
      }
    }, gone);
    for (const end of ["pointerup", "pointercancel"]) chip.addEventListener(end, () => {
      gone.abort();
      ghost?.remove();
      over?.classList.remove("over");
      moved.current = ghost !== null;
      if (end === "pointerup" && over instanceof HTMLElement) onPick(over.dataset["machine"]);
      setTimeout(() => { moved.current = false; });
    }, gone);
  };
  return <button type="button" className="service grab" style={tone(s.tone)} onPointerDown={drag} onClick={() => { if (!moved.current) onPick(); }}><I name={s.icon} />{s.name}</button>;
}

export function ChangePanel() {
  const c = useChange();
  const { net, desk, d } = c;
  return (
    <>
      <PanelHead icon={<I name="pencil-line" className="head-icon" />} title={`Un cambio en ${d.machine}`} about="Se ve en el plano mientras lo escribes" onClose={() => desk.cancel()} />
      <div className="scroll body">
        <section><h3>Lo que hace</h3>
          {c.now.map(({ service: s }) => { const off = d.stops.includes(s); return <div key={s} className="row"><Service id={s} className={off ? "gone" : ""} /><span className="fill" /><span className="seg"><button type="button" aria-pressed={!off} onClick={() => c.set({ stops: d.stops.filter((x) => x !== s) })}>Sigue</button><button type="button" aria-pressed={off} onClick={() => { if (!off) c.set({ stops: [...d.stops, s] }); }}>Lo deja</button></span></div>; })}
          {d.starts.map(({ service: s }) => <div key={s} className="row"><Service id={s} /><span className="tag brand">Nuevo</span><span className="fill" /><button type="button" className="icon-btn" aria-label={`Quitar ${net.service(s).name}`} onClick={() => c.set({ starts: d.starts.filter((x) => x.service !== s) })}><I name="x" /></button></div>)}
          <small>Arrastra lo que ahora hace hasta un equipo, o tócalo.</small>
          <div className="free-ones">{c.free.map((s) => <Chip key={s.id} id={s.id} onPick={(to) => desk.startWith(s.id, to)} />)}</div>
        </section>
        {d.stops.map((s) => (
          <section key={s}><h3>¿Quién queda con {net.service(s).short}?</h3><div className="opts">{c.keepers.map((m) => <Pick key={m.id} on={d.heirs[s] === m.id} onClick={() => c.heir(s, m.id)}>{m.id}</Pick>)}<Pick on={d.heirs[s] === "nobody"} onClick={() => c.heir(s, "nobody")}>Nadie</Pick><Pick on={d.heirs[s] === "unknown"} onClick={() => c.heir(s, "unknown")}>No sé</Pick></div></section>
        ))}
        {d.starts.map(({ service: s, users }) => (
          <section key={s}><h3>¿Quién usa {net.service(s).short}?</h3><div className="opts">{c.users.map((m) => <Pick key={m.id} on={users.includes(m.id)} onClick={() => c.uses(s, m.id)}>{m.id}</Pick>)}</div>{!users.length && <small>{net.service(s).everyone ? "Si no escoges, queda «Toda la casa»." : "Si no escoges, queda «No se sabe»."}</small>}</section>
        ))}
        <section><h3>¿Desde cuándo?</h3><div className="opts">{([["today", "Hoy"], ["date", "Otra fecha"], ["unknown", "No me acuerdo"]] as const).map(([when, text]) => <Pick key={when} on={d.when === when} onClick={() => c.set({ when })}>{text}</Pick>)}</div>
          {d.when === "date" && <input type="date" className="field" value={d.date} max={net.view.today} aria-label="Desde qué fecha" onChange={(e) => c.set({ date: e.target.value })} />}</section>
        <section><label><b>¿Por qué?</b> <small>Opcional</small><input className="field" value={d.why} maxLength={300} autoComplete="off" onChange={(e) => c.set({ why: e.target.value })} /></label></section>
        <Lines c={c}><small>Se agrega al final. Lo anterior no se borra.</small></Lines>
      </div>
      <div className="foot-acts"><Acts c={c} /></div>
    </>
  );
}

function Choose({ value, label, options, onChange }: { value: string; label: string; options: [string, string][]; onChange: (value: string) => void }) {
  return <select className="blank" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}</select>;
}

/** The same questions, in a sentence with blanks. */
export function Composer() {
  const c = useChange();
  const { net, d } = c;
  const [stop, start] = [d.stops[0] ?? "", d.starts[0]];
  const box = useRef<HTMLElement>(null);
  useEffect(() => box.current?.querySelector("select")?.focus({ preventScroll: true }), []);
  return (
    <section ref={box} className="compose" aria-label="Anotar un cambio">
      <div className="sentence"><Choose value={d.when} label="Desde cuándo" options={[["today", "Desde hoy"], ["date", "Desde el día"], ["unknown", "No me acuerdo desde cuándo"]]} onChange={(when) => c.set({ when: when as Draft["when"] })} />{d.when === "date" && <> <input type="date" className="blank" value={d.date} max={net.view.today} aria-label="Fecha" onChange={(e) => c.set({ date: e.target.value })} /></>},{" "}
        <Choose value={d.machine} label="Equipo" options={net.view.network.machines.map((m) => [m.id, m.id])} onChange={(machine) => c.set({ machine, stops: [], starts: [], heirs: {} })} />{" "}
        {c.now.length > 0 && <><Choose value={stop} label="Qué deja" options={[["", `sigue con ${listed(c.now.map((s) => net.service(s.service).short))}`], ...c.now.map((s): [string, string] => [s.service, `deja ${net.service(s.service).short}`])]} onChange={(s) => c.set({ stops: s ? [s] : [], heirs: {} })} /> y </>}
        <Choose value={start?.service ?? ""} label="Con qué empieza" options={[["", "no empieza con nada nuevo"], ...net.view.services.filter((s) => !c.now.some((x) => x.service === s.id)).map((s): [string, string] => [s.id, `empieza con ${s.name}`])]} onChange={(s) => c.set({ starts: s ? [{ service: s, users: [] }] : [] })} />.{" "}
        {d.stops.map((s) => <span key={s}>{net.service(s).short} queda en <Choose value={d.heirs[s] ?? ""} label={`Quién queda con ${net.service(s).short}`} options={[["", "… escoge"], ...c.keepers.map((m): [string, string] => [m.id, m.id]), ["nobody", "nadie"], ["unknown", "no sé dónde"]]} onChange={(who) => c.heir(s, who)} />. </span>)}</div>
      {d.starts.map(({ service: s, users }) => <div key={s} className="sentence">{net.service(s).short} lo usa <span className="opts">{c.users.map((m) => <Pick key={m.id} on={users.includes(m.id)} onClick={() => c.uses(s, m.id)}>{m.id}</Pick>)}</span>{!users.length && <small>{net.service(s).everyone ? "Sin escoger, queda «Toda la casa»." : "Sin escoger, queda «No se sabe»."}</small>}</div>)}
      <div className="sentence">Porque <input className="blank long" value={d.why} maxLength={300} placeholder="… puedes dejarlo vacío" aria-label="Por qué" autoComplete="off" onChange={(e) => c.set({ why: e.target.value })} /></div>
      <div className="acts"><Lines c={c} /><span className="fill" /><Acts c={c} /></div>
    </section>
  );
}
