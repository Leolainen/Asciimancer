import { describe, expect, it } from 'vitest';
import { fitHandout, fitPoster, MAX_PDF_SIDE, OVERLAP, PAGE_MARGIN, POSTER_MARGIN, ptToMm, SQUARE_PT, tileBattleMap } from '../src/export/layout';
import { PdfDoc } from '../src/export/pdf';
import { buildPrompt, EXAMPLE_MAP, withRulers } from '../src/model/prompt';
import { LEGEND } from '../src/parser/legend';
import { Edge, parseAscii } from '../src/parser';

describe('battle map tiling', () => {
  it('fits a small map on one page', () => {
    const t = tileBattleMap({ w: 6, h: 8 }, 'a4');
    expect(t.tiles).toHaveLength(1);
    expect(t.tiles[0]).toMatchObject({ name: 'A1', sx: 0, sy: 0, sw: 6, sh: 8, right: false, below: false });
  });

  it('covers the whole map with overlapping pages', () => {
    const map = { w: 35, h: 52 };
    const t = tileBattleMap(map, 'a4');
    const { cols, rows } = t.perPage;
    // Everything fits within the printable area.
    expect(cols * SQUARE_PT).toBeLessThanOrEqual(t.pageW - 2 * PAGE_MARGIN);
    expect(rows * SQUARE_PT).toBeLessThanOrEqual(t.pageH - 2 * PAGE_MARGIN);
    // Every square is on some page; neighbours share OVERLAP squares.
    for (let x = 0; x < map.w; x++) expect(t.tiles.some((p) => p.sx <= x && x < p.sx + p.sw)).toBe(true);
    for (let y = 0; y < map.h; y++) expect(t.tiles.some((p) => p.sy <= y && y < p.sy + p.sh)).toBe(true);
    const a1 = t.tiles.find((p) => p.name === 'A1')!;
    const b1 = t.tiles.find((p) => p.name === 'B1')!;
    expect(a1.sx + a1.sw - b1.sx).toBe(OVERLAP);
    expect(t.tiles.at(-1)!.right).toBe(false);
  });

  it('turns the paper when that needs fewer pages', () => {
    expect(tileBattleMap({ w: 20, h: 6 }, 'a4').landscape).toBe(true);
    expect(tileBattleMap({ w: 6, h: 20 }, 'a4').landscape).toBe(false);
  });

  it('fits a handout inside the margins', () => {
    const h = fitHandout({ w: 3000, h: 1000 }, 'a4');
    expect(h.landscape).toBe(true);
    expect(h.x).toBeGreaterThanOrEqual(PAGE_MARGIN - 0.01);
    expect(h.x + h.w).toBeLessThanOrEqual(h.pageW - PAGE_MARGIN + 0.01);
    expect(h.y + h.h).toBeLessThanOrEqual(h.pageH - PAGE_MARGIN + 0.01);
  });
});

describe('pdf writer', () => {
  it('writes a well-formed file with a correct xref table', () => {
    const doc = new PdfDoc();
    const img = doc.addImage({ jpeg: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), width: 2, height: 2 });
    const p = doc.addPage(595, 842);
    p.image(img, 10, 10, 100, 100);
    p.text(20, 20, 'Nivå 1 (källare)', { bold: true });
    p.line(0, 0, 10, 10, { dash: [3, 2] });
    doc.addPage(842, 595).rect(1, 1, 5, 5);
    const bytes = doc.toBytes();
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(text).toContain('/Count 2');
    expect(text).toContain('(Niv\\345 1 \\(k\\344llare\\))');
    // Each xref offset points at "N 0 obj".
    const startxref = Number(/startxref\n(\d+)/.exec(text)![1]);
    const entries = text.slice(startxref).split('\n').slice(3).filter((l) => / n $/.test(l));
    entries.forEach((e, i) => {
      const off = Number(e.slice(0, 10));
      expect(text.slice(off, off + 10)).toMatch(new RegExp(`^${i + 1} 0 obj`));
    });
  });
});

describe('AI prompt', () => {
  it('has an example map that parses cleanly, with and without rulers', () => {
    for (const text of [EXAMPLE_MAP, withRulers(EXAMPLE_MAP)]) {
      const m = parseAscii(text);
      expect(m.warnings).toEqual([]);
      expect(m.rooms.map((r) => `${r.number} ${r.name}`)).toEqual(['1 GUARD ROOM', '2 ARMOURY', '3 GREAT HALL']);
      const edges = [...m.hEdges, ...m.vEdges];
      for (const k of [Edge.Door, Edge.Window, Edge.Drape, Edge.Opening, Edge.Secret]) expect(edges).toContain(k);
      expect(m.features.map((f) => f.kind).sort()).toEqual(['fountain', 'stairs-down', 'trap', 'tree']);
    }
    expect(parseAscii(withRulers(EXAMPLE_MAP)).scale.source).toEqual({ x: 'ruler', y: 'ruler' });
  });

  it('lists every legend symbol and includes the description', () => {
    const p = buildPrompt({ rulers: false, description: 'A flooded crypt with three levels.' });
    for (const e of LEGEND) expect(p).toContain(e.symbol);
    expect(p).toContain('A flooded crypt with three levels.');
    // Wall symbols next to letters are read as text: the prompt must say so.
    expect(p).toContain('`D`, `S`, `:` and `)` must never have a letter directly beside them');
    expect(p).toMatch(/Never let a word's letter sit in the same column as a vertical wall/);
    expect(p).not.toContain('## The dungeon to draw\n\n');
    expect(buildPrompt({ rulers: false, description: '  ' })).not.toContain('The dungeon to draw');
  });
});

describe('battle map without overlap', () => {
  it('needs fewer pages and tiles edge to edge', () => {
    const map = { w: 33, h: 50 };
    const withOverlap = tileBattleMap(map, 'a4', 1);
    const none = tileBattleMap(map, 'a4', 0);
    expect(none.tiles.length).toBeLessThan(withOverlap.tiles.length);
    const a1 = none.tiles.find((p) => p.name === 'A1')!;
    const b1 = none.tiles.find((p) => p.name === 'B1')!;
    expect(b1.sx).toBe(a1.sx + a1.sw);
  });
});

describe('poster', () => {
  const big = { w: 33, h: 50 };
  it('makes an actual-size page exactly the size of the map', () => {
    const p = fitPoster(big, 'actual');
    expect(p).toMatchObject({ pageW: 33 * 72, pageH: 50 * 72, x: 0, y: 0, squarePt: 72, clamped: false });
  });

  it('scales a big map down to fit a paper size, inside the margin', () => {
    const a3 = fitPoster(big, 'a3');
    expect(ptToMm(a3.squarePt)).toBeCloseTo(8, 1); // (420 mm - 2 × 10 mm) / 50 squares
    expect(a3.x).toBeGreaterThanOrEqual(POSTER_MARGIN - 0.01);
    expect(a3.y + a3.h).toBeLessThanOrEqual(a3.pageH - POSTER_MARGIN + 0.01);
    expect(fitPoster(big, 'a0').squarePt).toBeGreaterThan(a3.squarePt);
  });

  it('never prints squares bigger than 1 inch', () => {
    const small = fitPoster({ w: 8, h: 6 }, 'a0');
    expect(small.squarePt).toBe(72);
    expect(small.landscape).toBe(true);
  });

  it('clamps actual size to the largest page a PDF allows', () => {
    const huge = fitPoster({ w: 300, h: 100 }, 'actual');
    expect(huge.clamped).toBe(true);
    expect(huge.pageW).toBeLessThanOrEqual(MAX_PDF_SIDE);
  });
});
