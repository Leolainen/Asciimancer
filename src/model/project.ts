/**
 * Levels: each has its own ASCII, room styles and props. Levels are numbered by position
 * (1-based); stairs refer to these numbers (`>2` = stairs down to level 2).
 */

import type { MapModel, ParseWarning, TextPos } from '../parser';
import type { Prop } from './props';
import type { RoomStyles } from './roomStyle';

export interface Level {
  id: string;
  name: string;
  ascii: string;
  roomStyles: RoomStyles;
  props: Prop[];
}

export const NEW_LEVEL_ASCII = `+-----------------+
|1 ROOM           |
|                 |
|  <              |
+-----------------+`;

export const newLevelId = () => Math.random().toString(36).slice(2, 10);

export function newLevel(index: number, ascii = NEW_LEVEL_ASCII): Level {
  return { id: newLevelId(), name: `Level ${index + 1}`, ascii, roomStyles: {}, props: [] };
}

/** Where a stair leads: explicit target, else the next (down) or previous (up) level. */
export function stairTarget(kind: 'stairs-up' | 'stairs-down', targetLevel: number | undefined, level: number) {
  return targetLevel ?? (kind === 'stairs-down' ? level + 1 : level - 1);
}

export interface StairLink {
  roomId: number | null;
  kind: 'stairs-up' | 'stairs-down';
  target: number;
  /** Target level exists. */
  valid: boolean;
  /** Where the `<`/`>` is in the ASCII. */
  at?: TextPos;
}

export function stairsOf(model: MapModel, level: number, levelCount: number): StairLink[] {
  return model.features.flatMap((f) => {
    if (f.kind !== 'stairs-up' && f.kind !== 'stairs-down') return [];
    const target = stairTarget(f.kind, f.targetLevel, level);
    return [{ roomId: f.roomId, kind: f.kind, target, valid: target >= 1 && target <= levelCount, at: f.at }];
  });
}

/**
 * Warnings for level `level` (1-based): stairs into nowhere, and stairs whose target level
 * has no stairs leading back.
 */
export function stairWarnings(models: MapModel[], level: number): ParseWarning[] {
  const model = models[level - 1];
  if (!model) return [];
  const out: ParseWarning[] = [];
  const roomName = (id: number | null) => {
    const r = id == null ? null : model.rooms[id];
    return r ? [r.number, r.name].filter(Boolean).join(' ') || 'an unnamed room' : 'no room';
  };
  for (const s of stairsOf(model, level, models.length)) {
    const dir = s.kind === 'stairs-down' ? 'down' : 'up';
    if (!s.valid) {
      out.push({ message: `Stairs ${dir} in ${roomName(s.roomId)} lead to level ${s.target}, which doesn't exist.`, at: s.at });
      continue;
    }
    const back = stairsOf(models[s.target - 1]!, s.target, models.length).some((t) => t.target === level);
    if (!back) {
      out.push({ message: `Stairs ${dir} in ${roomName(s.roomId)} lead to level ${s.target}, which has no stairs back.`, at: s.at });
    }
  }
  return out;
}
