/**
 * Text inside rooms: room labels (`NN NAME`, wrapped over lines), notes, and symbol features.
 */

import type { FeatureKind } from './types';

/** A warning about a phrase, positioned in the (ruler-stripped) char grid. */
export interface TextWarning {
  message: string;
  row: number;
  col: number;
}

export interface Phrase {
  text: string;
  row: number;
  /** First and last char column (inclusive). */
  start: number;
  end: number;
  region: number;
}

export interface RegionText {
  number: string | null;
  name: string | null;
  notes: string[];
  /** Centre of the label text, in char coordinates. */
  labelAt: { col: number; row: number } | null;
  /** First char of the label text (where a warning about the room points). */
  labelStart: { col: number; row: number } | null;
  solid: boolean;
}

export interface RawFeature {
  kind: FeatureKind;
  col: number;
  row: number;
  targetLevel?: number;
}

export interface TextResult {
  regions: Map<number, RegionText>;
  features: RawFeature[];
  warnings: TextWarning[];
}

const LABEL = /^(\d{1,3}[a-zA-Z]?)(?:\s+(.+))?$/u;
const FOUNTAIN = /^\(\s*o\s*\)$/;
const TREES = /^\*+$/;
const TRAPS = /^\^+$/;
const HASHES = /^#+$/;
const STAIRS = /^([<>])(\d*)$/;

const hasLetter = (s: string) => /\p{L}/u.test(s);
/** All letters uppercase (and at least two of them). */
const isCaps = (s: string) => (s.match(/\p{L}/gu)?.length ?? 0) >= 2 && !/\p{Ll}/u.test(s);
const startsUpper = (s: string) => {
  const first = s.match(/\p{L}/u)?.[0];
  return first != null && first === first.toUpperCase();
};
const centre = (p: Phrase) => ({ col: (p.start + p.end) / 2, row: p.row });

export function assignText(phrases: Phrase[], isSolid: (region: number) => boolean): TextResult {
  const regions = new Map<number, RegionText>();
  const features: RawFeature[] = [];
  const warnings: TextWarning[] = [];

  const info = (region: number): RegionText => {
    let r = regions.get(region);
    if (!r) {
      r = { number: null, name: null, notes: [], labelAt: null, labelStart: null, solid: isSolid(region) };
      regions.set(region, r);
    }
    return r;
  };

  // 1. Symbols.
  const words: Phrase[] = [];
  for (const p of phrases) {
    info(p.region);
    if (FOUNTAIN.test(p.text)) {
      features.push({ kind: 'fountain', ...centre(p) });
    } else if (TREES.test(p.text)) {
      for (let c = p.start; c <= p.end; c++) features.push({ kind: 'tree', col: c, row: p.row });
    } else if (TRAPS.test(p.text)) {
      for (let c = p.start; c <= p.end; c++) features.push({ kind: 'trap', col: c, row: p.row });
    } else if (HASHES.test(p.text)) {
      // Loose # are resampled per square by the caller; solid regions become Cell.Solid.
    } else {
      const stairs = STAIRS.exec(p.text);
      if (stairs) {
        const f: RawFeature = { kind: stairs[1] === '<' ? 'stairs-up' : 'stairs-down', col: p.start, row: p.row };
        if (stairs[2]) f.targetLevel = Number(stairs[2]);
        features.push(f);
      } else if (hasLetter(p.text) || /\d/.test(p.text)) {
        words.push(p);
      }
    }
  }

  // 2. Labels and names. Phrases are in reading order (row, then column).
  const used = new Set<Phrase>();

  /** Append name continuation lines found directly below `first`. */
  const continueName = (first: Phrase, name: string | null): string | null => {
    let cur = first;
    for (let n = 0; n < 3; n++) {
      const below = words.find(
        (q) =>
          !used.has(q) &&
          q.region === first.region &&
          q.row === cur.row + 1 &&
          q.start <= first.end + 3 &&
          q.end >= first.start - 3,
      );
      if (!below) break;
      const hyphen = name?.endsWith('-') ?? false;
      if (!isCaps(below.text) && !hyphen && name != null) break;
      name = name == null ? below.text : hyphen ? name.slice(0, -1) + below.text : `${name} ${below.text}`;
      used.add(below);
      cur = below;
    }
    return name;
  };

  for (const p of words) {
    if (used.has(p)) continue;
    const m = LABEL.exec(p.text);
    if (!m || (m[2] != null && !startsUpper(m[2]))) continue;
    const r = info(p.region);
    const number = m[1]!;
    if (r.number != null && r.number !== number) {
      warnings.push({
        message: `One area holds both ${r.number} and ${number}. Is a wall missing? Kept ${r.number}.`,
        row: p.row,
        col: p.start,
      });
      continue;
    }
    used.add(p);
    const name = continueName(p, m[2] ?? null);
    if (r.number == null) {
      r.number = number;
      r.labelAt = centre(p);
      r.labelStart = { col: p.start, row: p.row };
    }
    if (r.name == null && name != null) r.name = name;
  }

  for (const p of words) {
    if (used.has(p) || !isCaps(p.text)) continue;
    const r = info(p.region);
    if (r.name != null) continue;
    used.add(p);
    r.name = continueName(p, p.text);
    r.labelAt ??= centre(p);
    r.labelStart ??= { col: p.start, row: p.row };
  }

  // 3. Everything else is a note.
  for (const p of words) if (!used.has(p)) info(p.region).notes.push(p.text);

  return { regions, features, warnings };
}
