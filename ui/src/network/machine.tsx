// All that is said of one machine. The Plano and Carriles arrange it, each in its own way.
import { Fragment, type ReactNode } from "react";
import { orderName } from "@/scripts/batch";
import { MARKS, titleOf } from "@/scripts/scripts";
import type { NetworkMachine } from "@/types/NetworkMachine";
import { ASSIGNED, brief, day, lasting, LEVELS, listed, lower, moment, type Net, since, some, speed, upper, WIRES } from "./facts";
import { type Around, Cp, Facts, I, Meter, Mini, Note, PortRows, PortTag, type Row, Service, tone, Unknown, useNet } from "./parts";

export const sshTo = (m: NetworkMachine) => `ssh ${m.ssh_port && m.ssh_port !== 22 ? `-p ${m.ssh_port} ` : ""}${m.user ? `${m.user}@` : ""}${m.address}`;
const noAddress = (a: Around, m: NetworkMachine) => (a.net.foreign(m) ? "No tiene una fija" : "No se sabe");
/** In the smallest room, always the same words. */
export const ipOf = (a: Around, m: NetworkMachine) => m.address ?? (a.net.foreign(m) ? "Sin IP fija" : "IP: no se sabe");

/** The first thing to be seen of a machine, above everything else. */
export function Address({ m }: { m: NetworkMachine }) {
  const a = useNet();
  const f = a.net.facts(m.id);
  const about = [m.address && m.assigned && ASSIGNED[m.assigned][0], f?.card && <code key="card">{f.card}</code>, f?.speed && speed(f.speed), f?.ms && m.id !== a.net.here && `${f.ms} ms`].filter(Boolean);
  return <div className="address">{m.address ? <Cp text={m.address} main /> : <b>{a.net.foreign(m) ? "Sin dirección fija" : "No se sabe su dirección"}</b>}<small>{about.map((x, i) => <Fragment key={i}>{i > 0 && ", "}{x}</Fragment>)}</small></div>;
}

/** When it was read, which may not be the last time that it was asked. */
const ReadAt = ({ m }: { m: NetworkMachine }) => {
  const { net } = useNet();
  const at = net.reading(m.id)?.read;
  return <h3>{m.id === net.here ? "Leído de esta computadora" : `Leído de ${m.id}`}{at ? `, ${moment(at)}` : ""}</h3>;
};

/** Nobody has looked yet: it is said, and it offers to look. */
function NotRead({ m }: { m: NetworkMachine }) {
  const { net, desk } = useNet();
  const foreign = net.foreign(m);
  if (net.at !== null) return null;
  return (
    <Note icon="circle-dashed"><span><b>Lo demás no se sabe todavía</b><br />
      {foreign ? "No es un equipo: no tiene MAC, disco ni sistema que leer." : net.enters(m) ? "MAC, puertos, sistema, disco y memoria se leen al comprobarlo." : "Su MAC y sus puertos se leen al comprobarlo."}
      {!foreign && !desk.fixed && (m.id === net.here || net.level(m) ? <button type="button" className="link" disabled={desk.checking.has(m.id)} onClick={() => void desk.check([m.id])}>Comprobar ahora</button> : <button type="button" className="link" onClick={() => void desk.level(m.id, 1)}>Permitir comprobarlo</button>)}
    </span></Note>
  );
}
const Closed = ({ m }: { m: NetworkMachine }) => {
  const closed = useNet().net.reading(m.id)?.closed;
  return closed ? <Note icon="lock"><span><b>No se pudo leer por dentro</b><br />{closed}</span></Note> : null;
};

export function Moved({ m }: { m: NetworkMachine }) {
  const { net, desk } = useNet();
  const to = net.moved(m.id);
  return to ? <Note icon="map-pin" tone="warning"><span><b>Contestó en <code>{to}</code></b>, no en la que anotaste. Es el mismo equipo: su MAC no cambió. <button type="button" className="link" disabled={desk.busy} onClick={() => void desk.readdress(m.id)}>Anotar la nueva</button></span></Note> : null;
}

export function NetFacts({ m }: { m: NetworkMachine }) {
  const a = useNet();
  const { net } = a;
  const { lan } = net;
  const f = net.facts(m.id);
  const home = m.place === "home";
  const inside = net.enters(m) || m.id === net.here;
  const code = (text: string | null): ReactNode => (text ? <code>{text}</code> : "No se sabe");
  const said: Row[] = [
    ["map-pin", "Dirección", m.address ? <Cp text={m.address} /> : noAddress(a, m)],
    m.address && home && ["network", "Red", code(lan.range)],
    m.address && ["pencil-line", "Asignada", m.assigned ? ASSIGNED[m.assigned][1] : "No se sabe cómo"],
    home && ["cable", "Conexión", net.joins(m) ? "Une a los demás" : m.wire ? WIRES[m.wire][1] : "No se sabe"],
    m.mac && ["cpu", "MAC", <Cp key="mac" text={m.mac} />],
    m.address && inside && m.id !== net.here && ["terminal", "Entrar", <Cp key="in" text={sshTo(m)} />],
  ];
  return (
    <>
      <section><h3>Anotado</h3><Facts rows={said} /><Moved m={m} /></section>
      {!f ? <NotRead m={m} /> : <>
        <section><ReadAt m={m} /><Facts rows={[
          ["cpu", "MAC", f.mac ? <Cp text={f.mac} /> : "No se sabe"],
          inside && ["plug", "Interfaz", f.card ? <><code>{f.card}</code>{f.speed && `, ${speed(f.speed)}`}</> : "No se sabe"],
          (f.radio || (inside && m.wire === "wifi")) && ["wifi", "Señal", f.radio ?? "No se sabe"],
          ["signpost", "Nombre", f.host ? <code>{f.host}{home && lan.domain && !f.host.includes(".") ? `.${lan.domain}` : ""}</code> : "No se sabe"],
          home && !net.joins(m) && ["router", "Salida", code(lan.gateway)],
          home && ["signpost", "DNS", code(lan.dns)],
          inside && ["lock", "VPN", f.vpn ? <Cp text={f.vpn} /> : f.os ? "No está" : "No se sabe"],
          m.id !== net.here && ["radar", "Tarda", f.ms ? `${f.ms} ms` : "No se sabe"],
          inside && m.id !== net.here && ["key-round", "Huella SSH", f.key ? <><Cp text={f.key} />{f.os && <small>La de siempre</small>}</> : "No se sabe"],
        ]} /></section>
        <Closed m={m} />
      </>}
    </>
  );
}

export function PortFacts({ m }: { m: NetworkMachine }) {
  const { net } = useNet();
  const f = net.facts(m.id);
  if (!f) return null;
  const opens = net.lan.opens.filter((o) => o.machine === m.id);
  return <section><h3>Puertos abiertos</h3>{f.ports ? <PortRows ports={f.ports} /> : <p className="quiet">No se pudieron ver.</p>}{opens.map((o) => <small key={o.from}>El {o.port} se alcanza desde internet por el <code>{o.from}</code> del router.</small>)}</section>;
}

export function SysFacts({ m }: { m: NetworkMachine }) {
  const { net } = useNet();
  const f = net.facts(m.id);
  if (!f) return <NotRead m={m} />;
  const certificate: Row = f.certificate && ["shield-check", "Certificado", <><code>{f.certificate.name}</code>, vence el {day(f.certificate.until)}</>];
  if (!f.os) return <section><ReadAt m={m} /><p className="quiet">{net.enters(m) ? "No se pudo entrar, así que no se sabe su sistema." : "Este equipo no deja entrar por SSH, así que no se sabe su sistema."} Sí se sabe que responde{f.ports && " y qué puertos tiene abiertos"}.</p><Facts rows={[certificate]} /></section>;
  const disks = f.disks.length > 1;
  return (
    <section><ReadAt m={m} />
      <div className="meters">{f.disks.map((d) => <Meter key={d.mount} icon="hard-drive" name={disks ? d.mount : "Disco"} use={d} />)}{f.memory && <Meter icon="memory-stick" name="Memoria" use={f.memory} />}</div>
      <Facts rows={[
        !f.disks.length && ["hard-drive", "Disco", "No se sabe"], !f.memory && ["memory-stick", "Memoria", "No se sabe"],
        ["server", "Sistema", f.os],
        ["cpu", "Procesador", [f.cpu, f.cores && some(f.cores, "núcleo"), f.arch].filter(Boolean).join(", ") || "No se sabe"],
        ["radar", "Uso", f.load === null ? "No se sabe" : `${Math.round(f.load)} %`],
        ["file-text", "Kernel", f.kernel ? <code>{f.kernel}</code> : "No se sabe"],
        ["clock", "Encendido", f.up === null ? "No se sabe" : lasting(f.up)],
        ["thermometer", "Temperatura", f.heat === null ? "No la dice" : `${Math.round(f.heat)} °C`],
        ["refresh-cw", "Pendientes", f.updates === null ? "No se sabe" : f.updates ? some(f.updates, "actualización", "actualizaciones") : "Al día"],
        certificate,
      ]} />
      {net.isFull(m.id) && <Note icon="hard-drive" tone="warning"><span><b>Casi no le queda disco.</b></span></Note>}
      <details><summary>Con qué se leyó</summary><pre className="exact selectable">{net.view.reads_with}</pre></details>
    </section>
  );
}

/* ===== What it does, what it did and who depends on it ===== */
export function Today({ m }: { m: NetworkMachine }) {
  const { net, desk } = useNet();
  const now = net.doing(m.id);
  const r = net.reading(m.id);
  const checked = (service: string): Row => {
    if (desk.checking.has(m.id)) return ["circle-dashed", "Comprobado", "Comprobando…"];
    if (!r) return ["circle-dashed", "Comprobado", "Todavía no"];
    if (!r.ok) return ["unplug", "Comprobado", `Sin respuesta, ${moment(r.at)}`, "error"];
    const ok = r.services[service];
    return ok === false ? ["circle-x", "Comprobado", `No responde, ${moment(r.at)}`, "error"] : ok ? ["circle-check", "Comprobado", `Responde, ${moment(r.at)}`, "ok"] : ["circle-dashed", "Comprobado", "Este servicio no"];
  };
  const last = net.done(m.id)[0];
  return (
    <section><h3>{net.at === null ? "Hoy" : upper(day(net.date))}</h3>
      {!now.length && <p className="quiet">{m.id === net.here ? "Aquí trabajas. No da ningún servicio a los demás." : "No está anotado que dé algún servicio."}</p>}
      {now.map((s) => {
        const acts = net.at === null && !desk.fixed && net.level(m) === 2 && net.unit(m, s.service) !== null && m.id !== net.here;
        const no = acts ? net.whyNot(m, s.service) : "";
        return (
          <div key={s.service} className="today"><Service id={s.service} />
            <Facts rows={[
              ["pencil-line", "Anotado", s.unsure ? "No se sabe desde cuándo" : since(s.from)],
              net.at === null && net.port(m, s.service) !== null && m.id !== net.here && checked(s.service),
              ["users", "Lo usa", net.usersText(s)],
            ]} />
            {acts && <div className="acts"><button type="button" className="btn small" disabled={no !== ""} onClick={() => void desk.restart(m.id, s.service)}><I name="rotate-cw" />Reiniciar {net.service(s.service).short}</button>{no && <small>{no}</small>}</div>}
          </div>
        );
      })}
      {last && net.at === null && <div className="logged"><I name="rotate-ccw-clock" /><span>{doneText(net, last)}, {moment(last.at)}. {last.by ? `La propuso ${last.by} y tú la aceptaste.` : "La pediste tú."}</span></div>}
    </section>
  );
}

const ENDS = { ok: ["circle-check", "good", "Corrió bien"], fail: ["circle-x", "bad", "Falló"], cut: ["circle-question-mark", "", "Se cortó"], stopped: ["square", "", "Se detuvo"] } as const;
const RESTARTED = { ok: "Se reinició", fail: "No se pudo reiniciar", cut: "Se cortó al reiniciar", stopped: "Se detuvo al reiniciar" } as const;
export const doneText = (net: Net, d: { end: keyof typeof ENDS; text: string; restarted: string | null }) => d.restarted ? `${RESTARTED[d.end]} ${net.service(d.restarted).short}` : `${ENDS[d.end][2]} «${d.text}»`;
export function History({ m }: { m: NetworkMachine }) {
  const { net } = useNet();
  const all = net.done(m.id);
  return (
    <section><h3>Lo último que corrió aquí</h3>
      {all.length ? <ul className="logs">{all.slice(0, 5).map((d, i) => <li key={`${d.at} ${i}`}><I name={ENDS[d.end][0]} className={ENDS[d.end][1]} /><span>{doneText(net, d)}<small>{moment(d.at)}{d.seconds !== null && d.seconds > 0 && `, ${some(d.seconds, "segundo")}`}{d.by && `. La propuso ${d.by}`}</small></span></li>)}</ul> : <p className="quiet">Nada desde {net.mine} todavía.</p>}
    </section>
  );
}

export function Before({ m }: { m: NetworkMachine }) {
  const { net, desk } = useNet();
  const all = net.before(m.id);
  const stretches = net.stretches();
  return (
    <section><h3>Antes</h3>
      {all.length ? <ol className="was">{all.map((s) => {
        const then = stretches.findLast((x) => x.to !== null && x.to <= s.to!);
        const why = net.view.network.why[s.to!];
        return <li key={`${s.service} ${s.to}`}><Service id={s.service} /><small>{s.from ? day(s.from) : "No se sabe"} a {day(s.to)}{why ? `. ${why}` : ""}</small>{then && <button type="button" className="link" onClick={() => desk.goTo(then.from)}>Ver la red así</button>}</li>;
      })}</ol> : <p className="quiet">No hay nada anotado de antes.</p>}
    </section>
  );
}

export function Depends({ m }: { m: NetworkMachine }) {
  const { net, onProject } = useNet();
  if (m.id === net.here) return null;
  const [all, odd] = [net.dependents(m.id), net.odd(m.id)];
  return (
    <section><h3>Proyectos que dependen de {m.id}</h3>
      {all.length ? <ul className="deps">{all.map((d) => (
        <li key={`${d.name} ${d.service} ${d.how}`}><button type="button" disabled={!d.project} onClick={() => onProject(d.project)}><I name="boxes" /><span className="fill"><b>{d.name}</b><small>{d.how}</small></span>{d.project && <I name="chevron-right" />}</button></li>
      ))}</ul> : !odd.length && <p className="quiet">Ninguno de los que has abierto.</p>}
      {odd.length > 0 && <Note icon="triangle-exclamation-point" tone="warning"><span><b>{listed([...new Set(odd.map((d) => d.name))])}</b> {odd.length === 1 ? "usa" : "usan"} de aquí {listed([...new Set(odd.map((d) => net.service(d.service).name))])}, pero no está anotado que lo dé.</span></Note>}
      {all.length > 0 && <small>Se buscó solo en los proyectos que has abierto.</small>}
    </section>
  );
}

/** Up to where it goes there. Without `change`, there is another place to change it. */
export function Allowed({ m, change }: { m: NetworkMachine; change?: ReactNode }) {
  const { net } = useNet();
  if (m.id === net.here) return null;
  const l = net.level(m);
  return (
    <section><h3>Lo que puede hacer la aplicación aquí</h3>
      <div className="row"><span className={`tag ${l === 2 ? "warning" : l ? "brand" : ""}`}><I name={LEVELS[l]![0]} />{LEVELS[l]![1]}</span>{change}</div>
      <p className="quiet">{l === 2 ? `${upper(net.allowedWords(m)) || "Comprobar"}.` : l ? "Ver si responde y leer sus datos, cuando lo pidas." : "Solo enseñar lo que anotaste."}</p>
    </section>
  );
}

export function Check({ m, small = true }: { m: NetworkMachine; small?: boolean }) {
  const { net, desk } = useNet();
  const busy = desk.checking.has(m.id);
  if (desk.fixed || net.at !== null || (!net.level(m) && m.id !== net.here)) return null;
  return <button type="button" className={`btn ${small ? "small" : ""}`} disabled={busy} onClick={() => void desk.check([m.id])}><I name="radar" />{busy ? "Comprobando" : net.reading(m.id)?.ok === false ? "Comprobar otra vez" : "Comprobar"}</button>;
}

/** One that doesn't answer: what is known, what isn't, and what else did answer. */
export function Silent({ m, className = "", acts }: { m: NetworkMachine; className?: string; acts?: ReactNode }) {
  const { net } = useNet();
  const r = net.reading(m.id);
  if (!r || r.ok || net.moved(m.id)) return null;
  const others = net.view.known.readings.filter((x) => x.machine !== m.id && x.machine !== net.here && x.ok && moment(x.at).startsWith("hoy") && net.machine(x.machine)).map((x) => x.machine);
  return (
    <div className={`silent ${className}`}>
      <div><b>{m.id} no responde</b><p>Se buscó en <code>{m.address}</code>, {moment(r.at)}{r.tries > 1 && `. Van ${r.tries} intentos`}. {r.last ? `Respondió por última vez ${moment(r.last)}.` : "Nunca se ha visto responder."}</p></div>
      <div><b>No se sabe por qué</b><p>Puede estar apagado, sin red o con otra dirección.{others.length > 0 && ` ${listed(others)} sí ${others.length === 1 ? "respondió" : "respondieron"}.`}</p></div>
      <div><b>Qué revisar</b><ol><li>{m.place === "home" ? "Que tenga luz y red." : "Que esté encendido con tu proveedor."}</li><li>{m.place === "home" ? "Que el router todavía le dé" : "Que su dirección siga siendo"} <code>{m.address}</code>.</li></ol></div>
      {acts && <div className="acts">{acts}</div>}
    </div>
  );
}
export function Back({ m }: { m: NetworkMachine }) {
  const r = useNet().net.reading(m.id);
  return r?.ok && r.back ? <Note icon="circle-check" tone="ok"><span>Volvió a responder. Estuvo sin respuesta en algún momento entre {moment(r.back)} y {moment(r.at)}.</span></Note> : null;
}

/* ===== What can run in it ===== */
export function RunHere({ m }: { m: NetworkMachine }) {
  const { net, desk, scripts } = useNet();
  if (desk.fixed) return <><p className="quiet">Desde aquí no se corre nada: solo desde la ventana de AI Orchestra.</p><History m={m} /></>;
  if (!net.enters(m) && m.id !== net.here) return <p className="quiet">{net.foreign(m) ? "No es un equipo tuyo" : "Este equipo no deja entrar por SSH"}: aquí no se puede correr nada.</p>;
  const [term, run] = [net.blocked(m, "term"), net.blocked(m)];
  const hard = term !== "" && term !== "ask";
  const has = (s: { note: { places?: string[] } }) => s.note.places?.includes(m.id) ?? false;
  const mine = (scripts.view?.scripts ?? []).filter((s) => !s.gone).sort((a, b) => Number(has(b)) - Number(has(a)));
  return (
    <>
      <section>
        {hard && <Note icon="unplug"><span>{term}: por ahora no se puede correr nada aquí.</span></Note>}
        <button type="button" className="btn whole" disabled={hard} onClick={() => desk.terminal(m.id)}><I name="terminal" />Abrir terminal{m.id !== net.here && ` en ${m.id}`}{term === "ask" && <I name="lock" />}</button>
        {m.id !== net.here && m.address && <small><code>{sshTo(m)}</code></small>}
      </section>
      <section><h3>Scripts de esta red</h3>
        {mine.length ? <ul className="run-list">{mine.map((s) => (
          <li key={s.id}><span className="fill"><b>{titleOf(s)}</b>{s.note.marks.includes("careful") && <> <span className="tag warning" title={MARKS.careful.about}><I name="triangle-exclamation-point" />Delicado</span></>}<small><code>{orderName(s.id)}</code></small></span>
            <button type="button" className="btn small" disabled={run !== "" && run !== "ask"} aria-label={`Correr ${titleOf(s)} en ${m.id}`} onClick={() => void desk.review({ script: s.id, order: "", machines: [m.id] })}><I name={run === "ask" ? "lock" : "play"} />Correr</button></li>
        ))}</ul> : <p className="quiet">Todavía no hay. Los que pongas en <code>scripts/</code> salen aquí.</p>}
      </section>
      <History m={m} />
    </>
  );
}

/* ===== Every cell of a machine: the table of Carriles and «Datos» of the Plano are made of these ===== */
export const COLUMNS = [["does", "network", "Qué hace"], ["type", "map-pin", "Tipo y VPN"], ["wire", "plug", "Conexión y MAC"], ["ports", "globe", "Puertos"], ["system", "server", "Sistema"], ["use", "hard-drive", "Disco y memoria"]] as const;
export type Column = (typeof COLUMNS)[number][0];
/** The ones that fit. What doesn't is inside of the machine. */
export const columnsFor = (narrow: boolean) => COLUMNS.filter(([k]) => k !== "system" || !narrow);

export const wireOf = ({ net }: Around, m: NetworkMachine): readonly [string, string] => (net.joins(m) ? ["network", "Une a todos"] : m.place === "out" ? ["globe", "Por internet"] : m.wire ? WIRES[m.wire] : ["circle-question-mark", "No se sabe cómo"]);

/** In another date, only what was written down. */
export function Cell({ m, column }: { m: NetworkMachine; column: Column }): ReactNode {
  const a = useNet();
  const { net } = a;
  const f = net.facts(m.id);
  const foreign = net.foreign(m);
  const none = net.at !== null || foreign ? null : <Unknown />;
  if (column === "does") {
    const [gone, now] = [net.leaves(m.id), net.doing(m.id)];
    if (!gone.length && !now.length) return <small>{m.id === net.here ? "Aquí trabajas" : "Sin servicio anotado"}</small>;
    return <>{gone.map((s) => <s key={s.service}>{net.service(s.service).short}</s>)}{now.map((s) => (
      <span key={s.service} className={`job ${net.isNew(s) ? "new" : ""}`} style={tone(net.service(s.service).tone)}><b><I name={net.service(s.service).icon} />{net.service(s.service).name}</b><small>{s.everyone || s.users.length ? `Lo usa ${s.everyone ? lower(net.usersText(s)) : net.usersText(s)}` : net.usersText(s)}</small></span>
    ))}</>;
  }
  if (column === "type") return m.address ? <><b>{m.assigned ? ASSIGNED[m.assigned][0] : "No se sabe"}</b>{f && (f.vpn ? <Cp text={f.vpn} /> : f.os && <small>Sin VPN</small>)}</> : foreign ? <small>No aplica</small> : none;
  if (column === "wire") {
    const [icon, text] = wireOf(a, m);
    const mac = net.mac(m);
    return <><b><I name={icon} />{text}</b>{f?.card && <small><code>{f.card}</code>{f.speed && `, ${speed(f.speed)}`}</small>}{mac && <Cp text={mac} />}</>;
  }
  if (!f) return none;
  if (column === "ports") return f.ports ? f.ports.length ? f.ports.map((p) => <PortTag key={p.port} port={p} />) : <small>Ninguno</small> : none;
  if (!f.os) return <small>No lo dice</small>;
  if (column === "system") return <><b>{f.os}</b>{f.up !== null && <small>{lasting(f.up)} encendido</small>}<Old m={m} /></>;
  const disk = net.fullest(m.id);
  return disk || f.memory ? <>{disk && <Mini name="Disco" use={disk} />}{f.memory && <Mini name="Mem." use={f.memory} />}</> : <small>No lo dice</small>;
}
const Old = ({ m }: { m: NetworkMachine }) => {
  const at = useNet().net.reading(m.id)?.read;
  return at && !moment(at).startsWith("hoy") ? <small>Leído {brief(at)}</small> : null;
};
