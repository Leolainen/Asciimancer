import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Edge, parseAscii } from '../src/parser';
import { hideSecrets } from '../src/render/geometry';

describe('player view of secrets', () => {
  const gm = parseAscii(readFileSync(new URL('./fixtures/secrets.txt', import.meta.url), 'utf8'));
  const player = hideSecrets(gm);
  const kinds = (edges: Uint8Array) => new Set(edges);

  it('turns secret doors into plain wall and keeps everything else', () => {
    expect(kinds(player.hEdges).has(Edge.Secret) || kinds(player.vEdges).has(Edge.Secret)).toBe(false);
    const changed = [...gm.hEdges, ...gm.vEdges].filter((k) => k === Edge.Secret).length;
    expect(changed).toBe(2);
    const walls = (m: typeof gm) => [...m.hEdges, ...m.vEdges].filter((k) => k === Edge.Wall).length;
    expect(walls(player)).toBe(walls(gm) + changed);
    expect([...player.hEdges, ...player.vEdges].filter((k) => k === Edge.Door)).toHaveLength(1);
  });

  it('removes traps but no other features', () => {
    expect(player.features.some((f) => f.kind === 'trap')).toBe(false);
    expect(gm.features.filter((f) => f.kind === 'trap')).toHaveLength(4);
    expect(player.features).toEqual(gm.features.filter((f) => f.kind !== 'trap'));
  });

  it('does not change the GM model', () => {
    expect(gm.features.filter((f) => f.kind === 'trap')).toHaveLength(4);
    expect([...gm.hEdges, ...gm.vEdges].filter((k) => k === Edge.Secret)).toHaveLength(2);
  });
});
