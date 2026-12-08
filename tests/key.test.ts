import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { keyEntries, layoutKey, wrapText, KEY_HEADER_SPACE } from '../src/export/key';
import { PAGE_MARGIN, PAPERS } from '../src/export/layout';
import { textWidth } from '../src/export/pdf';
import { parseAscii } from '../src/parser';

const sample = parseAscii(readFileSync(new URL('./fixtures/sample.txt', import.meta.url), 'utf8'));
const A4 = PAPERS.a4;

describe('GM key entries', () => {
  it('lists every room, numbered rooms by number first, then named rooms', () => {
    const titles = keyEntries(sample, {}).map((e) => e.title);
    expect(titles).toHaveLength(sample.rooms.length);
    expect(titles[0]).toBe('01 ENTRY HALL');
    expect(titles.at(-1)).toBe('STAIRWELL');
    const numbers = titles.slice(0, -1).map((t) => Number(t.split(' ')[0]));
    expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
  });

  it('sorts numbers numerically and uses the room panel notes, label and number overrides', () => {
    const m = parseAscii(
      ['+--------+--------+--------+', '| 10 B   | 2 A    | CELLAR |', '|        |        |        |', '+--------+--------+--------+'].join('\n'),
    );
    const e = keyEntries(m, { '10': { notes: 'goblin boss\n\n  spare key under rug  ' }, '2': { name: 'ARMOURY' } });
    expect(e.map((x) => x.title)).toEqual(['2 ARMOURY', '10 B', 'CELLAR']);
    expect(e[1]!.notes).toEqual(['goblin boss', 'spare key under rug']);
    expect(e[0]!.notes).toEqual([]);
  });
});

describe('wrapText', () => {
  it('keeps every line within the width and loses no words', () => {
    const text = 'The altar is carved from a single block of black basalt and hums faintly when touched by moonlight.';
    const lines = wrapText(text, 10, 150);
    expect(lines.length).toBeGreaterThan(2);
    for (const l of lines) expect(textWidth(l, 10)).toBeLessThanOrEqual(150);
    expect(lines.join(' ')).toBe(text);
  });

  it('cuts a word longer than the line', () => {
    const lines = wrapText('x'.repeat(200), 10, 100);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join('')).toBe('x'.repeat(200));
  });
});

describe('layoutKey', () => {
  it('puts a short key on one page below the heading, inside the margins', () => {
    const pages = layoutKey(keyEntries(sample, {}), A4.w, A4.h);
    expect(pages).toHaveLength(1);
    for (const l of pages[0]!) {
      expect(l.y).toBeGreaterThan(PAGE_MARGIN + KEY_HEADER_SPACE);
      expect(l.y).toBeLessThanOrEqual(A4.h - PAGE_MARGIN);
      expect(l.x + textWidth(l.text, l.size, l.bold)).toBeLessThanOrEqual(A4.w - PAGE_MARGIN + 0.01);
    }
  });

  it('continues a long key on more pages without splitting a room', () => {
    const entries = Array.from({ length: 40 }, (_, i) => ({
      title: `${i + 1} ROOM ${i + 1}`,
      notes: ['a short note', 'another note that is somewhat longer than the first one'],
    }));
    const pages = layoutKey(entries, A4.w, A4.h);
    expect(pages.length).toBeGreaterThan(1);
    // Each room's title and both notes are on the same page.
    for (const p of pages) {
      const titles = p.filter((l) => l.bold).length;
      expect(p.filter((l) => !l.bold)).toHaveLength(titles * 2);
      for (const l of p) expect(l.y).toBeLessThanOrEqual(A4.h - PAGE_MARGIN);
    }
    expect(pages.flat().filter((l) => l.bold)).toHaveLength(40);
  });

  it('splits a room taller than a page, and keeps å/ä/ö', () => {
    const pages = layoutKey([{ title: '1 KÄLLARE', notes: Array.from({ length: 80 }, (_, i) => `rad ${i} på öster`) }], A4.w, A4.h);
    expect(pages.length).toBe(2);
    expect(pages[0]![0]!.text).toBe('1 KÄLLARE');
    expect(pages.flat()).toHaveLength(81);
  });

  it('gives an empty key one page', () => {
    expect(layoutKey([], A4.w, A4.h)).toEqual([[]]);
  });
});
