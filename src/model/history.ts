/**
 * Undo/redo history of a project's data. Pure: the app decides when to record, and stores
 * the history per project (IndexedDB) so it survives reloads.
 *
 * Entries are snapshots: the project data as a JSON string (cheap to compare and store) plus
 * the level that was being edited, so undo can jump back to where the change was made.
 */

export interface HistoryEntry {
  /** JSON of the project data (name, theme, player labels, levels). */
  data: string;
  /** Index of the level that was being edited. */
  active: number;
}

export interface HistoryData {
  past: HistoryEntry[];
  future: HistoryEntry[];
}

/** Most undo steps kept. */
export const HISTORY_LIMIT = 100;
/** Total snapshot size kept (characters); the oldest steps go first beyond this. */
export const HISTORY_MAX_CHARS = 8_000_000;
/** Changes in the same group within this many ms of the previous one merge into one step. */
export const COALESCE_MS = 1000;

const isEntry = (e: unknown): e is HistoryEntry =>
  typeof e === 'object' && e !== null && typeof (e as HistoryEntry).data === 'string' && typeof (e as HistoryEntry).active === 'number';

export class History {
  past: HistoryEntry[];
  future: HistoryEntry[];
  /** Group and time of the last recorded change, for merging bursts (typing, nudging). */
  private group: string | null = null;
  private at = 0;

  constructor(saved?: Partial<HistoryData> | null) {
    this.past = Array.isArray(saved?.past) ? saved.past.filter(isEntry) : [];
    this.future = Array.isArray(saved?.future) ? saved.future.filter(isEntry) : [];
    this.trim();
  }

  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }

  /**
   * Records a change. `before` is the state before it. Changes with the same `group` that
   * follow each other within COALESCE_MS become one step (e.g. a burst of typing).
   */
  record(before: HistoryEntry, group: string | undefined, now: number) {
    this.future = [];
    const merge = group != null && group === this.group && now - this.at < COALESCE_MS && this.past.length > 0;
    this.group = group ?? null;
    this.at = now;
    if (merge) return;
    this.past.push(before);
    this.trim();
  }

  /** Steps back: returns the state to restore, and remembers `current` for redo. */
  undo(current: HistoryEntry): HistoryEntry | null {
    const e = this.past.pop();
    if (!e) return null;
    this.future.push(current);
    this.group = null;
    return e;
  }

  /** Steps forward again: returns the state to restore, and remembers `current` for undo. */
  redo(current: HistoryEntry): HistoryEntry | null {
    const e = this.future.pop();
    if (!e) return null;
    this.past.push(current);
    this.group = null;
    this.trim();
    return e;
  }

  toJSON(): HistoryData {
    return { past: this.past, future: this.future };
  }

  /** Drops the oldest undo steps beyond the step and size limits. */
  private trim() {
    if (this.past.length > HISTORY_LIMIT) this.past.splice(0, this.past.length - HISTORY_LIMIT);
    let size = [...this.past, ...this.future].reduce((n, e) => n + e.data.length, 0);
    while (size > HISTORY_MAX_CHARS && this.past.length > 1) size -= this.past.shift()!.data.length;
  }
}
