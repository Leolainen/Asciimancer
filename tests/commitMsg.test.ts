import { describe, expect, it } from 'vitest';
// @ts-expect-error: plain JS module without types
import { lint, MAX_SUBJECT } from '../scripts/commit-msg.mjs';

describe('commit message lint', () => {
  it('accepts conventional commits', () => {
    expect(lint('feat(export): add poster PDF with selectable size\n\nBody.\n')).toEqual([]);
    expect(lint('fix: keep doors on square corners')).toEqual([]);
    expect(lint('feat(storage)!: change project format\n\nBREAKING CHANGE: v2 files\n')).toEqual([]);
    expect(lint('Merge branch main')).toEqual([]);
  });

  it('rejects the rest with a reason', () => {
    expect(lint('Added stuff')[0]).toMatch(/type\(scope\)/);
    expect(lint('feature(app): x')).toEqual([expect.stringMatching(/Unknown type/)]);
    expect(lint('feat(ui): x')).toEqual([expect.stringMatching(/Unknown scope/)]);
    expect(lint('feat: Add thing.')).toHaveLength(2);
    expect(lint('feat!: drop v1')).toEqual([expect.stringMatching(/BREAKING CHANGE/)]);
    expect(lint('feat: x\nno blank line')).toEqual([expect.stringMatching(/blank line/)]);
  });

  it(`allows subjects up to ${MAX_SUBJECT} characters`, () => {
    expect(MAX_SUBJECT).toBe(120);
    const subject = (n: number) => `feat(app): ${'x'.repeat(n - 'feat(app): '.length)}`;
    expect(lint(subject(MAX_SUBJECT))).toEqual([]);
    expect(lint(subject(MAX_SUBJECT + 1))).toEqual([`Subject is ${MAX_SUBJECT + 1} chars; keep it ≤ ${MAX_SUBJECT}`]);
  });
});
