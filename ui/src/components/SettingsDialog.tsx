import { CircleArrowUp, ClipboardCheck, EyeOff } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { plural } from "@/lib/look";
import { Frame } from "@/notebook/dialogs";
import type { Appearance } from "@/types/Appearance";
import type { Palette } from "@/types/Palette";
import type { ThemeMode } from "@/types/ThemeMode";
import { MODES, PALETTES } from "./TopBar";

/** What is of the person and not of a project. Each thing is saved as it is chosen. */
export function SettingsDialog({ appearance, onAppearance, showSpecs, onShowSpecs, showTests, onShowTests, name, specs, version, onUpdate, onClose }: {
  appearance: Appearance;
  onAppearance: (a: Appearance) => void;
  showSpecs: boolean;
  onShowSpecs: (show: boolean) => void;
  showTests: boolean;
  onShowTests: (show: boolean) => void;
  /** The open project, and how many specs it has: `null` if it does not use Spec Kit or it is not known. */
  name: string;
  specs: number | null;
  version: string;
  /** Not in the browser. */
  onUpdate?: () => void;
  onClose: () => void;
}) {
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
        <h3 className="heading">Spec Kit</h3>
        <div>
          <span><label htmlFor="set-specs">Mostrar las specs</label><small>Agrega la sección Specs en los proyectos que usan Spec Kit. En los demás no cambia nada.</small></span>
          <Switch id="set-specs" checked={showSpecs} onCheckedChange={onShowSpecs} />
        </div>
        <p role="status">
          {!showSpecs ? <><EyeOff />Apagado: la pantalla no lee las specs de ningún proyecto.</>
            : specs === null ? <><EyeOff />{name} no usa Spec Kit.</>
            : <><ClipboardCheck />{name} usa Spec Kit: {specs ? plural(specs, "spec") : "todavía sin specs"}.</>}
        </p>
        <h3 className="heading">Pruebas</h3>
        <div>
          <span><label htmlFor="set-tests">Mostrar las pruebas</label><small>La sección Pruebas, con sus vistas Corridas, Código y TDD, en los proyectos con código. Apagada, la pantalla no lee los reportes, y se conservan.</small></span>
          <Switch id="set-tests" checked={showTests} onCheckedChange={onShowTests} />
        </div>
        <h3 className="heading">Versión</h3>
        <div>
          <span className="tabular-nums">AI Orchestra {version}</span>
          {onUpdate && <button type="button" className="btn" onClick={onUpdate}><CircleArrowUp className="size-4" />Actualizar AI Orchestra</button>}
        </div>
      </section>
    </Frame>
  );
}
