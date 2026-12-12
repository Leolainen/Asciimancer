/** Turning a parser position (line and column, in characters) into textarea offsets. Pure. */

import type { TextPos } from '../parser';

/**
 * The UTF-16 offsets a textarea needs for `at`: `start`/`end` cover its whole line (without the
 * line break), and `caret` is the column itself. Columns count characters, so å/ä/ö and emoji
 * are handled. A position past the end is clamped to the text.
 */
export function textRange(text: string, at: TextPos): { start: number; end: number; caret: number } {
  const lines = text.split('\n');
  const line = Math.max(0, Math.min(at.line, lines.length - 1));
  let start = 0;
  for (let i = 0; i < line; i++) start += lines[i]!.length + 1;
  const content = lines[line]!.replace(/\r$/, '');
  const chars = Array.from(content);
  const caret = start + chars.slice(0, Math.max(0, Math.min(at.col, chars.length))).join('').length;
  return { start, end: start + content.length, caret };
}
