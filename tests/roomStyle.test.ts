import { describe, expect, it } from 'vitest';
import { applyPreset, resolveRoom, type ResolvedRoom } from '../src/model/roomStyle';
import { Cell, Edge, parseAscii } from '../src/parser';
import { edgeStyle } from '../src/render/walls';

const two = parseAscii(`
+-------+-------+
|1 HALL |2 CELL |
|       D       |
+-------+-------+`);

describe('room styles', () => {
  it('falls back to the ASCII for labels and notes', () => {
    const r = resolveRoom(two.rooms[0]!, {});
    expect(r).toMatchObject({ number: '1', name: 'HALL', floor: 'default', outdoor: false, walls: 'default' });
  });

  it('applies label overrides, empty string clears', () => {
    const r = resolveRoom(two.rooms[0]!, { '1': { name: 'GREAT HALL', number: '', notes: 'a\n\n b ' } });
    expect(r.name).toBe('GREAT HALL');
    expect(r.number).toBeNull();
    expect(r.notes).toEqual(['a', 'b']);
  });

  it('presets replace the look but keep label and player settings', () => {
    const before = { name: 'X', player: 'hidden' as const, floor: 'water' as const, walls: 'ruined' as const };
    const after = applyPreset(before, 'garden');
    expect(after).toEqual({ name: 'X', player: 'hidden', preset: 'garden', floor: 'grass', outdoor: true, walls: 'hedge' });
  });
});

describe('wall style per edge', () => {
  const room = (walls: ResolvedRoom['walls']) => ({ walls }) as ResolvedRoom;

  it('non-default beats default', () => {
    expect(edgeStyle([room('default'), room('wood')], 0, 1)).toBe('wood');
  });

  it('iron bars only between two rooms', () => {
    expect(edgeStyle([room('bars')], 0, Cell.Outside)).toBe('default');
    expect(edgeStyle([room('bars'), room('default')], 0, 1)).toBe('bars');
  });
});

describe('player map hiding', async () => {
  const { hideRooms } = await import('../src/render/geometry');

  it('turns a hidden room into rock and its door into wall', () => {
    const hidden = hideRooms(two, new Set([1]));
    const cellIds = new Set(hidden.cells);
    expect(cellIds.has(1)).toBe(false);
    expect(cellIds.has(Cell.Solid)).toBe(true);
    expect([...hidden.vEdges].includes(Edge.Door)).toBe(false);
    // Original untouched.
    expect([...two.vEdges].includes(Edge.Door)).toBe(true);
  });
});
