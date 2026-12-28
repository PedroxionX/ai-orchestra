// What was made with Spec Kit, in three views of the same. Everything comes from its files, and nothing is written in them.
import { BookOpen, ClipboardCheck, Layers, Route } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Code } from "@/components/IssueList";
import { Section } from "@/components/Inspector";
import { useCore } from "@/lib/core";
import { useLatest } from "@/lib/latest";
import { plural } from "@/lib/look";
import type { PieceView } from "@/types/PieceView";
import type { SyncStatus } from "@/types/SyncStatus";
import { specsMissing } from "@/sync/sync";
import type { SpecsView } from "@/types/SpecsView";
import { Board } from "./Board";
import { type Comments, useComments } from "./comments";
import { List } from "./List";
import { Tip, type ViewProps } from "./parts";
import type { Choices } from "./prepare";
import { SideBySide } from "./SideBySide";
import { allSpecs, type At, type Choice, goTo, NO_CHOICE, NOWHERE, shelves, specOf, STAGES } from "./specs";

type Look = "board" | "list" | "side";
const LOOKS: readonly [Look, string, typeof Route][] = [["board", "Recorrido", Route], ["list", "Lista", Layers], ["side", "Lado a lado", BookOpen]];

/** Which view it is and where it was: coming back finds the same. */
export interface Specs {
  /** `null` if there is nothing to show. */
  view: SpecsView | null;
  at: At;
  onAt: (at: At) => void;
  look: Look;
  onLook: (look: Look) => void;
  /** The folder of the last spec that was opened. */
  last: string | null;
  choices: Choices;
  comments: Comments;
}

/** Turned off, nothing is asked for. */
export function useSpecs(version: unknown, on: boolean, onNotice: (text: string) => void): Specs {
  const core = useCore();
  const read = useCallback(async () => (on ? core.specs() : null), [core, on]);
  const { value } = useLatest(read, version, onNotice);
  const [at, setAt] = useState<At>(NOWHERE);
  const [look, onLook] = useState<Look>("board");
  const [last, setLast] = useState<string | null>(null);
  const onAt = useCallback((next: At) => {
    setAt(next);
    if (next.spec !== null) setLast(next.spec);
  }, []);
  const [all, setAll] = useState<Choices["all"]>({});
  const change = useCallback((key: string, next: Partial<Choice>) => setAll((a) => ({ ...a, [key]: { ...(a[key] ?? NO_CHOICE), ...next } })), []);
  const view = on && value?.kits.length ? value : null;
  const comments = useComments(version, view !== null, onNotice);
  return { view, at, onAt, look, onLook, last, choices: { all, change }, comments };
}

const NO_PIECES: PieceView[] = [];

/** `version` changes when the notebook may have. */
export function SpecsSection({ git, specs, view, version, ...rest }: { git: SyncStatus | null; specs: Specs; version: unknown } & Omit<ViewProps, "spec" | "at" | "onAt" | "choices" | "comments" | "pieces">) {
  const core = useCore();
  const { at, onAt, look, onLook, choices, comments } = specs;
  const { value: notebook } = useLatest(core.notebook, version, rest.onNotice);
  // One with mistakes gives no text: it is not offered.
  const pieces = useMemo(() => notebook?.view.pieces.filter((p) => !p.overridden && !p.errors.length) ?? NO_PIECES, [notebook]);
  const find = (folder: string | null) => allSpecs(view).find((s) => s.folder === folder) ?? null;
  const spec = find(at.spec);
  // It may have been deleted outside the app.
  const props = { ...rest, view, spec, at: at.spec !== null && !spec ? NOWHERE : at, onAt, choices, comments, pieces };
  return (
    <div className="spec-section" data-warned={git?.specs ? "" : undefined}>
      {git?.specs && <div className="spec-here"><Tip>{specsMissing(git.specs, git.branch).map((x) => <span key={x.todo}><code>{x.folders}</code>. {x.todo} </span>)}Hasta entonces, no llega a tus otras computadoras.</Tip></div>}
      <div className="spec-views">{look === "board" ? <Board {...props} /> : look === "list" ? <List {...props} /> : <SideBySide {...props} last={find(specs.last)} />}</div>
      <nav className="glass bar spec-dock" aria-label="Vistas de las specs">
        {LOOKS.map(([id, name, Icon]) => <button type="button" key={id} className="nav" aria-pressed={id === look} onClick={() => onLook(id)}><Icon className="size-4" />{name}</button>)}
      </nav>
    </div>
  );
}

/** What the panel of the project says of a spec, or of a folder that has them. */
export function SpecNote({ view, path, onGo }: { view: SpecsView; path: string; onGo: (at: At) => void }) {
  const spec = path ? specOf(view, path) : null;
  if (spec) {
    return (
      <Section title={spec.folder === path ? "Es una spec" : "Es de una spec"}>
        <p><b>{spec.key} {spec.name}</b></p>
        <p className="mt-0.5 mb-2 text-soft"><Code text={spec.reason} /></p>
        <button type="button" className="btn" onClick={() => onGo(spec.folder === path ? goTo(spec) : { spec: spec.folder, doc: path, line: null })}><ClipboardCheck className="size-4" />Abrir la spec</button>
      </Section>
    );
  }
  const has = (p: string) => p === path || p.startsWith(path ? `${path}/` : "");
  const kits = view.kits.filter((k) => k.folder === path || k.loose.some(has) || k.specs.some((s) => has(s.folder)) || (k.constitution && has(k.constitution.path)));
  if (!kits.length) return null;
  const count = kits.reduce((sum, k) => sum + k.specs.length, 0);
  const stages = kits.flatMap(shelves).reduce((map, [stage, list]) => map.set(stage, (map.get(stage) ?? 0) + list.length), new Map<keyof typeof STAGES, number>());
  return (
    <Section title="Usa Spec Kit">
      <p className="text-soft">{count ? `${plural(count, "spec")}. ${[...stages].map(([s, n]) => `${STAGES[s]}: ${n}`).join(". ")}.` : "Todavía no tiene specs."}</p>
      {kits.some((k) => k.constitution?.state === "template") && <Tip>Su constitución sigue sin llenar.</Tip>}
      <button type="button" className="btn mt-2" onClick={() => onGo(NOWHERE)}><ClipboardCheck className="size-4" />Ver las specs</button>
    </Section>
  );
}
