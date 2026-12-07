/**
 * Projects: saved in IndexedDB (autosave) and as `.json` files (export/import).
 */

import type { HistoryData } from '../model/history';
import { newLevel, newLevelId, type Level } from '../model/project';
import { PROP_DEFS, type Prop } from '../model/props';
import type { RoomStyles } from '../model/roomStyle';

export interface ProjectData {
  name: string;
  themeId: string;
  playerLabels: 'none' | 'numbers';
  levels: Level[];
}

export interface ProjectRecord extends ProjectData {
  id: string;
  updatedAt: number;
}

export interface ProjectSummary {
  id: string;
  name: string;
  updatedAt: number;
  levelCount: number;
}

export const newProjectId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const UNTITLED = 'Untitled dungeon';

// ------------------------------------------------------------------ IndexedDB

const DB_NAME = 'dungeon-mapgen';
const STORE = 'projects';
/** Undo history per project (version 2), keyed by project id. Kept apart so autosave stays small. */
const HISTORY_STORE = 'history';
let dbPromise: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 2);
    req.onupgradeneeded = () => {
      // Runs for new databases and for version-1 ones (which only have the projects store).
      const d = req.result;
      if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: 'id' });
      if (!d.objectStoreNames.contains(HISTORY_STORE)) d.createObjectStore(HISTORY_STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>, store = STORE): Promise<T> {
  return db().then(
    (d) =>
      new Promise<T>((resolve, reject) => {
        const req = fn(d.transaction(store, mode).objectStore(store));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }),
  );
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const all = await run<ProjectRecord[]>('readonly', (s) => s.getAll() as IDBRequest<ProjectRecord[]>);
  return all
    .map((p) => ({ id: p.id, name: p.name, updatedAt: p.updatedAt, levelCount: p.levels.length }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export const getProject = (id: string) =>
  run<ProjectRecord | undefined>('readonly', (s) => s.get(id) as IDBRequest<ProjectRecord | undefined>);

export const putProject = (p: ProjectRecord) => run('readwrite', (s) => s.put(p)).then(() => undefined);

export const deleteProject = (id: string) =>
  Promise.all([
    run('readwrite', (s) => s.delete(id)),
    run('readwrite', (s) => s.delete(id), HISTORY_STORE),
  ]).then(() => undefined);

/** The project's saved undo history, or null if it has none. */
export const getHistory = (id: string) =>
  run<(HistoryData & { id: string }) | undefined>(
    'readonly',
    (s) => s.get(id) as IDBRequest<(HistoryData & { id: string }) | undefined>,
    HISTORY_STORE,
  ).then((h) => h ?? null);

export const putHistory = (id: string, h: HistoryData) =>
  run('readwrite', (s) => s.put({ id, ...h }), HISTORY_STORE).then(() => undefined);

// ------------------------------------------------------------------ files

const FORMAT = 'dungeon-mapgen';
const VERSION = 1;

export function projectToJson(p: ProjectData): string {
  return JSON.stringify(
    {
      format: FORMAT,
      version: VERSION,
      name: p.name,
      themeId: p.themeId,
      playerLabels: p.playerLabels,
      levels: p.levels.map(({ name, ascii, roomStyles, props }) => ({ name, ascii, roomStyles, props })),
    },
    null,
    2,
  );
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const PROP_KINDS = new Set<string>(PROP_DEFS.map((d) => d.id));

/** Reads a project file; throws an Error with a readable message if it isn't one. */
export function projectFromJson(text: string): ProjectData {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("This file isn't valid JSON.");
  }
  if (!isObj(raw) || raw.format !== FORMAT) throw new Error("This isn't an Asciimancer project file.");
  if (typeof raw.version !== 'number' || raw.version > VERSION) {
    throw new Error('This project was saved by a newer version of the app.');
  }
  if (!Array.isArray(raw.levels) || raw.levels.length === 0) throw new Error('The project has no levels.');
  const levels: Level[] = raw.levels.map((l: unknown, i: number) => {
    if (!isObj(l) || typeof l.ascii !== 'string') throw new Error(`Level ${i + 1} has no ASCII map.`);
    const props = (Array.isArray(l.props) ? l.props : []).filter(
      (p: unknown): p is Prop =>
        isObj(p) &&
        typeof p.id === 'string' &&
        PROP_KINDS.has(p.kind as string) &&
        typeof p.x === 'number' &&
        typeof p.y === 'number' &&
        [0, 90, 180, 270].includes(p.rot as number) &&
        (p.room === null || typeof p.room === 'string'),
    );
    return {
      ...newLevel(i, l.ascii),
      id: newLevelId(),
      name: typeof l.name === 'string' && l.name.trim() ? l.name : `Level ${i + 1}`,
      roomStyles: isObj(l.roomStyles) ? (l.roomStyles as RoomStyles) : {},
      props,
    };
  });
  return {
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : UNTITLED,
    themeId: typeof raw.themeId === 'string' ? raw.themeId : 'ink',
    playerLabels: raw.playerLabels === 'numbers' ? 'numbers' : 'none',
    levels,
  };
}

/** File-name-safe version of a name (keeps å/ä/ö). */
export function slug(s: string) {
  return (
    s
      .normalize('NFC')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '') || 'dungeon'
  );
}

export function download(data: Blob, filename: string) {
  const url = URL.createObjectURL(data);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
