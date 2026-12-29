// Código: each file with the tests that look after it, and which ones have none.
import { ChevronDown, ChevronRight, Folder } from "lucide-react";
import { useMemo } from "react";
import { plural, toneStyle } from "@/lib/look";
import { nameOf, parentOf, type Project } from "@/lib/project";
import { cameOf, FileName, Head, Mark, StateTag, useFirst, type ViewProps, Warnings } from "./parts";
import { type Card, fails, headline, homeless, isOld, isPicked, keyOf, type Known, pickOf, reportOf, words, type Zone, zonesOf } from "./tests";

/** With more than these, the ones without tests go together. */
const MANY_BARE = 6;
const MAX_BEADS = 60;

export function CodeMap(props: ViewProps) {
  const { state: { view, care }, pick, onPick } = props;
  const zones = useMemo(() => zonesOf(view, care), [view, care]);
  const lost = useMemo(() => homeless(view), [view]);
  const [title, note] = headline(view);
  return (
    <div className="test-wall" data-clip>
      <Head title={title} note={note}>{props.run}</Head>
      <Warnings view={view} pick={pick} onPick={onPick} />
      <div className="test-zones">
        {zones.map((z) => <ZoneBox key={z.folder} {...props} zone={z} alone={zones.length === 1} />)}
        {lost.length > 0 && (
          <section className="test-zone across" aria-label="Sin decir en qué archivo"><header><b>Sin decir en qué archivo</b><small>Su reporte no lo dice.</small></header>
            <div className="test-hits">{lost.map((k) => <Hit key={keyOf(k)} known={k} pick={pick} onPick={onPick} />)}</div>
          </section>
        )}
      </div>
    </div>
  );
}

function ZoneBox({ zone, alone, ...props }: ViewProps & { zone: Zone; alone: boolean }) {
  const { project, onPick, open, onToggle } = props;
  const { folder, cards, bare, apart, suite, tests } = zone;
  const all = useMemo(() => [...cards, ...apart].sort((a, b) => worst(b) - worst(a)), [cards, apart]);
  const [shown, more] = useFirst(all, 40);
  const id = `+${folder}`, many = bare.length > MANY_BARE, listing = !many || open.has(id);
  const [shownBare, moreBare] = useFirst(bare, 60);
  const files = cards.length + bare.length, Icon = open.has(id) ? ChevronDown : ChevronRight;
  const last = suite?.last;
  const times = useMemo(() => {
    const count = new Map<string, number>();
    for (const p of [...all.map((c) => c.path), ...bare]) count.set(nameOf(p), (count.get(nameOf(p)) ?? 0) + 1);
    return count;
  }, [all, bare]);
  /** Where it is, if another one is called the same. */
  const inside = (path: string) => ((times.get(nameOf(path)) ?? 0) > 1 ? ` · ${nameOf(parentOf(path)) || "la raíz"}` : "");
  return (
    <section className={`test-zone ${alone || all.length + bare.length > 8 ? "across" : ""}`} aria-label={folder || project.view.name}>
      <header><Folder aria-hidden /><b>{folder || project.view.name}</b><small>{[tests > 0 && plural(tests, "prueba"), bare.length > 0 && `Sin prueba: ${bare.length} de ${plural(files, "archivo")}`].filter(Boolean).join(". ")}</small>
        {suite && last && <button type="button" className="test-link" onClick={() => onPick({ kind: "report", folder: suite.folder, file: last.file })}>{reportOf(last.at)}</button>}
      </header>
      <div className="test-tiles">
        {shown.map((c) => <FileCard key={c.path} {...props} card={c} id={`${folder}\n${c.path}`} apart={apart.includes(c)} inside={inside(c.path)} />)}{more}
        {many && <button type="button" className="tile test-bare" aria-expanded={open.has(id)} onClick={() => onToggle(id)}><span className="tile-head"><Icon aria-hidden /><span className="tile-name"><b>{plural(bare.length, "archivo")} sin prueba</b><small>Ninguna prueba los nombra</small></span></span></button>}
        {listing && shownBare.map((p) => <Bare key={p} {...props} path={p} inside={inside(p)} />)}{listing && moreBare}
      </div>
    </section>
  );
}
/** What fails goes first, and what isn't known, last. */
const worst = (c: Card) => (c.unread ? -1 : c.tests.filter((k) => fails(k.test)).length);

const badgeOf = (project: Project, path: string) => project.view.languages[project.files.get(path)?.language ?? ""];

function FileCard({ project, card: { path, tests, unread }, id, apart, inside, pick, onPick, open, onToggle }: ViewProps & { card: Card; id: string; apart: boolean; inside: string }) {
  const language = badgeOf(project, path), opened = open.has(id), Icon = opened ? ChevronDown : ChevronRight;
  const bad = tests.filter((k) => fails(k.test));
  const [shown, more] = useFirst(opened ? tests : bad, opened ? 40 : 6);
  const head = <><span className="tile-badge">{language?.badge}</span><span className="tile-name"><b><FileName path={path} /></b><small>{unread ? "Sin ninguna corrida" : `${plural(tests.length, "prueba")}${apart ? ". Es un archivo de pruebas" : ""}`}{inside}</small></span></>;
  if (unread) return <button type="button" className="tile test-card unread" style={toneStyle(language?.color)} title={path} onClick={() => onPick({ kind: "run" })}><span className="tile-head">{head}</span></button>;
  return (
    <article className={`tile test-card ${bad.length ? "bad" : ""}`} style={toneStyle(language?.color)}>
      <button type="button" className="tile-head" title={path} aria-expanded={opened} onClick={() => onToggle(id)}>{head}<Icon aria-hidden /></button>
      <div className="test-beads" role="img" aria-label={`${bad.length === 1 ? "Falla 1" : `Fallan ${bad.length}`} de ${tests.length}`}>
        {tests.slice(0, MAX_BEADS).map((k) => <Mark key={keyOf(k)} came={cameOf(k.test)} old={isOld(k.suite)} />)}{tests.length > MAX_BEADS && <small>y {tests.length - MAX_BEADS} más</small>}
      </div>
      {shown.map((k) => <Hit key={keyOf(k)} known={k} pick={pick} onPick={onPick} />)}{more}
    </article>
  );
}

const Hit = ({ known, pick, onPick }: { known: Known } & { [K in "pick" | "onPick"]: ViewProps[K] }) => (
  <button type="button" className="test-hit" title={known.test.name} aria-pressed={isPicked(pick, known)} onClick={() => onPick(pickOf(known))}><span>{words(known.test.name)}</span><StateTag test={known.test} suite={known.suite} /></button>
);

function Bare({ project, path, inside, pick, onPick }: ViewProps & { path: string; inside: string }) {
  const language = badgeOf(project, path);
  return (
    <button type="button" className="tile test-bare" style={toneStyle(language?.color)} title={path} aria-pressed={pick.kind === "bare" && pick.path === path} onClick={() => onPick({ kind: "bare", path })}>
      <span className="tile-head"><span className="tile-badge">{language?.badge}</span><span className="tile-name"><b><FileName path={path} /></b><small>Ninguna prueba lo nombra{inside}</small></span></span>
    </button>
  );
}
