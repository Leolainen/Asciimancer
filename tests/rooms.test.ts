import { describe, expect, it } from 'vitest';
import { battleRooms, planRoomMaps, roomCrop, roomTitle } from '../src/export/rooms';
import { applyPreset } from '../src/model/roomStyle';
import { parseAscii } from '../src/parser';

// Room 1: 4×2 squares; room 2 (secret): 6×2 squares; room 3: 40×3 squares (a long hall).
const m = parseAscii(`
+-------+-----------+
|1 GUARD|2 VAULT    |
|       D           |
+---D---+-----------+-----------------------------------------------------------+
|3 LONG HALL                                                                    |
|                                                                               |
|                                                                               |
+-------------------------------------------------------------------------------+`);

const styles = { '1': { battleMap: true }, '2': { battleMap: true, player: 'hidden' as const }, '3': { battleMap: true } };

describe('room battle maps', () => {
  it('lists only marked rooms', () => {
    expect(battleRooms(m, { '2': { battleMap: true } }).map((r) => r.key)).toEqual(['2']);
    expect(battleRooms(m, {})).toEqual([]);
  });

  it('crops the room with one square of border, clamped to the render', () => {
    const r1 = m.rooms.find((r) => r.key === '1')!;
    // Room at (0,0) in map squares; with a 1-square render margin the border fits exactly.
    expect(roomCrop(m, r1, 1)).toEqual({ sx: 0, sy: 0, sw: r1.bounds.w + 2, sh: r1.bounds.h + 2 });
    // Without a render margin the crop can't go past the map edge.
    expect(roomCrop(m, r1, 0)).toMatchObject({ sx: 0, sy: 0, sw: r1.bounds.w + 1, sh: r1.bounds.h + 1 });
  });

  it('plans one page for small rooms and several for big ones', () => {
    const plan = planRoomMaps([{ name: 'Level 1', model: m, styles }], 'a4', 1, 'gm');
    expect(plan.map((p) => p.title)).toEqual(['1 GUARD', '2 VAULT', '3 LONG HALL']);
    expect(plan[0]!.cols * plan[0]!.rows).toBe(1);
    expect(plan[1]!.cols * plan[1]!.rows).toBe(1);
    // The hall is far wider than a sheet: split, in landscape, a single row of pages.
    expect(plan[2]!).toMatchObject({ landscape: true, rows: 1 });
    expect(plan[2]!.cols).toBeGreaterThan(1);
    expect(plan[1]!.hiddenForPlayers).toBe(true);
  });

  it('shows only the room number in player-map headers', () => {
    const r3 = m.rooms.find((r) => r.key === '3')!;
    expect(roomTitle(r3, {}, 'player')).toBe('Room 3');
    expect(roomTitle(r3, { '3': { name: 'BALLROOM' } }, 'gm')).toBe('3 BALLROOM');
  });

  it('keeps the mark when a preset is applied', () => {
    expect(applyPreset({ battleMap: true, floor: 'wood' }, 'garden').battleMap).toBe(true);
  });
});
