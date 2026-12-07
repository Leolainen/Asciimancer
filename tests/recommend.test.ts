import { describe, expect, it } from 'vitest';
import { PAPERS } from '../src/export/layout';
import { fitsOnePage, recommendPoster, recommendRoomPaper, smallestIsoSheet } from '../src/export/recommend';

describe('paper recommendations', () => {
  it('knows what fits one page at 1 inch per square', () => {
    // A4 holds 7 × 10 squares within the margins (or 10 × 7 turned).
    expect(fitsOnePage({ w: 7, h: 10 }, PAPERS.a4)).toBe(true);
    expect(fitsOnePage({ w: 10, h: 7 }, PAPERS.a4)).toBe(true);
    expect(fitsOnePage({ w: 8, h: 11 }, PAPERS.a4)).toBe(false);
    expect(fitsOnePage({ w: 15, h: 9 }, PAPERS.a3)).toBe(true);
  });

  it('recommends A4 for small rooms, A3 when a room needs it', () => {
    expect(recommendRoomPaper([{ w: 6, h: 5 }, { w: 9, h: 6 }])).toEqual({ paper: 'a4', allFit: true });
    // A 65 × 35 ft hall with its border: 15 × 9 squares.
    expect(recommendRoomPaper([{ w: 6, h: 5 }, { w: 15, h: 9 }])).toEqual({ paper: 'a3', allFit: true });
    // A courtyard bigger than A3.
    expect(recommendRoomPaper([{ w: 33, h: 16 }])).toEqual({ paper: 'a3', allFit: false });
  });

  it('names the smallest ISO sheet for big areas', () => {
    expect(smallestIsoSheet({ w: 15, h: 9 })).toBe('A3');
    expect(smallestIsoSheet({ w: 12, h: 21 })).toBe('A2');
    // A1 is 84 cm: 32 squares inside the margins, one short of the 33-square courtyard.
    expect(smallestIsoSheet({ w: 33, h: 16 })).toBe('A0');
    expect(smallestIsoSheet({ w: 33, h: 50 })).toBeNull();
  });

  it('recommends the smallest poster that keeps 1 inch squares', () => {
    expect(recommendPoster([{ w: 14, h: 10 }])).toBe('a3');
    expect(recommendPoster([{ w: 14, h: 10 }, { w: 30, h: 44 }])).toBe('a0');
    // A 155 × 240 ft map (33 × 50 squares) is too long even for A0.
    expect(recommendPoster([{ w: 33, h: 50 }])).toBe('actual');
  });
});
