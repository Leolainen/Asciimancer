/** PNG and print-PDF exports (browser only: uses canvas). */

import { toPlaced, type Prop } from '../model/props';
import type { RoomStyles } from '../model/roomStyle';
import { Cell, type MapModel } from '../parser';
import { DEFAULT_RENDER, mapPixelSize, renderMap, solidOwners, type RenderOptions, type Theme } from '../render';
import { colName, fitHandout, fitPoster, PAGE_MARGIN, type PosterSize, SQUARE_PT, tileBattleMap, type PaperId } from './layout';
import { PdfDoc, type PdfPage } from './pdf';
import { keyEntries, layoutKey } from './key';
import { battleRooms, roomCrop, roomTitle, type Crop } from './rooms';

export interface ExportLevel {
  /** 1-based level number. */
  number: number;
  name: string;
  model: MapModel;
  styles: RoomStyles;
  props: Prop[];
}

export interface ExportSettings {
  projectName: string;
  theme: Theme;
  mode: 'gm' | 'player';
  playerLabels: 'none' | 'numbers';
  showNotes: boolean;
}

/** Largest canvas we ask for (browsers fail somewhere above ~16k px a side / ~250 MP). */
const MAX_PIXELS = 60e6;
const MAX_SIDE = 16000;

/** Print resolution a render at `dpi` actually gets after the canvas size limits. */
export function effectiveDpi(printedPt: { w: number; h: number }, dpi: number) {
  const w = (printedPt.w / 72) * dpi;
  const h = (printedPt.h / 72) * dpi;
  return dpi * Math.min(1, Math.sqrt(MAX_PIXELS / (w * h)), MAX_SIDE / Math.max(w, h));
}

function renderLevel(l: ExportLevel, s: ExportSettings, pxPerSquare: number, margin: number) {
  const base = { pxPerSquare, margin };
  const size = mapPixelSize(l.model, base);
  const shrink = Math.min(1, Math.sqrt(MAX_PIXELS / (size.width * size.height)), MAX_SIDE / Math.max(size.width, size.height));
  const o: RenderOptions = {
    ...DEFAULT_RENDER,
    pxPerSquare: pxPerSquare * shrink,
    margin,
    mode: s.mode,
    playerLabels: s.playerLabels,
    showNotes: s.mode === 'gm' && s.showNotes,
    selectedRoom: null,
    level: l.number,
  };
  const { width, height } = mapPixelSize(l.model, o);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const props = l.props.flatMap((p) => toPlaced(l.model, p) ?? []);
  renderMap(ctx, l.model, s.theme, o, l.styles, { props });
  return { canvas, px: o.pxPerSquare, squares: { w: l.model.width + 2 * margin, h: l.model.height + 2 * margin } };
}

const toBlob = (c: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode image.'))), type, quality));

async function jpeg(c: HTMLCanvasElement) {
  return { jpeg: new Uint8Array(await (await toBlob(c, 'image/jpeg', 0.9)).arrayBuffer()), width: c.width, height: c.height };
}

/** Lets the page repaint (progress text) between heavy steps. */
const breathe = () => new Promise((r) => setTimeout(r, 0));

const versionLabel = (s: ExportSettings) => (s.mode === 'gm' ? 'GM map' : 'Player map');

/** PNG for viewing on phone/laptop: 70 px per 5 ft square. */
export async function exportPng(l: ExportLevel, s: ExportSettings): Promise<Blob> {
  const { canvas } = renderLevel(l, s, 70, 2);
  return toBlob(canvas, 'image/png');
}

export interface BattlePlan {
  pages: number;
  perLevel: { name: string; cols: number; rows: number; landscape: boolean }[];
}

/** Page counts for the export dialog. */
export function planBattleMap(levels: ExportLevel[], paper: PaperId, overlap: number): BattlePlan {
  const perLevel = levels.map((l) => {
    const t = tileBattleMap({ w: l.model.width + 2, h: l.model.height + 2 }, paper, overlap);
    return { name: l.name, cols: t.cols, rows: t.rows, landscape: t.landscape };
  });
  return { pages: perLevel.reduce((n, p) => n + p.cols * p.rows, 0), perLevel };
}

/** Corner marks just outside a rectangle, for trimming. */
function cropMarks(p: PdfPage, x: number, y: number, w: number, h: number) {
  const len = 10;
  const gap = 3;
  for (const [cx, sx] of [
    [x, -1],
    [x + w, 1],
  ] as const)
    for (const [cy, sy] of [
      [y, -1],
      [y + h, 1],
    ] as const) {
      p.line(cx + sx * gap, cy, cx + sx * (gap + len), cy, { width: 0.4, gray: 0.3 });
      p.line(cx, cy + sy * gap, cx, cy + sy * (gap + len), { width: 0.4, gray: 0.3 });
    }
}

/**
 * Adds 1 inch = 5 ft pages for an area of a rendered map, tiled when it doesn't fit one page.
 * `crop` is in squares of `canvas` (rendered at `px` per square).
 */
async function addTiledPages(
  doc: PdfDoc,
  canvas: HTMLCanvasElement,
  px: number,
  crop: Crop,
  paper: PaperId,
  overlap: number,
  head: string,
  progress: (text: string) => void,
) {
  const t = tileBattleMap({ w: crop.sw, h: crop.sh }, paper, overlap);
  for (const tile of t.tiles) {
    if (t.tiles.length > 1) progress(`${head}: page ${tile.name} of ${t.tiles.length}…`);
    await breathe();
    const c = document.createElement('canvas');
    c.width = Math.round(tile.sw * px);
    c.height = Math.round(tile.sh * px);
    c.getContext('2d')!.drawImage(
      canvas,
      Math.round((crop.sx + tile.sx) * px),
      Math.round((crop.sy + tile.sy) * px),
      c.width,
      c.height,
      0,
      0,
      c.width,
      c.height,
    );
    const img = doc.addImage(await jpeg(c));
    const p = doc.addPage(t.pageW, t.pageH);
    const x = PAGE_MARGIN;
    const y = PAGE_MARGIN;
    const w = tile.sw * SQUARE_PT;
    const h = tile.sh * SQUARE_PT;
    p.image(img, x, y, w, h);
    cropMarks(p, x, y, w, h);
    // Where the next page's edge goes.
    if (tile.right && overlap > 0) {
      const ox = x + (tile.sw - overlap) * SQUARE_PT;
      p.line(ox, y - 14, ox, y + h + 14, { width: 0.6, gray: 0.35, dash: [4, 3] });
    }
    if (tile.below && overlap > 0) {
      const oy = y + (tile.sh - overlap) * SQUARE_PT;
      p.line(x - 14, oy, x + w + 14, oy, { width: 0.6, gray: 0.35, dash: [4, 3] });
    }
    p.text(x, y - 16, head, { size: 8, gray: 0.25 });
    if (t.tiles.length > 1) {
      p.text(t.pageW - PAGE_MARGIN, y - 16, `Page ${tile.name}  (${t.cols} × ${t.rows})`, { size: 9, bold: true, align: 'right' });
    }
    const next = [
      tile.right ? `${colName(tile.col + 1)}${tile.row + 1} goes right` : '',
      tile.below ? `${colName(tile.col)}${tile.row + 2} goes below` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    const fy = t.pageH - PAGE_MARGIN + 14;
    p.text(x, fy, 'Print at 100 % / actual size: each square should measure 1 inch (2.54 cm).', { size: 7, gray: 0.35 });
    if (next) {
      const how =
        overlap > 0
          ? "Trim the next page's margin and lay its edge on the dashed line"
          : 'Trim the margins along the corner marks and butt the pages edge to edge';
      p.text(x, fy + 9, `${how} (${next}).`, { size: 7, gray: 0.35 });
    }
  }
}

const BATTLE_DPI = 100;

/** Battle map: 1 square = 1 inch, the whole level tiled over pages. */
export async function exportBattleMap(
  levels: ExportLevel[],
  s: ExportSettings,
  paper: PaperId,
  overlap: number,
  progress: (text: string) => void,
): Promise<Blob> {
  const doc = new PdfDoc();
  for (const l of levels) {
    progress(`Rendering ${l.name}…`);
    await breathe();
    const { canvas, px, squares } = renderLevel(l, s, BATTLE_DPI, 1);
    const head = `${s.projectName} – ${l.name} (${versionLabel(s)})`;
    await addTiledPages(doc, canvas, px, { sx: 0, sy: 0, sw: squares.w, sh: squares.h }, paper, overlap, head, progress);
  }
  return new Blob([doc.toBytes() as BlobPart], { type: 'application/pdf' });
}

/** Fades everything in the crop except the room (its squares, # areas and walls). */
function fadeAroundRoom(canvas: HTMLCanvasElement, l: ExportLevel, roomId: number, px: number, margin: number, theme: Theme) {
  const m = l.model;
  const owners = solidOwners(m);
  const room = new Path2D();
  for (let y = 0; y < m.height; y++)
    for (let x = 0; x < m.width; x++) {
      const i = y * m.width + x;
      if (m.cells[i] === roomId || (m.cells[i] === Cell.Solid && owners[i] === roomId)) room.rect(x, y, 1, 1);
    }
  const mask = document.createElement('canvas');
  mask.width = canvas.width;
  mask.height = canvas.height;
  const ctx = mask.getContext('2d')!;
  ctx.fillStyle = theme.paper;
  ctx.globalAlpha = 0.82;
  ctx.fillRect(0, 0, mask.width, mask.height);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'destination-out';
  ctx.setTransform(px, 0, 0, px, margin * px, margin * px);
  ctx.fill(room);
  // Keep the room's own walls, doors and windows crisp.
  ctx.lineWidth = 0.45;
  ctx.lineJoin = 'round';
  ctx.stroke(room);
  const out = document.createElement('canvas');
  out.width = canvas.width;
  out.height = canvas.height;
  const o = out.getContext('2d')!;
  o.drawImage(canvas, 0, 0);
  o.drawImage(mask, 0, 0);
  return out;
}

/** Room battle maps: one page (or a few, if it's big) per room marked for a battle map. */
export async function exportRoomMaps(
  levels: ExportLevel[],
  s: ExportSettings,
  paper: PaperId,
  overlap: number,
  progress: (text: string) => void,
): Promise<Blob> {
  const doc = new PdfDoc();
  const margin = 1;
  for (const l of levels) {
    const rooms = battleRooms(l.model, l.styles);
    if (!rooms.length) continue;
    progress(`Rendering ${l.name}…`);
    await breathe();
    const { canvas, px } = renderLevel(l, s, BATTLE_DPI, margin);
    for (const room of rooms) {
      const title = roomTitle(room, l.styles, s.mode);
      progress(`${title}…`);
      await breathe();
      const faded = fadeAroundRoom(canvas, l, room.id, px, margin, s.theme);
      const levelPart = levels.length > 1 ? ` – ${l.name}` : '';
      const head = `${s.projectName}${levelPart} – ${title} (${versionLabel(s)})`;
      await addTiledPages(doc, faded, px, roomCrop(l.model, room, margin), paper, overlap, head, progress);
    }
  }
  if (doc.pages.length === 0) throw new Error('No rooms are marked for a battle map.');
  return new Blob([doc.toBytes() as BlobPart], { type: 'application/pdf' });
}

/** Pages of GM key for one level, on the paper and orientation of its map page. */
export function handoutKeyPages(l: ExportLevel, paper: PaperId) {
  const layout = fitHandout({ w: l.model.width + 2, h: l.model.height + 2 }, paper);
  return { layout, pages: layoutKey(keyEntries(l.model, l.styles), layout.pageW, layout.pageH) };
}

/**
 * Handout: each level fit to one page with a title. With `key` (GM version only), each map page is
 * followed by its GM key: every room's number, name and notes.
 */
export async function exportHandout(
  levels: ExportLevel[],
  s: ExportSettings,
  paper: PaperId,
  progress: (text: string) => void,
  key = false,
): Promise<Blob> {
  const doc = new PdfDoc();
  for (const l of levels) {
    progress(`Rendering ${l.name}…`);
    await breathe();
    const squares = { w: l.model.width + 2, h: l.model.height + 2 };
    const layout = fitHandout(squares, paper);
    // About 200 dpi at the printed size.
    const px = Math.max(16, Math.min(150, ((layout.w / 72) * 200) / squares.w));
    const { canvas } = renderLevel(l, s, px, 1);
    const img = doc.addImage(await jpeg(canvas));
    const p = doc.addPage(layout.pageW, layout.pageH);
    p.image(img, layout.x, layout.y, layout.w, layout.h);
    p.text(layout.pageW / 2, layout.titleY, `${s.projectName} – ${l.name}`, { size: 15, bold: true, align: 'center' });
    p.text(layout.pageW / 2, layout.titleY + 14, s.mode === 'gm' ? 'GM map · 1 square = 5 ft' : '1 square = 5 ft', {
      size: 8,
      gray: 0.4,
      align: 'center',
    });
    // Notes are GM secrets: never on the player version, whatever the caller asks.
    if (key && s.mode === 'gm') {
      const { pages } = handoutKeyPages(l, paper);
      pages.forEach((lines, i) => {
        const kp = doc.addPage(layout.pageW, layout.pageH);
        const more = pages.length > 1 ? ` (${i + 1} of ${pages.length})` : '';
        kp.text(layout.pageW / 2, layout.titleY, `${s.projectName} – ${l.name}: GM key${more}`, { size: 15, bold: true, align: 'center' });
        if (!lines.length) kp.text(layout.pageW / 2, layout.titleY + 30, 'No rooms on this level.', { size: 10, gray: 0.4, align: 'center' });
        for (const t of lines) kp.text(t.x, t.y, t.text, { size: t.size, bold: t.bold, gray: t.bold ? 0 : 0.2 });
      });
    }
  }
  return new Blob([doc.toBytes() as BlobPart], { type: 'application/pdf' });
}

/** Poster: each level on one page for a print shop, at actual size or fitted to a paper size. */
export async function exportPoster(
  levels: ExportLevel[],
  s: ExportSettings,
  size: PosterSize,
  progress: (text: string) => void,
): Promise<Blob> {
  const doc = new PdfDoc();
  for (const l of levels) {
    progress(`Rendering ${l.name}…`);
    await breathe();
    const squares = { w: l.model.width + 2, h: l.model.height + 2 };
    const layout = fitPoster(squares, size);
    // 150 dpi at the printed size, what print shops ask for (capped by the canvas limit).
    const px = Math.max(16, (layout.squarePt / 72) * 150);
    const { canvas } = renderLevel(l, s, px, 1);
    const img = doc.addImage(await jpeg(canvas));
    doc.addPage(layout.pageW, layout.pageH).image(img, layout.x, layout.y, layout.w, layout.h);
  }
  return new Blob([doc.toBytes() as BlobPart], { type: 'application/pdf' });
}
