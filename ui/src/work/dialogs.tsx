// What is asked over the section: the states, the prompt of a card, what to link and how a sprint ends.
import { ArrowDown, ArrowUp, BookOpen, Bot, Copy, Monitor, Plus, User, X } from "lucide-react";
import { type FormEvent, type InputHTMLAttributes, useMemo, useState } from "react";
import { Command, CommandDialog, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Switch } from "@/components/ui/switch";
import { copy, useLoaded } from "@/lib/hooks";
import { plural } from "@/lib/look";
import { plain, wordsOf } from "@/lib/words";
import { Frame } from "@/notebook/dialogs";
import { ExactText } from "@/notebook/Result";
import type { PreparedStep } from "@/types/PreparedStep";
import type { WorkBoard } from "@/types/WorkBoard";
import type { WorkCard } from "@/types/WorkCard";
import type { WorkLinkKind } from "@/types/WorkLinkKind";
import type { WorkOptions } from "@/types/WorkOptions";
import type { WorkState } from "@/types/WorkState";
import { Ring } from "./cards";
import type { Ready } from "./ready";
import { LINK_ICONS } from "./Sheet";
import { accepted, doneOf, nameOf, reordered, roleOf } from "./work";

const OPTIONS: readonly [keyof WorkOptions, string, string][] = [
  ["sprints", "Sprints", "Un periodo con su objetivo. Apagado, el trabajo es un flujo continuo."], ["points", "Puntos", "Qué tan grande es cada tarjeta."],
  ["limits", "Límite por estado", "Avisa si se juntan de más. No impide mover."], ["progress", "Avance por épica", "Cuántas van hechas."],
];

/** What is being typed is saved when it is done, not at each letter. */
function Late({ value, onDone, ...rest }: { value: string; onDone: (v: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const [typed, setTyped] = useState<string | null>(null);
  const done = () => { if (typed !== null && typed !== value) onDone(typed); setTyped(null); };
  return <input {...rest} value={typed ?? value} onChange={(e) => setTyped(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); done(); } }} />;
}

export function StatesDialog({ w, onClose }: { w: Ready; onClose: () => void }) {
  const { board } = w;
  const [added, setAdded] = useState("");
  const save = (next: (b: WorkBoard) => WorkBoard, words?: string) => void w.acts.board(next, words);
  const one = (id: string, change: Partial<WorkState>) => save((b) => ({ ...b, states: b.states.map((s) => (s.id === id ? { ...s, ...change } : s)) }));
  const move = (id: string, by: number) => save((b) => { const at = b.states.findIndex((s) => s.id === id); return { ...b, states: reordered(b.states, at, at + by) }; });
  const remove = (s: WorkState, at: number) => {
    const count = accepted(w.view).filter((c) => c.state === s.id).length;
    const next = board.states[at === 0 ? 1 : at - 1]!;
    save((b) => ({ ...b, states: b.states.filter((x) => x.id !== s.id) }), `Se quitó «${s.name}»${count ? `. ${plural(count, "tarjeta pasó", "tarjetas pasaron")} a «${next.name}»` : ""}.`);
  };
  const add = (e: FormEvent) => {
    e.preventDefault();
    const name = added.trim();
    if (!name) return;
    save((b) => ({ ...b, states: b.states.toSpliced(-1, 0, { id: "", name, limit: null }) }));
    setAdded("");
  };
  return (
    <Frame title="Estados" note="Son las columnas cuando agrupas por estado. Cámbiales el nombre, el orden o agrega otros. Dos papeles siempre tienen lugar: hasta dónde llega un agente y qué es lo terminado." wide onClose={onClose}>
      <div className="wk-dialog">
        <ol className="wk-states">
          {board.states.map((s, i) => {
            const role = roleOf(board, s.id);
            const last = i === board.states.length - 1;
            return (
              <li key={s.id}><Ring board={board} of={s.id} />
                <Late className="field" value={s.name} aria-label={`Nombre del estado ${i + 1}`} onDone={(name) => { if (name.trim()) one(s.id, { name: name.trim() }); }} />
                {board.options.limits && !last && <Late className="field limit" type="number" min={1} value={s.limit?.toString() ?? ""} placeholder="Sin límite" aria-label={`Límite de ${s.name}`} onDone={(v) => one(s.id, { limit: Number(v) >= 1 ? Math.floor(Number(v)) : null })} />}
                <span className="wk-role">{role === "done" ? <><User aria-hidden />Terminado: solo tú</> : role === "reach" ? <><Bot aria-hidden />Hasta aquí llega un agente</> : <button type="button" className="wk-link" onClick={() => save((b) => ({ ...b, reach: s.id }))}>Que un agente llegue hasta aquí</button>}</span>
                <button type="button" className="icon-btn" aria-label={`Mover ${s.name} antes`} disabled={i === 0 || last} onClick={() => move(s.id, -1)}><ArrowUp className="size-4" /></button>
                <button type="button" className="icon-btn" aria-label={`Mover ${s.name} después`} disabled={i >= board.states.length - 2} onClick={() => move(s.id, 1)}><ArrowDown className="size-4" /></button>
                <button type="button" className="icon-btn" aria-label={`Quitar ${s.name}`} title={role ? "Tiene un papel: dáselo antes a otro" : "Quitar: sus tarjetas pasan al de antes"} disabled={role !== null} onClick={() => remove(s, i)}><X className="size-4" /></button>
              </li>
            );
          })}
        </ol>
        <form className="wk-add" onSubmit={add}><Plus aria-hidden /><input value={added} placeholder="Agregar un estado" aria-label="Agregar un estado" autoComplete="off" onChange={(e) => setAdded(e.target.value)} /></form>
        <h3 className="heading">Opcional</h3>
        <ul className="wk-options">
          {OPTIONS.map(([id, name, about]) => <li key={id}><label htmlFor={`wk-${id}`}><b>{name}</b><small>{about}</small></label><Switch id={`wk-${id}`} checked={board.options[id]} onCheckedChange={(on) => save((b) => ({ ...b, options: { ...b.options, [id]: on } }))} /></li>)}
        </ul>
        {!w.view.travels && <p className="wk-here"><Monitor aria-hidden />El proyecto no tiene <code>.ai-orchestra/</code>. Trabajo se guarda en esta computadora y se muda ahí cuando la tenga.</p>}
      </div>
      <div className="flex justify-end pt-3"><button type="button" className="btn primary" onClick={onClose}>Listo</button></div>
    </Frame>
  );
}

/** The exact text, before taking it. */
export function PromptDialog({ w, card, onNotebook, onNotice, onClose }: { w: Ready; card: WorkCard; onNotebook: (made: PreparedStep) => void; onNotice: (text: string) => void; onClose: () => void }) {
  const { data, error } = useLoaded(() => w.acts.prompt(card.id), card.id, []);
  const text = data?.preview.text;
  const take = async () => {
    if (!text) return;
    const done = await copy(text);
    onClose();
    onNotice(done ? "Copiado. La tarjeta sigue donde estaba." : "No se pudo copiar. Selecciona el texto y cópialo a mano.");
  };
  return (
    <Frame title={`Copiar ${nameOf(card)} como prompt`} note="Esto recibe tu agente. Copiarlo no mueve la tarjeta." wide onClose={onClose}>
      <div className="wk-prompt" tabIndex={0} role="region" aria-label="El texto del prompt">{error ? <p className="text-error" role="alert">{error}</p> : data ? <ExactText preview={data.preview} /> : <p role="status">Preparando…</p>}</div>
      <div className="flex flex-wrap justify-end gap-2 pt-3">
        <button type="button" className="btn plain" onClick={onClose}>Cerrar</button>
        <button type="button" className="btn" disabled={!data} onClick={() => { if (data) { onClose(); onNotebook(data); } }}><BookOpen className="size-4" />Abrir en el Cuaderno</button>
        <button type="button" className="btn primary" disabled={!text} autoFocus onClick={() => void take()}><Copy className="size-4" />Copiar</button>
      </div>
    </Frame>
  );
}

const PICK: Record<WorkLinkKind, { title: string; none: string }> = {
  prompt: { title: "Enlazar un prompt", none: "No hay prompts en el Cuaderno de este proyecto." }, spec: { title: "Enlazar una spec", none: "Este proyecto no tiene specs." },
  mockup: { title: "Enlazar un mockup", none: "Este proyecto no tiene mockups." }, tdd: { title: "Enlazar un cambio de TDD", none: "Este proyecto no tiene cambios de TDD." },
  commit: { title: "Enlazar un commit", none: "No encontré commits hechos en esta computadora. Si sabes su número, escríbelo." },
};

export function LinkDialog({ w, card, kind, onClose }: { w: Ready; card: WorkCard; kind: WorkLinkKind; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const { title, none } = PICK[kind];
  const Icon = LINK_ICONS[kind];
  const free = useMemo(() => w.targets?.filter((t) => t.kind === kind && !card.text.links.some((l) => l.kind === kind && l.to === t.to)) ?? [], [w.targets, kind, card]);
  const words = wordsOf(query);
  const found = free.filter((t) => words.every((x) => plain(`${t.title} ${t.to}`).includes(x))).sort((a, b) => Number(a.old) - Number(b.old)).slice(0, 60);
  const typed = query.trim().toLowerCase();
  const own = kind === "commit" && /^[0-9a-f]{7,40}$/.test(typed) && !found.length ? typed : null;
  const pick = (to: string) => {
    w.cards.write(card.id, { links: [...card.text.links, { kind, to }] });
    onClose();
  };
  return (
    <CommandDialog open onOpenChange={(open) => !open && onClose()} title={title} description="Solo se guarda el enlace: no se copia ni cambia." showCloseButton={false} className="top-[18%] translate-y-0 sm:max-w-[600px]">
      <Command shouldFilter={false}>
        <CommandInput value={query} onValueChange={setQuery} placeholder={title} />
        <CommandList>
          <CommandEmpty>{w.targets === null ? "Buscando…" : free.length ? "Nada con ese nombre." : none}</CommandEmpty>
          {own && <CommandItem value={own} onSelect={() => pick(own)}><Icon className="size-4 shrink-0" /><span>Enlazar <code>{own}</code></span></CommandItem>}
          {found.map((t) => (
            <CommandItem key={t.to} value={t.to} onSelect={() => pick(t.to)}><Icon className="size-4 shrink-0" />
              <span className="min-w-0"><span className="block">{t.title}</span><small className="ellipsis block">{kind === "commit" ? t.to.slice(0, 7) : t.to}{t.tasks && `, ${t.tasks[0]} de ${t.tasks[1]} tareas`}{t.old && ". Ya no se usa"}</small></span>
            </CommandItem>
          ))}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}

export function SprintDialog({ w, onClose }: { w: Ready; onClose: () => void }) {
  const { sprint } = w.view;
  const left = w.all.filter((c) => c.state !== null && c.state !== doneOf(w.board)).length;
  if (!sprint) return null;
  const end = (backlog: boolean) => { onClose(); void w.acts.endSprint(backlog, sprint.name); };
  return (
    <Frame title={`Terminar ${sprint.name}`} note={left ? `${left === 1 ? "Queda una tarjeta" : `Quedan ${left} tarjetas`} sin terminar. ¿Dónde ${left === 1 ? "sigue" : "siguen"}?` : "Todo quedó terminado."} onClose={onClose}>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="btn plain" onClick={onClose}>Cancelar</button>
        {left > 0 && <button type="button" className="btn" onClick={() => end(true)}>{left === 1 ? "Regresarla" : "Regresarlas"} al backlog</button>}
        <button type="button" className="btn primary" autoFocus onClick={() => end(false)}>{left === 0 ? "Terminar" : left === 1 ? "Dejarla en el tablero" : "Dejarlas en el tablero"}</button>
      </div>
    </Frame>
  );
}

export function EpicDialog({ w, onClose }: { w: Ready; onClose: () => void }) {
  const [title, setTitle] = useState("");
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onClose();
    void w.acts.addEpic(title.trim());
  };
  return (
    <Frame title="Nueva épica" note="Junta varias HU del mismo tema." onClose={onClose}>
      <form onSubmit={add}>
        <input className="field mb-4" autoFocus value={title} placeholder="Avisos al cliente" aria-label="Nombre de la épica" onChange={(e) => setTitle(e.target.value)} />
        <div className="flex justify-end gap-2"><button type="button" className="btn plain" onClick={onClose}>Cancelar</button><button type="submit" className="btn primary" disabled={!title.trim()}>Crear</button></div>
      </form>
    </Frame>
  );
}
