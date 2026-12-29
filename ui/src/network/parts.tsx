// The small things that both views are made of. What each one says comes from `facts.ts`.
import { createContext, type ReactNode, useContext } from "react";
import { copy } from "@/lib/hooks";
import type { Scripts } from "@/scripts/ScriptsSection";
import type { Terminals } from "@/scripts/tabs";
import { iconNamed } from "@/lib/look";
import type { NetworkMachine } from "@/types/NetworkMachine";
import type { NetworkPort } from "@/types/NetworkPort";
import type { NetworkUse } from "@/types/NetworkUse";
import type { Desk } from "./desk";
import { FULL, type Net, type Sign as Signed, share, size } from "./facts";

export interface Around {
  desk: Desk;
  net: Net;
  /** `null` where nothing can run, as in a browser. */
  terminals: Terminals | null;
  scripts: Scripts;
  /** There is little room next to the column. */
  narrow: boolean;
  onNotice: (text: string) => void;
  /** Another project, by its folder. */
  onProject: (path: string) => void;
  /** What an agent needs to write the network down goes to the clipboard. */
  onPrompt: () => void;
  /** What is running in a machine, or how it ended while its tab is open. */
  running: (machine: string) => Signed | null;
}
const Here = createContext<Around | null>(null);
export const NetProvider = Here.Provider;
export function useNet(): Around {
  const around = useContext(Here);
  if (!around) throw new Error("This is outside of a network.");
  return around;
}

export function I({ name, className }: { name: string; className?: string | undefined }) {
  const Icon = iconNamed(name);
  return <Icon className={`i ${className ?? ""}`} aria-hidden />;
}

/** Any address can be copied with one touch. */
export function Cp({ text, main = false }: { text: string; main?: boolean }) {
  const { onNotice } = useNet();
  const take = async () => onNotice((await copy(text)) ? `Copiado: ${text}` : "No pude copiarlo.");
  return <button type="button" className={`cp ${main ? "main" : ""}`} title="Copiar" aria-label={`Copiar ${text}`} onClick={(e) => { e.stopPropagation(); void take(); }}><code>{text}</code><I name="copy" /></button>;
}

export const Sign = ({ sign: { tone, icon, text, busy } }: { sign: Signed }) => <span className={`sign ${tone}`}><I name={icon} className={busy ? "spin" : ""} /><span>{text}</span></span>;
/** What it says of itself: first, what is running there. */
export function SignOf({ machine: m }: { machine: NetworkMachine }) {
  const { net, desk, running } = useNet();
  return <Sign sign={(net.at === null && running(m.id)) || net.sign(m, desk.checking)} />;
}

export function Badge({ icon }: { icon: string }) { return <span className="tile-badge"><I name={icon} /></span>; }
export const Head = ({ children }: { children: ReactNode }) => <span className="tile-head">{children}</span>;

export const tone = (name: string) => ({ ["--tone" as string]: `var(--${name})` });
export function Service({ id, className, short }: { id: string; className?: string; short?: boolean }) {
  const s = useNet().net.service(id);
  return <span className={`service ${className ?? ""}`} style={tone(s.tone)}><I name={s.icon} />{short ? s.short : s.name}</span>;
}

export type Row = [icon: string, name: string, value: ReactNode, tone?: string] | null | false | undefined | "" | 0;
export const Facts = ({ rows }: { rows: Row[] }) => (
  <dl className="facts">{rows.map((r) => r && <div key={r[1]} className={r[3]}><dt><I name={r[0]} />{r[1]}</dt><dd>{r[2]}</dd></div>)}</dl>
);

export function Meter({ icon, name, use }: { icon: string; name: string; use: NetworkUse }) {
  const p = share(use);
  return <div className={`meter ${p >= FULL ? "full" : ""}`}><span><I name={icon} /><span className="ellipsis" title={name}>{name}</span></span><Track p={p} /><span>{p} %</span><small>{size(use.used)} de {size(use.total)}</small></div>;
}
export const Track = ({ p }: { p: number }) => <span className="track"><i style={{ width: `${Math.min(100, p)}%` }} /></span>;
export const Mini = ({ name, use }: { name: string; use: NetworkUse }) => <span className={`mini ${share(use) >= FULL ? "full" : ""}`}><small>{name}</small><Track p={share(use)} /><small>{share(use)} %</small></span>;

const REACH = { home: ["house", "La casa", "Solo desde la casa"], vpn: ["lock", "Solo la VPN", "Solo por la VPN"], world: ["globe", "Internet", "Se alcanza desde internet"] } as const;
export const PortRows = ({ ports }: { ports: readonly NetworkPort[] }) => (ports.length ? (
  <ul className="ports">{ports.map((p) => (
    <li key={p.port}><code>{p.port}</code><span className="fill"><b>{p.name ?? "No se sabe qué es"}</b>{p.process && <small>{p.process}</small>}</span><span className={`tag ${p.reach === "world" ? "warning" : ""}`}><I name={REACH[p.reach][0]} />{REACH[p.reach][1]}</span></li>
  ))}</ul>
) : <p className="quiet">Ninguno abierto.</p>);
export const PortTag = ({ port: p }: { port: NetworkPort }) => (
  <code className={`port ${p.reach === "world" ? "outside" : ""}`} title={`${p.name ?? "No se sabe qué es"}. ${REACH[p.reach][2]}`}>{p.reach === "world" && <I name="globe" />}{p.port}</code>
);

export const Note = ({ icon, tone = "", children }: { icon: string; tone?: string; children: ReactNode }) => <div className={`note ${tone}`}><I name={icon} />{children}</div>;
export const Unknown = () => <small className="unknown">No se sabe</small>;

/** What is said of a machine that goes in the middle of a sentence, one after another. */
export const joined = (all: readonly ReactNode[]) => all.filter((x) => x !== null && x !== false && x !== undefined && x !== "").flatMap((x, i) => (i ? [", ", x] : [x]));
