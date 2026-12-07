/**
 * Per-room styling chosen in the app. Stored by Room.key, so it survives re-parsing the ASCII
 * as long as the room keeps its number (or name).
 */

import type { MapModel, Room } from '../parser';

export type FloorKind = 'default' | 'flagstone' | 'wood' | 'tiles' | 'cobblestone' | 'grass' | 'dirt' | 'water';
export type WallStyle = 'default' | 'wood' | 'bars' | 'hedge' | 'ruined' | 'none';
export type BlockStyle = 'rock' | 'shelves';
/** default = follow the map's player-label setting. */
export type PlayerVisibility = 'default' | 'show-name' | 'hidden';

export interface RoomStyle {
  preset?: string;
  floor?: FloorKind;
  /** Custom floor colour (#rrggbb). Replaces the floor material's colour. */
  tint?: string;
  outdoor?: boolean;
  walls?: WallStyle;
  /** How # areas belonging to this room are drawn. */
  blocks?: BlockStyle;
  /** Label overrides; undefined = use the ASCII. */
  number?: string;
  name?: string;
  /** GM notes override, one note per line. */
  notes?: string;
  player?: PlayerVisibility;
  /** Include this room in the "Room battle maps" PDF (an encounter room). */
  battleMap?: boolean;
}

export type RoomStyles = Record<string, RoomStyle>;

export interface ResolvedRoom {
  number: string | null;
  name: string | null;
  notes: string[];
  floor: FloorKind;
  tint: string | null;
  outdoor: boolean;
  walls: WallStyle;
  blocks: BlockStyle;
  player: PlayerVisibility;
}

export const FLOORS: readonly { id: FloorKind; name: string; color: string | null }[] = [
  { id: 'default', name: 'Plain', color: null },
  { id: 'flagstone', name: 'Flagstones', color: '#d8d4cb' },
  { id: 'wood', name: 'Wooden planks', color: '#dcbf93' },
  { id: 'tiles', name: 'Tiles', color: '#e6e1d6' },
  { id: 'cobblestone', name: 'Cobblestones', color: '#d3cec4' },
  { id: 'grass', name: 'Grass', color: '#bcd59c' },
  { id: 'dirt', name: 'Dirt', color: '#d3bb93' },
  { id: 'water', name: 'Water', color: '#a9d0e2' },
];

export const WALL_STYLES: readonly { id: WallStyle; name: string }[] = [
  { id: 'default', name: 'Stone' },
  { id: 'wood', name: 'Wooden' },
  { id: 'bars', name: 'Iron bars' },
  { id: 'hedge', name: 'Hedge' },
  { id: 'ruined', name: 'Ruined' },
  { id: 'none', name: 'No walls' },
];

export const BLOCK_STYLES: readonly { id: BlockStyle; name: string }[] = [
  { id: 'rock', name: 'Solid rock' },
  { id: 'shelves', name: 'Bookshelves' },
];

/** Label/notes are never touched by presets. */
export const PRESETS: readonly { id: string; name: string; style: RoomStyle }[] = [
  { id: 'indoor', name: 'Plain room', style: {} },
  { id: 'garden', name: 'Garden', style: { floor: 'grass', outdoor: true, walls: 'hedge' } },
  { id: 'courtyard', name: 'Courtyard', style: { floor: 'cobblestone', outdoor: true } },
  { id: 'cell', name: 'Prison cell', style: { floor: 'flagstone', tint: '#c4c0b8', walls: 'bars' } },
  { id: 'library', name: 'Library', style: { floor: 'wood', blocks: 'shelves' } },
  { id: 'crypt', name: 'Crypt', style: { floor: 'flagstone', tint: '#bcb7ad' } },
  { id: 'tavern', name: 'Tavern', style: { floor: 'wood', walls: 'wood' } },
  { id: 'pool', name: 'Pool', style: { floor: 'water' } },
  { id: 'ruins', name: 'Ruins', style: { floor: 'dirt', outdoor: true, walls: 'ruined' } },
];

const STYLE_KEYS = ['floor', 'tint', 'outdoor', 'walls', 'blocks'] as const;

/** Apply a preset: replaces the look, keeps label, notes and player visibility. */
export function applyPreset(current: RoomStyle | undefined, presetId: string): RoomStyle {
  const preset = PRESETS.find((p) => p.id === presetId);
  const next: RoomStyle = { ...current };
  for (const k of STYLE_KEYS) delete next[k];
  Object.assign(next, preset?.style ?? {});
  next.preset = presetId;
  return next;
}

export function resolveRoom(room: Room, styles: RoomStyles): ResolvedRoom {
  const s = styles[room.key] ?? {};
  return {
    number: s.number !== undefined ? s.number || null : room.number,
    name: s.name !== undefined ? s.name || null : room.name,
    notes:
      s.notes !== undefined
        ? s.notes
            .split('\n')
            .map((n) => n.trim())
            .filter(Boolean)
        : room.notes,
    floor: s.floor ?? 'default',
    tint: s.tint ?? null,
    outdoor: s.outdoor ?? false,
    walls: s.walls ?? 'default',
    blocks: s.blocks ?? 'rock',
    player: s.player ?? 'default',
  };
}

export const resolveAll = (m: MapModel, styles: RoomStyles): ResolvedRoom[] =>
  m.rooms.map((r) => resolveRoom(r, styles));
