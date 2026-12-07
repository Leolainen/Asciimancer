import { describe, expect, it } from 'vitest';
import { footprint, fromAbsolute, hitProp, snapCentre, toPlaced } from '../src/model/props';
import { parseAscii } from '../src/parser';

const m = parseAscii(`
+----------+----------+
|1         |2         |
|          D          |
|          |          |
+----------+----------+`);

describe('props', () => {
  it('snaps footprints to the half-square grid', () => {
    expect(snapCentre(3.2, 1)).toBe(3);
    expect(snapCentre(3.3, 1)).toBe(3.5);
    expect(snapCentre(4.1, 2)).toBe(4);
    expect(snapCentre(1.1, 0.5)).toBe(1.25);
  });

  it('swaps the footprint when rotated', () => {
    expect(footprint('table', 0)).toEqual({ w: 2, h: 1 });
    expect(footprint('table', 90)).toEqual({ w: 1, h: 2 });
  });

  it('attaches to the room under its centre and round-trips', () => {
    const p = fromAbsolute(m, { id: 'a', kind: 'crate', rot: 0 }, 7.5, 1.5);
    expect(p.room).toBe('2');
    expect(toPlaced(m, p)).toMatchObject({ x: 7.5, y: 1.5, roomId: 1 });
  });

  it('follows its room when the ASCII moves the room', () => {
    const p = fromAbsolute(m, { id: 'a', kind: 'crate', rot: 0 }, 7.5, 1.5);
    // Same rooms, shifted one square right: the outer wall moves.
    const moved = parseAscii(`
+------------+----------+
|1           |2         |
|            D          |
|            |          |
+------------+----------+`);
    expect(toPlaced(moved, p)).toMatchObject({ x: 8.5, y: 1.5 });
  });

  it('is dropped (not drawn) when its room disappears', () => {
    expect(toPlaced(m, { id: 'a', kind: 'crate', room: '9', x: 1, y: 1, rot: 0 })).toBeNull();
  });

  it('hit-tests the topmost prop', () => {
    const placed = [
      { id: 'under', kind: 'rug' as const, x: 3, y: 2.5, rot: 0 as const, roomId: 0 },
      { id: 'top', kind: 'crate' as const, x: 3.5, y: 2.5, rot: 0 as const, roomId: 0 },
    ];
    expect(hitProp(placed, 3.6, 2.4)?.id).toBe('top');
    expect(hitProp(placed, 2.2, 1.5)?.id).toBe('under');
    expect(hitProp(placed, 9, 9)).toBeNull();
  });
});
