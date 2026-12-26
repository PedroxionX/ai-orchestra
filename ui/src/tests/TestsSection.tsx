// How the tests came out, in two views of the same. The app never runs them: it reads the reports that were saved.
import { FileCode, FlaskConical, History } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Code } from "@/components/IssueList";
import { useCore } from "@/lib/core";
import { useLatest } from "@/lib/latest";
import { useRoom } from "@/lib/room";
import type { TestsState } from "@/types/TestsState";
import { CodeMap } from "./CodeMap";
import { Panel } from "./Panel";
import type { PanelProps } from "./parts";
import { Runs } from "./Runs";
import { headline, type Pick, settle, stageOf } from "./tests";

type Look = "runs" | "code";
const LOOKS: readonly [Look, string, typeof History][] = [["runs", "Corridas", History], ["code", "Código", FileCode]];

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
}

/** Reading the runs of a big project takes a while: it is only done while the section is on screen. */
export function useTests(version: unknown, on: boolean, onNotice: (text: string) => void): Tests {
  const core = useCore();
  const last = useRef<TestsState | null>(null);
  const read = useCallback(async () => (on ? (last.current = await core.tests()) : last.current), [core, on]);
  const { value: state } = useLatest(read, version, onNotice);
  const [pick, onPick] = useState<Pick | null>(null);
  const [look, onLook] = useState<Look | null>(null);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [chosen, onChosen] = useState<string[] | null>(null);
  const onToggle = useCallback((id: string) => setOpen((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; }), []);
  // With a single run there is no history yet. It is decided once: a new run doesn't take anybody away from where they are.
  if (state && look === null) onLook(state.view.suites.some((s) => s.runs.length > 1) ? "runs" : "code");
  return { state, pick, onPick, look, onLook, open, onToggle, chosen, onChosen };
}

/** `version` changes when the notebook may have. */
export function TestsSection({ tests, version, ...rest }: { tests: Tests; version: unknown } & { [K in "project" | "onOpenFile" | "onNotice" | "onNotebook"]: PanelProps[K] }) {
  const core = useCore();
  const { width } = useRoom();
  const { state, look, onLook, onPick, open, onToggle, chosen, onChosen } = tests;
  const { value: notebook } = useLatest(core.notebook, version, rest.onNotice);
  const pieces = useMemo(() => notebook?.view.pieces.filter((p) => !p.overridden && !p.errors.length) ?? null, [notebook]);
  const close = tests.pick !== null && tests.pick.kind !== "test";
  useEffect(() => {
    if (!close) return;
    const keys = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[role=dialog], [role=menu]")) onPick(null); };
    addEventListener("keydown", keys);
    return () => removeEventListener("keydown", keys);
  }, [close, onPick]);
  if (!state) return <div className="spec-section"><p className="test-wait" role="status">Leyendo las corridas…</p></div>;
  const pick = settle(state.view, tests.pick, (p) => rest.project.files.has(p));
  const side = width > 1900 ? 540 : width > 1240 ? 430 : 360;
  const shared = { project: rest.project, state, pick, onPick, open, onToggle };
  const none = stageOf(state.view) === "none";
  const [title, note] = headline(state.view);
  return (
    <div className="spec-section">
      <div className="test-desk" style={{ gridTemplateColumns: `minmax(0, 1fr) ${side}px` }}>
        {none ? <section className="sheet test-blank"><FlaskConical aria-hidden /><h1 className="title">{title}</h1><p><Code text={`${note} Si las tuyas se llaman de otra forma, dilo en \`.ai-orchestra/ajustes.toml\`.`} /></p></section>
          : look === "runs" ? <Runs {...shared} width={width - 32 - 20 - side} /> : <CodeMap {...shared} />}
        <Panel {...rest} {...{ state, pick, onPick, pieces, chosen, onChosen }} onClose={close ? () => onPick(null) : null} />
      </div>
      {!none && (
        <nav className="glass bar spec-dock" aria-label="Vistas de las pruebas">
          {LOOKS.map(([id, name, Icon]) => <button type="button" key={id} className="nav" aria-pressed={id === look} onClick={() => onLook(id)}><Icon className="size-4" />{name}</button>)}
        </nav>
      )}
    </div>
  );
}
