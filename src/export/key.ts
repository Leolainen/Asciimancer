/**
 * GM key for the handout PDF: every room's number, name and GM notes, laid out as text lines on
 * as many pages as needed. Pure (no DOM, no canvas): the PDF writer draws the result.
 */

import { resolveRoom, type RoomStyles } from '../model/roomStyle';
import type { MapModel } from '../parser';
import { PAGE_MARGIN } from './layout';
import { textWidth } from './pdf';

export interface KeyEntry {
  /** "12 GUARD ROOM", or "Unnamed room". */
  title: string;
  notes: string[];
}

export interface KeyLine {
  x: number;
  /** Text baseline. */
  y: number;
  text: string;
  size: number;
  bold: boolean;
}

export const KEY_TITLE_SIZE = 10.5;
export const KEY_NOTE_SIZE = 9.5;
const LINE = 1.3;
/** Space between one room and the next. */
const ENTRY_GAP = 7;
/** Notes are indented under the room title. */
const NOTE_INDENT = 14;
/** Room for the page heading above the list. */
export const KEY_HEADER_SPACE = 40;

const numberCollator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/**
 * One entry per room, in map-key order: numbered rooms by number (2 before 10), then named rooms
 * by name. Rooms without notes are listed too, so the key matches the map. A room with no number,
 * no name and no notes has nothing to say and is left out.
 */
export function keyEntries(model: MapModel, styles: RoomStyles): KeyEntry[] {
  const rooms = model.rooms
    .map((room) => ({ room, r: resolveRoom(room, styles) }))
    .filter(({ r }) => r.number || r.name || r.notes.length);
  rooms.sort((a, b) => {
    if (a.r.number && b.r.number) return numberCollator.compare(a.r.number, b.r.number);
    if (a.r.number || b.r.number) return a.r.number ? -1 : 1;
    return numberCollator.compare(a.r.name ?? '', b.r.name ?? '');
  });
  return rooms.map(({ r }) => ({
    title: [r.number, r.name].filter(Boolean).join(' ') || 'Unnamed room',
    notes: r.notes,
  }));
}

/** Splits text into lines no wider than `maxW` points; a single over-long word is cut. */
export function wrapText(text: string, size: number, maxW: number, bold = false): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const tryLine = line ? `${line} ${word}` : word;
    if (textWidth(tryLine, size, bold) <= maxW) {
      line = tryLine;
      continue;
    }
    if (line) lines.push(line);
    line = word;
    while (textWidth(line, size, bold) > maxW && line.length > 1) {
      let cut = line.length - 1;
      while (cut > 1 && textWidth(line.slice(0, cut), size, bold) > maxW) cut--;
      lines.push(line.slice(0, cut));
      line = line.slice(cut);
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Lays the entries out on pages of `pageW` × `pageH` points, below a heading of
 * KEY_HEADER_SPACE. A room is never split over two pages unless it is taller than a whole page.
 * Always returns at least one page (an empty key still gets its heading).
 */
export function layoutKey(entries: KeyEntry[], pageW: number, pageH: number): KeyLine[][] {
  const left = PAGE_MARGIN;
  const maxW = pageW - 2 * PAGE_MARGIN;
  const top = PAGE_MARGIN + KEY_HEADER_SPACE;
  const bottom = pageH - PAGE_MARGIN;
  const pages: KeyLine[][] = [[]];
  let y = top;

  for (const e of entries) {
    const block: Omit<KeyLine, 'y'>[] = [
      ...wrapText(e.title, KEY_TITLE_SIZE, maxW, true).map((text) => ({ x: left, text, size: KEY_TITLE_SIZE, bold: true })),
      ...e.notes.flatMap((n) =>
        wrapText(n, KEY_NOTE_SIZE, maxW - NOTE_INDENT).map((text) => ({ x: left + NOTE_INDENT, text, size: KEY_NOTE_SIZE, bold: false })),
      ),
    ];
    const height = block.reduce((h, l) => h + l.size * LINE, 0);
    const page = pages[pages.length - 1]!;
    // Start the room on a fresh page if it doesn't fit here but would fit on an empty page.
    if (page.length && y + height > bottom && top + height <= bottom) {
      pages.push([]);
      y = top;
    }
    for (const l of block) {
      if (y + l.size * LINE > bottom) {
        pages.push([]);
        y = top;
      }
      y += l.size * LINE;
      pages[pages.length - 1]!.push({ ...l, y });
    }
    y += ENTRY_GAP;
  }
  return pages;
}
