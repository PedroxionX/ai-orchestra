// Carriles: one row for each machine, in a single table with its data. Everything opens inside its own row; the first one is the
// network itself.
import { type ReactNode, useLayoutEffect, useRef } from "react";
import type { NetworkMachine } from "@/types/NetworkMachine";
import { Kept, PermitForm, useAsk, useRestart, Wanted } from "./ask";
import { Composer } from "./change";
import { hasChange } from "./desk";
import { day, LEVELS, lower, WIRES } from "./facts";
import { AddressMap, Adopt, Changes, LanFacts, NetBadge, pastText, Said, ScanAsk, ScanButton, strangerName, Unknowns, useLan, useOdd, whoIs, World } from "./lan";
import { Address, Allowed, Back, Before, Cell, Check, columnsFor, Depends, ipOf, NetFacts, PortFacts, RunHere, Silent, SysFacts, Today } from "./machine";
import { Badge, Cp, Head, I, SignOf, useNet } from "./parts";
import { Writing } from "./start";

export function Lanes({ onAgent }: { onAgent: (service: string) => void }) {
  const { net, desk, narrow } = useNet();
  const box = useRef<HTMLDivElement>(null);
  const past = net.at !== null;
  const { stretch } = net;
  const d = desk.draft;
  const odd = useOdd();
  const cols = columnsFor(narrow);
  // What was just opened is brought into sight.
  const opened = d ? "" : `${desk.sel ?? (desk.netOpen ? "." : "")} ${desk.act?.phase ?? ""} ${desk.perm?.to ?? ""} ${desk.tab} ${desk.ask?.review.seal ?? ""}`;
  useLayoutEffect(() => {
    const el = box.current;
    const lane = el?.querySelector<HTMLElement>(".lane.on");
    if (!el || !lane) return;
    const head = el.querySelector<HTMLElement>(".lane-head")!.offsetHeight;
    const [top, end] = [lane.offsetTop - head, lane.offsetTop + lane.offsetHeight];
    if (top < el.scrollTop || lane.offsetHeight > el.clientHeight - head) el.scrollTop = top;
    else if (end > el.scrollTop + el.clientHeight) el.scrollTop = Math.min(top, end - el.clientHeight);
  }, [opened]);
  if (desk.starting) return <Writing />;
  // With little room, only the ones that the change touches.
  const few = d && narrow && hasChange(d) ? new Set([d.machine, ...Object.values(d.heirs), ...d.starts.flatMap((s) => s.users)]) : null;
  const order = [...net.now.machines].sort((a, b) => Number(a.place === "out") - Number(b.place === "out") || Number(b.id === net.here) - Number(a.id === net.here)).filter((m) => !few || few.has(m.id));
  const group = (place: NetworkMachine["place"]) => {
    const mine = order.filter((m) => m.place === place);
    return mine.length > 0 && <>{!few && <Group icon={place === "home" ? "house" : "globe"} name={place === "home" ? "Casa" : "Afuera"} />}{mine.map((m) => <Lane key={m.id} m={m} onAgent={onAgent} />)}</>;
  };
  return (
    <>
      {past && <div className="then" style={{ right: 16 }}><I name="rotate-ccw-clock" /><span className="fill">{pastText(stretch.from, stretch.to)}</span><button type="button" className="btn small" onClick={() => desk.goTo(null)}>Volver a hoy</button></div>}
      <div ref={box} className={`sheet lanes scroll ${past ? "past" : ""}`}>
        <div className="lane-row lane-head">
          <span className="c-name">{d ? <b>Anotando un cambio</b> : <button type="button" className="btn primary small" onClick={() => desk.begin()}><I name="pencil-line" />Anotar un cambio</button>}</span>
          <span className="c-data">{cols.map(([k, icon, name]) => <span key={k}><I name={icon} />{name}</span>)}</span>
          <span className="c-level">{LEVELS.map(([icon, name]) => <span key={name} className="lv-name" title={name}><I name={icon} /><small>{name}</small></span>)}</span>
        </div>
        {d ? <Composer /> : <>
          <Wanted className="strip" />
          {odd && <div className="strip warning"><I name="triangle-exclamation-point" /><div className="fill">{odd.text}</div><button type="button" className="btn small" onClick={odd.act}>Anotar el cambio</button></div>}
          <Whole />
          {!past && <div className="map-row"><ScanAsk /><AddressMap />{desk.scan !== "ask" && <span className="scan-here"><ScanButton /></span>}</div>}
        </>}
        {few && <p className="few">Aquí se ven solo los que cambian.</p>}
        {group("home")}{group("out")}
        {!d && <>
          {net.strangers.length > 0 && <><Group icon="circle-question-mark" name="Sin anotar" />{net.strangers.map((s) => (
            <div key={s.ip} className="lane odd"><div className="lane-row">
              <span className="c-name"><Head><Badge icon="plug" /></Head><span className="fill"><b className="ellipsis">{s.host ? strangerName(s) : "Sin nombre"}</b><code className="ip">{s.ip}</code></span></span>
              <span className="c-data"><span><small>Sin anotar</small></span><span><b>Prestada</b></span><span>{s.mac ? <Cp text={s.mac} /> : <small>No se sabe</small>}</span><span className="wide2"><small>{whoIs(s)}</small></span></span>
              <span className="c-level one"><Adopt s={s} /></span>
            </div></div>
          ))}</>}
          <div className="under"><World /><button type="button" className="btn small" onClick={() => desk.start()}><I name="plus" />Agregar equipos</button></div>
        </>}
      </div>
    </>
  );
}
const Group = ({ icon, name }: { icon: string; name: string }) => <div className="lane-row group"><span className="c-name"><I name={icon} />{name}</span></div>;

/** The network itself: its data in sight, and its changes and what isn't known when it opens. */
function Whole() {
  const { net, desk, narrow } = useNet();
  const lan = useLan();
  const past = net.at !== null;
  const { from } = net.stretch;
  const last = net.stretches().at(-1)!.from;
  return (
    <div className={`lane net ${desk.netOpen ? "on" : ""}`}>
      <div className="lane-row">
        <button type="button" className="c-name" aria-expanded={desk.netOpen} onClick={() => desk.openNet()}><NetBadge /><span className="fill"><b className="ellipsis">{desk.name}</b><small>{net.count}</small></span><I name={desk.netOpen ? "chevron-down" : "chevron-right"} className="turn" /></button>
        {past ? <span className="net-facts"><span><small>{day(from)}</small><Said date={from} /></span></span>
          : <span className="net-facts">{lan.map(([, name, value, more]) => <span key={name}><small>{name}</small><span>{value}</span>{more && <small>{more}</small>}</span>)}{!narrow && <span><small>Último cambio</small><span>{day(last)}</span></span>}</span>}
      </div>
      {desk.netOpen && <div className="inside"><div className="thirds">{!past && <LanFacts />}<Changes /><Unknowns /></div></div>}
    </div>
  );
}

function Lane({ m, onAgent }: { m: NetworkMachine; onAgent: (service: string) => void }) {
  const a = useNet();
  const { net, desk, narrow } = a;
  const on = desk.sel === m.id && !desk.draft;
  const here = net.exists(m);
  const name = <><Head><Badge icon={net.kind(m).icon} /></Head><span className="fill"><b className="ellipsis">{m.id}</b><small className="ellipsis">{m.model}</small><code className="ip">{ipOf(a, m)}</code>{here && <SignOf machine={m} />}</span></>;
  if (!here) return <div className="lane not-yet"><div className="lane-row"><span className="c-name">{name}</span><span className="c-data"><span className="all"><small>Todavía no estaba</small></span></span><span className="c-level" /></div></div>;
  return (
    <div className={`lane ${on ? "on" : ""} ${desk.draft?.machine === m.id ? "editing" : ""}`}>
      <div className="lane-row">
        <button type="button" className="c-name" aria-expanded={on} data-machine={m.id} onClick={() => desk.select(m.id)}>{name}<I name={on ? "chevron-down" : "chevron-right"} className="turn" /></button>
        <span className="c-data">{columnsFor(narrow).map(([k]) => <span key={k} className={k}><Cell m={m} column={k} /></span>)}</span>
        <Levels m={m} />
      </div>
      {on && <Open m={m} onAgent={onAgent} />}
    </div>
  );
}

function Levels({ m }: { m: NetworkMachine }) {
  const { net, desk } = useNet();
  if (m.id === net.here) return <span className="c-level"><small className="own">No hace falta</small></span>;
  const l = net.level(m);
  const want = desk.perm?.machine === m.id ? desk.perm.to : null;
  return (
    <span className="c-level" role="group" aria-label={`Qué puede hacer la aplicación en ${m.id}`}>{LEVELS.map(([, name], k) => (k > net.top(m) ? <span key={name} className="lv no" title="Ahí no se entra por SSH"><I name="minus" /></span>
      : <button type="button" key={name} className={`lv ${k <= l ? "has" : ""} ${k === l ? "top" : ""} ${want === k ? "want" : ""}`} aria-pressed={k === l} aria-label={`${name}, ${m.id}`} title={desk.fixed ? "Se cambia desde la ventana de AI Orchestra" : k < l ? `Dejarlo en ${lower(name)}` : name} disabled={desk.busy || desk.fixed} onClick={() => void desk.level(m.id, k)}><i>{k <= l && <I name="check" />}</i></button>))}</span>
  );
}

/* ===== What opens inside a row ===== */
const TABS = [["net", "Red y sistema"], ["today", "Hoy y antes"], ["run", "Correr"]] as const;
const Titled = ({ title, about, children }: { title: ReactNode; about: ReactNode; children?: ReactNode }) => <div className="act-head">{children}<h3 className="title">{title}</h3><small>{about}</small></div>;

function Open({ m, onAgent }: { m: NetworkMachine; onAgent: (service: string) => void }) {
  const { net, desk } = useNet();
  const ask = useAsk(desk.ask);
  const act = useRestart(onAgent);
  if (ask) return <div className="inside act"><Titled title={ask.title} about={ask.about} />{ask.body}<div className="acts end">{ask.foot}</div></div>;
  if (act && desk.act?.machine === m.id) return (
    <div className="inside act">
      {act.phase === "done" ? <div className="act-head" role="status"><span className={`badge-big ${act.tone}`}><I name={act.icon!} /></span><span><h3 className="title">{act.title}</h3><p>{act.text}</p></span></div> : <Titled title={act.title} about={act.phase === "running" ? `${act.about}. ${act.text as string}` : act.about} />}
      {act.phase === "review" ? <>{act.who}<div className="thirds">{act.three.map((x, i) => <section key={i}>{x}</section>)}</div></> : act.steps}
      {act.more && <div className="more">{act.more}</div>}
      {act.foot && <div className="acts end">{act.foot}</div>}
    </div>
  );
  if (desk.perm?.machine === m.id) return <div className="inside"><PermitForm /><Kept /></div>;
  const tab = desk.tab === "system" ? "net" : desk.tab;
  const os = net.facts(m.id)?.os;
  return (
    <div className="inside">
      <div className="about"><Address m={m} /><p>{[m.model, os, m.wire ? `por ${m.wire === "wifi" ? WIRES.wifi[1] : lower(WIRES.cable[1])}` : m.place === "home" && !net.joins(m) && "no se sabe cómo se conecta"].filter(Boolean).join(", ")}</p><span className="fill" /><Check m={m} /><button type="button" className="btn small" onClick={() => desk.begin(m.id)}><I name="pencil-line" />Anotar un cambio aquí</button></div>
      <div className="seg" role="group" aria-label={`Qué ver de ${m.id}`}>{TABS.map(([id, name]) => <button type="button" key={id} aria-pressed={tab === id} onClick={() => desk.show(id)}>{name}</button>)}</div>
      <Silent m={m} className="thirds" /><Back m={m} />
      {tab === "net" ? net.facts(m.id) ? <div className="thirds"><div className="stack"><NetFacts m={m} /></div><div className="stack"><SysFacts m={m} /></div><div className="stack"><PortFacts m={m} /></div></div> : <div className="thirds two"><div className="stack"><NetFacts m={m} /></div></div>
        : tab === "run" ? <div className="thirds"><RunHere m={m} /></div>
          : <div className="thirds"><div className="stack"><Today m={m} /><Allowed m={m} /></div><Depends m={m} /><Before m={m} /></div>}
    </div>
  );
}
