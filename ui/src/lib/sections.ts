// The sections of the bar: how each one is called, and which ones are in sight.
import { BookOpen, Boxes, ClipboardCheck, FileTerminal, FlaskConical, type LucideIcon, PanelsTopLeft, Workflow } from "lucide-react";
import type { SectionId } from "@/types/SectionId";

/** Where the person is. The proposals have their own button, always there. */
export type Section = SectionId | "proposals";

export const SECTIONS: Record<SectionId, { name: string; icon: LucideIcon; about: string }> = {
  project: { name: "Proyecto", icon: Boxes, about: "Tus archivos y lo que recibe un agente" },
  notebook: { name: "Cuaderno", icon: BookOpen, about: "Prompts, piezas y bitácora" },
  architecture: { name: "Arquitectura", icon: Workflow, about: "El diagrama de sus partes" },
  specs: { name: "Specs", icon: ClipboardCheck, about: "Sale en los proyectos que usan Spec Kit" },
  tests: { name: "Pruebas", icon: FlaskConical, about: "Corridas, Código y TDD. Sale en los proyectos con código" },
  mockups: { name: "Mockups", icon: PanelsTopLeft, about: "Lo que diseñan los agentes, para verlo" },
  scripts: { name: "Scripts", icon: FileTerminal, about: "Los que ya tiene el proyecto, y qué hace cada uno" },
};
