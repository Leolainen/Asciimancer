/** Room battle maps: which rooms, and the crop around each (pure). */

import type { RoomStyles } from '../model/roomStyle';
import type { MapModel, Room } from '../parser';
import { tileBattleMap, type PaperId } from './layout';

/** Squares of context shown around a room (its walls, doors and a bit beyond). */
export const ROOM_CROP_BORDER = 1;

export interface Crop {
  /** In squares of a render with `margin` squares of border (render coordinates). */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/** The room's bounding box plus a border, clamped to the rendered area. */
export function roomCrop(model: MapModel, room: Room, margin: number, border = ROOM_CROP_BORDER): Crop {
  const W = model.width + 2 * margin;
  const H = model.height + 2 * margin;
  const x0 = Math.max(0, room.bounds.x + margin - border);
  const y0 = Math.max(0, room.bounds.y + margin - border);
  const x1 = Math.min(W, room.bounds.x + room.bounds.w + margin + border);
  const y1 = Math.min(H, room.bounds.y + room.bounds.h + margin + border);
  return { sx: x0, sy: y0, sw: x1 - x0, sh: y1 - y0 };
}

export const battleRooms = (model: MapModel, styles: RoomStyles) => model.rooms.filter((r) => styles[r.key]?.battleMap);

/** Label for page headers: number and name, or only the number on player maps. */
export function roomTitle(room: Room, styles: RoomStyles, mode: 'gm' | 'player') {
  const s = styles[room.key] ?? {};
  const number = s.number !== undefined ? s.number || null : room.number;
  const name = s.name !== undefined ? s.name || null : room.name;
  if (mode === 'player') return number ? `Room ${number}` : 'Room';
  return [number, name].filter(Boolean).join(' ') || 'Unnamed room';
}

export interface RoomPlanEntry {
  level: string;
  title: string;
  squares: { w: number; h: number };
  cols: number;
  rows: number;
  landscape: boolean;
  /** Hidden from players: on a player map it prints as solid rock. */
  hiddenForPlayers: boolean;
}

export function planRoomMaps(
  levels: { name: string; model: MapModel; styles: RoomStyles }[],
  paper: PaperId,
  overlap: number,
  mode: 'gm' | 'player',
): RoomPlanEntry[] {
  return levels.flatMap((l) =>
    battleRooms(l.model, l.styles).map((room) => {
      const c = roomCrop(l.model, room, 1);
      const t = tileBattleMap({ w: c.sw, h: c.sh }, paper, overlap);
      return {
        level: l.name,
        title: roomTitle(room, l.styles, mode),
        squares: { w: c.sw, h: c.sh },
        cols: t.cols,
        rows: t.rows,
        landscape: t.landscape,
        hiddenForPlayers: l.styles[room.key]?.player === 'hidden',
      };
    }),
  );
}
