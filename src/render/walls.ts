/**
 * Walls with per-room styles. Each 5 ft wall edge takes the style of the rooms on either side:
 * a non-default style wins over the default; iron bars only apply between two rooms
 * (a cell's outer wall stays stone).
 */

import type { ResolvedRoom, WallStyle } from '../model/roomStyle';
import { Edge, type MapModel } from '../parser';
import type { Ctx } from './draw';
import { cellAt, hEdge, vEdge, type Run } from './geometry';
import { mulberry32, seedOf } from './rng';
import type { Theme } from './themes';

const PRIORITY: WallStyle[] = ['bars', 'ruined', 'wood', 'hedge', 'none', 'default'];

export function edgeStyle(resolved: ResolvedRoom[], a: number, b: number): WallStyle {
  let best: WallStyle = 'default';
  for (const [self, other] of [
    [a, b],
    [b, a],
  ] as const) {
    if (self < 0) continue;
    const s = resolved[self]?.walls ?? 'default';
    if (s === 'bars' && other < 0) continue;
    if (PRIORITY.indexOf(s) < PRIORITY.indexOf(best)) best = s;
  }
  return best;
}

const isWallish = (k: number) => k === Edge.Wall || k === Edge.Door || k === Edge.Window || k === Edge.Secret;

/** Straight runs of wall, split wherever the style changes. */
export function styledWallRuns(m: MapModel, resolved: ResolvedRoom[]): Map<WallStyle, Run[]> {
  const out = new Map<WallStyle, Run[]>();
  const push = (s: WallStyle, r: Run) => {
    const list = out.get(s) ?? [];
    list.push(r);
    out.set(s, list);
  };
  for (let y = 0; y <= m.height; y++) {
    let start = -1;
    let style: WallStyle = 'default';
    for (let x = 0; x <= m.width; x++) {
      const on = x < m.width && isWallish(hEdge(m, x, y));
      const s = on ? edgeStyle(resolved, cellAt(m, x, y - 1), cellAt(m, x, y)) : 'default';
      if (start >= 0 && (!on || s !== style)) {
        push(style, { x1: start, y1: y, x2: x, y2: y });
        start = -1;
      }
      if (on && start < 0) {
        start = x;
        style = s;
      }
    }
  }
  for (let x = 0; x <= m.width; x++) {
    let start = -1;
    let style: WallStyle = 'default';
    for (let y = 0; y <= m.height; y++) {
      const on = y < m.height && isWallish(vEdge(m, x, y));
      const s = on ? edgeStyle(resolved, cellAt(m, x - 1, y), cellAt(m, x, y)) : 'default';
      if (start >= 0 && (!on || s !== style)) {
        push(style, { x1: x, y1: start, x2: x, y2: y });
        start = -1;
      }
      if (on && start < 0) {
        start = y;
        style = s;
      }
    }
  }
  return out;
}

export function wobblyPath(runs: Run[], wobble: number): Path2D {
  const p = new Path2D();
  for (const r of runs) {
    const len = Math.hypot(r.x2 - r.x1, r.y2 - r.y1);
    const steps = wobble > 0 ? Math.max(1, Math.round(len * 1.5)) : 1;
    const nx = -(r.y2 - r.y1) / len;
    const ny = (r.x2 - r.x1) / len;
    const rand = mulberry32(seedOf(r.x1, r.y1, r.x2, r.y2));
    p.moveTo(r.x1, r.y1);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const off = i === steps ? 0 : (rand() - 0.5) * 2 * wobble;
      p.lineTo(r.x1 + (r.x2 - r.x1) * t + nx * off, r.y1 + (r.y2 - r.y1) * t + ny * off);
    }
  }
  return p;
}

/** Points every `step` squares along a run (including both ends). */
function along(r: Run, step: number): [number, number][] {
  const len = Math.hypot(r.x2 - r.x1, r.y2 - r.y1);
  const n = Math.max(1, Math.round(len / step));
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) pts.push([r.x1 + ((r.x2 - r.x1) * i) / n, r.y1 + ((r.y2 - r.y1) * i) / n]);
  return pts;
}

export function drawWalls(ctx: Ctx, runsByStyle: Map<WallStyle, Run[]>, theme: Theme, px: number) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const w = theme.wall.width;

  const withShadow = (draw: () => void) => {
    if (theme.wall.shadow) {
      ctx.save();
      ctx.shadowColor = theme.wall.shadow;
      ctx.shadowBlur = 0.3 * px;
      ctx.shadowOffsetX = 0.04 * px;
      ctx.shadowOffsetY = 0.06 * px;
      draw();
      ctx.restore();
    }
    draw();
  };

  for (const [style, runs] of runsByStyle) {
    switch (style) {
      case 'default': {
        const path = wobblyPath(runs, theme.wall.wobble);
        ctx.strokeStyle = theme.wall.color;
        ctx.lineWidth = w;
        withShadow(() => ctx.stroke(path));
        break;
      }
      case 'wood': {
        const path = wobblyPath(runs, theme.wall.wobble * 0.5);
        ctx.strokeStyle = theme.wall.color;
        ctx.lineWidth = w * 0.9;
        withShadow(() => ctx.stroke(path));
        ctx.strokeStyle = theme.door.fill;
        ctx.lineWidth = w * 0.4;
        ctx.stroke(path);
        break;
      }
      case 'bars': {
        const line = new Path2D();
        const posts = new Path2D();
        for (const r of runs) {
          line.moveTo(r.x1, r.y1);
          line.lineTo(r.x2, r.y2);
          for (const [x, y] of along(r, 0.22)) {
            posts.moveTo(x + 0.07, y);
            posts.arc(x, y, 0.07, 0, Math.PI * 2);
          }
        }
        ctx.strokeStyle = theme.wall.color;
        ctx.fillStyle = theme.wall.color;
        ctx.lineWidth = 0.05;
        ctx.stroke(line);
        ctx.fill(posts);
        break;
      }
      case 'hedge': {
        const bush = new Path2D();
        for (const r of runs) {
          const rand = mulberry32(seedOf(r.x1, r.y1, r.x2, r.y2, 5));
          for (const [x, y] of along(r, 0.22)) {
            const rad = 0.17 + rand() * 0.06;
            const jx = (rand() - 0.5) * 0.06;
            const jy = (rand() - 0.5) * 0.06;
            bush.moveTo(x + jx + rad, y + jy);
            bush.arc(x + jx, y + jy, rad, 0, Math.PI * 2);
          }
        }
        ctx.strokeStyle = theme.tree.stroke;
        ctx.lineWidth = 0.07;
        ctx.stroke(bush);
        ctx.fillStyle = theme.id === 'classic-blue' ? theme.tree.fill : '#9cb77c';
        if (theme.id === 'parchment') ctx.fillStyle = '#a5ad73';
        ctx.fill(bush);
        break;
      }
      case 'ruined': {
        const path = new Path2D();
        const rubble = new Path2D();
        for (const r of runs) {
          const len = Math.hypot(r.x2 - r.x1, r.y2 - r.y1);
          const ux = (r.x2 - r.x1) / len;
          const uy = (r.y2 - r.y1) / len;
          const rand = mulberry32(seedOf(r.x1, r.y1, r.x2, r.y2, 9));
          let t = 0;
          while (t < len) {
            const seg = Math.min(len - t, 0.4 + rand() * 0.9);
            const off = (rand() - 0.5) * 0.05;
            path.moveTo(r.x1 + ux * t - uy * off, r.y1 + uy * t + ux * off);
            path.lineTo(r.x1 + ux * (t + seg) - uy * off, r.y1 + uy * (t + seg) + ux * off);
            t += seg;
            const gap = 0.12 + rand() * 0.3;
            // A few stones fallen out of the gap.
            for (let k = 0; k < 3; k++) {
              const gx = r.x1 + ux * (t + gap / 2) + (rand() - 0.5) * 0.4;
              const gy = r.y1 + uy * (t + gap / 2) + (rand() - 0.5) * 0.4;
              const s = 0.04 + rand() * 0.05;
              rubble.moveTo(gx + s, gy);
              rubble.arc(gx, gy, s, 0, Math.PI * 2);
            }
            t += gap;
          }
        }
        ctx.strokeStyle = theme.wall.color;
        ctx.fillStyle = theme.wall.color;
        ctx.lineWidth = w;
        withShadow(() => ctx.stroke(path));
        ctx.globalAlpha = 0.7;
        ctx.fill(rubble);
        ctx.globalAlpha = 1;
        break;
      }
      case 'none':
        break;
    }
  }
  ctx.restore();
}
