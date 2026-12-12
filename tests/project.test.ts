import { describe, expect, it } from 'vitest';
import { stairsOf, stairTarget, stairWarnings } from '../src/model/project';
import { parseAscii } from '../src/parser';

const level = (stairs: string) =>
  parseAscii(`
+----------+
|1 HALL    |
|  ${stairs.padEnd(8)}|
+----------+`);

describe('stairs between levels', () => {
  it('defaults bare stairs to the neighbouring level', () => {
    expect(stairTarget('stairs-down', undefined, 2)).toBe(3);
    expect(stairTarget('stairs-up', undefined, 2)).toBe(1);
    expect(stairTarget('stairs-down', 5, 2)).toBe(5);
  });

  it('links stairs to rooms and checks the target exists', () => {
    const s = stairsOf(level('>  >7'), 1, 2);
    expect(s.map((x) => [x.kind, x.target, x.valid, x.roomId])).toEqual([
      ['stairs-down', 2, true, 0],
      ['stairs-down', 7, false, 0],
    ]);
  });

  it('is quiet when stairs connect both ways', () => {
    const models = [level('>'), level('<')];
    expect(stairWarnings(models, 1)).toEqual([]);
    expect(stairWarnings(models, 2)).toEqual([]);
  });

  it('warns about stairs into nowhere and one-way stairs', () => {
    const models = [level('>  <'), level('')];
    // Positions count the blank first line of the template: the stairs row is line 3.
    expect(stairWarnings(models, 1)).toEqual([
      { message: 'Stairs down in 1 HALL lead to level 2, which has no stairs back.', at: { line: 3, col: 3 } },
      { message: "Stairs up in 1 HALL lead to level 0, which doesn't exist.", at: { line: 3, col: 6 } },
    ]);
  });

  it('accepts explicit targets as the way back', () => {
    const models = [level('>3'), level('<'), level('<1')];
    expect(stairWarnings(models, 1)).toEqual([]);
  });
});
