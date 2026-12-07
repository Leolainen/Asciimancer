import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { newLevel } from '../src/model/project';
import type { ProjectData } from '../src/storage/projects';
import { decodeProject, encodeProject, isShareHash, LONG_LINK_CHARS, shareUrl } from '../src/storage/shareLink';

const sample = readFileSync(new URL('./fixtures/sample.txt', import.meta.url), 'utf8');

const project = (): ProjectData => ({
  name: 'Källarvalvet & co',
  themeId: 'parchment',
  playerLabels: 'numbers',
  levels: [
    {
      ...newLevel(0, sample),
      name: 'Övre plan',
      roomStyles: { '05': { preset: 'garden', battleMap: true }, '10': { name: 'SÅNGSALEN', notes: 'ölfat, råttor' } },
      props: [{ id: 'a', kind: 'barrel', room: '05', x: 2, y: 3, rot: 90 }],
    },
    { ...newLevel(1, '+--+\n|1 |\n+--+'), name: 'Level 2' },
  ],
});
/** Level ids are regenerated on import (like .json import), so compare without them. */
const withoutIds = (p: ProjectData) => ({ ...p, levels: p.levels.map(({ id: _id, ...l }) => l) });

describe('share links', () => {
  it('round-trips a whole project (levels, styles, props, å/ä/ö)', async () => {
    const p = project();
    const payload = await encodeProject(p);
    expect(withoutIds(await decodeProject(payload))).toEqual(withoutIds(p));
    expect(withoutIds(await decodeProject(`#${payload}`))).toEqual(withoutIds(p));
  });

  it('makes URL-safe links that are much smaller than the .json', async () => {
    const payload = await encodeProject(project());
    expect(payload).toMatch(/^p=[A-Za-z0-9_-]+$/);
    expect(payload.length).toBeLessThan(sample.length);
    expect(payload.length).toBeLessThan(LONG_LINK_CHARS);
  });

  it('builds the link from the page URL, replacing any old hash', () => {
    expect(shareUrl('https://x.io/Asciimancer/#p=old', 'p=new')).toBe('https://x.io/Asciimancer/#p=new');
    expect(shareUrl('http://localhost:5173/', 'p=abc')).toBe('http://localhost:5173/#p=abc');
  });

  it('tells share hashes from other hashes', () => {
    expect(isShareHash('#p=abc')).toBe(true);
    expect(isShareHash('p=abc')).toBe(true);
    expect(isShareHash('#about')).toBe(false);
    expect(isShareHash('')).toBe(false);
  });

  it('gives readable errors for damaged or foreign links', async () => {
    const payload = await encodeProject(project());
    await expect(decodeProject('#about')).rejects.toThrow("doesn't contain a shared project");
    await expect(decodeProject(payload.slice(0, payload.length / 2))).rejects.toThrow('damaged or incomplete');
    await expect(decodeProject('p=not*base64!')).rejects.toThrow('damaged or incomplete');
    // Valid compression, but not a project.
    const bytes = new TextEncoder().encode('{"hello":1}');
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const packed = new Uint8Array(await new Response(stream).arrayBuffer());
    const b64 = btoa(String.fromCharCode(...packed)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    await expect(decodeProject(`p=${b64}`)).rejects.toThrow("isn't an Asciimancer project file");
  });
});
