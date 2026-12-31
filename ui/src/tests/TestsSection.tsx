// How the tests came out, in two views of the same, and what is built with them. Nothing runs here: it reads the reports that were saved.
import { FileCode, FlaskConical, History, Route } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Code } from "@/components/IssueList";
import { useCore } from "@/lib/core";
import { useLatest } from "@/lib/latest";
import { useRoom } from "@/lib/room";
import type { NewTddChange } from "@/types/NewTddChange";
import type { TestsState } from "@/types/TestsState";
import { CodeMap } from "./CodeMap";
import { Panel } from "./Panel";
import type { PanelProps } from "./parts";
import { Runs } from "./Runs";
import { Tdd } from "./Tdd.tsx";
import type { Bench } from "./tdd";
import { headline, type Pick, settle, stageOf } from "./tests";

type Look = "runs" | "code" | "tdd";
const LOOKS: readonly [Look, string, typeof History][] = [["runs", "Corridas", History], ["code", "Código", FileCode], ["tdd", "TDD", Route]];

/** Which view it is and what was picked: coming back, or going to the other view, finds the same. */
export interface Tests {
  state: TestsState | null;
  pick: Pick | null;
  onPick: (pick: Pick | null) => void;
  look: Look | null;
  onLook: (look: Look) => void;
  open: ReadonlySet<string>;
  onToggle: (id: string) => void;
  chosen: string[] | null;
  onChosen: (names: string[]) => void;
  /** What is open in TDD, and what is being written there. */
  bench: Bench;
  onBench: (bench: Bench) => void;
  draft: NewTddChange;
  onDraft: (draft: NewTddChange) => void;
  reload: () => Promise<void>;
}

/** Reading the runs of a big project takes a while: it is only done while the section is on screen. */
export function useTests(version: unknown, on: boolean, onNotice: (text: string) => void): Tests {
  const core = useCore();
  const last = useRef<TestsState | null>(null);
  const read = useCallback(async () => (on ? (last.current = await core.tests()) : last.current), [core, on]);
  const { value: state, reload } = useLatest(read, version, onNotice);
  const [pick, onPick] = useState<Pick | null>(null);
  const [look, onLook] = useState<Look | null>(null);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [chosen, onChosen] = useState<string[] | null>(null);
  const [bench, onBench] = useState<Bench>({ at: "all" });
  const [draft, onDraft] = useState<NewTddChange>({ kind: "new", text: "" });
  const onToggle = useCallback((id: string) => setOpen((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; }), []);
  // With a single run there is no history yet. It is decided once: a new run doesn't take anybody away from where they are.
  if (state && look === null) onLook(state.view.suites.some((s) => s.runs.length > 1) ? "runs" : "code");
  return { state, pick, onPick, look, onLook, open, onToggle, chosen, onChosen, bench, onBench, draft, onDraft, reload };
}

/** `version` changes when the notebook may have. */
export function TestsSection({ tests, version, run, ...rest }: { tests: Tests; version: unknown; run: ReactNode } & { [K in "project" | "onOpenFile" | "onNotice" | "onNotebook"]: PanelProps[K] }) {
  const core = useCore();
  const { width } = useRoom();
  const { state, look, onLook, onPick, open, onToggle, chosen, onChosen, bench, onBench, draft, onDraft, reload } = tests;
  const { value: notebook } = useLatest(core.notebook, version, rest.onNotice);
  const pieces = useMemo(() => notebook?.view.pieces.filter((p) => !p.overridden && !p.errors.length) ?? null, [notebook]);
  const tdd = look === "tdd";
  const close = !tdd && tests.pick !== null && tests.pick.kind !== "test";
  const leave = tdd && bench.at !== "all";
  useEffect(() => {
    if (!close && !leave) return;
    const back = () => (leave ? onBench({ at: "all" }) : onPick(null));
    const keys = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[role=dialog], [role=menu]")) back(); };
    addEventListener("keydown", keys);
    return () => removeEventListener("keydown", keys);
  }, [close, leave, onPick, onBench]);
  if (!state) return <div className="spec-section"><p className="test-wait" role="status">Leyendo las corridas…</p></div>;
  const pick = settle(state.view, tests.pick, (p) => rest.project.files.has(p));
  const side = width > 1900 ? 540 : width > 1240 ? 430 : 360;
  const shared = { project: rest.project, state, pick, onPick, open, onToggle, run };
  const goToBench = (to: Bench) => { onBench(to); onLook("tdd"); };
  const asking = { ...rest, runs: run !== null, state, pieces, chosen, onChosen, onBench: goToBench };
  const none = stageOf(state.view) === "none";
  const [title, note] = headline(state.view);
  return (
    <div className="spec-section">
      {tdd ? <Tdd {...asking} {...{ bench, draft, onDraft, reload }} onPick={(p) => { onPick(p); onLook("runs"); }} width={width - 32} /> : <div className="test-desk" style={{ gridTemplateColumns: `minmax(0, 1fr) ${side}px` }}>
        {none ? <section className="sheet test-blank"><FlaskConical aria-hidden /><h1 className="title">{title}</h1><p><Code text={`${note} Si las tuyas se llaman de otra forma, dilo en \`.ai-orchestra/ajustes.toml\`.`} /></p>{run}</section>
          : look === "runs" ? <Runs {...shared} width={width - 32 - 20 - side} /> : <CodeMap {...shared} />}
        <Panel {...asking} {...{ pick, onPick }} onClose={close ? () => onPick(null) : null} />
      </div>}
      <nav className="glass bar spec-dock" aria-label="Vistas de las pruebas">
        {/* Going to TDD, or back to it, starts from all of them. */}
        {LOOKS.map(([id, name, Icon]) => <button type="button" key={id} className="nav" aria-pressed={id === look} onClick={() => { if (tdd || id === "tdd") onBench({ at: "all" }); onLook(id); }}><Icon className="size-4" />{name}</button>)}
      </nav>
    </div>
  );
}
