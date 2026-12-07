/** Floor material patterns, drawn in square units, clipped to a room. */

import type { FloorKind } from '../model/roomStyle';
import type { Ctx } from './draw';
import { mulberry32 } from './rng';
import type { Theme } from './themes';

export interface Bounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

const grassInk = (theme: Theme) => (theme.id === 'classic-blue' ? theme.wall.color : '#4f6d33');
const waterInk = (theme: Theme) => (theme.id === 'classic-blue' ? theme.wall.color : '#3f6f86');

export function drawFloorPattern(ctx: Ctx, kind: FloorKind, clip: Path2D, b: Bounds, theme: Theme, seed: number) {
  if (kind === 'default') return;
  const rand = mulberry32(seed);
  ctx.save();
  ctx.clip(clip);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = theme.wall.color;
  ctx.fillStyle = theme.wall.color;
  ctx.lineWidth = 0.025;
  ctx.globalAlpha = 0.3;
  const p = new Path2D();

  switch (kind) {
    case 'flagstone': {
      const rowH = 0.5;
      for (let y = b.y; y < b.y + b.h; y += rowH) {
        p.moveTo(b.x, y);
        p.lineTo(b.x + b.w, y);
        let x = b.x - rand() * 0.6;
        while (x < b.x + b.w) {
          x += 0.4 + rand() * 0.5;
          const j = (rand() - 0.5) * 0.06;
          p.moveTo(x + j, y);
          p.lineTo(x - j, y + rowH);
        }
      }
      break;
    }
    case 'wood': {
      const horizontal = b.w >= b.h;
      const plank = 0.25;
      const across = horizontal ? b.h : b.w;
      const along = horizontal ? b.w : b.h;
      for (let a = 0; a <= across + EPS; a += plank) {
        line(p, horizontal, b, 0, along, a);
        let s = -rand() * 2.5;
        while (s < along) {
          s += 1.5 + rand() * 2;
          // Plank joint.
          if (horizontal) {
            p.moveTo(b.x + s, b.y + a);
            p.lineTo(b.x + s, b.y + a + plank);
          } else {
            p.moveTo(b.x + a, b.y + s);
            p.lineTo(b.x + a + plank, b.y + s);
          }
        }
      }
      break;
    }
    case 'tiles': {
      const t = 0.5;
      ctx.save();
      ctx.globalAlpha = 0.1;
      for (let y = b.y; y < b.y + b.h; y += t)
        for (let x = b.x; x < b.x + b.w; x += t)
          if ((Math.round((x - b.x) / t) + Math.round((y - b.y) / t)) % 2 === 0) ctx.fillRect(x, y, t, t);
      ctx.restore();
      for (let x = b.x; x <= b.x + b.w + EPS; x += t) line(p, false, b, 0, b.h, x - b.x);
      for (let y = b.y; y <= b.y + b.h + EPS; y += t) line(p, true, b, 0, b.w, y - b.y);
      ctx.globalAlpha = 0.18;
      break;
    }
    case 'cobblestone': {
      for (let y = b.y; y < b.y + b.h; y++)
        for (let x = b.x; x < b.x + b.w; x++)
          for (let i = 0; i < 2; i++)
            for (let j = 0; j < 2; j++) {
              const cx = x + (i + 0.5 + (rand() - 0.5) * 0.3) / 2;
              const cy = y + (j + 0.5 + (rand() - 0.5) * 0.3) / 2;
              const rx = 0.17 + rand() * 0.05;
              const ry = 0.14 + rand() * 0.05;
              p.moveTo(cx + rx, cy);
              p.ellipse(cx, cy, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
            }
      ctx.globalAlpha = 0.22;
      break;
    }
    case 'grass': {
      ctx.strokeStyle = grassInk(theme);
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 0.03;
      for (let y = b.y; y < b.y + b.h; y++)
        for (let x = b.x; x < b.x + b.w; x++)
          for (let k = 0; k < 3; k++) {
            const tx = x + 0.15 + rand() * 0.7;
            const ty = y + 0.2 + rand() * 0.7;
            for (const lean of [-0.07, 0, 0.07]) {
              p.moveTo(tx, ty);
              p.lineTo(tx + lean + (rand() - 0.5) * 0.03, ty - 0.12 - rand() * 0.06);
            }
          }
      break;
    }
    case 'dirt': {
      ctx.globalAlpha = 0.35;
      for (let y = b.y; y < b.y + b.h; y++)
        for (let x = b.x; x < b.x + b.w; x++)
          for (let k = 0; k < 10; k++) {
            const s = 0.02 + rand() * 0.035;
            p.rect(x + rand(), y + rand(), s, s);
          }
      ctx.fill(p);
      ctx.restore();
      return;
    }
    case 'water': {
      ctx.strokeStyle = waterInk(theme);
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 0.03;
      for (let y = b.y; y < b.y + b.h; y++)
        for (let x = b.x; x < b.x + b.w; x++) {
          if (rand() < 0.45) continue;
          const wx = x + 0.15 + rand() * 0.4;
          const wy = y + 0.3 + rand() * 0.4;
          p.moveTo(wx, wy);
          p.quadraticCurveTo(wx + 0.1, wy - 0.08, wx + 0.2, wy);
          p.quadraticCurveTo(wx + 0.3, wy + 0.08, wx + 0.4, wy);
        }
      break;
    }
  }
  ctx.stroke(p);
  ctx.restore();
}

const EPS = 1e-6;

/** A straight line across the bounds: along one axis from a0 to a1, at offset `at` on the other. */
function line(p: Path2D, horizontal: boolean, b: Bounds, a0: number, a1: number, at: number) {
  if (horizontal) {
    p.moveTo(b.x + a0, b.y + at);
    p.lineTo(b.x + a1, b.y + at);
  } else {
    p.moveTo(b.x + at, b.y + a0);
    p.lineTo(b.x + at, b.y + a1);
  }
}
