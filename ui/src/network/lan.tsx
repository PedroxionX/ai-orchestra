// What is said of the network itself: its data, its changes, its 256 addresses and what is reached from outside.
import { Fragment, useState } from "react";
import type { NetworkMachine } from "@/types/NetworkMachine";
import type { Stranger } from "@/types/Stranger";
import { day, moment, numbers, some } from "./facts";
import { Cell, columnsFor, ipOf } from "./machine";
import { Cp, Facts, Head, Badge, I, Note, useNet } from "./parts";

const code = (text: string | null) => (text ? <Cp text={text} /> : "No se sabe");

/** The same ones in both views: `facts` opened, `few` in a single row. */
export function useLan() {
  const { net } = useNet();
  const { range, gateway, dns, lends, internet: i, vpn } = net.lan;
  const inVpn = net.now.machines.filter((m) => net.facts(m.id)?.vpn).length;
  const seen = net.at === null && inVpn > 0 ? some(inVpn, "equipo visto", "equipos vistos") : null;
  const speeds = i && (i.down || i.up) ? `${i.down ?? "?"} Mb/s de bajada, ${i.up ?? "?"} de subida` : null;
  return [
    ["network", "Red", code(range), null], ["router", "Salida", code(gateway), null], ["signpost", "DNS", code(dns), null],
    ["radar", "Presta", lends ? <>de <code>.{lends[0]}</code> a <code>.{lends[1]}</code></> : "No se sabe", null],
    ["globe", "Internet", i?.ip ? <Cp text={i.ip} /> : "No se sabe", speeds],
    ["lock", "VPN", vpn ? <>{vpn.name || <code>{vpn.range}</code>}{vpn.name && vpn.range && <> <code>{vpn.range}</code></>}</> : seen ? "No se anotó cuál" : "No se sabe", seen],
  ] as const;
}
export function LanFacts() {
  const all = useLan();
  return <section><h3>La red</h3><Facts rows={all.map(([icon, name, value, more]) => [icon, name, <>{value}{more && <small>{more}</small>}</>])} /></section>;
}

/** What happened that day, each thing in a sentence with the names of its machines. */
export function Said({ date }: { date: string }) {
  const { net } = useNet();
  return <ul className="said">{net.changes(date).map((parts, i) => <li key={i}>{parts.map((p, k) => (typeof p === "string" ? <Fragment key={k}>{p}</Fragment> : <b key={k}>{p.machine}</b>))}</li>)}</ul>;
}

/** Every change with its reason, the newest first. Any of them can be looked at. */
export function Changes() {
  const { net, desk } = useNet();
  const all = net.stretches();
  const shown = net.stretch.from;
  return (
    <section><h3>Cambios</h3>
      <ol className="net-changes">{all.map((t, i) => {
        const why = net.view.network.why[t.from];
        return (
          <li key={t.from} aria-current={t.from === shown || undefined}><b>{day(t.from)}</b>{i > 0 && <Said date={t.from} />}{why && <p className="quiet">{why}</p>}
            {t.from === shown ? net.at !== null && <small>Es la que estás viendo</small> : <button type="button" className="link" onClick={() => desk.goTo(t.to === null ? null : t.from)}>{t.to === null ? "Volver a hoy" : "Ver la red así"}</button>}</li>
        );
      }).reverse()}</ol>
    </section>
  );
}
export function Unknowns() {
  const all = useNet().net.unknown;
  return <section><h3>Lo que no se sabe</h3>{all.length ? <ul className="said unknown">{all.map((t) => <li key={t}>{t}</li>)}</ul> : <p className="quiet">Nada pendiente.</p>}</section>;
}

/** The projects that use something that isn't written down. */
export function useOdd() {
  const { net, desk } = useNet();
  const odd = net.at === null && !desk.draft ? net.oddly : null;
  return odd && { ...odd, text: <><b>{odd.what}</b>, {odd.rest}</>, act: () => desk.begin(odd.machine) };
}
export const pastText = (from: string, to: string | null) => `Del ${day(from)} al ${day(to)}. Es lo que anotaste: nadie lo comprobó entonces.`;

/* ===== Its addresses ===== */
export function ScanButton({ again = "Buscar otra vez" }: { again?: string }) {
  const { net, desk } = useNet();
  if (desk.fixed || net.at !== null || !net.lan.range) return null;
  const busy = desk.scan === "busy";
  return <button type="button" className="btn small" disabled={busy} onClick={() => desk.search("ask")}><I name="scan-search" className={busy ? "beat" : ""} />{busy ? "Buscando" : net.view.known.searched ? again : "Buscar en la red"}</button>;
}
/** How many of them will be asked. */
const asks = (range: string) => 2 ** (32 - Number(range.split("/")[1] ?? 24)) - 2;
export function ScanAsk() {
  const { net, desk } = useNet();
  if (desk.scan !== "ask" || !net.lan.range) return null;
  return <Note icon="scan-search" tone="scan"><span className="fill"><b>¿Buscar en {net.lan.range}?</b> {net.mine} le pregunta a cada una de las {asks(net.lan.range).toLocaleString("es-MX")} direcciones si hay alguien. No entra a ningún equipo ni cambia nada.</span><button type="button" className="btn small plain" onClick={() => desk.search("no")}>Cancelar</button><button type="button" className="btn small primary" autoFocus onClick={() => desk.search("go")}>Buscar</button></Note>;
}

/** 256 at a time. A bigger network says which ones it is showing. */
export function AddressMap() {
  const { net } = useNet();
  const { blocks } = net;
  const [block, setBlock] = useState<string | null>(null);
  const mine = numbers(net.lan.gateway)?.[0];
  const base = block !== null && blocks.includes(block) ? block : (blocks.find((b) => b === mine) ?? blocks[0]);
  if (!base) return <p className="quiet">{net.lan.range ? `El mapa solo enseña redes de casa, y ${net.lan.range} no lo es.` : "No se sabe el rango de la red. Se anota en .ai-orchestra/red.toml."}</p>;
  const cells = net.map(base);
  const n = (is: string) => cells.filter((c) => c.is === is).length;
  const lends = net.lendsIn(base);
  const free = net.free(base);
  return (
    <>
      {blocks.length > 1 && <p className="ipblock"><button type="button" className="icon-btn" aria-label="Las 256 anteriores" disabled={base === blocks[0]} onClick={() => setBlock(blocks[blocks.indexOf(base) - 1]!)}><I name="chevron-left" /></button><b><code>{base}0</code> a <code>{base}255</code></b><button type="button" className="icon-btn" aria-label="Las 256 siguientes" disabled={base === blocks.at(-1)} onClick={() => setBlock(blocks[blocks.indexOf(base) + 1]!)}><I name="chevron-right" /></button><small>Parte {blocks.indexOf(base) + 1} de {blocks.length}</small></p>}
      <div className="ipmap" role="img" aria-label={`Las 256 direcciones de ${base}0: ${some(n("used"), "anotada")}${n("odd") ? ` y ${n("odd")} por revisar` : ""}`}>{cells.map((c, i) => <i key={i} className={c.is} title={`${base}${i}, ${c.who}`} />)}</div>
      <p className="ipkey"><span><i className="used" />{some(n("used"), "anotada")}</span>{n("odd") > 0 && <span><i className="odd" />{n("odd")} por revisar</span>}{lends && <span><i className="lent" />El router presta de <code>.{lends[0]}</code> a <code>.{lends[1]}</code></span>}{free && <span>Libre para una fija: <Cp text={free} /></span>}</p>
    </>
  );
}

export const strangerName = (s: Stranger) => (s.host ?? `aparato-${s.ip.split(".").at(-1)}`).split(".")[0]!;
export function Adopt({ s }: { s: Stranger }) {
  const { desk } = useNet();
  return <button type="button" className="btn small" disabled={desk.busy} onClick={() => void desk.addAll([{ name: strangerName(s), kind: "otro", address: s.ip, assigned: "prestada", mac: s.mac }], "{} quedó anotado con su dirección. Falta decir qué hace.")}><I name="plus" />Anotarlo</button>;
}
export const whoIs = (s: Stranger) => [s.maker && `${s.maker.replace(/\.+$/, "")}.`, s.guess].filter(Boolean).join(" ") || "No se sabe qué es";
const Maybe = ({ mac }: { mac: string | null }) => (mac ? <Cp text={mac} /> : <small>No se sabe</small>);

export function AddressTable() {
  const a = useNet();
  const { net, desk, narrow } = a;
  const cols = columnsFor(narrow);
  const last = (m: NetworkMachine) => { const n = numbers(m.address); return n ? [n[0] === net.blocks[0] ? 0 : 1, n[1]] : [2, 0]; };
  const all = [...net.now.machines].sort((x, y) => { const [p, q] = [last(x), last(y)]; return p[0]! - q[0]! || p[1]! - q[1]!; });
  return (
    <table className="ips"><thead><tr>{["Dirección", "Equipo", ...cols.map((c) => c[2])].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead>
      <tbody>
        {net.strangers.map((s) => <tr key={s.ip} className="odd"><td><Cp text={s.ip} /></td><td><b>{s.host ?? "Sin nombre"}</b><small>{whoIs(s)}</small></td><td><small>Sin anotar</small></td><td><b>Prestada</b></td><td><Maybe mac={s.mac} /></td><td colSpan={cols.length - 3}><Adopt s={s} /></td></tr>)}
        {all.map((m) => {
          const to = net.moved(m.id);
          return (
            <tr key={m.id} className={to ? "odd" : ""}>
              <td>{m.address ? <Cp text={m.address} /> : <small>{ipOf(a, m)}</small>}{to && <><small className="now">Contestó en <code>{to}</code></small><button type="button" className="btn small" disabled={desk.busy} onClick={() => void desk.readdress(m.id)}>Anotar la nueva</button></>}</td>
              <td><button type="button" className="who" onClick={() => desk.select(m.id, true)}><I name={net.kind(m).icon} /><span><b>{m.id}</b><small>{m.model}</small></span></button></td>
              {net.exists(m) ? cols.map(([k]) => <td key={k}><div className={`cell-in ${k}`}><Cell m={m} column={k} /></div></td>) : <td colSpan={cols.length}><small>Todavía no estaba</small></td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Everything that somebody from outside can reach. */
export function World() {
  const { net } = useNet();
  if (net.at !== null) return null;
  const all = net.world;
  return (
    <section className="reach"><h3>Lo que se alcanza desde internet</h3>
      {all.length ? <ul className="ports">{all.map((w) => <li key={`${w.from} ${w.to}`}><I name="globe" /><code>{w.from}</code><I name="arrow-right" /><span className="fill"><b>{w.to}</b><small>{w.why}</small></span><small className="how"><I name={w.read === null ? "pencil-line" : "circle-check"} />{w.read === null ? "Anotado" : `Leído ${moment(w.read)}`}</small></li>)}</ul>
        : <p className="quiet">Nada anotado ni leído.</p>}
    </section>
  );
}

/** What answered in the network, to write it down without typing. */
export function Found() {
  const { net, desk } = useNet();
  if (desk.fixed || !net.lan.range) return null;
  const { searched } = net.view.known;
  if (!searched || desk.scan === "busy" || desk.scan === "ask") return <>{desk.scan === "ask" ? <ScanAsk /> : <section><h3>O que los busque {net.mine}</h3><p className="quiet">Encuentra los que están prendidos, con su dirección y su MAC. Tú escoges cuáles anotar.</p><ScanButton /></section>}</>;
  return (
    <section><h3>Contestaron en la red</h3>
      {net.strangers.length ? <ul className="run-list">{net.strangers.map((s) => <li key={s.ip}><I name="plug" /><span className="fill"><b>{strangerName(s)}</b><small><code>{s.ip}</code> {whoIs(s)}</small></span><Adopt s={s} /></li>)}</ul> : <p className="quiet">Ya anotaste todos.</p>}
      <ScanButton />
    </section>
  );
}
export const NetBadge = () => <Head><Badge icon="network" /></Head>;
