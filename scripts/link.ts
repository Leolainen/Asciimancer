// Share-link size check: how long would the link for a project or map be, and does it round-trip?
// Usage: npm run link -- <project.json | map.txt> [more files…]   (default: the sample dungeon)
// One line per file: link length, raw/compressed sizes, ratio, round trip ✓/✗, and a ⚠ if long.
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { newLevel } from '../src/model/project';
import { projectFromJson, projectToJson, type ProjectData } from '../src/storage/projects';
import { decodeProject, encodeProject, LONG_LINK_CHARS } from '../src/storage/shareLink';

/** The live site; the link length includes it. */
const SITE = 'https://leolainen.github.io/Asciimancer/';

const load = (file: string): ProjectData => {
  const text = readFileSync(file, 'utf8');
  if (file.endsWith('.json')) return projectFromJson(text);
  return { name: basename(file).replace(/\.\w+$/, ''), themeId: 'ink', playerLabels: 'none', levels: [newLevel(0, text)] };
};

let failed = false;
for (const file of process.argv.slice(2).length ? process.argv.slice(2) : ['tests/fixtures/sample.txt']) {
  try {
    const p = load(file);
    const payload = await encodeProject(p);
    const link = `${SITE}#${payload}`;
    const raw = JSON.stringify(JSON.parse(projectToJson(p))).length;
    // Level ids are regenerated on import, so compare without them.
    const strip = (d: ProjectData) => JSON.stringify({ ...d, levels: d.levels.map(({ id: _id, ...l }) => l) });
    const ok = strip(await decodeProject(payload)) === strip(p);
    failed ||= !ok;
    console.log(
      `${ok ? '✓' : '✗'} ${basename(file)}: link ${link.length} chars (json ${raw} → ${payload.length - 2}, ${Math.round((100 * payload.length) / raw)}%)` +
        `${link.length > LONG_LINK_CHARS ? ` ⚠ over ${LONG_LINK_CHARS}: suggest a .json file` : ''}${ok ? '' : ' ROUND TRIP DIFFERS'}`,
    );
  } catch (e) {
    failed = true;
    console.log(`✗ ${basename(file)}: ${e instanceof Error ? e.message : e}`);
  }
}
process.exit(failed ? 1 : 0);
