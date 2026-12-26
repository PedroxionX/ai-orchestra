// What each piece is. The known ones have their icon and color; anyone can make up others.
import { Archive, CircleCheckBig, FileInput, FileSymlink, ListChecks, type LucideIcon, Map as MapIcon, MessageSquareText, Package, Puzzle, Shield, Tag, Target, Terminal, UserRound, Wrench } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { purposeFrom } from "./blocks";

const KNOWN: Record<string, LucideIcon> = {
  objetivo: Target, contexto: MapIcon, instrucciones: ListChecks, restricciones: Shield, rol: UserRound, herramientas: Wrench, entrega: Package, "terminado-cuando": CircleCheckBig,
};
/** What the user writes outside any piece. */
export const TASK = "tarea";
/** What the agent runs. */
export const COMMAND = "comando";
/** Files that someone put in the prompt: their content, or where they are in the project. */
export const OUTSIDE_FILE = "archivo-externo";
export const PROJECT_FILE = "archivo-del-proyecto";
/** What the application adds at the end, so the agent archives the prompt. */
export const CLOSING = "al-terminar";
const OTHERS: Record<string, LucideIcon> = { [CLOSING]: Archive, [TASK]: MessageSquareText, [COMMAND]: Terminal, [OUTSIDE_FILE]: FileInput, [PROJECT_FILE]: FileSymlink };
export const PURPOSE_ICONS: LucideIcon[] = [...Object.values(KNOWN), ...Object.values(OTHERS), Puzzle, Tag];
export const purposeIcon = (p: string | null): LucideIcon => (p === null ? Puzzle : (OTHERS[p] ?? KNOWN[p] ?? Tag));
export const purposeName = (p: string) => p.charAt(0).toUpperCase() + p.slice(1).replaceAll("-", " ");
/** For grouping: the known ones first, then the made up ones, and last those that do not say. */
export const purposeOrder = (p: string | null) => {
  const i = p === null ? Infinity : Object.keys(KNOWN).indexOf(p);
  return i < 0 ? 100 : i;
};

/** `null` is a piece that does not say what it is. */
export function Purpose({ of, children }: { of: string | null; children?: ReactNode }) {
  const Icon = purposeIcon(of);
  return <span className="purpose" data-purpose={of ?? ""}><Icon aria-hidden />{of === null ? "Pieza" : purposeName(of)}{children}</span>;
}

export function PurposePicker({ value, onChange }: { value: string | null; onChange: (p: string) => void }) {
  const id = useId();
  const known = value !== null && value in KNOWN;
  // What is being typed, while it still means the same.
  const [typed, setTyped] = useState("");
  const shown = known || value === null ? "" : purposeFrom(typed) === value ? typed : purposeName(value);
  return (
    <div className="space-y-3">
      <div role="group" aria-labelledby={`${id}-label`}>
        <span id={`${id}-label`} className="mb-1.5 block text-[13px] font-semibold">Qué es</span>
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(KNOWN).map(([p, Icon]) => <button type="button" key={p} className="choice purpose-choice" data-purpose={p} aria-pressed={p === value} onClick={() => onChange(p)}><Icon className="size-[15px]" />{purposeName(p)}</button>)}
        </div>
      </div>
      <div>
        <label htmlFor={id} className="mb-1.5 block text-[13px] font-semibold">O escríbelo tú</label>
        <input id={id} className="field selectable" maxLength={40} value={shown} placeholder="Por ejemplo: Pistas, Presupuesto, Tono"
          onChange={(e) => {
            setTyped(e.target.value);
            const p = purposeFrom(e.target.value);
            // Without a word it goes back to the most common one.
            onChange(p || "contexto");
          }} />
      </div>
    </div>
  );
}
