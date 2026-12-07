/** Page layout for print exports (pure; all sizes in PDF points, 72 per inch). */

export type PaperId = 'a4' | 'a3' | 'letter';

export const PAPERS: Record<PaperId, { name: string; w: number; h: number }> = {
  a4: { name: 'A4', w: 595.28, h: 841.89 },
  a3: { name: 'A3', w: 841.89, h: 1190.55 },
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
