/**
 * Prop drawings. Each is drawn centred on the origin in square units, unrotated
 * (footprint w × h from PROP_DEFS); the caller translates/rotates.
 */

import { footprint, propDef, type PlacedProp, type PropKind } from '../model/props';
import type { Ctx } from './draw';
import { mulberry32, seedOf } from './rng';
import type { Theme } from './themes';

interface Palette {
  line: string;
  wood: string;
  woodDark: string;
  stone: string;
  metal: string;
  cloth: string;
  red: string;
  fire: string;
  water: string;
  paper: string;
  /** Bare lines of wood (cart shafts, firewood). */
  log: string;
  books: string[];
}

function palette(theme: Theme): Palette {
  if (theme.id === 'classic-blue') {
    const l = theme.wall.color;
    return {
      line: l,
      wood: '#ffffff',
      woodDark: '#dce9f8',
      stone: '#ffffff',
      metal: '#dce9f8',
      cloth: '#eef4fc',
      red: '#dce9f8',
      fire: '#b9d4f2',
      water: '#b9d4f2',
      paper: '#ffffff',
      log: l,
      books: ['#ffffff', '#dce9f8', '#b9d4f2'],
    };
  }
  if (theme.id === 'parchment') {
    return {
      line: theme.wall.color,
      wood: '#cfae7c',
      woodDark: '#a8834f',
      stone: '#d3c9b0',
      metal: '#9d998a',
      cloth: '#c39a77',
      red: '#a8604a',
      fire: '#e39a3e',
      water: '#7f9c98',
      paper: '#f3e6c4',
      log: '#7d5a32',
      books: ['#7a3b2e', '#4f5f6e', '#5f6b3a', '#8a6d3b'],
    };
  }
  return {
    line: theme.wall.color,
    wood: '#eadcc4',
    woodDark: '#cbb48d',
    stone: '#e7e6e1',
    metal: '#bfc4c8',
    cloth: '#ddd3e6',
    red: '#d8a19a',
    fire: '#f3b45c',
    water: '#a9cbe0',
    paper: '#ffffff',
    log: '#9a7e55',
    books: ['#7a3b2e', '#3e5c76', '#5a6b3a', '#8a6d3b', '#4b3b5e'],
  };
}

const LW = 0.04;

function shape(ctx: Ctx, fill: string, stroke: string, build: (p: Path2D) => void, lw = LW) {
  const p = new Path2D();
  build(p);
  ctx.fillStyle = fill;
  ctx.fill(p);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lw;
  ctx.stroke(p);
}

function lines(ctx: Ctx, stroke: string, lw: number, build: (p: Path2D) => void) {
  const p = new Path2D();
  build(p);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lw;
  ctx.stroke(p);
}

const circle = (p: Path2D, x: number, y: number, r: number) => {
  p.moveTo(x + r, y);
  p.arc(x, y, r, 0, Math.PI * 2);
};
const rect = (p: Path2D, w: number, h: number) => p.rect(-w / 2, -h / 2, w, h);

export function drawPropShape(ctx: Ctx, kind: PropKind, theme: Theme, seed = 1) {
  const c = palette(theme);
  const { w, h } = propDef(kind);
  const rand = mulberry32(seed);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (kind) {
    case 'crate': {
      const s = 0.8;
      shape(ctx, c.wood, c.line, (p) => rect(p, s, s));
      lines(ctx, c.line, 0.025, (p) => {
        p.rect(-s / 2 + 0.08, -s / 2 + 0.08, s - 0.16, s - 0.16);
        p.moveTo(-s / 2 + 0.08, -s / 2 + 0.08);
        p.lineTo(s / 2 - 0.08, s / 2 - 0.08);
        p.moveTo(s / 2 - 0.08, -s / 2 + 0.08);
        p.lineTo(-s / 2 + 0.08, s / 2 - 0.08);
      });
      break;
    }
    case 'barrel':
      shape(ctx, c.wood, c.line, (p) => circle(p, 0, 0, 0.38));
      lines(ctx, c.line, 0.025, (p) => {
        circle(p, 0, 0, 0.29);
        circle(p, 0, 0, 0.1);
      });
      break;
    case 'sack':
      shape(ctx, c.cloth, c.line, (p) => p.ellipse(0, 0.02, 0.21, 0.19, 0, 0, Math.PI * 2), 0.03);
      lines(ctx, c.line, 0.025, (p) => {
        p.moveTo(-0.06, -0.15);
        p.lineTo(0, -0.1);
        p.lineTo(0.06, -0.15);
      });
      break;
    case 'chest':
      shape(ctx, c.wood, c.line, (p) => rect(p, w - 0.12, h - 0.08));
      lines(ctx, c.line, 0.025, (p) => {
        for (const x of [-0.25, 0.25]) {
          p.moveTo(x, -(h - 0.08) / 2);
          p.lineTo(x, (h - 0.08) / 2);
        }
      });
      shape(ctx, c.metal, c.line, (p) => p.rect(-0.06, (h - 0.08) / 2 - 0.1, 0.12, 0.1), 0.02);
      break;
    case 'table':
      shape(ctx, c.wood, c.line, (p) => rect(p, w - 0.2, h - 0.2));
      lines(ctx, c.line, 0.018, (p) => {
        for (const y of [-0.13, 0.13]) {
          p.moveTo(-(w - 0.2) / 2, y);
          p.lineTo((w - 0.2) / 2, y);
        }
      });
      break;
    case 'round-table':
      shape(ctx, c.wood, c.line, (p) => circle(p, 0, 0, 0.82));
      lines(ctx, c.line, 0.02, (p) => circle(p, 0, 0, 0.66));
      break;
    case 'chair':
      shape(ctx, c.wood, c.line, (p) => rect(p, 0.36, 0.36), 0.03);
      lines(ctx, c.line, 0.07, (p) => {
        p.moveTo(-0.16, -0.17);
        p.lineTo(0.16, -0.17);
      });
      break;
    case 'bed': {
      const bw = w - 0.12;
      const bh = h - 0.12;
      shape(ctx, c.woodDark, c.line, (p) => rect(p, bw, bh));
      shape(ctx, c.cloth, c.line, (p) => p.rect(-bw / 2 + 0.06, -bh / 2 + 0.06, bw - 0.12, bh - 0.12), 0.025);
      shape(ctx, c.paper, c.line, (p) => p.rect(-bw / 2 + 0.14, -bh / 2 + 0.12, bw - 0.28, 0.3), 0.025);
      lines(ctx, c.line, 0.025, (p) => {
        p.moveTo(-bw / 2 + 0.06, -bh / 2 + 0.6);
        p.lineTo(bw / 2 - 0.06, -bh / 2 + 0.6);
      });
      break;
    }
    case 'bookshelf': {
      const bw = w - 0.08;
      const bh = h - 0.06;
      shape(ctx, c.woodDark, c.line, (p) => rect(p, bw, bh));
      let x = -bw / 2 + 0.05;
      while (x < bw / 2 - 0.08) {
        const sw = 0.05 + rand() * 0.06;
        ctx.fillStyle = c.books[Math.floor(rand() * c.books.length)]!;
        ctx.fillRect(x, -bh / 2 + 0.06, sw, bh - 0.12 - rand() * 0.08);
        x += sw + 0.01;
      }
      lines(ctx, c.line, LW, (p) => rect(p, bw, bh));
      break;
    }
    case 'weapon-rack': {
      const bw = w - 0.1;
      shape(ctx, c.woodDark, c.line, (p) => rect(p, bw, 0.14));
      lines(ctx, c.line, 0.03, (p) => {
        for (let i = 0; i < 6; i++) {
          const x = -bw / 2 + 0.15 + (i * (bw - 0.3)) / 5;
          p.moveTo(x - 0.06, -0.2);
          p.lineTo(x + 0.06, 0.2);
        }
      });
      break;
    }
    case 'rug':
      shape(ctx, c.red, c.line, (p) => rect(p, w - 0.2, h - 0.2), 0.03);
      lines(ctx, c.line, 0.022, (p) => {
        p.rect(-(w - 0.2) / 2 + 0.12, -(h - 0.2) / 2 + 0.12, w - 0.44, h - 0.44);
        p.moveTo(0, -0.6);
        p.lineTo(0.4, 0);
        p.lineTo(0, 0.6);
        p.lineTo(-0.4, 0);
        p.closePath();
      });
      // Fringe on the short ends.
      lines(ctx, c.line, 0.015, (p) => {
        for (let x = -(w - 0.2) / 2 + 0.05; x <= (w - 0.2) / 2; x += 0.1) {
          p.moveTo(x, -(h - 0.2) / 2);
          p.lineTo(x, -(h - 0.2) / 2 - 0.07);
          p.moveTo(x, (h - 0.2) / 2);
          p.lineTo(x, (h - 0.2) / 2 + 0.07);
        }
      });
      break;
    case 'throne':
      shape(ctx, c.woodDark, c.line, (p) => p.rect(-0.4, -0.42, 0.8, 0.26));
      shape(ctx, c.red, c.line, (p) => p.rect(-0.3, -0.16, 0.6, 0.52));
      shape(ctx, c.woodDark, c.line, (p) => {
        p.rect(-0.4, -0.16, 0.1, 0.52);
        p.rect(0.3, -0.16, 0.1, 0.52);
      });
      break;
    case 'statue':
      shape(ctx, c.stone, c.line, (p) => rect(p, 0.82, 0.82));
      shape(ctx, c.stone, c.line, (p) => p.ellipse(0, 0.05, 0.26, 0.2, 0, 0, Math.PI * 2));
      shape(ctx, c.stone, c.line, (p) => circle(p, 0, -0.08, 0.12));
      break;
    case 'pillar':
      shape(ctx, c.stone, c.line, (p) => circle(p, 0, 0, 0.4), 0.05);
      lines(ctx, c.line, 0.02, (p) => circle(p, 0, 0, 0.3));
      break;
    case 'altar':
      shape(ctx, c.stone, c.line, (p) => rect(p, w - 0.2, h - 0.3));
      lines(ctx, c.line, 0.02, (p) => p.rect(-(w - 0.2) / 2 + 0.08, -(h - 0.3) / 2 + 0.08, w - 0.36, h - 0.46));
      for (const x of [-0.65, 0.65]) shape(ctx, c.fire, c.line, (p) => circle(p, x, 0, 0.07), 0.02);
      break;
    case 'sarcophagus':
      shape(ctx, c.stone, c.line, (p) => {
        p.moveTo(-0.25, -0.85);
        p.lineTo(0.25, -0.85);
        p.lineTo(0.38, -0.45);
        p.lineTo(0.3, 0.85);
        p.lineTo(-0.3, 0.85);
        p.lineTo(-0.38, -0.45);
        p.closePath();
      });
      lines(ctx, c.line, 0.025, (p) => {
        p.moveTo(0, -0.55);
        p.lineTo(0, 0.4);
        p.moveTo(-0.16, -0.3);
        p.lineTo(0.16, -0.3);
      });
      break;
    case 'brazier':
      shape(ctx, c.metal, c.line, (p) => circle(p, 0, 0, 0.34));
      shape(ctx, c.fire, c.line, (p) => circle(p, 0, 0, 0.21), 0.02);
      lines(ctx, c.line, 0.02, (p) => {
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2 + 0.3;
          p.moveTo(Math.cos(a) * 0.05, Math.sin(a) * 0.05);
          p.lineTo(Math.cos(a) * 0.15, Math.sin(a) * 0.15);
        }
      });
      break;
    case 'campfire':
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        shape(ctx, c.stone, c.line, (p) => circle(p, Math.cos(a) * 0.34, Math.sin(a) * 0.34, 0.08 + rand() * 0.02), 0.025);
      }
      lines(ctx, c.log, 0.08, (p) => {
        p.moveTo(-0.2, -0.12);
        p.lineTo(0.2, 0.12);
        p.moveTo(-0.2, 0.12);
        p.lineTo(0.2, -0.12);
      });
      shape(ctx, c.fire, c.line, (p) => circle(p, 0, 0, 0.11), 0.02);
      break;
    case 'cauldron':
      shape(ctx, c.metal, c.line, (p) => circle(p, 0, 0, 0.38), 0.05);
      shape(ctx, theme.id === 'classic-blue' ? c.water : '#9cbf6a', c.line, (p) => circle(p, 0, 0, 0.27), 0.02);
      lines(ctx, c.line, 0.02, (p) => {
        circle(p, -0.08, -0.05, 0.05);
        circle(p, 0.09, 0.07, 0.04);
      });
      break;
    case 'well':
      shape(ctx, c.stone, c.line, (p) => circle(p, 0, 0, 0.82), 0.05);
      shape(ctx, c.water, c.line, (p) => circle(p, 0, 0, 0.55));
      lines(ctx, c.line, 0.025, (p) => {
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          p.moveTo(Math.cos(a) * 0.55, Math.sin(a) * 0.55);
          p.lineTo(Math.cos(a) * 0.82, Math.sin(a) * 0.82);
        }
      });
      shape(ctx, c.woodDark, c.line, (p) => p.rect(-0.95, -0.07, 1.9, 0.14), 0.03);
      break;
    case 'cart': {
      // Body, wheels, and a shaft pointing "down" (+y).
      for (const x of [-0.82, 0.68]) shape(ctx, c.woodDark, c.line, (p) => p.rect(x, -0.55, 0.14, 0.7), 0.03);
      shape(ctx, c.wood, c.line, (p) => p.rect(-0.7, -1.3, 1.4, 1.9));
      lines(ctx, c.line, 0.02, (p) => {
        for (const x of [-0.35, 0, 0.35]) {
          p.moveTo(x, -1.3);
          p.lineTo(x, 0.6);
        }
      });
      lines(ctx, c.log, 0.07, (p) => {
        p.moveTo(-0.25, 0.6);
        p.lineTo(-0.25, 1.4);
        p.moveTo(0.25, 0.6);
        p.lineTo(0.25, 1.4);
      });
      break;
    }
    case 'rubble':
      for (let i = 0; i < 7; i++) {
        const cx = (rand() - 0.5) * 0.65;
        const cy = (rand() - 0.5) * 0.65;
        const r = 0.07 + rand() * 0.1;
        shape(
          ctx,
          c.stone,
          c.line,
          (p) => {
            const n = 5 + Math.floor(rand() * 3);
            for (let k = 0; k < n; k++) {
              const a = (k / n) * Math.PI * 2;
              const rr = r * (0.75 + rand() * 0.5);
              if (k === 0) p.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
              else p.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
            }
            p.closePath();
          },
          0.025,
        );
      }
      break;
  }
}

export interface PropDrawOptions {
  ghost?: boolean;
  selected?: boolean;
  /** Pixels per square, for shadow blur. */
  px: number;
  selectionColor?: string;
}

/** Draw a placed prop; ctx must be in square units (world transform). */
export function drawPlacedProp(ctx: Ctx, p: PlacedProp, theme: Theme, o: PropDrawOptions) {
  if (o.selected) {
    // Selection is an outline drawn over the already-drawn prop.
    const { w, h } = footprint(p.kind, p.rot);
    ctx.save();
    ctx.strokeStyle = o.selectionColor ?? '#e8590c';
    ctx.lineWidth = 0.06;
    ctx.setLineDash([0.15, 0.1]);
    ctx.strokeRect(p.x - w / 2 - 0.05, p.y - h / 2 - 0.05, w + 0.1, h + 0.1);
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate((p.rot * Math.PI) / 180);
  if (o.ghost) ctx.globalAlpha = 0.55;
  if (theme.wall.shadow && !o.ghost && p.kind !== 'rug') {
    ctx.shadowColor = 'rgba(0,0,0,0.22)';
    ctx.shadowBlur = 0.12 * o.px;
    ctx.shadowOffsetX = 0.03 * o.px;
    ctx.shadowOffsetY = 0.05 * o.px;
  }
  drawPropShape(ctx, p.kind, theme, seedOf(...Array.from(p.id, (ch) => ch.charCodeAt(0))));
  ctx.restore();
}

/** Palette thumbnail: the prop fitted into a size×size canvas. */
export function drawPropThumbnail(ctx: Ctx, kind: PropKind, theme: Theme, size: number) {
  const d = propDef(kind);
  const scale = (size * 0.86) / Math.max(d.w, d.h, 1);
  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, size / 2, size / 2);
  drawPropShape(ctx, kind, theme, 7);
  ctx.restore();
}
