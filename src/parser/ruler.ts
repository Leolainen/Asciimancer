/**
 * Ruler detection.
 *
 * Top ruler: a line of numbers (optionally ending in "ft"), optionally followed by a
 * tick line of `|`. Number positions give feet per column and the x origin.
 *
 * Left ruler: a prefix column like `  50 -|...` where numbered rows give feet per row
 * and the y origin. The prefix is blanked out so it isn't read as map.
 */

import type { ParseWarning, TextPos } from './types';

export interface AxisFit {
  ftPer: number;
  /** Char index (col or row) that is at 0 ft. */
  origin: number;
}

export interface RulerResult {
  /** Map lines with ruler content removed (header lines dropped, left prefix blanked). */
  lines: string[][];
  x: AxisFit | null;
  y: AxisFit | null;
  /** Positions are in the input lines (before the top ruler was removed). */
  warnings: ParseWarning[];
  /** The top ruler's lines were removed from here: `removed` lines starting at input line `removedAt`. */
  removedAt: number;
  removed: number;
}

const NUMBER_LINE = /^\s*\d+(?:\s+\d+)+\s*(?:ft|feet|fot|')?\s*$/i;
const TICK_LINE = /^[\s|+'.]*$/;
const LEFT_LABEL = /^(\s*)(\d+)\s*-(?=\S)/;

type Point = { pos: number; value: number; at: TextPos };

function fit(points: Point[], axis: string, warnings: ParseWarning[]): AxisFit | null {
  if (points.length < 2) return null;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  if (last.pos === first.pos || last.value === first.value) return null;
  const ftPer = (last.value - first.value) / (last.pos - first.pos);
  if (ftPer <= 0) return null;
  const origin = first.pos - first.value / ftPer;
  for (const p of points) {
    const expected = origin + p.value / ftPer;
    if (Math.abs(expected - p.pos) > 1) {
      warnings.push({ message: `${axis} ruler: "${p.value}" is not evenly spaced with the other numbers.`, at: p.at });
    }
  }
  return { ftPer, origin };
}

export function extractRulers(rawLines: string[][]): RulerResult {
  const warnings: ParseWarning[] = [];
  let lines = rawLines.map((l) => [...l]);
  let removedAt = 0;
  let removed = 0;

  // --- top ruler ---
  let x: AxisFit | null = null;
  let i = 0;
  while (i < lines.length && lines[i]!.join('').trim() === '') i++;
  const numberLine = lines[i]?.join('') ?? '';
  if (NUMBER_LINE.test(numberLine)) {
    const numbers: Point[] = [];
    const chars = lines[i]!;
    for (let c = 0; c < chars.length; c++) {
      if (/\d/.test(chars[c]!) && (c === 0 || !/\d/.test(chars[c - 1]!))) {
        let end = c;
        while (end < chars.length && /\d/.test(chars[end]!)) end++;
        numbers.push({ pos: c, value: Number(chars.slice(c, end).join('')), at: { line: i, col: c } });
      }
    }
    let removeCount = 1;
    const tickChars = lines[i + 1];
    const tickStr = tickChars?.join('') ?? '';
    if (tickChars && TICK_LINE.test(tickStr) && (tickStr.match(/\|/g)?.length ?? 0) >= 2) {
      removeCount = 2;
      const ticks: number[] = [];
      tickChars.forEach((ch, c) => ch === '|' && ticks.push(c));
      // Align each number to the nearest tick (numbers are usually left-aligned on a tick).
      for (const n of numbers) {
        let best = n.pos;
        let bestDist = 3;
        for (const t of ticks) {
          const d = Math.abs(t - n.pos);
          if (d < bestDist) {
            best = t;
            bestDist = d;
          }
        }
        n.pos = best;
      }
    }
    x = fit(numbers, 'Top', warnings);
    if (x) {
      lines.splice(i, removeCount);
      removedAt = i;
      removed = removeCount;
    }
  }

  // --- left ruler ---
  let y: AxisFit | null = null;
  const dashCols = new Map<number, { row: number; value: number; col: number }[]>();
  lines.forEach((chars, row) => {
    const m = LEFT_LABEL.exec(chars.join(''));
    if (m) {
      // Index in code points: the regex matched ASCII-only text, so string index == char index.
      const dashCol = m[0].length - 1;
      const list = dashCols.get(dashCol) ?? [];
      list.push({ row, value: Number(m[2]), col: m[1]!.length });
      dashCols.set(dashCol, list);
    }
  });
  let prefixEnd = -1;
  for (const [col, list] of dashCols) {
    if (list.length >= 2 && (prefixEnd === -1 || list.length > (dashCols.get(prefixEnd)?.length ?? 0))) {
      prefixEnd = col;
    }
  }
  if (prefixEnd >= 0) {
    const list = dashCols.get(prefixEnd)!;
    y = fit(
      list.map((p) => ({
        pos: p.row,
        value: p.value,
        at: { line: removed && p.row >= removedAt ? p.row + removed : p.row, col: p.col },
      })),
      'Left',
      warnings,
    );
    if (y) {
      lines = lines.map((chars) => {
        const prefix = chars.slice(0, prefixEnd + 1).join('');
        if (/^[\s\d]*-?$/.test(prefix)) {
          const out = [...chars];
          for (let c = 0; c <= prefixEnd && c < out.length; c++) out[c] = ' ';
          return out;
        }
        return chars;
      });
    }
  }

  return { lines, x, y, warnings, removedAt, removed };
}
