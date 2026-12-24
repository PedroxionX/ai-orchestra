// The only door to the core. The web version will answer the same requests over HTTP.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { ArchitectureView } from "@/types/ArchitectureView";
import type { Appearance } from "@/types/Appearance";
import type { BlockView } from "@/types/BlockView";
import type { CanvasLayout } from "@/types/CanvasLayout";
import type { Diagnostic } from "@/types/Diagnostic";
import type { Document } from "@/types/Document";
import type { FileContent } from "@/types/FileContent";
import type { IndexView } from "@/types/IndexView";
import type { Instructions } from "@/types/Instructions";
import type { LogbookView } from "@/types/LogbookView";
import type { LogChange } from "@/types/LogChange";
import type { LogPlan } from "@/types/LogPlan";
import type { Move } from "@/types/Move";
import type { NotebookState } from "@/types/NotebookState";
import type { OpenedProject } from "@/types/OpenedProject";
import type { Origin } from "@/types/Origin";
import type { OutsidePlace } from "@/types/OutsidePlace";
import type { Plan } from "@/types/Plan";
import type { PlannedFile } from "@/types/PlannedFile";
import type { Preview } from "@/types/Preview";
import type { ProjectView } from "@/types/ProjectView";
import type { PromptDocument } from "@/types/PromptDocument";
import type { SaveResult } from "@/types/SaveResult";
import type { Startup } from "@/types/Startup";
import type { TrayState } from "@/types/TrayState";
import type { Zone } from "@/types/Zone";
import type { ZoneReview } from "@/types/ZoneReview";
import type { DocumentReview } from "@/types/DocumentReview";
import type { Structure } from "@/types/Structure";

export const core = {
  startup: () => invoke<Startup>("startup"),
  /** Whether something would be lost by closing the window now. */
  setUnsaved: (unsaved: boolean) => invoke<void>("set_unsaved", { unsaved }),
  closeWindow: () => invoke<void>("close_window"),
  chooseFolder: () => invoke<string | null>("choose_folder"),
  open: (path: string) => invoke<OpenedProject>("open", { path }),
  read: (path: string) => invoke<FileContent>("read", { path }),
  /** What would change in a document of the project. `expected` is the fingerprint of what was being edited. */
  reviewDocument: (path: string, content: string, expected: string) => invoke<DocumentReview>("review_document", { path, content, expected }),
  saveDocument: (path: string, content: string, expected: string) => invoke<void>("save_document", { path, content, expected }),
  structure: (path: string) => invoke<Structure>("structure", { path }),
  instructions: (folder: string) => invoke<Instructions>("received_instructions", { folder }),
  outline: (folder: string) => invoke<string>("outline", { folder }),
  setPermission: (place: OutsidePlace, allowed: boolean) => invoke<void>("set_permission", { place, allowed }),
  saveAppearance: (appearance: Appearance) => invoke<void>("save_appearance", { appearance }),
  saveCanvas: (canvas: CanvasLayout) => invoke<void>("save_canvas", { canvas }),
  notebook: () => invoke<NotebookState>("notebook"),
  addPieces: (names: string[]) => invoke<void>("add_pieces", { names }),
  declinePieces: (names: string[]) => invoke<void>("decline_pieces", { names }),
  pendingMoves: () => invoke<Move[]>("pending_moves"),
  acceptMove: (seen: Move) => invoke<void>("accept_move", { seen }),
  index: () => invoke<IndexView | null>("project_index"),
  reviewIndex: (zones: Zone[]) => invoke<ZoneReview[]>("review_index", { zones }),
  saveIndex: (zones: Zone[], expected: string) => invoke<SaveResult>("save_index", { zones, expected }),
  architecture: () => invoke<ArchitectureView>("project_architecture"),
  preparation: () => invoke<Plan>("preparation"),
  acceptPreparation: (seen: PlannedFile[]) => invoke<void>("accept_preparation", { seen }),
  proposals: () => invoke<TrayState>("proposals"),
  /** Says whether an earlier version was replaced. */
  acceptProposal: (tray: Origin, id: string, seen: string) => invoke<boolean>("accept_proposal", { tray, id, seen }),
  rejectProposal: (tray: Origin, id: string) => invoke<void>("reject_proposal", { tray, id }),
  editProposal: (tray: Origin, id: string, content: string, seen: string) => invoke<void>("edit_proposal", { tray, id, content, seen }),
  approveNotebook: () => invoke<void>("approve_notebook"),
  readPrompt: (origin: Origin, name: string) => invoke<PromptDocument>("read_prompt", { origin, name }),
  createPrompt: (origin: Origin, title: string) => invoke<string>("create_prompt", { origin, title }),
  savePrompt: (origin: Origin, name: string, title: string, body: string, expected: string) => invoke<SaveResult>("save_prompt", { origin, name, title, body, expected }),
  preview: (body: string) => invoke<Preview>("preview_prompt", { body }),
  newBlock: (piece: string) => invoke<BlockView | null>("new_block", { piece }),
  editBlock: (raw: string, values: BlockView["values"]) => invoke<BlockView | null>("edit_block", { raw, values }),
  readPiece: (origin: Origin, name: string) => invoke<Document>("read_piece", { origin, name }),
  checkPiece: (content: string) => invoke<Diagnostic[]>("check_piece_text", { content }),
  savePiece: (origin: Origin, name: string, content: string, expected: string | null) => invoke<SaveResult>("save_piece", { origin, name, content, expected }),
  createPiece: (origin: Origin, name: string, description: string, purpose: string, content: string) => invoke<SaveResult>("create_piece", { origin, name, description, purpose, content }),
  setPurpose: (content: string, purpose: string) => invoke<string | null>("set_purpose", { content, purpose }),
  markUsed: (origin: Origin, name: string, content: string, when: string) => invoke<string>("mark_used", { origin, name, content, when }),
  logbook: () => invoke<LogbookView>("logbook"),
  planLog: (change: LogChange) => invoke<LogPlan>("plan_log", { change }),
  saveLog: (change: LogChange, seen: LogPlan) => invoke<void>("save_log", { change, seen }),
  markInLog: (change: LogChange, seen: LogPlan, content: string, when: string) => invoke<void>("mark_in_log", { change, seen, content, when }),
  readUsed: (origin: Origin, file: string) => invoke<string>("read_used", { origin, file }),
  exportText: (name: string, content: string) => invoke<boolean>("export_text", { name, content }),
  /** The person tried to close the window with something unsaved. */
  onCloseAsked: (listener: () => void) => listen("close-asked", listener),
  onProjectChanged: (listener: (view: ProjectView) => void) => listen<ProjectView>("project-changed", (e) => listener(e.payload)),
};

export const messageOf = (error: unknown) => (typeof error === "string" ? error : error instanceof Error ? error.message : "Algo salió mal.");
