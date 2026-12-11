/**
 * Pieces of the "Stippled ink" style, the look of hand-inked old-school dungeon maps:
 * - stippling: ink dots around the outer walls, dense at the wall and thinning outwards, with a
 *   few outlined pebbles in it;
 * - a flat gray shadow cast to the south-east (light from the north-west) by walls, rock and
 *   solid features (and, in the overlay, by props);
 * - hand-drawn ink grid lines and small cracks in the floor.
 * All randomness is seeded, so the same map always draws the same way.
 */

import { Cell, type MapModel } from '../parser';
import { makeCanvas, type Ctx } from './canvas';
import { cellAt } from './geometry';
import { mulberry32, seedOf } from './rng';
import type { Theme } from './themes';

type Canvas = OffscreenCanvas | HTMLCanvasElement;

/**
 * Stipple bands, innermost first: [distance from the floor edge in squares, dots per square].
 * Their dots add up, so density falls off in steps that read as a smooth fade.
 */
const STIPPLE_BANDS: readonly [number, number][] = [
  [0.12, 520],
  [0.24, 320],
  [0.4, 170],
  [0.6, 80],
  [0.85, 30],
];

/** Ink dots around `floorPath` (indoor rooms) and filling `rockPath`, plus scattered pebbles. */
export function drawStipple(
  ctx: Ctx,
  m: MapModel,
  theme: Theme,
  px: number,
  ox: number,
  W: number,
  H: number,
  floorPath: Path2D,
  rockPath: Path2D,
) {
  const outer = STIPPLE_BANDS[STIPPLE_BANDS.length - 1]![0];
  const E = Math.ceil(outer) + 1;
  // Outside squares near a floor square get dots; rock squares are filled with dense dots.
  const near: { x: number; y: number }[] = [];
  for (let y = -E; y < m.height + E; y++)
    for (let x = -E; x < m.width + E; x++) {
      if (cellAt(m, x, y) >= 0) continue;
      let close = false;
      for (let dy = -E; dy <= E && !close; dy++) for (let dx = -E; dx <= E && !close; dx++) close = cellAt(m, x + dx, y + dy) >= 0;
      if (close || cellAt(m, x, y) === Cell.Solid) near.push({ x, y });
    }

  const dot = Math.max(0.011, 0.7 / px); // never thinner than ~0.7 px, or dots vanish when small
  // Two scratch canvases, reused for every band: big print exports can't afford more.
  const band = makeCanvas(W, H);
  const mask = makeCanvas(W, H);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  STIPPLE_BANDS.forEach(([dist, perSquare], k) => {
    const dots = new Path2D();
    for (const { x, y } of near) {
      const rand = mulberry32(seedOf(x, y, 31 + k));
      // Fewer dots per square at low zoom: they would merge into gray anyway.
      const n = Math.round(perSquare * Math.min(1, px / 40));
      for (let i = 0; i < n; i++) {
        const cx = x + rand();
        const cy = y + rand();
        const r = dot * (0.7 + rand() * 0.8);
        dots.moveTo(cx + r, cy);
        dots.arc(cx, cy, r, 0, Math.PI * 2);
      }
    }
    band.ctx.setTransform(1, 0, 0, 1, 0, 0);
    band.ctx.clearRect(0, 0, W, H);
    band.ctx.setTransform(px, 0, 0, px, ox, ox);
    band.ctx.fillStyle = theme.outside.color;
    band.ctx.fill(dots);
    // Keep only the dots within `dist` of a floor edge (or inside rock).
    mask.ctx.setTransform(1, 0, 0, 1, 0, 0);
    mask.ctx.clearRect(0, 0, W, H);
    mask.ctx.setTransform(px, 0, 0, px, ox, ox);
    mask.ctx.lineJoin = 'round';
    mask.ctx.lineWidth = dist * 2;
    mask.ctx.stroke(floorPath);
    // Rock gets only the sparser layers: all of them stacked would be nearly black.
    if (k >= 2) mask.ctx.fill(rockPath);
    band.ctx.setTransform(1, 0, 0, 1, 0, 0);
    band.ctx.globalCompositeOperation = 'destination-in';
    band.ctx.drawImage(mask.canvas, 0, 0);
    band.ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(band.canvas as Canvas, 0, 0);
  });
  ctx.restore();

  // A few pebbles in the stipple, in outside squares next to a floor (never in rock).
  ctx.save();
  ctx.setTransform(px, 0, 0, px, ox, ox);
  ctx.lineJoin = 'round';
  ctx.lineWidth = 0.035;
  ctx.strokeStyle = theme.wall.color;
  ctx.fillStyle = theme.floor;
  for (const { x, y } of near) {
    if (cellAt(m, x, y) !== Cell.Outside) continue;
    let touches = false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) touches ||= cellAt(m, x + dx, y + dy) >= 0;
    const rand = mulberry32(seedOf(x, y, 47));
    if (!touches || rand() > 0.16) continue;
    // Keep pebbles 0.3 squares from the square's edges, so they never touch a wall.
    let cx = x + 0.35 + rand() * 0.3;
    let cy = y + 0.35 + rand() * 0.3;
    const count = 1 + Math.floor(rand() * 3);
    for (let i = 0; i < count; i++) {
      const r = 0.07 + rand() * 0.1;
      const sides = 5 + Math.floor(rand() * 3);
      const turn = rand() * Math.PI;
      ctx.beginPath();
      for (let s = 0; s < sides; s++) {
        const a = turn + (s / sides) * Math.PI * 2;
        const rr = r * (0.7 + rand() * 0.5);
        const px2 = cx + Math.cos(a) * rr * 1.3;
        const py2 = cy + Math.sin(a) * rr;
        if (s === 0) ctx.moveTo(px2, py2);
        else ctx.lineTo(px2, py2);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      cx += (rand() - 0.5) * 0.3;
      cy += (rand() - 0.5) * 0.3;
    }
  }
  ctx.restore();
}

/**
 * The cast shadow: `casters` (drawn in square units onto a transparent layer) swept to the
 * south-east along the theme's offset, kept only where it falls on floor, and multiplied onto the map
 * in the theme's shadow colour, so floor colours and patterns show through. Sweeping (many small
 * shifts) rather than one shift keeps the shadow attached to thin casters like inner walls.
 */
export function drawCastShadow(
  ctx: Ctx,
  theme: Theme,
  px: number,
  ox: number,
  W: number,
  H: number,
  floorPath: Path2D,
  casters: (c: Ctx) => void,
) {
  const cast = theme.cast;
  if (!cast) return;
  const src = makeCanvas(W, H);
  src.ctx.setTransform(px, 0, 0, px, ox, ox);
  casters(src.ctx);
  const out = makeCanvas(W, H);
  // Sweep in doubling passes: shift by one step (~1.5 px), then copy the result onto itself shifted
  // by everything covered so far. About log2(steps) full-canvas copies instead of one per step, which
  // matters because prop shadows are redrawn while a prop is dragged.
  const steps = Math.max(1, Math.ceil((Math.hypot(cast.dx, cast.dy) * px) / 1.5));
  const sx = (cast.dx * px) / steps;
  const sy = (cast.dy * px) / steps;
  out.ctx.drawImage(src.canvas as Canvas, sx, sy);
  for (let covered = 1; covered < steps; ) {
    const n = Math.min(covered, steps - covered);
    out.ctx.drawImage(out.canvas as Canvas, n * sx, n * sy);
    covered += n;
  }
  // Flat colour: every caster pixel becomes shadow colour, keeping its coverage.
  out.ctx.globalCompositeOperation = 'source-in';
  out.ctx.fillStyle = cast.color;
  out.ctx.fillRect(0, 0, W, H);
  // Only on floor.
  out.ctx.globalCompositeOperation = 'destination-in';
  out.ctx.setTransform(px, 0, 0, px, ox, ox);
  out.ctx.fill(floorPath);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(out.canvas as Canvas, 0, 0);
  ctx.restore();
}

/** Everything outside `floorPath`, as a caster (the rock around rooms casts the wall shadow). */
export function fillOutsideFloor(c: Ctx, m: MapModel, floorPath: Path2D) {
  const p = new Path2D();
  p.rect(-50, -50, m.width + 100, m.height + 100);
  p.addPath(floorPath);
  c.fillStyle = '#000';
  c.fill(p, 'evenodd');
}

/** Grid lines drawn by hand: each line wobbles a little, seeded per line. */
export function drawInkGrid(ctx: Ctx, m: MapModel, theme: Theme, clip: Path2D, alpha: number) {
  const wob = theme.grid.wobble ?? 0;
  const line = (path: Path2D, ax: number, ay: number, bx: number, by: number, seed: number) => {
    const rand = mulberry32(seed);
    const len = Math.hypot(bx - ax, by - ay);
    const n = Math.max(1, Math.round(len * 2));
    const nx = -(by - ay) / len;
    const ny = (bx - ax) / len;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const off = (rand() - 0.5) * 2 * wob;
      const x = ax + (bx - ax) * t + nx * off;
      const y = ay + (by - ay) * t + ny * off;
      if (i === 0) path.moveTo(x, y);
      else path.lineTo(x, y);
    }
  };
  const path = new Path2D();
  for (let x = 0; x <= m.width; x++) line(path, x, 0, x, m.height, seedOf(x, 0, 53));
  for (let y = 0; y <= m.height; y++) line(path, 0, y, m.width, y, seedOf(0, y, 59));
  ctx.save();
  ctx.clip(clip);
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = theme.grid.color;
  ctx.lineWidth = theme.grid.width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke(path);
  ctx.restore();
}

/** Small hairline cracks in some floor squares (indoor rooms with a plain floor). */
export function drawCracks(ctx: Ctx, m: MapModel, theme: Theme, clip: Path2D, plain: (roomId: number) => boolean) {
  const cracks = theme.cracks;
  if (!cracks) return;
  const path = new Path2D();
  for (let y = 0; y < m.height; y++)
    for (let x = 0; x < m.width; x++) {
      const c = cellAt(m, x, y);
      if (c < 0 || !plain(c)) continue;
      const rand = mulberry32(seedOf(x, y, 61));
      if (rand() > cracks.chance) continue;
      let cx = x + 0.15 + rand() * 0.7;
      let cy = y + 0.15 + rand() * 0.7;
      let a = rand() * Math.PI * 2;
      path.moveTo(cx, cy);
      const steps = 2 + Math.floor(rand() * 3);
      for (let i = 0; i < steps; i++) {
        a += (rand() - 0.5) * 1.6;
        const len = 0.06 + rand() * 0.09;
        cx += Math.cos(a) * len;
        cy += Math.sin(a) * len;
        path.lineTo(cx, cy);
      }
    }
  ctx.save();
  ctx.clip(clip);
  ctx.strokeStyle = cracks.color;
  ctx.lineWidth = cracks.width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke(path);
  ctx.restore();
}
