import { ChevronDown, ChevronUp, CircleArrowUp } from "lucide-react";
import { useState } from "react";
import { Switch } from "@/components/ui/switch";
import { messageOf } from "@/lib/core";
import { plural } from "@/lib/look";
import { moved, turned } from "@/lib/order";
import { SECTIONS } from "@/lib/sections";
import { Frame } from "@/notebook/dialogs";
import { chooseOutside, useOutside } from "@/scripts/outside";
import type { Appearance } from "@/types/Appearance";
import type { Palette } from "@/types/Palette";
import type { SectionChoice } from "@/types/SectionChoice";
import type { ThemeMode } from "@/types/ThemeMode";
import { MODES, PALETTES } from "./TopBar";

/** What is of the person and not of a project. Each thing is saved as it is chosen. */
export function SettingsDialog({ appearance, onAppearance, sections, onSections, name, specs, version, onUpdate, onClose }: {
  appearance: Appearance;
  onAppearance: (a: Appearance) => void;
  sections: SectionChoice[];
  onSections: (sections: SectionChoice[]) => void;
  /** The open project, and how many specs it has: `null` if it does not use Spec Kit or it is not known. */
  name: string;
  specs: number | null;
  version: string;
  /** Not in the browser. */
  onUpdate?: () => void;
  onClose: () => void;
}) {
  const outside = useOutside();
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <Frame title="Ajustes" note="Valen para todos tus proyectos." wide onClose={onClose}>
      <section className="settings">
        <h3 className="heading">Apariencia</h3>
        <div><span id="set-mode">Modo</span>
          <div className="seg" role="group" aria-labelledby="set-mode">
            {(Object.entries(MODES) as [ThemeMode, string][]).map(([id, label]) => <button type="button" key={id} aria-pressed={appearance.mode === id} onClick={() => onAppearance({ ...appearance, mode: id })}>{label}</button>)}
          </div>
        </div>
        <div><span id="set-palette">Paleta</span>
          <div className="seg" role="group" aria-labelledby="set-palette">
            {(Object.entries(PALETTES) as [Palette, [string, string]][]).map(([id, [label, color]]) => <button type="button" key={id} aria-pressed={appearance.palette === id} onClick={() => onAppearance({ ...appearance, palette: id })}><i style={{ background: color }} />{label}</button>)}
          </div>
        </div>
        <h3 className="heading">Secciones de la barra<small>Apagar una la quita de la barra. No borra nada.</small></h3>
        <ul className="set-sections">
          {sections.map(({ id, shown }, at) => {
            const { name: called, icon: Icon, about } = SECTIONS[id];
            return (
              <li key={id} data-off={!shown || undefined}>
                <span className="set-move">
                  <button type="button" className="icon-btn" disabled={at === 0} aria-label={`Mover ${called} antes`} onClick={() => onSections(moved(sections, id, -1))}><ChevronUp className="size-4" /></button>
                  <button type="button" className="icon-btn" disabled={at === sections.length - 1} aria-label={`Mover ${called} después`} onClick={() => onSections(moved(sections, id, 1))}><ChevronDown className="size-4" /></button>
                </span>
                <Icon className="size-4" />
                <span>{id === "project" ? <b>{called}</b> : <label htmlFor={`set-${id}`}>{called}</label>}<small>{about}{id === "specs" && shown && (specs === null ? `. ${name} no lo usa` : `. ${name} tiene ${plural(specs, "spec")}`)}</small></span>
                {id === "project" ? <small>Siempre</small> : <Switch id={`set-${id}`} checked={shown} onCheckedChange={(on) => onSections(turned(sections, id, on))} />}
              </li>
            );
          })}
        </ul>
        {outside.chosen !== null && <>
          <h3 className="heading">Terminal</h3>
          <div>
            <label htmlFor="set-terminal">Abrir una carpeta en<small>La abre el botón de la terminal de Scripts, en su propia ventana. Aquí salen las que encontré en esta computadora.</small></label>
            <select id="set-terminal" className="field w-auto!" value={outside.chosen} onChange={(e) => { setFailed(null); chooseOutside(e.target.value).catch((x) => setFailed(messageOf(x))); }}>
              {outside.names.map((name) => <option key={name}>{name}</option>)}
            </select>
          </div>
          {failed && <p className="text-error" role="alert">{failed}</p>}
        </>}
        <h3 className="heading">Versión</h3>
        <div>
          <span className="tabular-nums">AI Orchestra {version}</span>
          {onUpdate && <button type="button" className="btn" onClick={onUpdate}><CircleArrowUp className="size-4" />Actualizar AI Orchestra</button>}
        </div>
      </section>
    </Frame>
  );
}
