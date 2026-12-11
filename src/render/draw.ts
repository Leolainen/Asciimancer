/**
 * MapModel → canvas. Drawing happens in "square units" (1 = 5 ft) via a transform,
 * except text, which is drawn in pixels for crisp glyphs.
 *
 * Layer order: paper → outside (hatch/solid/stipple) → floors → cast shadow → grid → cracks → blocks
 * → features → walls
 * → doors etc. → labels → selection.
 */

import { FLOORS, resolveAll, type ResolvedRoom, type RoomStyles } from '../model/roomStyle';

import { Cell, Edge, type Feature, type MapModel } from '../parser';
import { stairTarget } from '../model/project';
import type { PlacedProp } from '../model/props';
import { drawFloorPattern } from './floors';
import { drawPlacedProp } from './props';
import { cellAt, cellsPath, hideRooms, hideSecrets, labelPoint, outlinePath, solidOwners, specialEdges, type EdgeItem } from './geometry';
import { mulberry32, seedOf } from './rng';
import type { Theme } from './themes';
import { makeCanvas, type Ctx } from './canvas';
import { drawCastShadow, drawCracks, drawInkGrid, drawStipple, fillOutsideFloor } from './ink';
import { drawWalls, styledWallRuns } from './walls';

export type { Ctx } from './canvas';

export interface RenderOptions {
  pxPerSquare: number;
  mode: 'gm' | 'player';
  /** What players see in each room. */
  playerLabels: 'none' | 'numbers';
  /** GM map only: print room notes under the name. */
  showNotes: boolean;
  /** Empty border around the map, in squares. */
  margin: number;
  /** This map's level number (1-based); lets bare `<` / `>` stairs show where they lead. */
  level?: number;
  /** Highlighted room (editor only; leave unset for exports). */
  selectedRoom?: number | null;
  /** Editor only: badge rooms marked for a battle map. */
  markBattleRooms?: boolean;
}

export const BATTLE_MARK_COLOR = '#b3261e';

export const DEFAULT_RENDER: RenderOptions = {
  pxPerSquare: 48,
  mode: 'gm',
  playerLabels: 'none',
  showNotes: false,
  margin: 2,
};

export const SELECTION_COLOR = '#e8590c';

export function mapPixelSize(m: MapModel, o: Pick<RenderOptions, 'pxPerSquare' | 'margin'>) {
  return {
    width: Math.ceil((m.width + 2 * o.margin) * o.pxPerSquare),
    height: Math.ceil((m.height + 2 * o.margin) * o.pxPerSquare),
  };
}

export interface Overlay {
  props: PlacedProp[];
  selectedProp?: string | null;
  /** Prop being placed, drawn translucent. */
  ghost?: PlacedProp | null;
}

/** The model as the given map version sees it (player maps drop hidden rooms). */
function prepare(model: MapModel, o: RenderOptions, styles: RoomStyles) {
  const resolved = resolveAll(model, styles);
  let m = model;
  if (o.mode === 'player') {
    const hidden = new Set(resolved.flatMap((r, i) => (r.player === 'hidden' ? [i] : [])));
    m = hideSecrets(hideRooms(model, hidden));
  }
  return { m, resolved };
}

/** Full map: base + props + labels. Used for exports. */
export function renderMap(
  ctx: Ctx,
  model: MapModel,
  theme: Theme,
  o: RenderOptions,
  styles: RoomStyles = {},
  overlay: Overlay = { props: [] },
): void {
  renderBase(ctx, model, theme, o, styles);
  renderOverlay(ctx, model, theme, o, styles, overlay);
}

/** Everything except props, labels and selection (the slow part; cache it). */
export function renderBase(ctx: Ctx, model: MapModel, theme: Theme, o: RenderOptions, styles: RoomStyles = {}): void {
  const px = o.pxPerSquare;
  const { width: W, height: H } = mapPixelSize(model, o);
  const ox = o.margin * px;
  const world = (c: Ctx = ctx) => c.setTransform(px, 0, 0, px, ox, ox);
  const { m, resolved } = prepare(model, o, styles);

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = theme.paper;
  ctx.fillRect(0, 0, W, H);
  if (theme.paperTexture) drawParchment(ctx, W, H, px);

  const owners = solidOwners(m);
  // Rock that used to be a hidden room never turns into bookshelves.
  for (let i = 0; i < owners.length; i++) if (model.cells[i] !== m.cells[i]) owners[i] = -1;
  const shelfAt = (i: number) => owners[i]! >= 0 && resolved[owners[i]!]!.blocks === 'shelves';
  const floorPath = cellsPath(m, (c) => c >= 0);
  const indoorPath = cellsPath(m, (c) => c >= 0 && !resolved[c]!.outdoor);
  const outdoorPath = cellsPath(m, (c) => c >= 0 && resolved[c]!.outdoor);
  const rockPath = new Path2D();
  const shelves: { x: number; y: number }[] = [];
  for (let y = 0; y < m.height; y++)
    for (let x = 0; x < m.width; x++) {
      const i = y * m.width + x;
      if (m.cells[i] !== Cell.Solid) continue;
      if (shelfAt(i)) shelves.push({ x, y });
      else rockPath.rect(x, y, 1, 1);
    }

  // Outside: hatching or a solid band, around indoor rooms only.
  world();
  if (theme.outside.kind === 'solid') {
    ctx.strokeStyle = theme.outside.color;
    ctx.fillStyle = theme.outside.color;
    ctx.lineWidth = theme.outside.band * 2;
    ctx.lineJoin = 'round';
    ctx.stroke(indoorPath);
    ctx.fill(rockPath);
  } else if (theme.outside.kind === 'stipple') {
    drawStipple(ctx, m, theme, px, ox, W, H, indoorPath, rockPath);
  } else {
    drawHatching(ctx, m, theme, px, ox, W, H, indoorPath, rockPath);
  }

  // Floors: base, then each room's material.
  world();
  ctx.fillStyle = theme.floor;
  ctx.fill(floorPath);
  for (const room of m.rooms) {
    const r = resolved[room.id]!;
    const color = r.tint ?? FLOORS.find((f) => f.id === r.floor)?.color ?? null;
    if (!color && r.floor === 'default') continue;
    const path = cellsPath(m, (c) => c === room.id);
    if (color) {
      ctx.save();
      ctx.globalAlpha = theme.material.alpha;
      ctx.globalCompositeOperation = theme.material.blend;
      ctx.fillStyle = color;
      ctx.fill(path);
      ctx.restore();
    }
    drawFloorPattern(ctx, r.floor, path, room.bounds, theme, seedOf(room.id, 11));
  }

  // Cast shadow (light from the north-west) from everything solid: rock, walls and features.
  // Stairs and traps lie flat; shelves are rock with shelves drawn on.
  const runs = styledWallRuns(m, resolved);
  drawCastShadow(ctx, theme, px, ox, W, H, floorPath, (c) => {
    fillOutsideFloor(c, m, floorPath);
    drawWalls(c, runs, theme, px);
    for (const f of m.features) if (f.kind !== 'stairs-up' && f.kind !== 'stairs-down' && f.kind !== 'trap') drawFeature(c, f, theme, px, ox, o.level);
  });

  // Grid: normal indoors, faint outdoors.
  const grid = theme.grid.wobble ? drawInkGrid : drawGrid;
  grid(ctx, m, theme, indoorPath, 1);
  grid(ctx, m, theme, outdoorPath, 0.4);
  drawCracks(ctx, m, theme, indoorPath, (id) => resolved[id]!.floor === 'default' && !resolved[id]!.tint);

  for (const s of shelves) drawShelf(ctx, s.x, s.y, theme, m);
  for (const f of m.features) {
    if (f.kind === 'block' && f.roomId != null && resolved[f.roomId]!.blocks === 'shelves') {
      drawShelf(ctx, f.x, f.y, theme, m);
    } else drawFeature(ctx, f, theme, px, ox, o.level);
  }

  world();
  drawWalls(ctx, runs, theme, px);
  for (const e of specialEdges(m)) drawEdgeSymbol(ctx, e, theme, px, ox);
  ctx.restore();
}

/** Props, labels and selection on top of a base image. */
/** Crossed swords in a badge, in the room's top-right square. */
function drawBattleMark(ctx: Ctx, m: MapModel, roomId: number, px: number) {
  const b = m.rooms[roomId]!.bounds;
  let cx = -1;
  let cy = -1;
  // Top-most row first, right-most square in it that belongs to the room.
  for (let y = b.y; y < b.y + b.h && cx < 0; y++)
    for (let x = b.x + b.w - 1; x >= b.x; x--)
      if (m.cells[y * m.width + x] === roomId) {
        cx = x + 0.5;
        cy = y + 0.5;
        break;
      }
  if (cx < 0) return;
  const r = 0.34;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = Math.max(0.05, 1.5 / px);
  ctx.strokeStyle = BATTLE_MARK_COLOR;
  ctx.stroke();
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(0.045, 1.6 / px);
  const s = r * 0.6;
  for (const dir of [1, -1]) {
    // Blade from lower corner to upper opposite corner, with a crossguard near the hilt.
    ctx.beginPath();
    ctx.moveTo(cx - dir * s, cy + s);
    ctx.lineTo(cx + dir * s, cy - s);
    const gx = cx - dir * s * 0.45;
    const gy = cy + s * 0.45;
    ctx.moveTo(gx - s * 0.3, gy - dir * dir * s * 0.3);
    ctx.lineTo(gx + s * 0.3, gy + s * 0.3);
    ctx.stroke();
  }
  ctx.restore();
}

export function renderOverlay(
  ctx: Ctx,
  model: MapModel,
  theme: Theme,
  o: RenderOptions,
  styles: RoomStyles,
  overlay: Overlay,
): void {
  const px = o.pxPerSquare;
  const ox = o.margin * px;
  const world = () => ctx.setTransform(px, 0, 0, px, ox, ox);
  const { m, resolved } = prepare(model, o, styles);

  ctx.save();
  world();
  const visible = overlay.props.filter(
    (p) => o.mode === 'gm' || p.roomId == null || resolved[p.roomId]?.player !== 'hidden',
  );
  // Rugs lie under everything else.
  const ordered = [...visible.filter((p) => p.kind === 'rug'), ...visible.filter((p) => p.kind !== 'rug')];
  if (theme.cast) {
    // Props cast the same shadow as walls (rugs lie flat), onto floor only.
    const { width: W, height: H } = mapPixelSize(model, o);
    drawCastShadow(ctx, theme, px, ox, W, H, cellsPath(m, (c) => c >= 0), (c) => {
      for (const p of ordered) if (p.kind !== 'rug') drawPlacedProp(c, p, theme, { px });
    });
    world();
  }
  for (const p of ordered) drawPlacedProp(ctx, p, theme, { px });

  drawLabels(ctx, m, theme, o, ox, resolved);

  if (o.markBattleRooms) {
    world();
    for (const room of model.rooms) if (styles[room.key]?.battleMap) drawBattleMark(ctx, model, room.id, px);
  }

  if (o.selectedRoom != null && o.selectedRoom >= 0 && o.selectedRoom < m.rooms.length) {
    world();
    const sel = cellsPath(m, (c) => c === o.selectedRoom);
    ctx.fillStyle = 'rgba(232, 89, 12, 0.12)';
    ctx.fill(sel);
    ctx.save();
    ctx.clip(sel);
    ctx.strokeStyle = SELECTION_COLOR;
    ctx.lineWidth = 0.22;
    ctx.lineCap = 'square';
    ctx.stroke(outlinePath(m, (c) => c === o.selectedRoom));
    ctx.restore();
  }

  world();
  const sel = overlay.selectedProp ? visible.find((p) => p.id === overlay.selectedProp) : null;
  if (sel) drawPlacedProp(ctx, sel, theme, { px, selected: true, selectionColor: SELECTION_COLOR });
  if (overlay.ghost) drawPlacedProp(ctx, overlay.ghost, theme, { px, ghost: true });
  ctx.restore();
}

function drawGrid(ctx: Ctx, m: MapModel, theme: Theme, clip: Path2D, alpha: number) {
  ctx.save();
  ctx.clip(clip);
  ctx.beginPath();
  for (let x = 0; x <= m.width; x++) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, m.height);
  }
  for (let y = 0; y <= m.height; y++) {
    ctx.moveTo(0, y);
    ctx.lineTo(m.width, y);
  }
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = theme.grid.color;
  ctx.lineWidth = theme.grid.width;
  ctx.setLineDash(theme.grid.dash);
  ctx.stroke();
  ctx.restore();
}

/** One square of bookshelf, shelves facing the neighbouring floor. */
function drawShelf(ctx: Ctx, x: number, y: number, theme: Theme, m: MapModel) {
  const rand = mulberry32(seedOf(x, y, 21));
  // Books run along the side that faces floor; default horizontal.
  const floorAbove = cellAt(m, x, y - 1) >= 0 || cellAt(m, x, y + 1) >= 0;
  const floorSide = cellAt(m, x - 1, y) >= 0 || cellAt(m, x + 1, y) >= 0;
  const horizontal = floorAbove || !floorSide;
  ctx.save();
  ctx.fillStyle = theme.id === 'classic-blue' ? '#ffffff' : '#b98d5c';
  ctx.fillRect(x, y, 1, 1);
  const spines = ['#7a3b2e', '#3e5c76', '#5a6b3a', '#8a6d3b', '#4b3b5e', '#2f2f2f'];
  for (let row = 0; row < 2; row++) {
    let t = 0.04;
    while (t < 0.96) {
      const wdt = 0.05 + rand() * 0.06;
      const depth = 0.32 + rand() * 0.1;
      ctx.fillStyle = theme.id === 'classic-blue' ? theme.wall.color : spines[Math.floor(rand() * spines.length)]!;
      ctx.globalAlpha = theme.id === 'classic-blue' ? 0.25 + rand() * 0.5 : 1;
      const a = row === 0 ? 0.06 : 0.94 - depth;
      if (horizontal) ctx.fillRect(x + t, y + a, Math.min(wdt, 0.96 - t), depth);
      else ctx.fillRect(x + a, y + t, depth, Math.min(wdt, 0.96 - t));
      t += wdt + 0.008;
    }
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = theme.wall.color;
  ctx.lineWidth = 0.035;
  ctx.strokeRect(x, y, 1, 1);
  ctx.beginPath();
  if (horizontal) {
    ctx.moveTo(x, y + 0.5);
    ctx.lineTo(x + 1, y + 0.5);
  } else {
    ctx.moveTo(x + 0.5, y);
    ctx.lineTo(x + 0.5, y + 1);
  }
  ctx.stroke();
  ctx.restore();
}

// ------------------------------------------------------------------ walls

function drawEdgeSymbol(ctx: Ctx, e: EdgeItem, theme: Theme, px: number, ox: number) {
  const along = e.dir === 'h' ? ([1, 0] as const) : ([0, 1] as const);
  const across = e.dir === 'h' ? ([0, 1] as const) : ([1, 0] as const);
  const pt = (a: number, b: number): [number, number] => [
    e.x + along[0] * a + across[0] * b,
    e.y + along[1] * a + across[1] * b,
  ];
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (e.kind === Edge.Door) {
    const len = 0.62;
    const thick = Math.max(0.26, theme.wall.width * 1.5);
    const [x0, y0] = pt(0.5 - len / 2, -thick / 2);
    const [x1, y1] = pt(0.5 + len / 2, thick / 2);
    ctx.fillStyle = theme.door.fill;
    ctx.strokeStyle = theme.door.stroke;
    ctx.lineWidth = 0.055;
    ctx.beginPath();
    ctx.rect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
    ctx.fill();
    ctx.stroke();
  } else if (e.kind === Edge.Window) {
    // Long thin glazed frame with a pane line (doors are short and thick).
    const len = 0.84;
    const thick = Math.max(0.14, theme.wall.width * 0.95);
    const [x0, y0] = pt(0.5 - len / 2, -thick / 2);
    const [x1, y1] = pt(0.5 + len / 2, thick / 2);
    ctx.fillStyle = theme.window.glass;
    ctx.strokeStyle = theme.wall.color;
    ctx.lineWidth = 0.035;
    ctx.beginPath();
    ctx.rect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 0.025;
    ctx.beginPath();
    ctx.moveTo(...pt(0.5 - len / 2, 0));
    ctx.lineTo(...pt(0.5 + len / 2, 0));
    ctx.stroke();
  } else if (e.kind === Edge.Secret) {
    // The classic secret-door mark: the wall stays unbroken with an S across it. Drawn in pixels
    // for crisp text, with a paper halo so it reads on top of the wall.
    const [cx, cy] = pt(0.5, 0);
    ctx.setTransform(1, 0, 0, 1, ox, ox);
    const size = 0.62 * px;
    ctx.font = `bold ${size}px ${theme.text.numberFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = size * 0.28;
    ctx.strokeStyle = theme.text.halo ?? theme.paper;
    ctx.strokeText('S', cx * px, cy * px);
    ctx.fillStyle = theme.wall.color;
    ctx.fillText('S', cx * px, cy * px);
  } else if (e.kind === Edge.Drape) {
    ctx.strokeStyle = theme.wall.color;
    ctx.lineWidth = Math.max(0.04, theme.wall.width * 0.4);
    ctx.beginPath();
    const waves = 2;
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const [x, y] = pt(t, Math.sin(t * Math.PI * 2 * waves) * 0.09);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // Openings: nothing to draw; the wall simply stops.
  ctx.restore();
}

// ------------------------------------------------------------------ outside

function drawHatching(
  ctx: Ctx,
  m: MapModel,
  theme: Theme,
  px: number,
  ox: number,
  W: number,
  H: number,
  floorPath: Path2D,
  solidPath: Path2D,
) {
  const band = theme.outside.band;
  const { canvas: maskCanvas, ctx: mask } = makeCanvas(W, H);
  mask.setTransform(px, 0, 0, px, ox, ox);
  mask.lineJoin = 'round';
  mask.lineWidth = band * 2;
  mask.strokeStyle = '#000';
  mask.fillStyle = '#000';
  mask.stroke(floorPath);
  mask.fill(solidPath);

  const { canvas: hatchCanvas, ctx: hatch } = makeCanvas(W, H);
  hatch.setTransform(px, 0, 0, px, ox, ox);

  // Squares that could receive hatching: within the band of any floor, or solid.
  const E = Math.ceil(band) + 1;
  const gw = m.width + 2 * E;
  const near = new Uint8Array(gw * (m.height + 2 * E));
  for (let y = 0; y < m.height; y++)
    for (let x = 0; x < m.width; x++) {
      const c = cellAt(m, x, y);
      if (c === Cell.Solid) near[(y + E) * gw + x + E] = 1;
      if (c < 0) continue;
      for (let dy = -E; dy <= E; dy++)
        for (let dx = -E; dx <= E; dx++) near[(y + E + dy) * gw + x + E + dx] = 1;
    }

  const path = new Path2D();
  const sub = 3;
  for (let gy = 0; gy < m.height + 2 * E; gy++)
    for (let gx = 0; gx < gw; gx++) {
      if (!near[gy * gw + gx]) continue;
      const x = gx - E;
      const y = gy - E;
      if (cellAt(m, x, y) >= 0) continue;
      const rand = mulberry32(seedOf(x, y, 7));
      for (let i = 0; i < sub; i++)
        for (let j = 0; j < sub; j++) {
          const cx = x + (i + 0.5 + (rand() - 0.5) * 0.7) / sub;
          const cy = y + (j + 0.5 + (rand() - 0.5) * 0.7) / sub;
          const angle = rand() * Math.PI;
          const ux = Math.cos(angle);
          const uy = Math.sin(angle);
          const lines = 3;
          const spacing = 0.085;
          for (let k = 0; k < lines; k++) {
            const off = (k - (lines - 1) / 2) * spacing;
            const half = 0.17 + rand() * 0.05;
            const shift = (rand() - 0.5) * 0.05;
            const bx = cx - uy * off + ux * shift;
            const by = cy + ux * off + uy * shift;
            path.moveTo(bx - ux * half, by - uy * half);
            path.lineTo(bx + ux * half, by + uy * half);
          }
        }
    }
  hatch.strokeStyle = theme.outside.color;
  hatch.lineWidth = theme.outside.lineWidth;
  hatch.lineCap = 'round';
  hatch.stroke(path);

  hatch.setTransform(1, 0, 0, 1, 0, 0);
  hatch.globalCompositeOperation = 'destination-in';
  hatch.drawImage(maskCanvas, 0, 0);

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(hatchCanvas, 0, 0);
  ctx.restore();
}

function drawParchment(ctx: Ctx, W: number, H: number, px: number) {
  const rand = mulberry32(1234);
  ctx.save();
  // Large soft stains.
  const stains = Math.round((W * H) / (px * px * 6)) + 10;
  for (let i = 0; i < stains; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const r = (0.8 + rand() * 3) * px;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const dark = rand() < 0.6;
    g.addColorStop(0, dark ? 'rgba(120, 80, 30, 0.07)' : 'rgba(255, 248, 225, 0.12)');
    g.addColorStop(1, 'rgba(120, 80, 30, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Speckles and fibres.
  ctx.fillStyle = 'rgba(80, 50, 20, 0.12)';
  const specks = Math.round((W * H) / (px * px) * 6);
  for (let i = 0; i < specks; i++) {
    const s = rand() * 0.03 * px + 0.5;
    ctx.fillRect(rand() * W, rand() * H, s, s);
  }
  ctx.strokeStyle = 'rgba(90, 60, 25, 0.06)';
  ctx.lineWidth = Math.max(1, px * 0.015);
  ctx.beginPath();
  for (let i = 0; i < specks / 6; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const a = rand() * Math.PI;
    const l = (0.1 + rand() * 0.4) * px;
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
  }
  ctx.stroke();
  // Darkened edges.
  const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.6);
  v.addColorStop(0, 'rgba(90, 55, 20, 0)');
  v.addColorStop(1, 'rgba(90, 55, 20, 0.35)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

// ------------------------------------------------------------------ features

function drawFeature(ctx: Ctx, f: Feature, theme: Theme, px: number, ox: number, level?: number) {
  const cx = f.x + 0.5;
  const cy = f.y + 0.5;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  switch (f.kind) {
    case 'tree': {
      const rand = mulberry32(seedOf(f.x, f.y, 3));
      const r = 0.55 + rand() * 0.15;
      const lobes = 8 + Math.floor(rand() * 3);
      const canopy = new Path2D();
      for (let i = 0; i <= lobes; i++) {
        const a = (i / lobes) * Math.PI * 2;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) canopy.moveTo(x, y);
        else {
          const am = ((i - 0.5) / lobes) * Math.PI * 2;
          const rr = r * (1.22 + (rand() - 0.5) * 0.1);
          canopy.quadraticCurveTo(cx + Math.cos(am) * rr, cy + Math.sin(am) * rr, x, y);
        }
      }
      if (!theme.cast) {
        // Soft drop shadow, unless the theme casts a real one.
        ctx.save();
        ctx.translate(0.08, 0.1);
        ctx.fillStyle = 'rgba(0,0,0,0.12)';
        ctx.fill(canopy);
        ctx.restore();
      }
      ctx.fillStyle = theme.tree.fill;
      ctx.strokeStyle = theme.tree.stroke;
      ctx.lineWidth = 0.045;
      ctx.fill(canopy);
      ctx.stroke(canopy);
      // A little inner detail.
      ctx.lineWidth = 0.03;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = rand() * Math.PI * 2;
        const d = r * 0.45 * rand();
        ctx.moveTo(cx + Math.cos(a) * d + 0.12, cy + Math.sin(a) * d);
        ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 0.12, 0, Math.PI * 0.9);
      }
      ctx.stroke();
      break;
    }
    case 'fountain': {
      ctx.strokeStyle = theme.wall.color;
      ctx.fillStyle = theme.water;
      ctx.lineWidth = 0.07;
      ctx.beginPath();
      ctx.arc(cx, cy, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.lineWidth = 0.025;
      ctx.beginPath();
      ctx.arc(cx, cy, 0.86, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      for (const r of [0.42, 0.6]) {
        ctx.moveTo(cx + r * Math.cos(0.3), cy + r * Math.sin(0.3));
        ctx.arc(cx, cy, r, 0.3, 1.4);
        ctx.moveTo(cx + r * Math.cos(3.4), cy + r * Math.sin(3.4));
        ctx.arc(cx, cy, r, 3.4, 4.6);
      }
      ctx.stroke();
      ctx.fillStyle = theme.door.fill;
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.arc(cx, cy, 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'stairs-up':
    case 'stairs-down': {
      const x0 = f.x + 0.08;
      const y0 = f.y + 0.08;
      const s = 0.84;
      ctx.strokeStyle = theme.wall.color;
      ctx.lineWidth = 0.04;
      ctx.strokeRect(x0, y0, s, s);
      ctx.beginPath();
      const steps = 5;
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        // Down: steps narrow towards the far end; up: steps widen.
        const inset = (f.kind === 'stairs-down' ? t : 1 - t) * 0.22;
        ctx.moveTo(x0 + inset, y0 + s * t);
        ctx.lineTo(x0 + s - inset, y0 + s * t);
      }
      ctx.stroke();
      const target = level != null ? stairTarget(f.kind, f.targetLevel, level) : f.targetLevel;
      if (target != null && target >= 1) {
        // Target level number, drawn in pixels for crisp text.
        ctx.setTransform(1, 0, 0, 1, ox, ox);
        const size = 0.42 * px;
        ctx.font = `bold ${size}px ${theme.text.numberFont}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = size * 0.25;
        ctx.strokeStyle = theme.text.halo ?? theme.paper;
        ctx.strokeText(String(target), cx * px, cy * px);
        ctx.fillStyle = theme.text.color;
        ctx.fillText(String(target), cx * px, cy * px);
      }
      break;
    }
    case 'trap': {
      // Map-key style: a T in a square.
      const s = 0.62;
      const x0 = cx - s / 2;
      const y0 = cy - s / 2;
      ctx.fillStyle = theme.text.halo ?? theme.paper;
      ctx.strokeStyle = theme.wall.color;
      ctx.lineWidth = 0.045;
      ctx.fillRect(x0, y0, s, s);
      ctx.strokeRect(x0, y0, s, s);
      ctx.setTransform(1, 0, 0, 1, ox, ox);
      const size = 0.44 * px;
      ctx.font = `bold ${size}px ${theme.text.numberFont}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = theme.wall.color;
      ctx.fillText('T', cx * px, cy * px + size * 0.04);
      break;
    }
    case 'block': {
      ctx.fillStyle = theme.outside.kind === 'solid' ? theme.outside.color : theme.wall.color;
      ctx.globalAlpha = theme.outside.kind === 'solid' ? 1 : 0.85;
      ctx.fillRect(f.x, f.y, 1, 1);
      break;
    }
  }
  ctx.restore();
}

// ------------------------------------------------------------------ labels

/** Contiguous run of the room's squares through (x, y): [start, end) along one axis. */
function span(m: MapModel, roomId: number, x: number, y: number, axis: 'x' | 'y'): [number, number] {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  const at = (k: number) => (axis === 'x' ? cellAt(m, k, cy) : cellAt(m, cx, k));
  let a = axis === 'x' ? cx : cy;
  let b = a;
  while (at(a - 1) === roomId) a--;
  while (at(b + 1) === roomId) b++;
  return [a, b + 1];
}

function wrap(ctx: Ctx, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && ctx.measureText(next).width > maxWidth) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

interface Line {
  text: string;
  font: string;
}

/** Shrink to fit `maxW` (down to 65%), then wrap. */
function fitLines(ctx: Ctx, text: string, family: string, size: number, maxW: number, style = ''): Line[] {
  const font = (s: number) => `${style}${s}px ${family}`;
  let s = size;
  ctx.font = font(s);
  while (s > size * 0.65 && ctx.measureText(text).width > maxW) {
    s *= 0.93;
    ctx.font = font(s);
  }
  return wrap(ctx, text, maxW).map((t) => ({ text: t, font: font(s) }));
}

const fontSize = (font: string) => Number(/([\d.]+)px/.exec(font)?.[1] ?? 12);

function drawLabels(ctx: Ctx, m: MapModel, theme: Theme, o: RenderOptions, ox: number, resolved: ResolvedRoom[]) {
  const px = o.pxPerSquare;
  ctx.setTransform(1, 0, 0, 1, ox, ox);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const numberWeight = theme.id === 'ink' ? '' : 'bold ';

  for (const room of m.rooms) {
    const r = resolved[room.id]!;
    if (o.mode === 'player' && r.player === 'hidden') continue;
    const gm = o.mode === 'gm';
    const number = r.number != null && (gm || o.playerLabels === 'numbers') ? r.number : null;
    const name = gm || r.player === 'show-name' ? r.name : null;
    const notes = gm && o.showNotes ? r.notes : [];
    if (number == null && name == null && !notes.length) continue;

    const at = labelPoint(m, room.id);
    const [x0, x1] = span(m, room.id, at.x, at.y, 'x');
    const [y0, y1] = span(m, room.id, at.x, at.y, 'y');
    const maxW = Math.max(0.8, x1 - x0 - 0.3) * px;
    const roomH = (y1 - y0) * px;

    const build = (oneLine: boolean): Line[] => {
      const lines: Line[] = [];
      if (oneLine && number != null && name != null) {
        lines.push(...fitLines(ctx, `${number} ${name}`, theme.text.nameFont, 0.45 * px, maxW));
      } else {
        if (number != null) lines.push({ text: number, font: `${numberWeight}${0.75 * px}px ${theme.text.numberFont}` });
        if (name != null) lines.push(...fitLines(ctx, name, theme.text.nameFont, 0.45 * px, maxW));
      }
      for (const n of notes) lines.push(...fitLines(ctx, n, theme.text.noteFont, 0.3 * px, maxW, 'italic '));
      return lines;
    };
    const height = (ls: Line[]) => ls.reduce((h, l) => h + fontSize(l.font) * 1.12, 0);

    let lines = build(false);
    if (height(lines) > roomH - 0.15 * px) lines = build(true);
    const total = height(lines);

    // Narrow rooms (corridors): centre across. Otherwise keep the ASCII position, but inside the room.
    let cy: number;
    if (y1 - y0 <= 4) cy = ((y0 + y1) / 2) * px;
    else {
      const pad = 0.15 * px;
      cy = Math.min(Math.max(at.y * px, y0 * px + total / 2 + pad), y1 * px - total / 2 - pad);
    }
    const cx = x1 - x0 <= 4 ? ((x0 + x1) / 2) * px : at.x * px;

    let y = cy - total / 2;
    for (const l of lines) {
      const h = fontSize(l.font) * 1.12;
      ctx.font = l.font;
      if (theme.text.halo) {
        ctx.strokeStyle = theme.text.halo;
        ctx.lineWidth = fontSize(l.font) * 0.22;
        ctx.strokeText(l.text, cx, y + h / 2);
      }
      ctx.fillStyle = theme.text.color;
      ctx.fillText(l.text, cx, y + h / 2);
      y += h;
    }
  }
}
