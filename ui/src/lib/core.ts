// The only door to the core. The requests are the same in the window and in the browser; only how they travel changes.
import { Channel, convertFileSrc, invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { createContext, useContext } from "react";
import type { NetworkView } from "@/types/NetworkView";
import type { NetworkChange } from "@/types/NetworkChange";
import type { TriedChange } from "@/types/TriedChange";
import type { NewMachine } from "@/types/NewMachine";
import type { RemoteScript } from "@/types/RemoteScript";
import type { RemoteReview } from "@/types/RemoteReview";
import type { RemoteWrote } from "@/types/RemoteWrote";
import type { RestartReview } from "@/types/RestartReview";
import type { NetworkDoneEnd } from "@/types/NetworkDoneEnd";
import type { ArchitectureView } from "@/types/ArchitectureView";
import type { Appearance } from "@/types/Appearance";
import type { BlockView } from "@/types/BlockView";
import type { CanvasLayout } from "@/types/CanvasLayout";
import type { Comment } from "@/types/Comment";
import type { Cleaned } from "@/types/Cleaned";
import type { CommentChange } from "@/types/CommentChange";
import type { Diagnostic } from "@/types/Diagnostic";
import type { CurrentView } from "@/types/CurrentView";
import type { DraggedFiles } from "@/types/DraggedFiles";
import type { DroppedFiles } from "@/types/DroppedFiles";
import type { Document } from "@/types/Document";
import type { FileContent } from "@/types/FileContent";
import type { FixRequest } from "@/types/FixRequest";
import type { IndexView } from "@/types/IndexView";
import type { Instructions } from "@/types/Instructions";
import type { LogbookView } from "@/types/LogbookView";
import type { LogChange } from "@/types/LogChange";
import type { LogPlan } from "@/types/LogPlan";
import type { Mockup } from "@/types/Mockup";
import type { MockupNote } from "@/types/MockupNote";
import type { MockupReview } from "@/types/MockupReview";
import type { Move } from "@/types/Move";
import type { NewComment } from "@/types/NewComment";
import type { NotebookState } from "@/types/NotebookState";
import type { OpenedProject } from "@/types/OpenedProject";
import type { Origin } from "@/types/Origin";
import type { NewTddChange } from "@/types/NewTddChange";
import type { OutsidePlace } from "@/types/OutsidePlace";
import type { Plan } from "@/types/Plan";
import type { PlannedFile } from "@/types/PlannedFile";
import type { PreparedStep } from "@/types/PreparedStep";
import type { Preview } from "@/types/Preview";
import type { ProposalRef } from "@/types/ProposalRef";
import type { ProjectChange } from "@/types/ProjectChange";
import type { PromptDocument } from "@/types/PromptDocument";
import type { PromptRef } from "@/types/PromptRef";
import type { PromptState } from "@/types/PromptState";
import type { ReceivedFile } from "@/types/ReceivedFile";
import type { SaveResult } from "@/types/SaveResult";
import type { ScriptNote } from "@/types/ScriptNote";
import type { AgentText } from "@/types/AgentText";
import type { Outcome } from "@/types/Outcome";
import type { ScriptReview } from "@/types/ScriptReview";
import type { ScriptSource } from "@/types/ScriptSource";
import type { ScriptsView } from "@/types/ScriptsView";
import type { WorkView } from "@/types/WorkView";
import type { WorkText } from "@/types/WorkText";
import type { WorkTarget } from "@/types/WorkTarget";
import type { WorkMove } from "@/types/WorkMove";
import type { WorkEdit } from "@/types/WorkEdit";
import type { WorkBoard } from "@/types/WorkBoard";
import type { NewSprint } from "@/types/NewSprint";
import type { NewCard } from "@/types/NewCard";
import type { EpicText } from "@/types/EpicText";
import type { SpecGuide } from "@/types/SpecGuide";
import type { SpecsView } from "@/types/SpecsView";
import type { StepRequest } from "@/types/StepRequest";
import type { Startup } from "@/types/Startup";
import type { SyncList } from "@/types/SyncList";
import type { SyncMode } from "@/types/SyncMode";
import type { SyncPlan } from "@/types/SyncPlan";
import type { SyncText } from "@/types/SyncText";
import type { SyncView } from "@/types/SyncView";
import type { TddUpdate } from "@/types/TddUpdate";
import type { TestsRequest } from "@/types/TestsRequest";
import type { TestsState } from "@/types/TestsState";
import type { TrayState } from "@/types/TrayState";
import type { Update } from "@/types/Update";
import type { Zone } from "@/types/Zone";
import type { ZoneReview } from "@/types/ZoneReview";
import type { DocumentReview } from "@/types/DocumentReview";
import type { SectionChoice } from "@/types/SectionChoice";
import type { Structure } from "@/types/Structure";
import { connect, isDevice as cameFromOutside, type Entry } from "./web";

/** `null` in the window. */
const web = isTauri() ? null : connect();
const isDevice = !!web && cameFromOutside;

/** `project` is the folder of the one it is about. Each request says its own, so one that arrives late never ends up in another. */
const askOf = <T>(project: string | null, name: string, args: Record<string, unknown>): Promise<T> => (web ? web.ask<T>(project, name, args) : invoke<T>("request", { project, name, args }));
const ask = <T>(name: string, args: Record<string, unknown> = {}, project: string | null = null) => askOf<T>(project, name, args);

/** Something that runs. `script` is the one it is; without it, `name` is what the person ran in their shell. */
export interface Busy {
  /** Which terminal, to go to it. */
  id: number;
  project: string;
  script: string | null;
  name: string;
  /** The one of the network where it runs, if it isn't this computer. A shell there doesn't say what it is doing. */
  machine: string | null;
}

/** One shell of the person: the name of the folder where it is, if it isn't the one of the project, and what runs in it. */
export interface ShellNow {
  id: number;
  folder: string | null;
  order: string | null;
}

/** The terminals of the person that this computer has, and the one that opens. */
export interface OutsideTerminals {
  names: string[];
  chosen: string | null;
}

/** A script that an agent asked for. `ask` is which request, to answer it. */
export interface AgentAsks {
  ask: number;
  project: string;
  id: string;
  title: string;
  stays: boolean;
  tests: boolean;
}

/** What it writes, whether it asks for a password, and how it ended. */
export type FromTerminal =
  | Uint8Array
  /** In another machine: what is known of how it ended, and why it couldn't get in. It goes before `ended`. */
  | { far: { end: NetworkDoneEnd; why: string | null; error: string | null } }
  | { asks: boolean } | { ended: { code: number; signal: string | null } } | { kept: { runs: number; error: string | null } };
const heard = (tell: (said: FromTerminal) => void) => new Channel<ArrayBuffer | Exclude<FromTerminal, Uint8Array>>((said) => tell(said instanceof ArrayBuffer ? new Uint8Array(said) : said));

/** How restarting a service ended. `ran`: the order got there. `said` is what the machine answered. */
export interface Restarted {
  end: NetworkDoneEnd;
  /** It got in, although what was asked may not have worked. */
  inside: boolean;
  ran: boolean;
  seconds: number;
  said: string;
  why: string | null;
}

/** What is common to every project. */
export const core = {
  startup: () => ask<Startup>("startup"),
  /** Git uses the session of the computer where the project is: another device doesn't handle it. */
  syncs: !isDevice,
  /** Whether something would be lost by closing the window now. */
  startsInside: !isDevice,
  /** Another device waits here until a person accepts it. */
  enter: async (tell: (entry: Entry) => void, signal: AbortSignal) => (web ? web.enter(tell, signal) : true),
  enterAgain: () => web?.enterAgain(),
  setUnsaved: (unsaved: boolean) => (web ? web.setUnsaved(unsaved) : invoke<void>("set_unsaved", { unsaved })),
  /** What closing would stop, in one project or in all. */
  running: (project?: string): Promise<Busy[]> => (web ? Promise.resolve([]) : invoke("running_terminals", { project: project ?? null })),
  outsideTerminals: () => invoke<OutsideTerminals>("outside_terminals"),
  chooseOutsideTerminal: (name: string) => invoke<void>("choose_outside_terminal", { name }),
  /** An agent asked for a script with `ai-orchestra run`, and it may. */
  onAgentAsks: async (listener: (asked: AgentAsks) => void) => (web ? () => {} : listen<AgentAsks>("agent-asks", (e) => listener(e.payload))),
  /** Nobody has that project in front here. */
  refuseAsked: (ask: number) => invoke<void>("refuse_asked", { ask }),
  closeWindow: () => invoke<void>("close_window"),
  /** Only the window can show the system's dialog. */
  picksFolders: !web,
  /** Ctrl T, Ctrl W and Ctrl Tab. A browser has them for its own tabs. */
  ownsTabKeys: !web,
  /** Why nothing of a project runs from here, or `null` if it does. Only the window can, and on Windows not yet. */
  cannotRun: web ? "browser" : navigator.userAgent.includes("Windows") ? "windows" : null,
  /** Only the window installs a new version of itself. */
  updates: !web,
  lookForUpdate: () => invoke<Update>("look_for_update"),
  installUpdate: (version: string) => invoke<void>("install_update", { version }),
  reopen: () => invoke<void>("reopen"),
  chooseFolder: () => invoke<string | null>("choose_folder"),
  /** A new network, with this computer and nothing else. Only the window makes one. Returns its folder. */
  createNetwork: (name: string) => invoke<string>("create_network", { name }),
  /** `again`: it was open, and nobody chose it now. */
  open: (path: string, again = false) => (web ? web.open(path, again) : ask<OpenedProject>("open", { path, again })),
  /** Nobody looks at it anymore. */
  close: async (project: string) => (web ? web.close(project) : ask<void>("close", {}, project)),
  /** Only the window says it: a browser finds it out by itself. */
  tellsOfFiles: !web,
  onFilesDragged: (listener: (what: DraggedFiles) => void) => listen<DraggedFiles>("files-dragged", (e) => listener(e.payload)),
  saveAppearance: (appearance: Appearance) => ask<void>("save_appearance", { appearance }),
  saveSections: (sections: SectionChoice[]) => ask<void>("save_sections", { sections }),
  /** Each tab of the browser has its own. */
  saveNarrowColumn: async (narrow: boolean) => (web ? web.saveNarrowColumn(narrow) : ask<void>("save_narrow_column", { narrow })),
  /** Which ones are open, and the one on screen, to come back to them. Each tab of the browser has its own. */
  saveOpenProjects: async (open: readonly string[], current: string | null) => (web ? web.saveOpenProjects(open, current) : ask<void>("save_open_projects", { open, current })),
  /** Folders with their earlier name: the user's and, if there is one open, its project's. */
  pendingMoves: (project: string | null) => ask<Move[]>("pending_moves", {}, project),
  acceptMove: (project: string | null, seen: Move) => ask<void>("accept_move", { seen }, project),
  /** The person tried to close the window with something unsaved. */
  onCloseAsked: async (listener: () => void) => (web ? () => {} : listen("close-asked", listener)),
  /** It only says which one changed and what waits there: whoever has it on screen asks for the rest. */
  onProjectChanged: async (listener: (change: ProjectChange) => void) => (web ? web.onProjectChanged(listener) : listen<ProjectChange>("project-changed", (e) => listener(e.payload))),
};

/** What a project's screen asks for. Everything goes to that project, whichever is on screen by then. */
const requestsOf = (root: string) => {
  const ask = <T>(name: string, args: Record<string, unknown> = {}) => askOf<T>(root, name, args);
  return {
    /** Its folder. */
    root,
    view: () => ask<CurrentView>("view"),
    /** The little that the column says of it. */
    news: () => ask<ProjectChange>("news"),
    read: (path: string) => ask<FileContent>("read", { path }),
    /** What would change in a document of the project. `expected` is the fingerprint of what was being edited. */
    reviewDocument: (path: string, content: string, expected: string) => ask<DocumentReview>("review_document", { path, content, expected }),
    saveDocument: (path: string, content: string, expected: string) => ask<void>("save_document", { path, content, expected }),
    structure: (path: string) => ask<Structure>("structure", { path }),
    /** Whether a file that was dropped can be read, before reading it. */
    checkFile: (name: string, size: number) => ask<void>("check_file", { name, size }),
    receiveFile: (name: string, content: string) => ask<ReceivedFile>("receive_file", { name, content }),
    /** In the window: the files that were just dropped. Only it knows where they are. */
    takeDropped: () => invoke<DroppedFiles>("take_dropped", { project: root }),
    /** Another shell of the project. Only the window has it, as all that runs something. */
    openTerminal: (size: { cols: number; rows: number }, tell: (said: FromTerminal) => void) => invoke<number>("open_terminal", { project: root, ...size, out: heard(tell) }),
    shells: () => invoke<ShellNow[]>("project_shells", { project: root }),
    /** Ends it, with all that it has running. */
    closeTerminal: (id: number) => invoke<void>("close_terminal", { id }),
    reviewScript: (id: string) => invoke<ScriptReview>("review_script", { project: root, id }),
    /** Runs it if it is still what `seal` says. `read`: the person says now that they read it. Also says whether it goes with what they have in their shell. */
    runScript: (id: string, seal: string, read: boolean, size: { cols: number; rows: number }, tell: (said: FromTerminal) => void) =>
      invoke<[number, boolean]>("run_script", { project: root, id, seal, read, ...size, out: heard(tell) }),
    /** The one that an agent asked for. The window sees again whether it may. */
    runAsked: (ask: number, size: { cols: number; rows: number }, tell: (said: FromTerminal) => void) => invoke<[number, boolean]>("run_asked", { ask, ...size, out: heard(tell) }),
    /** Whether the agents may run the scripts that the person read, only in this computer. */
    letAgents: (allowed: boolean) => invoke<void>("let_agents", { project: root, allowed }),
    /** What it wrote, ready for an agent: with what looks like a secret covered. */
    scriptForAgent: (id: string, how: Outcome, written: string) => invoke<AgentText>("script_for_agent", { project: root, id, how, written }),
    /** `false` if they cancel. */
    saveWritten: (name: string, written: string) => invoke<boolean>("save_written", { name, written }),
    /** The terminal of the person, in the folder of that script or, in the shell, where they are. */
    openOutside: (id: number | null, script: string | null) => invoke<void>("open_outside", { project: root, id, script }),
    /** As Control C does. What doesn't listen can be forced. */
    stopTerminal: (id: number) => invoke<void>("stop_terminal", { id }),
    forceTerminal: (id: number) => invoke<void>("force_terminal", { id }),
    writeTerminal: (id: number, text: string) => invoke<void>("write_terminal", { id, text }),
    resizeTerminal: (id: number, size: { cols: number; rows: number }) => invoke<void>("resize_terminal", { id, ...size }),
    drawnTerminal: (id: number, bytes: number) => invoke<void>("drawn_terminal", { id, bytes }),
    instructions: (folder: string) => ask<Instructions>("received_instructions", { folder }),
    outline: (folder: string) => ask<string>("outline", { folder }),
    setPermission: (place: OutsidePlace, allowed: boolean) => ask<void>("set_permission", { place, allowed }),
    saveCanvas: (canvas: CanvasLayout) => ask<void>("save_canvas", { canvas }),
    notebook: () => ask<NotebookState>("notebook"),
    addPieces: (names: string[]) => ask<void>("add_pieces", { names }),
    declinePieces: (names: string[]) => ask<void>("decline_pieces", { names }),
    index: () => ask<IndexView | null>("project_index"),
    reviewIndex: (zones: Zone[]) => ask<ZoneReview[]>("review_index", { zones }),
    saveIndex: (zones: Zone[], expected: string) => ask<SaveResult>("save_index", { zones, expected }),
    architecture: () => ask<ArchitectureView>("project_architecture"),
    specs: () => ask<SpecsView>("specs"),
    specGuides: (folder: string) => ask<SpecGuide[]>("spec_guides", { folder }),
    /** A step as a prompt, just as the terminal gives it. Nothing is saved. */
    prepareStep: (asked: StepRequest) => ask<PreparedStep>("prepare_step", { asked }),
    /** What the user said about the documents of the specs. It is saved in their folder, not in the project. */
    comments: () => ask<Comment[]>("comments"),
    addComment: (asked: NewComment) => ask<void>("add_comment", { asked }),
    changeComment: (id: string, change: CommentChange) => ask<void>("change_comment", { id, change }),
    /** A document to correct with its comments, just as the terminal gives it. */
    prepareFix: (asked: FixRequest) => ask<PreparedStep>("prepare_fix", { asked }),
    /** How the tests came out, from the reports that were saved. They are never run from here. */
    tests: () => ask<TestsState>("tests"),
    /** One run as a document. Without `file`, the one that a tool left and nobody has saved. */
    runReport: (folder: string, file: string | null) => ask<string>("run_report", { folder, file }),
    /** Something to ask for about the tests, just as the terminal gives it. Nothing is saved. */
    prepareTests: (asked: TestsRequest) => ask<PreparedStep>("prepare_tests", { asked }),
    /** Something to build with tests first. It is of the person: nothing is written in the project. Returns its number. */
    addTddChange: (asked: NewTddChange) => ask<number>("add_tdd_change", { asked }),
    updateTddChange: (number: number, update: TddUpdate) => ask<void>("update_tdd_change", { number, update }),
    /** The scripts that the project has, and what the person says of each one. Nothing runs from here. */
    scripts: () => ask<ScriptsView>("scripts"),
    /** All that would run, to read it. */
    scriptSource: (id: string) => ask<ScriptSource[]>("script_source", { id }),
    noteScript: (id: string, note: ScriptNote) => ask<void>("note_script", { id, note }),
    /** A file that wasn't recognized. Returns how it is identified. */
    chooseScript: (path: string) => ask<string>("choose_script", { path }),
    /** What was said of it, and that it was chosen. */
    forgetScript: (id: string) => ask<void>("forget_script", { id }),
    /** What there is to do: the cards, their epics and the states they go through. */
    work: () => ask<WorkView>("work"),
    /** What a card can be linked to. */
    workTargets: () => ask<WorkTarget[]>("work_targets"),
    /** Returns how its file is called. */
    addCard: (card: NewCard) => ask<string>("add_card", { card }),
    /** Only what changed is written. If somebody else changed the same, nothing is saved and it says what. */
    editCard: (id: string, before: WorkText, after: WorkText) => ask<WorkEdit>("edit_card", { id, before, after }),
    moveCard: (id: string, to: WorkMove) => ask<void>("move_card", { id, to }),
    removeCard: (id: string) => ask<void>("remove_card", { id }),
    acceptCard: (id: string) => ask<void>("accept_card", { id }),
    renumberCard: (id: string) => ask<string>("renumber_card", { id }),
    addEpic: (title: string) => ask<string>("add_epic", { title }),
    editEpic: (id: string, before: EpicText, after: EpicText) => ask<WorkEdit>("edit_epic", { id, before, after }),
    /** Its cards stay, without an epic. */
    removeEpic: (id: string) => ask<void>("remove_epic", { id }),
    saveWorkBoard: (board: WorkBoard, hash: string) => ask<void>("save_work_board", { board, hash }),
    startSprint: (sprint: NewSprint) => ask<void>("start_sprint", { sprint }),
    endSprint: (backlog: boolean) => ask<void>("end_sprint", { backlog }),
    /** The last thing that was done with the cards, except for what was written in them. */
    undoWork: () => ask<void>("undo_work"),
    prepareCard: (id: string) => ask<PreparedStep>("prepare_card", { id }),
    /** What is written of a network and what this computer knows of it. It doesn't connect. */
    network: () => ask<NetworkView>("network"),
    /** How it would be with that change. Nothing is written. */
    tryNetworkChange: (change: NetworkChange) => ask<TriedChange>("try_network_change", { change }),
    noteNetworkChange: (change: NetworkChange) => ask<void>("note_network_change", { change }),
    /** Returns how they are called: a name may be taken. */
    addMachines: (machines: NewMachine[]) => ask<string[]>("add_machines", { machines }),
    readdressMachine: (id: string, address: string) => ask<void>("readdress_machine", { id, address }),
    /** What asks an agent to write the network down. */
    networkPrompt: () => ask<string>("network_prompt"),
    refuseWanted: (id: string) => ask<void>("refuse_wanted", { id }),
    /** From here to `networkForAgent`, only the window: it is what reaches the machines, or decides up to where. */
    permitMachine: (id: string, level: number, allows: string[]) => invoke<void>("permit_machine", { project: root, id, level, allows }),
    forgetPermits: () => invoke<void>("forget_permits", { project: root }),
    checkMachine: (id: string) => invoke<void>("check_machine", { project: root, id }),
    /** Says how many answered. */
    searchNetwork: () => invoke<number>("search_network", { project: root }),
    reviewRemote: (asked: RemoteScript) => invoke<RemoteReview>("review_remote", { project: root, asked }),
    /** Runs in one of the machines what `seal` says that the person saw in all of them. */
    runRemote: (asked: RemoteScript, seal: string, read: boolean, machine: string, by: string | null, size: { cols: number; rows: number }, tell: (said: FromTerminal) => void) =>
      invoke<number>("run_remote", { project: root, asked, seal, read, machine, by, ...size, out: heard(tell) }),
    openMachineTerminal: (id: string, size: { cols: number; rows: number }, tell: (said: FromTerminal) => void) => invoke<number>("open_machine_terminal", { project: root, id, ...size, out: heard(tell) }),
    reviewRestart: (id: string, service: string) => invoke<RestartReview>("review_restart", { project: root, id, service }),
    /** `ran`: the order got there. What is left is to see whether it comes back. */
    restartService: (id: string, service: string, seal: string, by: string | null, ran: () => void) => invoke<Restarted>("restart_service", { project: root, id, service, seal, by, ran: new Channel<boolean>(ran) }),
    /** Says which agent had asked for it. */
    acceptWanted: (id: string) => invoke<string | null>("accept_wanted", { project: root, id }),
    networkForAgent: (about: RemoteWrote) => invoke<AgentText>("network_for_agent", { project: root, about }),
    preparation: () => ask<Plan>("preparation"),
    acceptPreparation: (seen: PlannedFile[]) => ask<void>("accept_preparation", { seen }),
    proposals: () => ask<TrayState>("proposals"),
    /** Says whether an earlier version was replaced. */
    acceptProposal: (tray: Origin, id: string, seen: string, others: ProposalRef[]) => ask<boolean>("accept_proposal", { tray, id, seen, others }),
    rejectProposal: (tray: Origin, id: string) => ask<void>("reject_proposal", { tray, id }),
    /** The last decision, whichever it was. Says which proposal is there again. */
    undoProposal: () => ask<ProposalRef | null>("undo_proposal"),
    editProposal: (tray: Origin, id: string, content: string, seen: string) => ask<void>("edit_proposal", { tray, id, content, seen }),
    mockups: () => ask<Mockup[]>("mockups"),
    reviewMockup: (id: string, review: MockupReview) => ask<void>("review_mockup", { id, review }),
    /** All the ones of the last version, each time. */
    noteMockup: (id: string, version: number, notes: MockupNote[]) => ask<void>("note_mockup", { id, version, notes }),
    /** Where the frame of a mockup starts. Each one has its own address after this. */
    mockupAddress: async () => (web ? web.mockupAddress() : convertFileSrc("", "vitrina")),
    approveNotebook: () => ask<void>("approve_notebook"),
    readPrompt: (origin: Origin, name: string) => ask<PromptDocument>("read_prompt", { origin, name }),
    createPrompt: (origin: Origin, title: string, command: string | null, body: string) => ask<string>("create_prompt", { origin, title, command, body }),
    savePrompt: (origin: Origin, name: string, title: string, body: string, expected: string) => ask<SaveResult>("save_prompt", { origin, name, title, body, expected }),
    setPromptState: (origin: Origin, name: string, state: PromptState) => ask<void>("set_prompt_state", { origin, name, state }),
    /** `prompt` is where it is kept: with it, the text also asks the agent to archive it. */
    preview: (command: string | null, body: string, prompt: PromptRef | null) => ask<Preview>("preview_prompt", { command, body, prompt }),
    newBlock: (piece: string) => ask<BlockView | null>("new_block", { piece }),
    editBlock: (raw: string, values: BlockView["values"]) => ask<BlockView | null>("edit_block", { raw, values }),
    readPiece: (origin: Origin, name: string) => ask<Document>("read_piece", { origin, name }),
    checkPiece: (content: string) => ask<Diagnostic[]>("check_piece_text", { content }),
    savePiece: (origin: Origin, name: string, content: string, expected: string | null) => ask<SaveResult>("save_piece", { origin, name, content, expected }),
    createPiece: (origin: Origin, name: string, description: string, purpose: string, content: string) => ask<SaveResult>("create_piece", { origin, name, description, purpose, content }),
    setPurpose: (content: string, purpose: string) => ask<string | null>("set_purpose", { content, purpose }),
    markUsed: (origin: Origin, name: string, content: string, when: string) => ask<string>("mark_used", { origin, name, content, when }),
    logbook: () => ask<LogbookView>("logbook"),
    planLog: (change: LogChange) => ask<LogPlan>("plan_log", { change }),
    saveLog: (change: LogChange, seen: LogPlan) => ask<void>("save_log", { change, seen }),
    markInLog: (change: LogChange, seen: LogPlan, content: string, when: string) => ask<void>("mark_in_log", { change, seen, content, when }),
    readUsed: (origin: Origin, file: string) => ask<string>("read_used", { origin, file }),
    /** How `.ai-orchestra/` is with Git. It doesn't connect, and turned off it doesn't use Git. */
    sync: () => ask<SyncView>("sync"),
    /** What would happen when turning it on. */
    syncPlan: () => ask<SyncPlan>("sync_plan"),
    syncOn: (pull: SyncMode, push: SyncMode) => ask<SyncView>("sync_on", { pull, push }),
    syncOff: () => ask<SyncView>("sync_off"),
    syncSet: (pull: SyncMode, push: SyncMode) => ask<SyncView>("sync_set", { pull, push }),
    /** Looks for what is new and, if the person chose that it comes by itself, brings it. */
    syncCheck: () => ask<SyncView>("sync_check"),
    syncPull: () => ask<SyncView>("sync_pull"),
    syncPush: () => ask<SyncView>("sync_push"),
    /** The person saw what came. */
    syncSeen: () => ask<SyncView>("sync_seen"),
    syncText: (list: SyncList, path: string) => ask<SyncText>("sync_text", { list, path }),
    /** Takes the folder out of those branches, with a commit in each. */
    syncClean: (branches: string[]) => ask<Cleaned[]>("sync_clean", { branches }),
    /** Those lines aren't a password: the person says so. */
    syncAllow: (fingerprints: string[]) => ask<SyncView>("sync_allow", { fingerprints }),
    exportText: (name: string, content: string) => (web ? web.download(name, content) : invoke<boolean>("export_text", { name, content })),
  };
};

export type ProjectCore = ReturnType<typeof requestsOf>;

const cores = new Map<string, ProjectCore>();
/** Always the same one for the same project. */
export function coreOf(root: string): ProjectCore {
  const known = cores.get(root) ?? requestsOf(root);
  cores.set(root, known);
  return known;
}

const InProject = createContext<ProjectCore | null>(null);
export const InProjectProvider = InProject.Provider;

/** The one of the project that this screen belongs to. */
export function useCore(): ProjectCore {
  const core = useContext(InProject);
  if (!core) throw new Error("This is outside of a project.");
  return core;
}

export const messageOf = (error: unknown) => (typeof error === "string" ? error : error instanceof Error ? error.message : "Algo salió mal.");
