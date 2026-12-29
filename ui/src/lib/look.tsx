// Turns what the configuration says (icon, shape, color) into something to draw.
import { File, icons, type LucideIcon } from "lucide-react";
import type { CSSProperties } from "react";
import type { IssueKind } from "../types/IssueKind";
import type { ProjectFile } from "../types/ProjectFile";
import { nameOf, parentOf, type Project } from "./project";

/** Settings are written in Spanish; these are the colors a file kind or a language can ask for. */
const TONES: Record<string, string> = {
  acento: "--brand", azul: "--blue", ciruela: "--plum", naranja: "--orange", verde: "--green", ocre: "--ochre", rojo: "--red", gris: "--gray",
};
export const toneVariable = (color: string | undefined) => TONES[color ?? ""] ?? "--gray";
export const toneStyle = (color: string | undefined) => ({ "--tone": `var(${toneVariable(color)})` }) as CSSProperties;

/** Any Lucide icon can be named in the settings, as on lucide.dev: `message-square-text`. */
export function iconNamed(name: string | undefined): LucideIcon {
  const key = (name ?? "").replace(/(^|-)(\w)/g, (_, _dash, letter: string) => letter.toUpperCase());
  return (icons as Record<string, LucideIcon | undefined>)[key] ?? File;
}

export interface Look {
  shape: string;
  color: string;
  icon: LucideIcon;
  /** Short language mark that replaces the icon in classes. */
  badge: string | null;
  kindName: string;
}

export function lookOf(project: Project, file: ProjectFile): Look {
  const kind = project.view.kinds[file.kind];
  const language = file.language ? project.view.languages[file.language] : undefined;
  const isClass = kind?.shape === "clase";
  return {
    shape: kind?.shape ?? "simple",
    color: (isClass ? language?.color : undefined) ?? kind?.color ?? "gris",
    icon: iconNamed(kind?.icon),
    badge: isClass ? (language?.badge ?? null) : null,
    kindName: kind?.name ?? "Otro",
  };
}

const CLASS_KINDS = { class: "Clase", interface: "Interfaz", enum: "Enumeración", record: "Registro", struct: "Estructura" };

/** The small line under a file's name. */
export function subtitle(project: Project, file: ProjectFile): string {
  if (file.ignored_by_git) return "Git lo ignora, el agente no";
  const look = lookOf(project, file);
  const language = file.language ? project.view.languages[file.language]?.name : undefined;
  if (file.kind === "contexto") return parentOf(file.path) || "Raíz del proyecto";
  if (file.kind === "prueba") return language ? `Prueba · ${language}` : "Prueba";
  const card = project.view.class_cards[file.path]?.[0];
  if (card) return CLASS_KINDS[card.kind];
  return look.badge ? (language ?? look.kindName) : look.kindName;
}

export const ISSUE_ICONS: Record<IssueKind, LucideIcon> = {
  broken_link: iconNamed("link-broken"),
  import_cycle: iconNamed("refresh-cw"),
  unread_guide: iconNamed("eye-off"),
  folder_without_guide: iconNamed("folder"),
  unmentioned_guide: iconNamed("file-question-mark"),
  invalid_settings: iconNamed("settings"),
  stale_index: iconNamed("signpost"),
  unlisted_folder: iconNamed("signpost"),
  invalid_network: iconNamed("network"),
};

export const ISSUE_TITLES: Record<IssueKind, string> = {
  broken_link: "Enlace roto",
  import_cycle: "Importación en círculo",
  unread_guide: "Claude Code no lo lee",
  folder_without_guide: "Carpeta sin guía",
  unmentioned_guide: "Nadie la menciona",
  invalid_settings: "Ajustes con error",
  stale_index: "Índice desactualizado",
  unlisted_folder: "Falta en el índice",
  invalid_network: "Red con error",
};

/** Enough of a path to tell apart files with the same name. */
export const shortPath = (path: string) => (parentOf(path) ? `${nameOf(parentOf(path))}/${nameOf(path)}` : path);

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("es-MX")} ${n === 1 ? one : many}`;

export const withTilde = (path: string, home: string) => (home && path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path);
