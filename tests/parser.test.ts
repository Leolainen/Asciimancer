import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Cell, Edge, modelToDebugAscii, parseAscii, type MapModel } from '../src/parser';

const sample = readFileSync(new URL('./fixtures/sample.txt', import.meta.url), 'utf8');

const room = (m: MapModel, key: string) => {
  const r = m.rooms.find((x) => x.key === key);
  if (!r) throw new Error(`no room ${key}; have ${m.rooms.map((x) => x.key).join(', ')}`);
  return r;
};
const count = (m: MapModel, kind: number) =>
  [...m.vEdges, ...m.hEdges].filter((e) => e === kind).length;

describe('sample dungeon (rulers, multi-line labels)', () => {
  const m = parseAscii(sample);

  it('reads the scale from both rulers', () => {
    expect(m.scale).toEqual({ ftPerCol: 2.5, ftPerRow: 5, source: { x: 'ruler', y: 'ruler' } });
    expect(m.width * 5).toBe(125);
    expect(m.height * 5).toBe(150);
  });

  it('finds every room with joined, multi-line names', () => {
    const names = Object.fromEntries(m.rooms.map((r) => [r.key, r.name]));
    expect(names).toEqual({
      '01': 'ENTRY HALL',
      '02': 'GUARDROOM', // "GUARD-" + "ROOM"
      '03': null, // number only
      '04': 'BARRACKS',
      '05': 'CLOISTER',
      '06': 'CHAPEL',
      '07': 'MESS & KITCHEN', // capitals continue on the next line
      '08': 'HOARD',
      '09': 'WARD',
      '10': 'CELLS',
      STAIRWELL: 'STAIRWELL', // name only
    });
  });

  it('keeps other text as GM notes', () => {
    expect(room(m, '01').notes).toEqual(['statues, cobwebs']);
    expect(room(m, '05').notes).toEqual(['(garden)']);
    expect(room(m, '10').notes).toEqual(['chains, straw']);
    expect(room(m, 'STAIRWELL').notes).toEqual(['(sealed)']);
  });

  it('gets room sizes right in 5 ft squares', () => {
    expect(room(m, '01').bounds).toEqual({ x: 0, y: 0, w: 10, h: 8 }); // 50 × 40 ft
    expect(room(m, '03').bounds).toEqual({ x: 10, y: 6, w: 2, h: 2 }); // 10 × 10 ft closet
    expect(room(m, '05').cellCount).toBe(13 * 14); // 65 × 70 ft
    // 02 is L-shaped: 6×6 above the closet + 4×2 beside it.
    expect(room(m, '02').bounds).toEqual({ x: 10, y: 0, w: 6, h: 8 });
    expect(room(m, '02').cellCount).toBe(6 * 6 + 4 * 2);
  });

  it('reads doors, windows, drapes and openings', () => {
    // Includes the door from 01 into 05, which sits exactly on a square corner. The D of
    // "08 HOARD" sits on top of a wall corner and must not become a door.
    expect(count(m, Edge.Door)).toBe(11);
    expect(count(m, Edge.Window)).toBe(5);
    expect(count(m, Edge.Drape)).toBe(3); // 15 ft of drapes between 06 and 05
    expect(count(m, Edge.Opening)).toBe(4); // 10 ft from 05 into 08, 10 ft from 05 into 10
  });

  it('turns the walled # area in 08 HOARD into a solid block surrounded by the room', () => {
    expect([...m.cells].filter((c) => c === Cell.Solid).length).toBe(2 * 4);
    expect(room(m, '08').cellCount).toBe(6 * 8 - 2 * 4);
  });

  it('places trees and the fountain in the cloister', () => {
    const cloister = room(m, '05').id;
    expect(m.features.filter((f) => f.kind === 'tree')).toHaveLength(5);
    expect(m.features.filter((f) => f.kind === 'fountain')).toHaveLength(1);
    expect(m.features.every((f) => f.roomId === cloister)).toBe(true);
  });

  it('needs no snapping', () => {
    expect(m.warnings).toEqual([]);
  });

  it('matches the debug rendering', async () => {
    await expect(modelToDebugAscii(m)).toMatchFileSnapshot('./__snapshots__/sample.debug.txt');
  });
});

describe('secret doors and traps', () => {
  const m = parseAscii(readFileSync(new URL('./fixtures/secrets.txt', import.meta.url), 'utf8'));

  it('reads S in a wall line as a secret door, vertical and horizontal', () => {
    expect(count(m, Edge.Secret)).toBe(2);
    expect(count(m, Edge.Door)).toBe(1);
    // Vertical: between VAULT and STUDY, third square down. Horizontal: under VAULT, fourth square.
    expect(m.vEdges[2 * (m.width + 1) + 6]).toBe(Edge.Secret);
    expect(m.hEdges[4 * m.width + 3]).toBe(Edge.Secret);
  });

  it('leaves the S letters of a label touching the wall alone', () => {
    // "3 CROSSROADS" sits right under the wall: one S under a corner, one under the secret door.
    expect(room(m, '3').name).toBe('CROSSROADS');
    expect(m.warnings).toEqual([]);
  });

  it('places a trap per ^ in the room it is in', () => {
    const traps = m.features.filter((f) => f.kind === 'trap').map((f) => [f.x, f.y, f.roomId]);
    expect(traps).toEqual([
      [1, 3, room(m, '1').id], // "^^" is two characters = two squares
      [2, 3, room(m, '1').id],
      [10, 3, room(m, '2').id],
      [8, 6, room(m, '3').id],
    ]);
  });
});

describe('letters of a word lined up with walls', () => {
  // A one-row (10 ft) corridor whose name has a D or S exactly between the wall ends above and
  // below it. Read top to bottom that column is "+", "D", "+": it must not become a door.
  const corridor = (row: string) =>
    parseAscii(
      [
        '+---------+---------+',
        '|1 WEST   |2 EAST   |',
        '+---------+---------+',
        row,
        '+---------+---------+',
        '|3 NORTH  |4 SOUTH  |',
        '+---------+---------+',
      ].join('\n'),
    );

  it.each([
    ['the D of CORRIDOR', '|    CORRIDOR       |', 'CORRIDOR'],
    ['the S of VESTIBULE', '|       VESTIBULE   |', 'VESTIBULE'],
  ])('%s stays text', (_, row, name) => {
    const m = corridor(row);
    expect(m.rooms.map((r) => r.name)).toEqual(['WEST', 'EAST', 'NORTH', 'SOUTH', name]);
    expect(count(m, Edge.Door) + count(m, Edge.Secret)).toBe(0);
    expect(m.warnings).toEqual([]);
  });

  it('still reads a real door in a vertical wall', () => {
    const door = parseAscii(['+----+----+', '|1   |2   |', '|    D    |', '+----+----+'].join('\n'));
    expect(count(door, Edge.Door)).toBe(1);
  });
});

describe('non-ASCII labels', () => {
  it('reads å, ä and ö in names and notes', () => {
    const m = parseAscii(`
+----------------------+
|01 KÄLLARE & ÖSTRA    |
|   SALEN              |
|   fönster, låst      |
+----------------------+`);
    expect(m.rooms.map((r) => [r.name, r.notes])).toEqual([['KÄLLARE & ÖSTRA SALEN', ['fönster, låst']]]);
  });
});
describe('maps without rulers', () => {
  it('defaults to 2 chars × 1 row = 5 ft', () => {
    const m = parseAscii(`
+---------+
|  A      |
|         D
+---------+`);
    expect(m.scale.source).toEqual({ x: 'default', y: 'default' });
    expect(m.rooms).toHaveLength(1);
    expect(m.rooms[0]!.bounds).toMatchObject({ w: 5, h: 3 });
  });

  it('accepts a scale override (1 char = 5 ft)', () => {
    const m = parseAscii(
      `
+----+
|    |
|    |
+----+`,
      { ftPerCol: 5, ftPerRow: 5 },
    );
    expect(m.rooms[0]!.bounds).toMatchObject({ w: 5, h: 3 });
  });

  it('snaps half squares to the grid and reports it', () => {
    const m = parseAscii(`
+--+------+
|1 |2     |
|  |      |
+--+------+`);
    // 1 is 3 chars = 7.5 ft wide → snapped.
    expect(m.rooms.map((r) => r.bounds.w * 5)).toEqual([10, 15]);
    expect(m.warnings.some((w) => w.message.startsWith('Snapped 1'))).toBe(true);
  });
});

describe('symbols and text', () => {
  it('reads stairs with a target level', () => {
    const m = parseAscii(`
+----------+
| 1 STAIRS |
|  >2   <  |
+----------+`);
    expect(m.features.map((f) => [f.kind, f.targetLevel])).toEqual([
      ['stairs-down', 2],
      ['stairs-up', undefined],
    ]);
  });

  it('does not read a D in text next to a wall as a door', () => {
    const m = parseAscii(`
+--------+
|1 OLD   |
|  YARD  |
+--------+`);
    expect(count(m, Edge.Door)).toBe(0);
    expect(m.rooms[0]!.name).toBe('OLD YARD');
  });

  it('treats lowercase text after a number as a note, not a label', () => {
    const m = parseAscii(`
+------------+
| 1 VAULT    |
| 3 kistor   |
+------------+`);
    expect(m.rooms[0]!.name).toBe('VAULT');
    expect(m.rooms[0]!.notes).toEqual(['3 kistor']);
  });

  it('marks loose # inside a room as blocks', () => {
    const m = parseAscii(`
+--------+
|1   ##  |
|        |
+--------+`);
    expect(m.features.filter((f) => f.kind === 'block')).toHaveLength(1);
  });
});

describe('openings', () => {
  it('reads a gap in a wall between two rooms as an opening', () => {
    const m = parseAscii(`
+----------+
|1         |
+---    ---+
|2         |
+----------+`);
    expect(m.rooms).toHaveLength(2);
    expect(count(m, Edge.Opening)).toBeGreaterThan(0);
  });

  it('does not invent a room between two separate buildings', () => {
    const m = parseAscii(`
+----+ +----+
|1   | |2   |
+----+ +----+`);
    expect(m.rooms.map((r) => r.number)).toEqual(['1', '2']);
    expect(count(m, Edge.Opening)).toBe(0);
  });
});
