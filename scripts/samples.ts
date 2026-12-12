// Checks every example project in src/samples and renders its thumbnail.
// Usage: npm run samples [-- --only tavern,boss] [--review]
//   Fails if any level parses with warnings (including stairs warnings) or the file doesn't load.
//   Writes src/samples/thumbs/<id>.webp (level 1, the project's own style, GM version).
//   --review also renders every level full size to .artifacts/samples-review/ plus a contact sheet.
// Run it after editing any sample. Needs ImageMagick (`magick`) for the WebP thumbnails.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { stairWarnings } from '../src/model/project';
import { parseAscii } from '../src/parser';
import { projectFromJson } from '../src/storage/projects';
import { launch } from './lib/browser.mjs';
import { ROOT, startServer } from './lib/server.mjs';

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const only = arg('only')?.split(',');
const review = process.argv.includes('--review');
const DIR = resolve(ROOT, 'src/samples');
const THUMBS = resolve(DIR, 'thumbs');
const OUT = resolve(ROOT, '.artifacts/samples-review'); // wiped on --review: keep nothing else here
/** Thumbnail box in CSS pixels; rendered at 2× for sharp screens. */
const THUMB = { w: 240, h: 180 };
const MARGIN = 2; // DEFAULT_RENDER.margin, in squares

if (spawnSync('magick', ['-version']).status !== 0) {
  console.log('✗ ImageMagick (magick) is needed to write the WebP thumbnails');
  process.exit(1);
}

const ids = readdirSync(DIR)
  .filter((f) => f.endsWith('.json'))
  .map((f) => f.replace(/\.json$/, ''))
  .filter((id) => !only || only.includes(id));

let failed = false;
const plans: { id: string; levels: { w: number; h: number }[] }[] = [];
for (const id of ids) {
  try {
    const project = projectFromJson(readFileSync(resolve(DIR, `${id}.json`), 'utf8'));
    const models = project.levels.map((l) => parseAscii(l.ascii));
    const problems = models.flatMap((m, i) => [...m.warnings, ...stairWarnings(models, i + 1)].map((w) => `level ${i + 1}: ${w.message}`));
    if (problems.length) throw new Error(problems.join('; '));
    const rooms = models.reduce((n, m) => n + m.rooms.length, 0);
    const props = project.levels.reduce((n, l) => n + l.props.length, 0);
    const sizes = models.map((m) => `${m.width * 5}×${m.height * 5} ft`).join(', ');
    console.log(`✓ ${id}: "${project.name}", ${project.levels.length} level(s) ${sizes}, ${rooms} rooms, ${props} props, ${project.themeId}`);
    plans.push({ id, levels: models.map((m) => ({ w: m.width, h: m.height })) });
  } catch (e) {
    failed = true;
    console.log(`✗ ${id}: ${e instanceof Error ? e.message : e}`);
  }
}
if (failed) process.exit(1);

mkdirSync(THUMBS, { recursive: true });
if (review) {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
}
const server = await startServer();
const page = await launch({ width: 1200, height: 1200 });
const reviewFiles: string[] = [];
try {
  const shoot = async (query: string, file: string) => {
    await page.goto(`${server.url}/dev/render.html?${query}`, 200);
    await page.waitFor('document.title === "done"', 20000);
    const size = await page.eval(`(() => { const c = document.querySelector('#c'); return { w: c.width, h: c.height }; })()`);
    await page.resize(size.w, size.h);
    await new Promise((r) => setTimeout(r, 100));
    await page.screenshot(file, { x: 0, y: 0, width: size.w, height: size.h });
  };
  for (const { id, levels } of plans) {
    const first = levels[0]!;
    // Fit level 1 (with its margin) into the thumbnail box at 2×.
    const px = Math.min((2 * THUMB.w) / (first.w + 2 * MARGIN), (2 * THUMB.h) / (first.h + 2 * MARGIN));
    const png = resolve(OUT, `${id}-thumb.png`);
    mkdirSync(OUT, { recursive: true });
    await shoot(`sample=${id}&level=1&px=${px.toFixed(2)}`, png);
    const webp = resolve(THUMBS, `${id}.webp`);
    spawnSync('magick', [png, '-quality', '82', webp]);
    console.log(`  thumbnail ${webp}`);
    if (review)
      for (let i = 1; i <= levels.length; i++) {
        const f = resolve(OUT, `${id}-${i}.png`);
        await shoot(`sample=${id}&level=${i}&px=40`, f);
        reviewFiles.push(f);
      }
  }
  if (page.errors.length) console.log(`! page errors:\n${page.errors.join('\n')}`);
} finally {
  await page.close();
  await server.close();
}
if (review && reviewFiles.length) {
  const sheet = resolve(OUT, 'contact.png');
  spawnSync('magick', ['montage', ...reviewFiles, '-tile', '3x', '-geometry', '600x600>+6+6', '-background', '#888', sheet]);
  console.log(`review: ${sheet}`);
}
