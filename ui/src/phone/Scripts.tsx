// The scripts of the project on a phone: which ones there are and what each one does. They run only on the computer.
import { FileTerminal, Monitor } from "lucide-react";
import { useCore } from "@/lib/core";
import { useLoaded } from "@/lib/hooks";
import type { Project } from "@/lib/project";
import { MARKS, saysOf, shelves, titleOf } from "@/scripts/scripts";
import { Body, Head, Row, Screen } from "./parts";

export function Scripts({ project, onOpen }: { project: Project; onOpen: (file: string) => void }) {
  const core = useCore();
  const { data: view, error } = useLoaded(() => core.scripts(), "scripts", [core, project]);
  return (
    <Screen label="Scripts">
      <Head title="Scripts" />
      <Body id="scripts">
        <p className="phone-note"><Monitor aria-hidden /><span><b>Desde aquí no se corren</b> Solo desde la ventana de AI Orchestra, en la computadora donde está el proyecto. Aquí ves cuáles hay y qué hacen.</span></p>
        {error && <p className="text-error" role="alert">{error}</p>}
        {view?.notes_error && <p className="text-error">{view.notes_error}</p>}
        {view && !view.scripts.length && <p className="text-soft">Este proyecto no tiene scripts que sepa reconocer.</p>}
        {view && shelves(view.scripts).map((shelf) => (
          <section key={`${shelf.own} ${shelf.name}`} className="phone-shelf">
            <h2>{shelf.name}</h2>
            {shelf.scripts.map((s) => {
              const says = saysOf(s);
              const marks = s.note.marks.map((m) => MARKS[m].name).join(", ");
              return <Row key={s.id} icon={FileTerminal} name={titleOf(s)} onClick={() => onOpen(s.file)}
                about={<>{s.gone ? "Ya no está en el proyecto" : says ? (says.from === "order" ? <code>{says.text}</code> : says.text) : "Su archivo no dice qué hace"}{marks && <span className="block">{marks}</span>}</>} />;
            })}
          </section>
        ))}
      </Body>
    </Screen>
  );
}
