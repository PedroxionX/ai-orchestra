// A step as a prompt: which one, what it also carries and the exact text that gets copied. The three views use it.
import { ArrowRight, BookOpen, Check, ChevronDown, CircleHelp, Copy, MessageSquareText, X } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { Code } from "@/components/IssueList";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useCore } from "@/lib/core";
import { copy, type Loaded, useLoaded } from "@/lib/hooks";
import { purposeIcon, purposeOrder } from "@/notebook/purpose";
import { ExactText } from "@/notebook/Result";
import type { PieceView } from "@/types/PieceView";
import type { PreparedStep } from "@/types/PreparedStep";
import type { Spec } from "@/types/Spec";
import type { SpecKit } from "@/types/SpecKit";
import type { SpecStep } from "@/types/SpecStep";
import type { SpecsView } from "@/types/SpecsView";
import type { Comments } from "./comments";
import { type At, type Choice, choiceKey, commentsOn, documentOf, formName, goes, missing, nameToFix, NO_CHOICE, ROLES, stepOf, stepsFor } from "./specs";

/** What was chosen for each spec, while the project is open. */
export interface Choices {
  all: Readonly<Record<string, Choice>>;
  change: (key: string, next: Partial<Choice>) => void;
}

export interface Preparing {
  view: SpecsView;
  kit: SpecKit;
  /** `null` for a new one. */
  spec: Spec | null;
  step: SpecStep | null;
  choice: Choice;
  change: (next: Partial<Choice>) => void;
  /** The document to correct with its comments, instead of taking a step. */
  fix: string | null;
  /** How many of its comments don't go: their line changed. */
  leftOut: number;
  /** What has to be said before there is a text. */
  lacks: ReturnType<typeof missing> | "comments";
  made: Loaded<PreparedStep>;
  /** The ones that can be used, from the notebook. */
  pieces: PieceView[];
  onNotebook: (made: PreparedStep) => void;
  onNotice: (text: string) => void;
}

/** What was written for a new spec goes only with that step: in the others it is not in sight. */
export function usePreparing({ view, kit, spec, choices, comments, fix = null, ...rest }: Pick<Preparing, "view" | "kit" | "spec" | "pieces" | "onNotebook" | "onNotice"> & { choices: Choices; comments: Comments; fix?: string | null }): Preparing {
  const core = useCore();
  const key = choiceKey(kit, spec);
  const choice = choices.all[key] ?? NO_CHOICE;
  const step = stepOf(spec, choice);
  const said = fix === null ? [] : commentsOn(comments.all, fix);
  const leftOut = said.filter((c) => !goes(c)).length;
  const lacks = fix === null ? missing(kit, step, choice) : leftOut < said.length ? null : "comments";
  const load = async () => {
    if (lacks) return null;
    if (fix !== null) return core.prepareFix({ path: fix, pieces: [...choice.pieces] });
    return step && core.prepareStep({ kit: kit.folder, spec: spec?.folder ?? null, step, ask: step === "specify" ? choice.ask : "", pieces: [...choice.pieces], agent: choice.agent });
  };
  const made = useLoaded(load, fix === null ? key : `fix ${fix}`, [view, choice, rest.pieces, fix && comments.all]);
  return { ...rest, view, kit, spec, step, choice, fix, leftOut, lacks, made: lacks ? NOTHING : (made as Loaded<PreparedStep>), change: (next) => choices.change(key, next) };
}
const NOTHING: Loaded<PreparedStep> = { data: null, error: null };

/** Which step it is and why, and how to choose another. With `asked`, what they want is written somewhere else. */
export function StepHead({ of, asked, onAt }: { of: Preparing; asked?: boolean; onAt: (at: At) => void }) {
  const { view, spec, step, change } = of;
  const known = view.steps.find((s) => s.step === step);
  const next = spec !== null && step === spec.step;
  const Icon = step ? ArrowRight : CircleHelp;
  const left = next && spec ? ROLES.map(([r]) => documentOf(spec, r)).find((d) => d && d.state !== "written") : undefined;
  return (
    <header className={`spec-why ${step ? "" : "unknown"}`}>
      <div className="flex items-center gap-2">
        <small className="flex-1">{spec === null ? (step === "constitution" ? "De todo el proyecto" : "Nueva spec") : next || step === null ? "Siguiente paso" : "Otro paso"}</small>
        <DropdownMenu>
          <DropdownMenuTrigger className="btn plain small">{step === null ? "Escoger el paso" : "Otro paso"}<ChevronDown className="size-3.5" /></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-[330px]">
            {stepsFor(view, spec).map((s) => (
              <DropdownMenuItem key={s.step} className="block" aria-current={s.step === step || undefined} onSelect={() => change({ step: s.step === spec?.step ? null : s.step })}>
                <b className="flex items-center gap-1.5 font-semibold">{s.name}{s.step === step && <Check className="size-3.5" />}{spec && s.step === spec.step && <small className="font-normal">Es el que sigue</small>}</b><small>{s.about}</small>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <h2 className="title"><Icon aria-hidden />{known?.name ?? spec?.step_name}</h2>
      <p>{next || !known ? <Code text={spec?.reason ?? ""} /> : known.about}</p>
      {left && spec && <button type="button" className="spec-link" onClick={() => onAt({ spec: spec.folder, doc: left.path, line: null })}>Ver {left.path.slice(spec.folder.length + 1)}</button>}
      {step === "specify" && !asked && <Ask of={of} />}
    </header>
  );
}

/** Which document is corrected. `onBack` goes to the next step, if there is no other way to it. */
export function FixHead({ of: { view, fix, leftOut, lacks }, onBack }: { of: Preparing; onBack?: () => void }) {
  if (fix === null) return null;
  const name = nameToFix(view, fix);
  const role = view.kits.flatMap((k) => k.specs).flatMap((s) => s.documents).find((d) => d.path === fix)?.role;
  return (
    <header className="spec-why">
      <div className="flex items-center gap-2"><small className="flex-1">Con tus comentarios</small>{onBack && <button type="button" className="btn plain small" onClick={onBack}>Ver el siguiente paso</button>}</div>
      <h2 className="title"><MessageSquareText aria-hidden />Corregir {name}</h2>
      <p>{role ? "Conviene hacerlo antes del siguiente paso, que sale de este documento." : "Cada comentario va con lo que dice su línea."}</p>
      {leftOut > 0 && !lacks && <p className="left-out">{leftOut === 1 ? "Un comentario no va, porque su línea cambió." : `${leftOut} comentarios no van, porque su línea cambió.`} {leftOut === 1 ? "Está" : "Están"} arriba del documento.</p>}
    </header>
  );
}

/** What a spec starts from. */
export function Ask({ of: { choice, change }, rows = 4 }: { of: Pick<Preparing, "choice" | "change">; rows?: number }) {
  return (
    <label className="spec-ask"><b>¿Qué quieres construir?</b>
      <textarea className="field selectable" rows={rows} value={choice.ask} placeholder="Por ejemplo: que el mostrador vea qué falta por entregar" onChange={(e) => change({ ask: e.target.value })} />
    </label>
  );
}

const LACKS = { comments: "Estos comentarios esperan, porque su línea cambió. Di arriba del documento si siguen haciendo falta.", step: "Escoge un paso y aquí sale el texto.", ask: "Escribe qué quieres construir y aquí sale el texto.", agent: "Este proyecto no dice con qué agente usa Spec Kit. Escoge el tuyo y aquí sale el texto." };

/** Who it is for: each agent writes the commands in its own way. */
function Agent({ of: { view, kit, choice, change, step } }: { of: Preparing }) {
  const start = choice.agent ?? kit.form;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={start ? "btn plain small" : "btn small"} title="Cada agente escribe los comandos a su manera">{start ? formName(view, start) : "Escoger agente"}<ChevronDown className="size-3.5" /></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[70vh] w-[330px] overflow-y-auto">
        {view.forms.map((f) => (
          <DropdownMenuItem key={f.start} className="block" aria-current={f.start === start || undefined} onSelect={() => change({ agent: f.start === kit.form ? null : f.start })}>
            <b className="flex items-center gap-1.5"><code>{f.start}{step ?? "plan"}</code>{f.start === start && <Check className="size-3.5" />}</b><small>{f.agents.join(", ")}</small>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The exact text, or what is missing to have it. */
export function StepText({ of, children }: { of: Preparing; children?: (made: PreparedStep) => ReactNode }) {
  const { lacks, made: { data, error } } = of;
  const wrong = data ? [...data.preview.errors, ...data.preview.blocks.flatMap((b) => b.errors)] : [];
  return (
    <section className="spec-made">
      <h3 className="heading"><span>Lo que recibe el agente</span>{of.fix === null && <Agent of={of} />}</h3>
      {lacks && <p className="text-soft">{LACKS[lacks]}</p>}
      {error && <p className="text-error" role="alert">{error}</p>}
      {wrong.map((e, n) => <p key={n} className="mb-2 rounded-[9px] bg-error-soft px-3 py-2 text-[13px] text-error"><Code text={`${e.message} ${e.fix}`} /></p>)}
      {data && (children ? children(data) : <ExactText preview={data.preview} />)}
    </section>
  );
}

export function StepButtons({ of: { made: { data }, onNotebook, onNotice } }: { of: Preparing }) {
  const text = data?.preview.text ?? null;
  const take = async () => {
    if (text !== null) onNotice((await copy(text)) ? "Copiado. Pégalo en tu agente." : "No pude copiar el texto.");
  };
  return (
    <div className="spec-go">
      <button type="button" className="btn primary" disabled={text === null} onClick={() => void take()}><Copy className="size-4" />Copiar</button>
      {/* A piece that lacks something is completed there. */}
      <button type="button" className="btn" disabled={!data || data.preview.errors.length > 0} onClick={() => data && onNotebook(data)}><BookOpen className="size-4" />Ajustar en el Cuaderno</button>
    </div>
  );
}

const sorted = (pieces: PieceView[]) => [...pieces].sort((a, b) => purposeOrder(a.purpose) - purposeOrder(b.purpose) || a.name.localeCompare(b.name));
const toggle = ({ choice, change }: Preparing, name: string) => change({ pieces: choice.pieces.includes(name) ? choice.pieces.filter((n) => n !== name) : [...choice.pieces, name] });

/** All of them, with what each one is for. */
export function PieceToggles({ of }: { of: Preparing }) {
  const list = useMemo(() => sorted(of.pieces), [of.pieces]);
  if (!list.length) return <p className="text-soft">No hay ninguna que se pueda usar.</p>;
  return (
    <div className="spec-toggles">
      {list.map((p) => {
        const on = of.choice.pieces.includes(p.name);
        return <button type="button" key={p.name} data-purpose={p.purpose ?? ""} aria-pressed={on} title={p.description} onClick={() => toggle(of, p.name)}><i>{on && <Check />}</i><b>{p.name}</b><small>{p.description}</small></button>;
      })}
    </div>
  );
}

/** Only their names, to choose with little room. */
export function PieceChips({ of }: { of: Preparing }) {
  const list = useMemo(() => sorted(of.pieces), [of.pieces]);
  return (
    <div className="flex flex-wrap gap-1.5">
      {list.map((p) => {
        const Icon = purposeIcon(p.purpose);
        return <button type="button" key={p.name} className="choice purpose-choice" data-purpose={p.purpose ?? ""} aria-pressed={of.choice.pieces.includes(p.name)} title={p.description} onClick={() => toggle(of, p.name)}><Icon className="size-[15px]" />{p.name}</button>;
      })}
    </div>
  );
}

/** The chosen ones, and a list to add more. */
export function PiecePicked({ of }: { of: Preparing }) {
  const [adding, setAdding] = useState(false);
  return (
    <>
      <div className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
          {of.choice.pieces.length ? of.choice.pieces.map((name) => {
            const purpose = of.pieces.find((p) => p.name === name)?.purpose ?? null;
            const Icon = purposeIcon(purpose);
            return <span key={name} className="tag spec-picked" data-purpose={purpose ?? ""}><Icon />{name}<button type="button" title="Quitar" aria-label={`Quitar ${name}`} onClick={() => toggle(of, name)}><X /></button></span>;
          }) : <h3 className="heading">Piezas</h3>}
        </div>
        <button type="button" className="btn small" aria-expanded={adding} onClick={() => setAdding(!adding)}>{adding ? "Listo" : "Agregar"}</button>
      </div>
      {adding && <div className="spec-adding"><PieceToggles of={of} /></div>}
    </>
  );
}
