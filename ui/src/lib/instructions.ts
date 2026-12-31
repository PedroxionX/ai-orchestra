import { useCallback, useRef, useState } from "react";
import { messageOf, useCore } from "@/lib/core";
import { useLoaded } from "@/lib/hooks";
import { isInside, nameOf, parentOf, type Project } from "@/lib/project";
import { useRoom } from "@/lib/room";
import type { Instruction } from "@/types/Instruction";
import type { Instructions } from "@/types/Instructions";
import type { Issue } from "@/types/Issue";
import type { OutsidePlace } from "@/types/OutsidePlace";

export const isLater = (i: Instruction) => i.when !== "at_start";

/** Those that count for someone who works in the folder. The ones of its subfolders come in later. */
export const relevant = (items: Instruction[]) => items.filter((i) => i.when === "at_start" || "on_touch" in i.when);

/** One line about why it comes in at that point. */
export function reason(i: Instruction, folder: string): string {
  if (i.when !== "at_start") return "on_touch" in i.when ? `Solo al tocar ${i.when.on_touch.join(", ")}` : `Al trabajar en ${i.when.on_enter}`;
  if (i.imported_by) return `La importa ${nameOf(i.imported_by)}`;
  if (i.outside_project) return "Vale para otros proyectos también";
  if (i.path.includes(".claude/rules/")) return "Regla sin rutas: siempre aplica";
  const own = parentOf(i.path).replace(/\/?\.claude$/, "");
  if (own === folder) return folder ? "La de esta carpeta" : "La de la raíz del proyecto";
  return own ? `La de ${own}` : "La de la raíz del proyecto";
}

/** The one of the organization isn't the same in every system. */
export const placesOf = ({ not_permitted, organization }: Pick<Instructions, "not_permitted" | "organization">) => {
  const all: Record<OutsidePlace, { name: string; what: string }> = {
    personal: { name: "~/.claude", what: "tus instrucciones personales" },
    organization: { name: parentOf(organization), what: "las de tu organización" },
    parent_folders: { name: "Carpetas de arriba", what: "las que están sobre el proyecto" },
  };
  return not_permitted.map((place) => ({ place, ...all[place] }));
};

/** Issues that matter for an agent working in a folder, and the rest. */
export function splitIssues(project: Project, folder: string, items: Instruction[]): [Issue[], Issue[]] {
  const read = new Set(items.map((i) => i.path));
  const near: Issue[] = [];
  const far: Issue[] = [];
  for (const i of project.view.issues) (i.path === folder || isInside(i.path, folder) || read.has(i.path) ? near : far).push(i);
  return [near, far];
}

/** What an agent receives in a folder. `permissions` changes when the user allows another place. */
export function useInstructions(project: Project, folder: string, onNotice: (text: string) => void) {
  const core = useCore();
  const [permissions, setPermissions] = useState(0);
  const { visits } = useRoom();
  const loaded = useLoaded(() => core.instructions(folder), folder, [project, permissions, visits]);
  // Asked again on every visit, and almost always the same: then the canvas has nothing to arrange again.
  const kept = useRef(loaded);
  if (loaded !== kept.current && JSON.stringify(loaded) !== JSON.stringify(kept.current)) kept.current = loaded;
  const instructions = kept.current;
  const allow = useCallback(async (place: OutsidePlace) => {
    try {
      await core.setPermission(place, true);
      setPermissions((n) => n + 1);
    } catch (e) {
      onNotice(messageOf(e));
    }
  }, [core, onNotice]);
  return { instructions, permissions, allow };
}
