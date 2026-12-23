// The only door to the core. The web version will answer the same requests over HTTP.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { Appearance } from "@/types/Appearance";
import type { CanvasLayout } from "@/types/CanvasLayout";
import type { FileContent } from "@/types/FileContent";
import type { Instructions } from "@/types/Instructions";
import type { OpenedProject } from "@/types/OpenedProject";
import type { OutsidePlace } from "@/types/OutsidePlace";
import type { ProjectView } from "@/types/ProjectView";
import type { Startup } from "@/types/Startup";

export const core = {
  startup: () => invoke<Startup>("startup"),
  chooseFolder: () => invoke<string | null>("choose_folder"),
  open: (path: string) => invoke<OpenedProject>("open", { path }),
  read: (path: string) => invoke<FileContent>("read", { path }),
  instructions: (folder: string) => invoke<Instructions>("received_instructions", { folder }),
  outline: (folder: string) => invoke<string>("outline", { folder }),
  setPermission: (place: OutsidePlace, allowed: boolean) => invoke<void>("set_permission", { place, allowed }),
  saveAppearance: (appearance: Appearance) => invoke<void>("save_appearance", { appearance }),
  saveCanvas: (canvas: CanvasLayout) => invoke<void>("save_canvas", { canvas }),
  onProjectChanged: (listener: (view: ProjectView) => void) => listen<ProjectView>("project-changed", (e) => listener(e.payload)),
};

export const messageOf = (error: unknown) => (typeof error === "string" ? error : error instanceof Error ? error.message : "Algo salió mal.");
