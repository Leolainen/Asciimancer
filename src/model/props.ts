/**
 * Hand-placed props. A prop is stored relative to the room it stands in, so it follows the
 * room when the ASCII changes (rooms are matched by Room.key, like room styles).
 */

import type { MapModel } from '../parser';

export type PropKind =
  | 'crate'
  | 'barrel'
  | 'sack'
  | 'chest'
  | 'table'
  | 'round-table'
  | 'chair'
  | 'bed'
  | 'bookshelf'
  | 'weapon-rack'
  | 'statue'
  | 'pillar'
  | 'altar'
  | 'sarcophagus'
  | 'throne'
  | 'rug'
  | 'brazier'
  | 'campfire'
  | 'cauldron'
  | 'well'
  | 'cart'
  | 'rubble';

export interface PropDef {
  id: PropKind;
  name: string;
  /** Footprint in squares before rotation. */
  w: number;
  h: number;
  group: 'Storage' | 'Furniture' | 'Stone & shrine' | 'Fire & water' | 'Outdoor';
}

export const PROP_DEFS: readonly PropDef[] = [
  { id: 'crate', name: 'Crate', w: 1, h: 1, group: 'Storage' },
  { id: 'barrel', name: 'Barrel', w: 1, h: 1, group: 'Storage' },
  { id: 'sack', name: 'Sack', w: 0.5, h: 0.5, group: 'Storage' },
  { id: 'chest', name: 'Chest', w: 1, h: 0.5, group: 'Storage' },
  { id: 'table', name: 'Table', w: 2, h: 1, group: 'Furniture' },
  { id: 'round-table', name: 'Round table', w: 2, h: 2, group: 'Furniture' },
  { id: 'chair', name: 'Chair', w: 0.5, h: 0.5, group: 'Furniture' },
  { id: 'bed', name: 'Bed', w: 1, h: 2, group: 'Furniture' },
  { id: 'bookshelf', name: 'Bookshelf', w: 2, h: 0.5, group: 'Furniture' },
  { id: 'weapon-rack', name: 'Weapon rack', w: 2, h: 0.5, group: 'Furniture' },
  { id: 'rug', name: 'Rug', w: 2, h: 3, group: 'Furniture' },
  { id: 'throne', name: 'Throne', w: 1, h: 1, group: 'Furniture' },
  { id: 'statue', name: 'Statue', w: 1, h: 1, group: 'Stone & shrine' },
  { id: 'pillar', name: 'Pillar', w: 1, h: 1, group: 'Stone & shrine' },
  { id: 'altar', name: 'Altar', w: 2, h: 1, group: 'Stone & shrine' },
  { id: 'sarcophagus', name: 'Sarcophagus', w: 1, h: 2, group: 'Stone & shrine' },
  { id: 'brazier', name: 'Brazier', w: 1, h: 1, group: 'Fire & water' },
  { id: 'campfire', name: 'Campfire', w: 1, h: 1, group: 'Fire & water' },
  { id: 'cauldron', name: 'Cauldron', w: 1, h: 1, group: 'Fire & water' },
  { id: 'well', name: 'Well', w: 2, h: 2, group: 'Fire & water' },
  { id: 'cart', name: 'Cart', w: 2, h: 3, group: 'Outdoor' },
  { id: 'rubble', name: 'Rubble', w: 1, h: 1, group: 'Outdoor' },
];

export const propDef = (kind: PropKind): PropDef => PROP_DEFS.find((d) => d.id === kind) ?? PROP_DEFS[0]!;

export type Rotation = 0 | 90 | 180 | 270;

/** Saved form. */
export interface Prop {
  id: string;
  kind: PropKind;
  /** Room.key the prop stands in, or null = absolute map coordinates. */
  room: string | null;
  /** Centre, in squares: relative to the room's top-left square, or absolute if room is null. */
  x: number;
  y: number;
  rot: Rotation;
}

/** Prop in absolute map square coordinates, ready to draw. */
export interface PlacedProp {
  id: string;
  kind: PropKind;
  x: number;
  y: number;
  rot: Rotation;
  roomId: number | null;
}

/** Footprint after rotation. */
export function footprint(kind: PropKind, rot: Rotation): { w: number; h: number } {
  const d = propDef(kind);
  return rot === 90 || rot === 270 ? { w: d.h, h: d.w } : { w: d.w, h: d.h };
}

/** Snap a centre so the footprint's top-left lands on the half-square grid. */
export function snapCentre(v: number, size: number): number {
  return Math.round((v - size / 2) * 2) / 2 + size / 2;
}

export function toPlaced(m: MapModel, p: Prop): PlacedProp | null {
  if (p.room == null) return { id: p.id, kind: p.kind, x: p.x, y: p.y, rot: p.rot, roomId: null };
  const room = m.rooms.find((r) => r.key === p.room);
  if (!room) return null;
  return { id: p.id, kind: p.kind, x: room.bounds.x + p.x, y: room.bounds.y + p.y, rot: p.rot, roomId: room.id };
}

/** Store a prop at absolute (x, y), attached to whichever room is under its centre. */
export function fromAbsolute(m: MapModel, base: Omit<Prop, 'room' | 'x' | 'y'>, x: number, y: number): Prop {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  const cell = cx >= 0 && cy >= 0 && cx < m.width && cy < m.height ? m.cells[cy * m.width + cx]! : -1;
  const room = cell >= 0 ? m.rooms[cell] : undefined;
  if (!room) return { ...base, room: null, x, y };
  return { ...base, room: room.key, x: x - room.bounds.x, y: y - room.bounds.y };
}

/** Topmost prop whose footprint contains the point. */
export function hitProp(placed: PlacedProp[], x: number, y: number): PlacedProp | null {
  for (let i = placed.length - 1; i >= 0; i--) {
    const p = placed[i]!;
    const { w, h } = footprint(p.kind, p.rot);
    if (Math.abs(x - p.x) <= w / 2 && Math.abs(y - p.y) <= h / 2) return p;
  }
  return null;
}

export const newPropId = () => Math.random().toString(36).slice(2, 10);
