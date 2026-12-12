import { describe, expect, it } from 'vitest';
import { textRange } from '../src/model/textPos';
import { parseAscii, type ParseWarning } from '../src/parser';

/** The text at a warning's position, up to the next space: what the editor would put the caret on. */
const wordAt = (text: string, w: ParseWarning | undefined) => {
  expect(w?.at, `warning has a position: ${w?.message}`).toBeDefined();
  const line = text.split('\n')[w!.at!.line]!;
  return Array.from(line).slice(w!.at!.col).join('').split(' ')[0];
};
const find = (m: { warnings: ParseWarning[] }, start: string) => m.warnings.find((w) => w.message.startsWith(start));

describe('warning positions', () => {
  it('points snapped rooms at their label, counting blank lines and a top ruler', () => {
    const text = [
      '',
      '',
      '0    10   20   30',
      '|    |    |    |',
      '+-------+-----+',
      '|1 HALL |     |',
      '|       | ODD |',
      '+-------+-----+',
    ].join('\n');
    const m = parseAscii(text);
    expect(m.scale.source.x).toBe('ruler');
    expect(wordAt(text, find(m, 'Snapped 1'))).toBe('1');
    expect(find(m, 'Snapped 1')!.at).toEqual({ line: 5, col: 1 });
    // A room without a number points at its name.
    expect(wordAt(text, find(m, 'Snapped ODD'))).toBe('ODD');
  });

  it('points an unlabeled room at its first character', () => {
    const text = ['+-------+----+', '|1 HALL |    |', '|       |    |', '+-------+----+'].join('\n');
    const w = parseAscii(text).warnings.find((x) => x.message.startsWith('Snapped room@'));
    expect(w?.at).toEqual({ line: 1, col: 9 });
  });

  it('points stray text, a second number in one room and tabs at the text', () => {
    const text = ['+--------+', '|1 HALL  |', '|        |', '|  2 KEEP|', '+--------+', '  lost'].join('\n');
    const m = parseAscii(text);
    expect(wordAt(text, find(m, 'Text outside any room'))).toBe('lost');
    expect(wordAt(text, find(m, 'One area holds both'))).toBe('2');

    const tabbed = '+----+\n|1 A |\n|\t  |\n+----+';
    expect(find(parseAscii(tabbed), 'Tabs found')!.at).toEqual({ line: 2, col: 1 });
  });

  it('points uneven ruler numbers at the number', () => {
    const text = ['0    10   25   30', '|    |    |    |', '+--------------+', '|1 HALL        |', '+--------------+'].join('\n');
    expect(wordAt(text, find(parseAscii(text), 'Top ruler: "25"'))).toBe('25');

    const left = ['   0 -+--------+', '   5 -|1 HALL  |', '  30 -|        |', '  15 -|        |', '  20 -+--------+'].join('\n');
    expect(wordAt(left, find(parseAscii(left), 'Left ruler: "30"'))).toBe('30');
  });

  it('gives stairs and other symbols their place in the text', () => {
    const text = ['+--------+', '|1 HALL  |', '|  >  ^  |', '+--------+'].join('\n');
    const f = parseAscii(text).features;
    expect(f.find((x) => x.kind === 'stairs-down')?.at).toEqual({ line: 2, col: 3 });
    expect(f.find((x) => x.kind === 'trap')?.at).toEqual({ line: 2, col: 6 });
  });
});

describe('textRange', () => {
  it('covers the whole line and puts the caret at the column', () => {
    const text = 'ab\ncdef\ngh';
    expect(textRange(text, { line: 1, col: 2 })).toEqual({ start: 3, end: 7, caret: 5 });
  });

  it('counts characters, not UTF-16 units, and ignores \\r', () => {
    const text = 'x\r\n😀åb c\r\n';
    // Line 1 is "😀åb c": the emoji is 2 UTF-16 units but 1 character.
    expect(textRange(text, { line: 1, col: 3 })).toEqual({ start: 3, end: 9, caret: 7 });
  });

  it('clamps positions past the end', () => {
    expect(textRange('ab\ncd', { line: 9, col: 9 })).toEqual({ start: 3, end: 5, caret: 5 });
  });
});
