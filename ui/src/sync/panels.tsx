// What the drawer of Git has inside.
import { ArrowDown, ArrowUp, ChevronRight, Copy, FileText, Folder, GitBranch, GitMerge, KeyRound, Lock, MessageSquareText, Monitor, Power, Puzzle, RefreshCw, Signpost, TriangleAlert, WifiOff } from "lucide-react";
import { type ReactNode, useState } from "react";
import { messageOf, useCore } from "@/lib/core";
import { copy, useLoaded } from "@/lib/hooks";
import { plural } from "@/lib/look";
import { when } from "@/lib/when";
import { Changes } from "@/markdown/Changes";
import type { Held } from "@/types/Held";
import type { Stretch } from "@/types/Stretch";
import type { SyncChange } from "@/types/SyncChange";
import type { SyncList } from "@/types/SyncList";
import type { SyncMode } from "@/types/SyncMode";
import type { SyncStatus } from "@/types/SyncStatus";
import type { SyncView } from "@/types/SyncView";
import { counted, MODES, online, orders, specsMissing, thing } from "./sync";
import type { Sync } from "./useSync";

type Notice = (text: string) => void;
const KINDS = { prompt: [MessageSquareText, "Prompt"], piece: [Puzzle, "Pieza"], index: [Signpost, ""], file: [FileText, ""] } as const;
const ACTIONS = { added: "Nuevo", changed: "Cambió", removed: "Se borró" };

const SESSION = <small className="sync-session"><KeyRound aria-hidden />Usa la sesión de Git de esta computadora. No pide ni guarda contraseñas.</small>;

/* ===== Choosing ===== */

function Mode({ of, value, onChange }: { of: "pull" | "push"; value: SyncMode; onChange: (mode: SyncMode) => void }) {
  const Icon = of === "pull" ? ArrowDown : ArrowUp;
  return (
    <fieldset className="sync-mode">
      <legend><Icon aria-hidden />{of === "pull" ? "Traer" : "Subir"}</legend>
      {(Object.entries(MODES[of]) as [SyncMode, [string, string]][]).map(([id, [name, about]]) => (
        <label key={id}><input type="radio" name={`sync-${of}`} checked={value === id} onChange={() => onChange(id)} /><span><b>{name}</b><small>{about}</small></span></label>
      ))}
    </fieldset>
  );
}

const WHAT = (
  <div className="sync-mode">
    <h3><Folder aria-hidden />Qué se trae</h3>
    <p><b>Solo .ai-orchestra/</b><small>Tu código, tu rama y lo que tienes a medias no se tocan.</small></p>
  </div>
);

export function SettingsPanel({ sync, view, name, onNotice }: { sync: Sync; view: SyncView; name: string; onNotice: Notice }) {
  const { pull, push } = view.settings;
  const choose = (pull: SyncMode, push: SyncMode) => sync.choose(pull, push).catch((e: unknown) => onNotice(messageOf(e)));
  return (
    <>
      <div className="sync-three">
        <Mode of="pull" value={pull} onChange={(m) => void choose(m, push)} />
        <Mode of="push" value={push} onChange={(m) => void choose(pull, m)} />
        {WHAT}
      </div>
      <footer>{SESSION}<small>Solo para {name}, en esta computadora.</small></footer>
    </>
  );
}

export function OffPanel({ onOn }: { onOn: () => void }) {
  return (
    <div className="sync-one">
      <p>AI Orchestra no usa Git ni se conecta por esto. Tus prompts, piezas e índice siguen en la carpeta, como estaban.</p>
      <p>Al prenderla otra vez se revisa qué cambió mientras tanto.</p>
      <button type="button" className="btn small primary" onClick={onOn}><Power className="size-4" />Prender</button>
    </div>
  );
}

/** Before turning it on for the first time: what will happen, and nothing happens until it is accepted. */
export function FirstPanel({ sync, view, onClose, onDone }: { sync: Sync; view: SyncView; onClose: () => void; onDone: () => void }) {
  const core = useCore();
  const [again, setAgain] = useState(0);
  const { data: plan, error } = useLoaded(core.syncPlan, "plan", [again]);
  const [{ pull, push }, setModes] = useState({ pull: view.settings.pull, push: view.settings.push });
  const [wrong, setWrong] = useState<string | null>(null);
  if (error) {
    return (
      <div className="sync-one">
        <p className="selectable">{error}</p>
        <button type="button" className="btn small primary" onClick={() => setAgain(again + 1)}><RefreshCw className="size-4" />Buscar otra vez</button>
      </div>
    );
  }
  if (!plan) return <div className="sync-one"><p>Revisando la carpeta…</p></div>;
  const accept = async () => {
    setWrong(null);
    try {
      await sync.turnOn(pull, push);
      onDone();
    } catch (e) {
      setWrong(messageOf(e));
    }
  };
  const allow = (h: Held) => sync.allow([h.fingerprint!]).then(() => setAgain((n) => n + 1), (e: unknown) => setWrong(messageOf(e)));
  return (
    <>
      {wrong && <Aside tone="error" icon={TriangleAlert} title="No se prendió"><p className="selectable">{wrong}</p></Aside>}
      <div className="sync-four">
        <div>
          <h3 className="heading">Qué va a pasar al prenderla</h3>
          <ul className="sync-will">
            {plan.ready ? <Will icon={GitBranch}>La carpeta ya está en su propia rama. Solo falta prenderla.</Will>
              : push === "never" ? <Will icon={Monitor}><b>No se sube nada.</b> La carpeta queda en una rama aparte, <code>ai-orchestra</code>, solo en esta computadora.</Will>
              : plan.files.length ? <Will icon={ArrowUp}><b>{plan.files.length === 1 ? "Se sube 1 archivo" : `Se suben ${plan.files.length} archivos`}</b> a una rama aparte, <code>ai-orchestra</code>, en {plan.address}: {counted(plan.files)}. Los verá quien pueda ver el repositorio.
                  <details><summary>Ver cuáles</summary><pre className="exact">{plan.files.join("\n")}</pre></details></Will>
              : <Will icon={ArrowDown}>Aquí no hay nada en la carpeta. Se trae lo que haya en la rama <code>ai-orchestra</code> de {plan.address}.</Will>}
            <Will icon={GitMerge}>Si esa rama ya está en línea, se junta con lo que tienes aquí. Si algo choca, no se toca y te avisa.</Will>
            <Will icon={Folder}><b>Va toda la carpeta:</b> también las propuestas, los prompts usados, los mockups con sus comentarios, las pruebas y los borradores. Solo se detiene lo que parece un secreto.</Will>
            <Will icon={Folder}><b>Una sola carpeta para todas las ramas.</b> Cambiar de rama ya no cambia tus prompts.</Will>
            {plan.carried.length > 0 && <Will icon={GitBranch}><b>Falta un paso después:</b> {names(plan.carried)} {plan.carried.length === 1 ? "tiene su propia copia" : "tienen su propia copia"}. Al prender te ofrecemos sacarla.</Will>}
          </ul>
          <HeldList list={plan.held} onAllow={allow} />
        </div>
        <Mode of="pull" value={pull} onChange={(pull) => setModes({ pull, push })} />
        <Mode of="push" value={push} onChange={(push) => setModes({ pull, push })} />
        {WHAT}
      </div>
      <footer>{SESSION}<span className="flex-1" /><button type="button" className="btn plain" onClick={onClose}>Ahora no</button><button type="button" className="btn primary" disabled={!!sync.busy} onClick={() => void accept()}><Power className="size-4" />{sync.busy === "on" ? "Prendiendo…" : "Prender"}</button></footer>
    </>
  );
}

const Will = ({ icon: Icon, children }: { icon: typeof Lock; children: ReactNode }) => <li><Icon aria-hidden /><div>{children}</div></li>;
const names = (list: readonly string[]) => list.map((b, i) => <span key={b}>{i > 0 && (i === list.length - 1 ? " y " : ", ")}<code>{b}</code></span>);

function Aside({ tone, icon: Icon, title, children }: { tone: "warning" | "error"; icon: typeof Lock; title: string; children: ReactNode }) {
  return <div className={`sync-aside ${tone}`} role="group" aria-label={title}><Icon aria-hidden /><div><b>{title}</b>{children}</div></div>;
}

function HeldList({ list, onAllow }: { list: Held[]; onAllow: (h: Held) => void }) {
  if (!list.length) return null;
  return (
    <div className="sync-held">
      <h3 className="heading">Se quedan aquí</h3>
      <ul>{list.map((h) => (
        <li key={`${h.path} ${h.line}`}><KeyRound aria-hidden /><span><code>{h.path}</code><small>{h.why[0]!.toUpperCase() + h.why.slice(1)}.</small></span>
          {h.fingerprint && <button type="button" className="btn small" onClick={() => onAllow(h)}>No es un secreto</button>}</li>
      ))}</ul>
    </div>
  );
}

/* ===== What comes and goes ===== */

type Chosen = { list: SyncList; path: string } | null;

export function ChangesPanel({ sync, view, onNotice }: { sync: Sync; view: SyncView; onNotice: Notice }) {
  const { problem, busy, connect, due } = sync;
  const [chosen, setChosen] = useState<Chosen>(null);
  const s = view.status;
  const { pull, push } = view.settings;
  const fail = (e: unknown) => onNotice(messageOf(e));
  if (!s) {
    return (
      <div className="sync-one">
        <p className="selectable">{problem?.text ?? "Revisando la carpeta…"}</p>
        {problem && <button type="button" className="btn small" disabled={!!busy} onClick={() => void sync.turnOn(pull, push).catch(fail)}><Power className="size-4" />Prenderla otra vez</button>}
      </div>
    );
  }
  const place = online(s.address);
  const there = place === "GitHub" ? place : "el repositorio en línea";
  const blocked = !!busy || s.conflicts.length > 0 || !!s.paused;
  const unknown = problem?.kind === "offline" || problem?.kind === "no_access";
  const current = chosen && s[chosen.list].find((c) => c.path === chosen.path);
  const rows = (list: SyncList) => (
    <ul className="sync-list">{s[list].map((c) => {
      const mine = chosen?.list === list && chosen.path === c.path;
      return <li key={c.path}><Row change={c} open={mine} onOpen={() => setChosen(mine ? null : { list, path: c.path })} /></li>;
    })}</ul>
  );
  const incoming = pull === "never" && !s.incoming.length ? "Traer está en Nunca: no se revisa." : unknown ? "Sin conectarse no se sabe." : `Nada nuevo en ${place === "GitHub" ? place : "línea"}.`;
  return (
    <div className="sync-scroll">
      <Troubles sync={sync} view={view} status={s} there={there} onNotice={onNotice} />
      <div className="sync-three">
        <div>
          {s.arrived.length > 0 && <><header><h3 className="heading flex-1">{place === "GitHub" ? "Llegó de GitHub" : "Lo que llegó"}</h3><button type="button" className="btn small" onClick={() => { setChosen(null); sync.seen().catch(fail); }}>Ya lo vi</button></header>{rows("arrived")}</>}
          {(s.incoming.length > 0 || !s.arrived.length) && (
            <><header><h3 className="heading flex-1">Por traer</h3>{s.incoming.length > 0 && <button type="button" className="btn small primary" disabled={blocked || unknown} onClick={() => void connect("pull")}><ArrowDown className="size-4" />Traer</button>}</header>
              {s.incoming.length ? rows("incoming") : <p className="text-soft">{incoming}</p>}</>
          )}
        </div>
        <div>
          <header><h3 className="heading flex-1">{push === "never" ? "Solo aquí" : "Sin subir"}</h3>
            {s.outgoing.length > 0 && push !== "never" && <button type="button" className="btn small primary" disabled={blocked || !!problem} onClick={() => void connect("push")}><ArrowUp className="size-4" />{due === null ? "Subir" : "Subir ya"}</button>}</header>
          {s.outgoing.length ? rows("outgoing") : <p className="text-soft">{s.paused ? "Mientras tu rama tenga su propia copia, lo que guardas no se cuenta aquí." : `Todo lo tuyo está en ${place}.`}</p>}
          <HeldList list={s.held} onAllow={(h) => void sync.allow([h.fingerprint!]).catch(fail)} />
        </div>
        <div className="min-w-0">
          {current && chosen ? <><header><h3 className="heading">Qué cambia</h3></header><small><code>{current.path}</code></small><Text key={`${chosen.list} ${current.path}`} list={chosen.list} change={current} /></>
            : <><header><h3 className="heading">Dónde vive</h3></header>
                <p>Rama <code>ai-orchestra</code> en {s.address}.</p>
                <p>Es la misma en todas tus ramas. {s.branch ? <>Tu rama <code>{s.branch}</code> y lo que tienes a medias no se tocan.</> : "Lo que tienes a medias no se toca."}</p>
                <p className="text-soft">Quien clona sin AI Orchestra la trae con <code className="selectable">git worktree add .ai-orchestra ai-orchestra</code>.</p>
                {s.arrived.length + s.incoming.length + s.outgoing.length > 0 && <p className="text-soft">Toca un cambio para verlo aquí.</p>}</>}
        </div>
      </div>
    </div>
  );
}

function Row({ change: c, open, onOpen }: { change: SyncChange; open: boolean; onOpen: () => void }) {
  const { kind, name } = thing(c.path);
  const [Icon, label] = KINDS[kind];
  const about = [`${label ? `${label}. ` : ""}${ACTIONS[c.action]}`, c.author && `de ${c.author}`, c.at !== null && when(c.at)].filter(Boolean).join(", ");
  return <button type="button" className="sync-row" aria-expanded={open} title={c.path} onClick={onOpen}><Icon aria-hidden /><span><b>{name}</b><small>{about}</small></span><ChevronRight aria-hidden /></button>;
}

function Text({ list, change }: { list: SyncList; change: SyncChange }) {
  const core = useCore();
  const { data, error } = useLoaded(() => core.syncText(list, change.path), change.path, [list, change.before, change.after]);
  if (error) return <p className="text-soft">{error}</p>;
  if (!data) return <p className="text-soft">Leyendo…</p>;
  if (/\.(md|markdown)$/.test(change.path)) return <Changes before={data.before} after={data.after ?? []} />;
  const marked = (all: Stretch[] | null, Tag: "ins" | "del") => all?.filter((x) => x.change !== null).map((x, n) => <Tag key={`${Tag}${n}`}>{x.text}</Tag>);
  return <pre className="exact sync-exact">{marked(data.before, "del")}{marked(data.after, "ins")}</pre>;
}

/** What needs the person, before anything else. */
function Troubles({ sync, view, status: s, there, onNotice }: { sync: Sync; view: SyncView; status: SyncStatus; there: string; onNotice: Notice }) {
  const { problem, busy, connect } = sync;
  const { pull, push } = view.settings;
  const [cleaning, setCleaning] = useState(false);
  const [left, setLeft] = useState<string[]>([]);
  const retry = <button type="button" className="btn small" disabled={!!busy} onClick={() => void connect(problem?.kind === "no_push" || pull === "never" ? "push" : "check")}><RefreshCw className="size-4" />Probar otra vez</button>;
  const copyOrders = async () => onNotice((await copy(orders(s))) ? "Copiadas." : "No se pudieron copiar.");
  const clean = async () => {
    setCleaning(true);
    try {
      const done = await sync.clean(s.carried);
      const bad = done.filter((c) => c.problem);
      setLeft(bad.map((c) => `${c.branch}: ${c.problem}`));
      if (!bad.length) onNotice("Listo: ninguna rama tiene ya su propia copia. Esos commits están solo en esta computadora; sube tus ramas cuando quieras.");
    } catch (e) {
      onNotice(messageOf(e));
    } finally {
      setCleaning(false);
    }
  };
  return (
    <>
      {s.conflicts.length > 0 && (
        <Aside tone="error" icon={GitMerge} title={`Cambió aquí y en ${there}, en el mismo lugar`}>
          <p>{names(s.conflicts)}. En tu carpeta sigue tu versión, y no se trae ni se sube nada hasta decidir. Desde aquí todavía no se puede: se decide con Git, tú o tu agente.</p>
          <details><summary>Ver las órdenes</summary><pre className="exact">{orders(s)}</pre></details>
          <div className="sync-acts"><button type="button" className="btn small" onClick={() => void copyOrders()}><Copy className="size-4" />Copiar las órdenes</button></div>
        </Aside>
      )}
      {problem?.kind === "offline" && <Aside tone="warning" icon={WifiOff} title="Sin conexión"><p>Puedes seguir trabajando: todo queda guardado aquí.{s.outgoing.length > 0 && push === "auto" && " Cuando vuelva, lo tuyo se sube solo."}</p><div className="sync-acts">{retry}</div></Aside>}
      {problem?.kind === "no_push" && (
        <Aside tone="error" icon={KeyRound} title="No tienes permiso para subir aquí">
          <p>{problem.text} Lo tuyo sigue en esta computadora.</p>
          <div className="sync-acts">{retry}<button type="button" className="btn small plain" onClick={() => void sync.choose(pull, "never").catch((e: unknown) => onNotice(messageOf(e)))}>Dejar de intentar subir</button></div>
        </Aside>
      )}
      {(problem?.kind === "no_access" || (problem?.kind === "other" && !s.conflicts.length)) && <Aside tone="error" icon={problem.kind === "other" ? TriangleAlert : KeyRound} title={problem.kind === "other" ? "Algo falló" : "Sin permiso para leer"}><p className="selectable">{problem.text}</p><div className="sync-acts">{retry}</div></Aside>}
      {s.specs && (
        <Aside tone="warning" icon={TriangleAlert} title={`Hay specs que no están en ${online(s.address)}`}>
          {specsMissing(s.specs, s.branch).map((x) => <p key={x.todo}><code>{x.folders}</code>. {x.todo}</p>)}
          <p>Las specs viajan con tu código, no en esta carpeta. Subirlo te toca a ti.</p>
        </Aside>
      )}
      {s.carried.length > 0 && (
        <Aside tone="warning" icon={GitBranch} title={`Falta un paso: ${plural(s.carried.length, "rama tiene", "ramas tienen")} su propia copia de la carpeta`}>
          <p>{names(s.carried)}. {s.paused ? "Estás en una de ellas: mientras tanto no se trae ni se sube nada nuevo." : "Git no te dejará pasar a ellas, o pondrá su copia vieja sobre la tuya."} Se saca con un commit en cada una, sin entrar en ella y sin borrar tus archivos. Subir esos commits te toca a ti.</p>
          {left.length > 0 && <ul className="selectable">{left.map((x) => <li key={x}>{x}</li>)}</ul>}
          <div className="sync-acts"><button type="button" className="btn small" disabled={cleaning || !!busy} onClick={() => void clean()}><GitBranch className="size-4" />{s.carried.length === 1 ? "Sacarla de esa rama" : "Sacarla de esas ramas"}</button></div>
        </Aside>
      )}
    </>
  );
}
