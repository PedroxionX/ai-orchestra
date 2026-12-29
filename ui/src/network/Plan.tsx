// The Plano: the network drawn. One panel at the side; the time and what the lines say, below; the changes are made on the drawing.
import { type CSSProperties, type PointerEvent, type ReactNode, useEffect, useRef } from "react";
import type { NetworkMachine } from "@/types/NetworkMachine";
import { Kept, MachineBadge, PermitForm, useAsk, useRestart, Wanted } from "./ask";
import { ChangePanel } from "./change";
import { LEVELS, lower, month, speed, upper } from "./facts";
import { AddressMap, AddressTable, Changes, LanFacts, pastText, ScanAsk, ScanButton, Unknowns, useOdd, World } from "./lan";
import { Address, Allowed, Back, Before, Check, Depends, ipOf, NetFacts, PortFacts, RunHere, Silent, SysFacts, Today, wireOf } from "./machine";
import { Badge, I, Note, SignOf, tone, useNet } from "./parts";
import { drawn, linksOf, type Room, roomOf } from "./plan";
import { Building } from "./start";

export interface PlanProps { width: number; height: number; /** What the terminal takes below. */ taken: number; onAgent: (service: string) => void; }

export function Plan({ width, height, taken, onAgent }: PlanProps) {
  const a = useNet();
  const { net, desk, narrow } = a;
  const { stretch } = net;
  const past = net.at !== null;
  const odd = useOdd();
  const ask = useAsk(desk.ask);
  const act = useRestart(onAgent);
  const m = desk.sel === null ? undefined : net.machine(desk.sel);
  const open = !!(m || desk.draft || act || desk.starting || desk.netOpen);
  const warned = past || (narrow && !open && (odd !== null || net.view.wanted.length > 0));
  const R = roomOf({ net, width, height, taken, narrow, open, warned, focus: desk.draft?.machine ?? desk.act?.machine ?? desk.sel, pan: desk.pan });
  const panel = ask ? <><PanelHead icon={<MachineBadge m={net.machine(desk.ask!.asked.machines[0]!)!} />} title={ask.title} about={ask.about} onClose={() => desk.noAsk()} /><div className="scroll body">{ask.body}</div><div className="foot-acts">{ask.foot}</div></>
    : act ? <RestartPanel act={act} m={net.machine(desk.act!.machine)!} onClose={() => desk.noAct()} />
      : desk.draft ? <ChangePanel /> : desk.starting ? <Building /> : m ? <MachinePanel key={m.id} m={m} /> : narrow && !desk.netOpen ? null : <Summary />;
  const right = R.open ? R.side + 32 : 16;
  return (
    <>
      <Drawing R={R} />
      {past ? <div className="then" style={{ right }}><I name="rotate-ccw-clock" /><span className="fill">{pastText(stretch.from, stretch.to)}</span><button type="button" className="btn small" onClick={() => desk.goTo(null)}>Volver a hoy</button></div>
        : !panel && odd ? <div className="then warning" style={{ right: 16 }}><I name="triangle-exclamation-point" /><span className="fill">{odd.text}</span><button type="button" className="btn small" onClick={odd.act}>Anotar el cambio</button></div>
        : !panel && net.view.wanted.length > 0 && !desk.fixed && <div className="then asked" style={{ right: 16 }}><Wanted /></div>}
      <Dock R={R} right={right} bottom={12 + taken} />
      {panel && <aside className="panel inspect col" style={{ width: R.side }} aria-label="Detalle">{panel}</aside>}
      {desk.addressesOpen && <Addresses />}
      {desk.permitsOpen && <Permits />}
    </>
  );
}

/* ===== The drawing ===== */
/** What is dragged with the hand over a machine, and a click that was really a drag. */
const HOLD = 6;

function Drawing({ R }: { R: Room }) {
  const { net, desk } = useNet();
  const canvas = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const focus = desk.draft?.machine ?? desk.act?.machine ?? desk.sel;
  const { lines, labels } = drawn(linksOf(net, desk.layer, desk.act && desk.act.phase !== "done" ? desk.act : null), R, focus);
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as Element).closest("[data-machine]")) return;
    e.preventDefault();
    const [el, x, y, from] = [e.currentTarget, e.clientX, e.clientY, R.pan];
    let to: { x: number; y: number } | null = null;
    const gone = new AbortController();
    el.setPointerCapture(e.pointerId);
    el.addEventListener("pointermove", (m: globalThis.PointerEvent) => {
      const [dx, dy] = [m.clientX - x, m.clientY - y];
      if (!to && Math.hypot(dx, dy) < HOLD) return;
      to = { x: from.x + dx, y: from.y + dy };
      if (canvas.current) canvas.current.style.transform = `translate(${to.x}px,${to.y}px)`;
    }, gone);
    for (const end of ["pointerup", "pointercancel"]) el.addEventListener(end, () => {
      gone.abort();
      moved.current = to !== null;
      if (to) desk.move(to);
      setTimeout(() => { moved.current = false; });
    }, gone);
  };
  const area = (at: Room["home"], icon: string, name: string) => <div className="area" style={{ left: at.x, top: at.y, width: at.w, height: at.h }}><header><I name={icon} />{name}</header></div>;
  return (
    <div className="plan" onPointerDown={drag} onClickCapture={(e) => { if (moved.current) e.stopPropagation(); }}>
      <div ref={canvas} className="canvas" style={{ transform: `translate(${R.pan.x}px,${R.pan.y}px)` }}>
        {area(R.home, "house", "Casa")}{area(R.out, "globe", "Afuera")}
        {!net.now.machines.some((m) => m.place === "out") && <p className="empty-out" style={{ left: R.out.x, top: R.out.y + 60, width: R.out.w }}>Aquí van los VPS y los servicios de otros.</p>}
        <svg className="links" aria-hidden="true">{lines.map((l) => <g key={l.key} className={l.is} style={tone(l.tone)}><path d={l.d} /><circle cx={l.end[0]} cy={l.end[1]} r="3.5" /></g>)}</svg>
        {labels.map((l) => <span key={l.key} className={`link-label ${l.is}`} style={{ left: l.x, top: l.y, ...tone(l.tone) }}><I name={l.icon} />{l.text}</span>)}
        {net.now.machines.map((m) => <Tile key={m.id} m={m} R={R} />)}
      </div>
    </div>
  );
}

function Tile({ m, R }: { m: NetworkMachine; R: Room }) {
  const a = useNet();
  const { net, desk } = a;
  const at = R.pos[m.id]!;
  const style: CSSProperties = { left: at.x, top: at.y, width: R.tw, height: R.th };
  const { icon } = net.kind(m);
  if (!net.exists(m)) return <div className="not-there" style={style}><I name={icon} /><span><b>{m.id}</b><small>Todavía no estaba</small></span></div>;
  const { draft: d, act } = desk;
  const mine = d?.machine === m.id;
  const asks = d?.stops.find((s) => !d.heirs[s]);
  const target = asks !== undefined && !mine && m.place === "home" && m.id !== net.here;
  const [gone, now] = [net.leaves(m.id), net.doing(m.id)];
  const f = net.facts(m.id);
  const [wire, wired] = wireOf(a, m);
  const { tone: state } = net.sign(m, desk.checking);
  const span = act && net.doing(act.machine).find((s) => s.service === act.service);
  const dim = act && act.machine !== m.id && !(span && net.users(span).includes(m.id));
  return (
    <button type="button" className={`machine s-${icon} ${state} ${mine ? "editing" : ""} ${target ? "target" : ""} ${dim ? "dim" : ""}`} style={style} data-machine={m.id} aria-pressed={desk.sel === m.id}
      onClick={() => (target ? desk.edit((x) => ({ ...x, heirs: { ...x.heirs, [asks]: m.id } })) : desk.select(m.id))}>
      <span className="tile-head"><Badge icon={icon} /><span className="fill"><b className="ellipsis">{m.id}</b><small className="ellipsis">{m.model}</small></span></span>
      <code className="ip">{ipOf(a, m)}</code>
      <span className="roles">{desk.layer === "cables" ? <span className="role"><I name={wire} />{f?.card && m.place === "home" ? <><code>{f.card}</code>{!net.joins(m) && f.speed && ` ${speed(f.speed)}`}</> : wired}</span>
        : !gone.length && !now.length ? <span className="role none">{m.id === net.here ? "Aquí trabajas" : "Sin servicio anotado"}</span>
        : <>{gone.map((s) => <s key={s.service}>{net.service(s.service).short}</s>)}{now.map((s) => { const v = net.service(s.service); return <span key={s.service} className={`role ${net.isNew(s) ? "new" : ""}`} style={tone(v.tone)}><I name={v.icon} />{now.length + gone.length > 1 ? v.short : s.everyone ? `${v.short} para la casa` : v.name}</span>; })}</>}</span>
      {target ? <span className="sign brand"><I name="plus" /><span>Dejar aquí {net.service(asks).short}</span></span> : <SignOf machine={m} />}
    </button>
  );
}

/* ===== The bar below: the time, what the lines mean and writing down a change ===== */
function Dock({ R, right, bottom }: { R: Room; right: number; bottom: number }) {
  const { net, desk } = useNet();
  const all = net.stretches();
  const at = all.findIndex((s) => s.from === net.stretch.from);
  const tight = R.narrow && R.open;
  const name = (i: number) => (i === all.length - 1 ? "Hoy" : month(all[i]!.from));
  const go = (i: number) => desk.goTo(i === all.length - 1 ? null : all[i]!.from);
  // With many dates, only the last ones have their own button.
  const few = !tight && all.length <= Math.max(3, Math.floor((R.w - 440) / 86));
  const layers = [["uses", "network", "Uso", "Quién usa qué"], ["cables", "cable", "Cables", "Cómo se conecta cada uno"], ["data", "file-text", "Datos", "Las direcciones y los datos de cada equipo"]] as const;
  return (
    <div className="plan-dock" style={{ right, bottom }}>
      {R.narrow && !R.open && <div className="glass bar"><button type="button" className="nav px-2!" aria-label="Datos y cambios de la red" title="Datos y cambios de la red" onClick={() => desk.openNet()}><I name="house" /></button></div>}
      {all.length > 1 && (few ? <div className="glass bar time" role="group" aria-label="Cómo estaba la red">{all.map((s, i) => <span key={s.from} className="contents">{i > 0 && <i />}<button type="button" className="nav" aria-pressed={i === at} onClick={() => go(i)}>{name(i)}</button></span>)}</div>
        : <div className="glass bar time" role="group" aria-label="Cómo estaba la red"><button type="button" className="icon-btn" disabled={at === 0} aria-label="Antes" onClick={() => go(at - 1)}><I name="chevron-left" /></button><b>{name(at)}</b><button type="button" className="icon-btn" disabled={at === all.length - 1} aria-label="Después" onClick={() => go(at + 1)}><I name="chevron-right" /></button></div>)}
      <div className="glass bar" role="group" aria-label="Qué dicen las líneas">{layers.map(([id, icon, short, long]) => <button type="button" key={id} className={`nav ${tight ? "px-2!" : ""}`} aria-pressed={id === "data" ? desk.addressesOpen : desk.layer === id} aria-label={long} title={long} onClick={() => (id === "data" ? desk.openAddresses() : desk.setLayer(id))}>{(!R.narrow || tight) && <I name={icon} />}{!tight && short}</button>)}</div>
      {!desk.draft && !desk.act && !desk.starting && <button type="button" className="btn primary tall" aria-label="Anotar un cambio" onClick={() => desk.begin()}><I name="pencil-line" />{R.narrow ? "Anotar" : "Anotar un cambio"}</button>}
    </div>
  );
}

/* ===== The panel ===== */
export function PanelHead({ icon, title, about, onClose, children }: { icon?: ReactNode; title: ReactNode; about: ReactNode; onClose?: (() => void) | undefined; children?: ReactNode }) {
  return <header><div className="panel-head">{icon}<span className="fill"><h2 className="title">{title}</h2><small>{about}</small></span>{onClose && <button type="button" className="icon-btn" aria-label="Cerrar" onClick={onClose}><I name="x" /></button>}</div>{children}</header>;
}

const TABS = [["today", "Hoy"], ["net", "Red"], ["system", "Sistema"], ["run", "Correr"]] as const;
function MachinePanel({ m }: { m: NetworkMachine }) {
  const { net, desk } = useNet();
  const off = net.reading(m.id)?.ok === false && !net.moved(m.id);
  const os = net.facts(m.id)?.os;
  const { tab } = desk;
  const top = (
    <PanelHead icon={<MachineBadge m={m} />} title={m.id} about={`${m.model}${os ? `, ${os}` : ""}`} onClose={() => desk.select(null)}>
      <Address m={m} />
      <div className="seg tabs4" role="group" aria-label={`Qué ver de ${m.id}`}>{TABS.map(([id, name]) => <button type="button" key={id} aria-pressed={tab === id} onClick={() => desk.show(id)}>{name}</button>)}</div>
    </PanelHead>
  );
  if (desk.perm?.machine === m.id && !desk.permitsOpen) return <>{top}<div className="scroll body"><PermitForm /><Kept /></div></>;
  if (tab !== "today") return <>{top}<div key={tab} className="scroll body">{tab === "net" ? <><NetFacts m={m} /><PortFacts m={m} /></> : tab === "system" ? <SysFacts m={m} /> : <RunHere m={m} />}</div>{tab !== "run" && <Foot><Check m={m} /></Foot>}</>;
  return (
    <>{top}
      <div key={tab} className="scroll body">
        <Silent m={m} acts={<Check m={m} />} /><Back m={m} />
        <Today m={m} /><Depends m={m} /><Before m={m} />
        <Allowed m={m} change={!desk.fixed && <><button type="button" className="link" onClick={() => desk.openPermits(true)}>Cambiar</button><span className="fill" />{!off && <Check m={m} />}</>} />
        {m.id === net.here && <div className="row"><Check m={m} /></div>}
      </div>
      <div className="foot-acts"><button type="button" className="btn" onClick={() => desk.begin(m.id)}><I name="pencil-line" />Anotar un cambio aquí</button></div>
    </>
  );
}
/** Nothing, if there is nothing to do. */
const Foot = ({ children }: { children: ReactNode }) => <div className="foot-acts empty:hidden">{children}</div>;

function Summary() {
  const { net, desk } = useNet();
  const odd = useOdd();
  return (
    <>
      <PanelHead title={desk.name} about={net.count} onClose={desk.netOpen ? () => desk.openNet(false) : undefined} />
      <div className="scroll body">
        <Wanted />
        {odd && <Note icon="triangle-exclamation-point" tone="warning"><span>{odd.text}<small>{odd.from}</small><button type="button" className="link" onClick={odd.act}>Anotar el cambio</button></span></Note>}
        <LanFacts /><Changes /><Unknowns />
        <section><h3>¿Llegó otro equipo?</h3><button type="button" className="btn small" onClick={() => desk.start()}><I name="plus" />Agregar equipos</button></section>
      </div>
    </>
  );
}

function RestartPanel({ act, m, onClose }: { act: NonNullable<ReturnType<typeof useRestart>>; m: NetworkMachine; onClose: () => void }) {
  if (act.phase === "review") return <><PanelHead icon={<MachineBadge m={m} />} title={act.title} about={act.about} onClose={onClose} /><div className="scroll body">{act.who}{act.three.map((x, i) => <section key={i}>{x}</section>)}</div><div className="foot-acts">{act.foot}</div></>;
  if (act.phase === "running") return <><PanelHead icon={<MachineBadge m={m} />} title={act.title} about={act.about} /><div className="scroll body" role="status">{act.steps}<p className="quiet">{act.text}</p></div></>;
  return <><PanelHead icon={<span className={`badge-big ${act.tone}`}><I name={act.icon!} /></span>} title={act.title} about={act.about} onClose={onClose} /><div className="scroll body"><p role="status">{act.text}</p>{act.steps}{act.more && <section>{act.more}</section>}<p className="quiet">Quedó en el historial de {m.id}.</p></div><div className="foot-acts">{act.foot}</div></>;
}

/* ===== Up to where it goes: three columns, and each machine is in one ===== */
const ABOUT = ["Enseña lo que anotaste. No se conecta a nada.", "Cuando tú lo pides, ve si responde y lee sus datos. No cambia nada.", "También corre lo que marcaste. Cada vez lo ves antes y lo aceptas."];
function Drawer({ label, className = "", children }: { label: string; className?: string; children: ReactNode }) {
  const el = useRef<HTMLElement>(null);
  useEffect(() => el.current?.focus({ preventScroll: true }), []);
  return <section ref={el} className={`drawer ${className}`} tabIndex={-1} aria-label={label}>{children}</section>;
}
function Permits() {
  const { net, desk } = useNet();
  return (
    <Drawer label="Hasta dónde llega la aplicación">
      <header><h2 className="title">Hasta dónde llega la aplicación</h2><span className="fill" /><button type="button" className="btn small" disabled={!net.highest || desk.busy} onClick={() => void desk.revoke()}><I name="shield-off" />Quitar todo</button><button type="button" className="icon-btn" aria-label="Cerrar" onClick={() => desk.openPermits(false)}><I name="x" /></button></header>
      <div className="levels scroll">{LEVELS.map(([icon, name], l) => {
        const here = net.others.filter((m) => net.level(m) === l);
        return (
          <div key={name} className={`level l${l}`}><h3><I name={icon} />{name}</h3><small>{ABOUT[l]}</small>
            {desk.perm?.to === l && <PermitForm />}
            <ul>{here.map((m) => (
              <li key={m.id}><I name={net.kind(m).icon} /><span className="fill"><b className="ellipsis">{m.id}</b>{l === 2 && <small>{upper(net.allowedWords(m))}</small>}</span>
                {l > 0 && <button type="button" className="btn small plain" disabled={desk.busy} aria-label={`Quitar el permiso en ${m.id}`} onClick={() => void desk.level(m.id, 0)}>Quitar</button>}
                {l < net.top(m) && <button type="button" className="btn small" aria-label={`Permitir ${lower(LEVELS[l + 1]![1])} en ${m.id}`} onClick={() => void desk.level(m.id, l + 1)}>{LEVELS[l + 1]![1]}<I name="arrow-right" /></button>}</li>
            ))}{!here.length && <li className="none">Ninguno</li>}</ul></div>
        );
      })}</div>
      <Kept />
    </Drawer>
  );
}
function Addresses() {
  const { net, desk } = useNet();
  return (
    <Drawer label="Datos y direcciones" className="addr">
      <header><h2 className="title">Datos y direcciones</h2><code>{net.lan.range}</code><span className="fill" /><ScanButton /><button type="button" className="icon-btn" aria-label="Cerrar" onClick={() => desk.openAddresses(false)}><I name="x" /></button></header>
      <div className="scroll fill"><ScanAsk /><AddressMap /><div className="ips-in"><AddressTable /></div><World /></div>
    </Drawer>
  );
}
