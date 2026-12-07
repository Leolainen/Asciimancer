/** Page layout for print exports (pure; all sizes in PDF points, 72 per inch). */

export type PaperId = 'a4' | 'a3' | 'a2' | 'a1' | 'a0' | 'letter';

const mm = (v: number) => (v * 72) / 25.4;

/** Paper for paged exports. A2 and larger need a print shop (`shop`). */
export const PAPERS: Record<PaperId, { name: string; w: number; h: number; shop?: boolean }> = {
  a4: { name: 'A4', w: mm(210), h: mm(297) },
  a3: { name: 'A3', w: mm(297), h: mm(420) },
  a2: { name: 'A2', w: mm(420), h: mm(594), shop: true },
  a1: { name: 'A1', w: mm(594), h: mm(841), shop: true },
  a0: { name: 'A0', w: mm(841), h: mm(1189), shop: true },
  letter: { name: 'US Letter', w: 612, h: 792 },
};

/** Unprintable border most home printers need, plus room for page labels. */
export const PAGE_MARGIN = 0.45 * 72;
/** One 5 ft square on the battle map. */
export const SQUARE_PT = 72;
/** Default squares shared between neighbouring pages, to line them up. */
export const OVERLAP = 1;

export interface Tile {
  /** Column/row of the page in the grid of pages. */
  col: number;
  row: number;
  /** "A1": column letter, row number. */
  name: string;
  /** Source area in squares (of the whole rendered map, margin included). */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  /** A page to the right / below exists (so this page's last column/row is overlap). */
  right: boolean;
  below: boolean;
}

export interface TiledLayout {
  pageW: number;
  pageH: number;
  landscape: boolean;
  /** Squares that fit on one page. */
  perPage: { cols: number; rows: number };
  cols: number;
  rows: number;
  /** Squares shared by neighbouring pages. */
  overlap: number;
  tiles: Tile[];
}

export const colName = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : `${colName(Math.floor(i / 26) - 1)}${colName(i % 26)}`);

function pagesNeeded(total: number, fit: number, overlap: number) {
  if (total <= fit) return 1;
  return Math.ceil((total - fit) / (fit - overlap)) + 1;
}

function tile(total: { w: number; h: number }, paper: { w: number; h: number }, landscape: boolean, overlap: number): TiledLayout {
  const pageW = landscape ? paper.h : paper.w;
  const pageH = landscape ? paper.w : paper.h;
  const perCols = Math.floor((pageW - 2 * PAGE_MARGIN) / SQUARE_PT);
  const perRows = Math.floor((pageH - 2 * PAGE_MARGIN) / SQUARE_PT);
  const cols = pagesNeeded(total.w, perCols, overlap);
  const rows = pagesNeeded(total.h, perRows, overlap);
  const tiles: Tile[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const sx = c * (perCols - overlap);
      const sy = r * (perRows - overlap);
      tiles.push({
        col: c,
        row: r,
        name: `${colName(c)}${r + 1}`,
        sx,
        sy,
        sw: Math.min(perCols, total.w - sx),
        sh: Math.min(perRows, total.h - sy),
        right: c < cols - 1,
        below: r < rows - 1,
      });
    }
  return { pageW, pageH, landscape, perPage: { cols: perCols, rows: perRows }, cols, rows, overlap, tiles };
}

/** Battle map at 1 square = 1 inch, split over pages; picks the orientation needing fewer pages. */
export function tileBattleMap(squares: { w: number; h: number }, paper: PaperId, overlap = OVERLAP): TiledLayout {
  const p = PAPERS[paper];
  const portrait = tile(squares, p, false, overlap);
  const landscape = tile(squares, p, true, overlap);
  return landscape.tiles.length < portrait.tiles.length ? landscape : portrait;
}

export interface HandoutLayout {
  pageW: number;
  pageH: number;
  landscape: boolean;
  /** Where the map image goes. */
  x: number;
  y: number;
  w: number;
  h: number;
  titleY: number;
}

export const HANDOUT_TITLE_SPACE = 34;

/** Whole map fit to one page under a title, in the orientation that shows it biggest. */
export function fitHandout(image: { w: number; h: number }, paper: PaperId): HandoutLayout {
  const p = PAPERS[paper];
  const fit = (landscape: boolean): HandoutLayout => {
    const pageW = landscape ? p.h : p.w;
    const pageH = landscape ? p.w : p.h;
    const availW = pageW - 2 * PAGE_MARGIN;
    const availH = pageH - 2 * PAGE_MARGIN - HANDOUT_TITLE_SPACE;
    const s = Math.min(availW / image.w, availH / image.h);
    const w = image.w * s;
    const h = image.h * s;
    const top = PAGE_MARGIN + HANDOUT_TITLE_SPACE;
    return { pageW, pageH, landscape, x: (pageW - w) / 2, y: top + (availH - h) / 2, w, h, titleY: PAGE_MARGIN + 16 };
  };
  const a = fit(false);
  const b = fit(true);
  return b.w > a.w ? b : a;
}

// ------------------------------------------------------------------ poster (one big page)

const MM = 72 / 25.4;

export type PosterSize = 'actual' | 'a0' | 'a1' | 'a2' | 'a3';

export const POSTER_SIZES: Record<Exclude<PosterSize, 'actual'>, { name: string; w: number; h: number }> = {
  a0: { name: 'A0', w: 841 * MM, h: 1189 * MM },
  a1: { name: 'A1', w: 594 * MM, h: 841 * MM },
  a2: { name: 'A2', w: 420 * MM, h: 594 * MM },
  a3: { name: 'A3', w: 297 * MM, h: 420 * MM },
};

/** Standard miniatures stand on 1 inch (25 mm) bases; smaller squares don't fit them. */
export const MINI_SQUARE_PT = SQUARE_PT;
/** PDF pages can't be larger than 200 inches a side. */
export const MAX_PDF_SIDE = 200 * 72;
/** White border on fixed paper sizes (print shops usually can't print to the edge). */
export const POSTER_MARGIN = 10 * MM;

export interface PosterLayout {
  pageW: number;
  pageH: number;
  landscape: boolean;
  /** Where the map image goes. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Printed size of one 5 ft square. */
  squarePt: number;
  /** Actual size was asked for but is larger than a PDF page can be, so it was scaled down. */
  clamped: boolean;
}

/**
 * One page for a print shop. `actual`: the page is exactly the map at 1 inch per square
 * (no margin; the map has its own border). Paper sizes: the map is scaled to fit.
 */
export function fitPoster(squares: { w: number; h: number }, size: PosterSize): PosterLayout {
  if (size === 'actual') {
    const s = Math.min(SQUARE_PT, MAX_PDF_SIDE / Math.max(squares.w, squares.h));
    const w = squares.w * s;
    const h = squares.h * s;
    return { pageW: w, pageH: h, landscape: w > h, x: 0, y: 0, w, h, squarePt: s, clamped: s < SQUARE_PT };
  }
  const p = POSTER_SIZES[size];
  const fit = (landscape: boolean): PosterLayout => {
    const pageW = landscape ? p.h : p.w;
    const pageH = landscape ? p.w : p.h;
    // Never larger than actual size: bigger squares don't suit miniatures either.
    const s = Math.min(SQUARE_PT, (pageW - 2 * POSTER_MARGIN) / squares.w, (pageH - 2 * POSTER_MARGIN) / squares.h);
    const w = squares.w * s;
    const h = squares.h * s;
    return { pageW, pageH, landscape, x: (pageW - w) / 2, y: (pageH - h) / 2, w, h, squarePt: s, clamped: false };
  };
  const a = fit(false);
  const b = fit(true);
  // Same scale either way (map fits at 1 inch): keep the orientation that matches the map.
  if (Math.abs(a.squarePt - b.squarePt) < 1e-6) return squares.w > squares.h ? b : a;
  return b.squarePt > a.squarePt ? b : a;
}

export const ptToMm = (pt: number) => pt / MM;
