// What is asked before the app reaches a machine: up to where it goes, what is going to run and what is going to restart.
import { type ReactNode, useEffect, useRef } from "react";
import { orderName } from "@/scripts/batch";
import { SourceOf } from "@/scripts/parts";
import { whyRead } from "@/scripts/Review";
import { titleOf } from "@/scripts/scripts";
import type { NetworkMachine } from "@/types/NetworkMachine";
import type { NetworkWanted } from "@/types/NetworkWanted";
import type { Asked } from "./desk";
import { DOES, LEVELS, listed, lower, moment, some, upper } from "./facts";
import { Badge, I, Note, useNet } from "./parts";

const lost = (what: string) => `Lo que permites se guarda en ${what}, no en el proyecto: un archivo o un agente no lo pueden cambiar.`;
export const Kept = () => <p className="kept"><I name="lock" /><span>{lost(useNet().net.mine)}</span></p>;

const LEVEL = (m: NetworkMachine, enters: boolean, mine: string) => [
  "", enters ? `Cuando tú lo pidas, ${mine} entra a ${m.id} y lee cómo está: si responde, sus puertos, su sistema, su disco y su memoria. No cambia nada.` : `Cuando tú lo pidas, ${mine} pregunta si ${m.id} responde y qué puertos tiene abiertos. No entra ni cambia nada.`,
  `${mine} puede correr en ${m.id} solo lo que marques, y cada vez lo ves antes y lo aceptas.`,
];

/** It only says that it may: nothing is reached by accepting this. */
export function PermitForm() {
  const { net, desk } = useNet();
  const { machine, to, allow } = desk.perm!;
  const m = net.machine(machine)!;
  const enters = net.enters(m);
  const level = LEVEL(m, enters, net.mine);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true }), []);
  const options: [string, ReactNode, string][] = [
    ...(Object.entries(DOES) as [string, (typeof DOES)[keyof typeof DOES]][]).map(([id, [name, why]]): [string, ReactNode, string] => [id, name, why]),
    ...net.restartable(m).map((s): [string, ReactNode, string] => [s, <>Reiniciar {net.service(s).short} <code>{net.unit(m, s)}</code></>, "Cada vez lo ves antes y lo aceptas."]),
  ];
  return (
    <div ref={box} className="permit" role="group" aria-label={`Permitir ${lower(LEVELS[to]![1])} en ${m.id}`}>
      <h3>Permitir {lower(LEVELS[to]![1])} en {m.id}</h3>
      {to === 2 && !net.level(m) && <p>{level[1]}</p>}
      <p>{level[to]}</p>
      {to === 2 && <div className="allow">{options.map(([id, name, why]) => <label key={id}><input type="checkbox" checked={allow.has(id)} onChange={() => desk.allow(id)} /><span>{name}<small>{why}</small></span></label>)}</div>}
      <small>{net.foreign(m) ? "No pide ni guarda la contraseña de tu cuenta." : enters ? `Usa la sesión SSH que ${net.mine} ya tiene. Aquí no se escribe, se ve ni se guarda ninguna contraseña o llave.` : "No pide ninguna contraseña."}</small>
      <div className="acts"><button type="button" className="btn small" onClick={() => desk.noPermit()}>Cancelar</button><button type="button" className="btn small primary" disabled={desk.busy || (to === 2 && !allow.size)} onClick={() => void desk.permit()}>Permitir</button></div>
    </div>
  );
}

/** Which agent asked for it, and why. By itself it doesn't run. */
const Who = ({ wanted: w }: { wanted: NetworkWanted }) => <Note icon="bot"><span><b>La propuso {w.by}</b>, {moment(w.at)}. Por sí sola no corre: falta que tú la aceptes.{w.why && <> Dice: «{w.why}».</>}</span></Note>;

export interface Box { title: string; about: string; body: ReactNode; foot: ReactNode; }

/** All that would run, in each machine. The first time, or if it changed, its whole content too. */
export function useAsk(ask: Asked | null): Box | null {
  const { net, desk, scripts } = useNet();
  if (!ask) return null;
  const { asked, review, wanted } = ask;
  const script = asked.script === null ? null : (scripts.view?.scripts.find((s) => s.id === asked.script) ?? null);
  const care = script?.note.marks.includes("careful") ?? false;
  const first = review.script !== null && review.script.state !== "reviewed";
  const many = asked.machines.length > 1 ? ` en ${asked.machines.length} equipos` : ` en ${asked.machines[0]}`;
  const away = asked.machines.some((m) => m !== net.here);
  const cuts = care ? asked.machines.flatMap((id) => net.doing(id).filter((s) => net.unit(net.machine(id)!, s.service)).map((s) => {
    const n = new Set(net.dependents(id, s.service).map((d) => d.name)).size;
    return <li key={`${id} ${s.service}`}><b>{id}</b>: {net.service(s.service).short}. Lo usa: {s.everyone ? lower(net.usersText(s)) : net.usersText(s)}{n > 0 && `, y ${some(n, "proyecto depende", "proyectos dependen")} de él`}.</li>;
  })) : [];
  const source = review.script && <SourceOf file={review.script.id} source={review.script.source} fresh={review.script.fresh} />;
  const no = <button type="button" className={care ? "btn primary" : "btn plain"} autoFocus={care} onClick={() => desk.noAsk()}>{care ? "No correr" : "Cancelar"}</button>;
  const refuse = wanted && <button type="button" className="btn plain" disabled={desk.busy} onClick={() => void desk.refuse(wanted)}>Quitarla de la lista</button>;
  return {
    title: `¿Correr ${asked.script === null ? "esta orden" : orderName(asked.script)}${many}?`, about: "Todavía no ha corrido nada",
    body: <>
      {wanted && <Who wanted={wanted} />}
      {care && <Note icon="triangle-exclamation-point" tone="warning"><span><b>Es delicado.</b> {script?.note.about || "Puede borrar o cambiar algo que no se recupera."}</span></Note>}
      {first && <><p>{whyRead(review.script!)}</p>{source}</>}
      <section><h3>Qué va a correr</h3><pre className="exact orders selectable">{review.machines.map((m) => m.command).join("\n")}</pre>
        <small>{away ? `Con la sesión SSH que ${net.mine} ya tiene. ${asked.script === null ? "" : "El script no se queda copiado allá. "}Si pide una contraseña, se detiene.` : "En esta computadora, en la carpeta de la red."}</small></section>
      {cuts.length > 0 && <section><h3>Lo que se puede cortar mientras</h3><ul className="said">{cuts}</ul></section>}
      {!first && review.script && <details><summary>Ver el script completo</summary>{source}</details>}
    </>,
    // With one that is delicate, Enter must not run it.
    foot: care ? <>{refuse}<button type="button" className="btn danger" onClick={() => void desk.accept()}>{first ? "Ya lo leí, correrlo" : "Sí, correrlo"}{many}</button>{no}</>
      : <>{refuse}{no}<button type="button" className="btn primary" autoFocus={!first} onClick={() => void desk.accept()}><I name="play" />{first ? "Ya lo leí, correr" : "Correr"}{many}</button></>,
  };
}
export const nameOfScript = (all: readonly Parameters<typeof titleOf>[0][], id: string) => { const s = all.find((x) => x.id === id); return s ? titleOf(s) : orderName(id); };

/* ===== Restarting: the same words in both views, laid out by each one ===== */
export interface RestartBox { phase: "review" | "running" | "done"; title: string; about: string; tone: string; icon: string | null; who: ReactNode; three: [ReactNode, ReactNode, ReactNode]; text: ReactNode; steps: ReactNode; more: ReactNode; foot: ReactNode; }

const STEP = { done: ["circle-check", "Listo"], now: ["circle-dashed", "En curso"], bad: ["circle-x", "Falló"], lost: ["circle-question-mark", "No se sabe"], next: ["minus", "No llegó a esto"], wait: ["minus", "Sigue"] } as const;

export function useRestart(onAgent: (service: string) => void): RestartBox | null {
  const { net, desk } = useNet();
  const { act } = desk;
  if (!act) return null;
  const m = net.machine(act.machine)!;
  const { short } = net.service(act.service);
  const span = net.doing(m.id, net.view.today).find((s) => s.service === act.service);
  const projects = [...new Set(net.dependents(m.id, act.service).map((d) => d.name))];
  const { how, review } = act;
  const read = net.reading(m.id);
  const users = span ? net.usersText(span) : "No se sabe quién";
  const known = span && (span.everyone || span.users.length > 0);
  const before = net.done(m.id).find((d) => d.restarted === act.service && d.end === "ok" && d.seconds !== null);
  const late = desk.answersAfterAll;
  const states: (keyof typeof STEP)[] = act.phase !== "done" || !how ? (act.ran ? ["done", "done", "now"] : ["now", "wait", "wait"])
    : how.end === "ok" ? ["done", "done", "done"] : how.end === "cut" ? ["done", "lost", late ? "done" : "next"] : how.ran ? ["done", "done", "bad"] : how.inside ? ["done", "bad", "next"] : ["bad", "next", "next"];
  const names = [`Entrar a ${m.id}`, `Reiniciar ${net.unit(m, act.service) ?? short}`, `Comprobar que ${short} responda`];
  const steps = <ol className="does">{names.map((name, i) => { const s = states[i]!; return <li key={name} className={s}><I name={STEP[s][0]} className={s === "now" ? "spin" : ""} /><span>{name}<small>{STEP[s][1]}</small></span></li>; })}</ol>;
  const close = (main: boolean) => <button type="button" className={`btn ${main ? "primary" : "plain"}`} autoFocus onClick={() => desk.noAct()}>Cerrar</button>;
  const again = (text: string, main: boolean) => <button type="button" className={`btn ${main ? "primary" : ""}`} disabled={desk.checking.has(m.id)} onClick={() => void desk.check([m.id])}><I name="radar" />{text}</button>;
  const said = !how ? null
    : how.end === "ok" ? { tone: "ok", icon: "circle-check", title: `${short} volvió en ${m.id}`, text: `Tardó ${some(how.seconds, "segundo")}. ${review.port ? `Se comprobó ${moment(act.at)}: responde en el puerto ${review.port}.` : `Lo dijo su sistema, ${moment(act.at)}.`}`, foot: close(true) }
    : how.end === "cut" ? late ? { tone: "ok", icon: "circle-check", title: `${short} responde en ${m.id}`, text: `Se comprobó ${moment(read!.at)}. No se sabe si alcanzó a reiniciar ni cuánto estuvo sin responder.`, foot: close(true) }
      : { tone: "warning", icon: "circle-question-mark", title: `No se sabe si ${short} reinició`, text: `La conexión con ${m.id} se cortó después de mandar la orden, ${moment(act.at)}. No se va a mandar otra vez sola.`, foot: <>{close(false)}{again(`Comprobar ${m.id}`, true)}</> }
    : { tone: "error", icon: "circle-x", title: how.ran ? `${short} no volvió en ${m.id}` : `No se reinició ${short} en ${m.id}`, text: how.why ?? `La orden corrió, pero ${short} no respondió en 30 segundos.`, foot: <>{close(false)}{again("Comprobar otra vez", false)}<button type="button" className="btn primary" onClick={() => onAgent(act.service)}><I name="bot" />Copiar para mi agente</button></> };
  return {
    phase: act.phase, title: said?.title ?? `Reiniciar ${short} en ${m.id}`, about: act.phase === "review" ? "Todavía no ha corrido nada" : act.phase === "running" ? "En curso" : moment(act.at), tone: said?.tone ?? "", icon: said?.icon ?? null, steps,
    who: act.wanted && <Who wanted={act.wanted} />,
    three: [
      <><h3>Qué va a correr</h3><pre className="exact selectable">{review.command}</pre><p>En <b>{m.id}</b>, <code>{m.address}</code>, {m.user ? <>como el usuario <code>{m.user}</code></> : "con el usuario de tu SSH"}, con la sesión que {net.mine} ya tiene.</p><small>Si pide una contraseña, se detiene: aquí no se escribe ninguna.</small></>,
      <><h3>Qué se detiene mientras</h3><p>{known ? `${users} se queda sin ${short}.` : `No está anotado quién usa ${short}.`}{projects.length > 0 && <> {act.service === "git" ? "No se puede subir ni traer en" : "Dependen de él"} <b>{listed(projects)}</b>.</>}</p><small>{before ? `La vez pasada tardó ${some(before.seconds!, "segundo")}.` : "No se sabe cuánto tarda: es la primera vez que se hace desde aquí."}</small></>,
      <><h3>Al terminar</h3><p>{review.port ? `Comprueba que ${short} responda en el puerto ${review.port}.` : `Le pregunta a ${m.id} si ${short} quedó activo.`} Si no vuelve, te lo dice y no intenta nada más.</p><small>{read?.ok ? `Antes de empezar: ${read.services[act.service] === false ? "no respondía" : "responde"}, ${moment(read.at)}.` : "Antes de empezar: no se ha comprobado."}</small></>,
    ],
    text: said?.text ?? "La orden se manda al entrar. Cerrar esta ventana puede no detenerla.",
    more: how && how.end !== "ok" && how.said ? <><h3>Lo que contestó {m.id}</h3><pre className="exact selectable">{how.said}</pre>{how.ran && <p>{known && `${users} sigue sin ${short}. `}La aplicación no va a intentar nada más por su cuenta.</p>}</> : null,
    foot: said?.foot ?? (act.phase === "review" ? <>{act.wanted && <button type="button" className="btn plain" disabled={desk.busy} onClick={() => void desk.refuse(act.wanted!)}>Quitarla de la lista</button>}<button type="button" className="btn" onClick={() => desk.noAct()}>Cancelar</button><button type="button" className="btn primary" onClick={() => void desk.run()}><I name="rotate-cw" />Reiniciar {short} en {m.id}</button></> : null),
  };
}
export const MachineBadge = ({ m }: { m: NetworkMachine }) => <span className="tile-head"><Badge icon={useNet().net.kind(m).icon} /></span>;

/** What agents ask to run, waiting for the person. Nothing of this has run. */
export function Wanted({ className = "" }: { className?: string }) {
  const { net, desk, scripts } = useNet();
  const all = net.at === null && !desk.fixed ? net.view.wanted : [];
  if (!all.length) return null;
  return (
    <section className={`wanted ${className}`} aria-label="Lo que piden tus agentes">{all.map((w) => (
      <div key={w.id} className="note brand"><I name="bot" /><span className="fill"><b>{w.by} pide {w.restart ? `reiniciar ${net.service(w.restart).short}` : `correr ${nameOfScript(scripts.view?.scripts ?? [], w.script ?? "")}`} en {listed(w.machines)}</b><small>{w.why && `${w.why.replace(/[.\s]+$/, "")}. `}{upper(moment(w.at, new Date()))}. No corre si no lo aceptas.</small></span>
        <span className="flex gap-1.5"><button type="button" className="btn small plain" disabled={desk.busy} onClick={() => void desk.refuse(w)}>No</button><button type="button" className="btn small" onClick={() => void desk.see(w)}>Revisar</button></span></div>
    ))}</section>
  );
}
