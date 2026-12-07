import { describe, expect, it } from 'vitest';
import { COALESCE_MS, History, HISTORY_LIMIT, HISTORY_MAX_CHARS } from '../src/model/history';

const e = (data: string, active = 0) => ({ data, active });

describe('History', () => {
  it('undoes and redoes in order', () => {
    const h = new History();
    h.record(e('a'), undefined, 0);
    h.record(e('b'), undefined, 10_000);
    // current state is 'c'
    expect(h.undo(e('c'))).toEqual(e('b'));
    expect(h.undo(e('b'))).toEqual(e('a'));
    expect(h.undo(e('a'))).toBeNull();
    expect(h.redo(e('a'))).toEqual(e('b'));
    expect(h.redo(e('b'))).toEqual(e('c'));
    expect(h.canRedo).toBe(false);
  });

  it('clears redo when a new change is made', () => {
    const h = new History();
    h.record(e('a'), undefined, 0);
    h.undo(e('b'));
    expect(h.canRedo).toBe(true);
    h.record(e('a'), undefined, 10_000);
    expect(h.canRedo).toBe(false);
  });

  it('merges a burst of changes in the same group into one step', () => {
    const h = new History();
    h.record(e('a'), 'ascii', 0);
    h.record(e('ab'), 'ascii', COALESCE_MS - 1);
    h.record(e('abc'), 'ascii', 2 * COALESCE_MS - 2); // each within the window of the previous one
    expect(h.past).toEqual([e('a')]);
    h.record(e('abcd'), 'ascii', 10 * COALESCE_MS); // after a pause: a new step
    h.record(e('abcde'), 'name', 10 * COALESCE_MS + 1); // another group: a new step
    h.record(e('abcdef'), undefined, 10 * COALESCE_MS + 2); // ungrouped: always a new step
    h.record(e('abcdefg'), undefined, 10 * COALESCE_MS + 3);
    expect(h.past.map((x) => x.data)).toEqual(['a', 'abcd', 'abcde', 'abcdef', 'abcdefg']);
  });

  it('does not merge across an undo', () => {
    const h = new History();
    h.record(e('a'), 'ascii', 0);
    h.undo(e('ab'));
    h.record(e('a'), 'ascii', 1);
    expect(h.past).toEqual([e('a')]);
  });

  it('remembers the level of each step', () => {
    const h = new History();
    h.record(e('a', 2), undefined, 0);
    expect(h.undo(e('b', 0))).toEqual(e('a', 2));
    expect(h.redo(e('a', 2))).toEqual(e('b', 0));
  });

  it('keeps at most HISTORY_LIMIT steps, dropping the oldest', () => {
    const h = new History();
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) h.record(e(String(i)), undefined, i * 10_000);
    expect(h.past).toHaveLength(HISTORY_LIMIT);
    expect(h.past[0]!.data).toBe('5');
  });

  it('drops the oldest steps beyond the size limit', () => {
    const h = new History();
    const big = 'x'.repeat(HISTORY_MAX_CHARS / 3);
    for (let i = 0; i < 5; i++) h.record(e(big + i), undefined, i * 10_000);
    expect(h.past.length).toBeLessThan(5);
    expect(h.past.at(-1)!.data).toBe(big + 4);
  });

  it('round-trips through JSON and ignores broken saved data', () => {
    const h = new History();
    h.record(e('a'), undefined, 0);
    h.undo(e('b'));
    const copy = new History(JSON.parse(JSON.stringify(h)));
    expect(copy.toJSON()).toEqual(h.toJSON());
    expect(new History({ past: [{ nope: 1 } as never, e('ok')], future: 'x' as never }).toJSON()).toEqual({
      past: [e('ok')],
      future: [],
    });
    expect(new History(null).canUndo).toBe(false);
  });
});
