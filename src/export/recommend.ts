/** Paper-size recommendations for the export dialog (pure). */

import { fitPoster, PAGE_MARGIN, PAPERS, SQUARE_PT, type PaperId, type PosterSize } from './layout';

type Squares = { w: number; h: number };
type Sheet = { w: number; h: number };

/** Fits on one page at 1 inch per square (either orientation), with the usual print margin. */
export function fitsOnePage(sq: Squares, sheet: Sheet) {
  const cols = (a: number) => Math.floor((a - 2 * PAGE_MARGIN) / SQUARE_PT);
  const fit = (w: number, h: number) => sq.w <= cols(w) && sq.h <= cols(h);
  return fit(sheet.w, sheet.h) || fit(sheet.h, sheet.w);
}

/** ISO sizes from small to large, for "would fit on one A2 page" hints. */
const ISO_STEPS: { name: string; sheet: Sheet }[] = (['a4', 'a3', 'a2', 'a1', 'a0'] as const).map((id) => ({
  name: PAPERS[id].name,
  sheet: PAPERS[id],
}));

/** Smallest ISO sheet holding the area on one page at full scale, or null if even A0 is too small. */
export function smallestIsoSheet(sq: Squares): string | null {
  return ISO_STEPS.find((s) => fitsOnePage(sq, s.sheet))?.name ?? null;
}

/** Home-printer papers in the order we'd suggest them. */
const HOME_PAPERS: PaperId[] = ['a4', 'a3'];

/**
 * Room battle maps: the smallest home paper on which every room fits one page; if none does,
 * A3 (fewest pages).
 */
export function recommendRoomPaper(rooms: Squares[]): { paper: PaperId; allFit: boolean } {
  for (const paper of HOME_PAPERS) {
    if (rooms.every((r) => fitsOnePage(r, PAPERS[paper]))) return { paper, allFit: true };
  }
  return { paper: 'a3', allFit: false };
}

/** Poster: the smallest paper size that keeps 1 inch squares for every level, else actual size. */
export function recommendPoster(levels: Squares[]): PosterSize {
  const order: Exclude<PosterSize, 'actual'>[] = ['a3', 'a2', 'a1', 'a0'];
  return order.find((size) => levels.every((l) => fitPoster(l, size).squarePt >= SQUARE_PT - 0.01)) ?? 'actual';
}

/** Above this many pages a tiled battle map gets a "consider a poster" hint. */
export const MANY_PAGES = 12;
