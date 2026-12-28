// What is being written is saved by itself, field by field. What somebody else changed meanwhile stays.
import type { WorkEdit } from "../types/WorkEdit";

interface Entry<T> {
  /** How each field was when the person began to change it. */
  base: Partial<T>;
  mine: Partial<T>;
  /** Already saved, and how it came back: a space at the end is lost in the file, but not under the cursor. */
  kept: Partial<T>;
  clash: string[] | null;
  timer: ReturnType<typeof setTimeout> | undefined;
  saving: Promise<void> | null;
}

type Save<T> = (id: string, before: T, after: T) => Promise<WorkEdit>;
interface How<T> {
  save: Save<T>;
  /** Reads what is saved again. */
  read: () => Promise<void>;
  /** How it is saved now. `undefined` if it is no longer there. */
  now: (id: string) => T | undefined;
  /** Something to draw again. */
  changed: () => void;
  failed: (e: unknown) => void;
  /** While it can't be saved as it is, like without a title, it waits. */
  ready: (field: keyof T, value: unknown) => boolean;
  delay?: number;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export class Writing<T extends object> {
  private all = new Map<string, Entry<T>>();
  private how: How<T>;
  constructor(how: How<T>) {
    this.how = how;
  }

  /** What is on screen: what is saved, with what is being written on top. */
  shown(id: string, now: T): T {
    const e = this.all.get(id);
    if (!e) return now;
    const over: Partial<T> = {};
    // Somebody changed it after it was saved: theirs is the last one.
    for (const f of keys(e.mine)) if (!(f in e.kept) || same(e.kept[f], now[f])) over[f] = e.mine[f];
    return { ...now, ...over };
  }

  write(id: string, change: Partial<T>) {
    const now = this.how.now(id);
    if (!now) return;
    const e: Entry<T> = this.all.get(id) ?? { base: {}, mine: {}, kept: {}, clash: null, timer: undefined, saving: null };
    for (const f of keys(change)) {
      if (!(f in e.mine) || f in e.kept) {
        if (!(f in e.mine) && same(change[f], now[f])) continue;
        e.base[f] = now[f];
        delete e.kept[f];
      }
      e.mine[f] = change[f];
      if (!e.saving && same(e.mine[f], e.base[f])) forget(e, f);
    }
    this.all.set(id, e);
    this.later(id, e);
    this.how.changed();
  }

  /** There is something that isn't in its file yet. */
  pending(id?: string): boolean {
    const open = (e: Entry<T>) => keys(e.mine).some((f) => !(f in e.kept));
    return id === undefined ? [...this.all.values()].some(open) : open(this.all.get(id) ?? NOTHING);
  }

  pendingIds = () => [...this.all.keys()].filter((id) => this.pending(id));
  clash = (id: string) => this.all.get(id)?.clash ?? null;

  /** With mine, or with what is there. */
  async solve(id: string, mine: boolean) {
    const e = this.all.get(id);
    const now = this.how.now(id);
    if (!e?.clash || !now) return;
    for (const f of e.clash as (keyof T)[]) {
      if (mine) e.base[f] = now[f];
      else forget(e, f);
    }
    e.clash = null;
    this.how.changed();
    await this.flush(id);
  }

  /** Saves now what was waiting for the person to stop writing. */
  async flush(id?: string): Promise<void> {
    if (id === undefined) return void (await Promise.all([...this.all.keys()].map((i) => this.flush(i))));
    const e = this.all.get(id);
    if (!e) return;
    clearTimeout(e.timer);
    e.timer = undefined;
    if (e.saving) {
      await e.saving;
      return this.flush(id);
    }
    e.saving = this.save(id, e).finally(() => { e.saving = null; });
    await e.saving;
  }

  /** It is closed: nothing is under the cursor, and what was saved is shown as it is. */
  async close(id: string) {
    const e = this.all.get(id);
    if (!e) return;
    // Without a title, the one it had comes back.
    for (const f of keys(e.mine)) if (!this.how.ready(f, e.mine[f])) forget(e, f);
    await this.flush(id);
    if (!this.pending(id)) this.drop(id);
  }

  drop(id: string) {
    clearTimeout(this.all.get(id)?.timer);
    this.all.delete(id);
    this.how.changed();
  }

  private later(id: string, e: Entry<T>) {
    clearTimeout(e.timer);
    e.timer = this.pending(id) && !e.clash ? setTimeout(() => void this.flush(id), this.how.delay ?? 600) : undefined;
  }

  private async save(id: string, e: Entry<T>) {
    const fields = keys(e.mine).filter((f) => !(f in e.kept) && this.how.ready(f, e.mine[f]));
    const now = this.how.now(id);
    if (!fields.length || e.clash || !now) return;
    const pick = (from: Partial<T>) => Object.fromEntries(fields.map((f) => [f, from[f]])) as Partial<T>;
    const sent = pick(e.mine);
    try {
      const answer = await this.how.save(id, { ...now, ...pick(e.base) }, { ...now, ...sent });
      if (answer !== "saved") {
        e.clash = answer.clash;
        await this.how.read();
        this.how.changed();
        return;
      }
      await this.how.read();
      const saved = this.how.now(id);
      for (const f of fields) {
        e.base[f] = (saved ?? sent)[f];
        if (saved && same(e.mine[f], sent[f])) e.kept[f] = saved[f];
      }
      this.how.changed();
      if (this.pending(id)) this.later(id, e);
    } catch (error) {
      this.how.failed(error);
      await this.how.read();
      // The card is gone: there is nowhere to save it.
      if (!this.how.now(id)) this.drop(id);
    }
  }
}

const NOTHING = { base: {}, mine: {}, kept: {}, clash: null, timer: undefined, saving: null };
const keys = <T extends object>(o: Partial<T>) => Object.keys(o) as (keyof T)[];
function forget<T>(e: Entry<T>, f: keyof T) {
  delete e.mine[f];
  delete e.base[f];
  delete e.kept[f];
}
