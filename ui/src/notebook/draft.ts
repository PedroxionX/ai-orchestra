// A prompt being edited: saves by itself, one write at a time, and never over someone else's change.
import type { Origin } from "../types/Origin.ts";
import type { PromptDocument } from "../types/PromptDocument.ts";
import type { SaveResult } from "../types/SaveResult.ts";

export type DraftStatus = "saved" | "saving" | "conflict" | "failed" | "not_approved";

export interface DraftStore {
  read: (origin: Origin, name: string) => Promise<PromptDocument>;
  save: (origin: Origin, name: string, title: string, body: string, expected: string) => Promise<SaveResult>;
}

export class Draft {
  readonly origin: Origin;
  readonly name: string;
  title: string;
  /** What the agent runs. It is not changed here. */
  command: string | null;
  body: string;
  status: DraftStatus = "saved";
  error: unknown = null;
  private hash: string;
  private dirty = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<void> | null = null;
  private approved: boolean;
  private readonly store: DraftStore;
  private readonly changed: () => void;
  private readonly delay: number;

  constructor(origin: Origin, name: string, doc: PromptDocument, approved: boolean, store: DraftStore, changed: () => void, delay = 500) {
    this.origin = origin;
    this.name = name;
    this.title = doc.title;
    this.command = doc.command;
    this.body = doc.body;
    this.hash = doc.hash;
    this.approved = approved || origin === "personal";
    this.store = store;
    this.changed = changed;
    this.delay = delay;
  }

  edit(change: { title?: string; body?: string }) {
    if ((change.title ?? this.title) === this.title && (change.body ?? this.body) === this.body) return;
    this.title = change.title ?? this.title;
    this.body = change.body ?? this.body;
    this.dirty = true;
    if (this.status !== "conflict") this.set(this.approved ? "saving" : "not_approved");
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.delay);
  }

  /** The user allowed writing in the project's notebook. */
  approve() {
    this.approved = true;
    return this.flush();
  }

  /** Saves what is pending now. `true` if nothing was left behind. */
  async flush(): Promise<boolean> {
    clearTimeout(this.timer);
    while (this.running) await this.running;
    if (!this.dirty) return true;
    if (this.status === "conflict") return false;
    if (!this.approved) {
      this.set("not_approved");
      return false;
    }
    this.running = this.write();
    await this.running;
    // Something may have been written meanwhile.
    return this.dirty && this.status === "saving" ? this.flush() : !this.dirty;
  }

  private async write() {
    this.set("saving");
    this.dirty = false;
    try {
      const result = await this.store.save(this.origin, this.name, this.title, this.body, this.hash);
      if (result === "changed_outside") {
        this.dirty = true;
        this.set("conflict");
      } else {
        this.hash = result.saved;
        if (!this.dirty) this.set("saved");
      }
    } catch (e) {
      this.dirty = true;
      this.error = e;
      this.set("failed");
    } finally {
      this.running = null;
    }
  }

  /** After a conflict, the user prefers this version. */
  async keepMine() {
    this.hash = (await this.store.read(this.origin, this.name)).hash;
    this.dirty = true;
    this.set("saving");
    return this.flush();
  }

  /** Takes what is in the file. `true` if it was different. */
  async reload(force = false): Promise<boolean> {
    if (!force && (this.dirty || this.running)) return false;
    const doc = await this.store.read(this.origin, this.name);
    if (!force && (this.dirty || this.running || doc.hash === this.hash)) return false;
    clearTimeout(this.timer);
    this.dirty = false;
    this.title = doc.title;
    this.command = doc.command;
    this.body = doc.body;
    this.hash = doc.hash;
    this.set("saved");
    return true;
  }

  private set(status: DraftStatus) {
    if (this.status === status) return;
    this.status = status;
    this.changed();
  }
}
