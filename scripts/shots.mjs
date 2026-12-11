// Renders the map in every theme × version and writes PNGs plus one small contact sheet.
// Usage: npm run shots [-- --themes ink,parchment --modes gm,player --px 30
//                        --ascii path/to/map.txt --query 'styles={...}&props=[...]' --out dir]
// Prints the paths. Look at contact.png first (one small image); open single shots only if needed.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { launch } from './lib/browser.mjs';
import { ROOT, startServer } from './lib/server.mjs';

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
};
const themes = arg('themes', 'ink,stipple,parchment,classic-blue').split(',');
const modes = arg('modes', 'gm,player').split(',');
const px = arg('px', '30');
const out = resolve(ROOT, arg('out', '.artifacts/shots'));
const ascii = arg('ascii');
const extra = arg('query', '');
mkdirSync(out, { recursive: true });

const server = await startServer();
const page = await launch({ width: 1200, height: 1200 });
const files = [];
try {
  // Map files are served from the project root through Vite (/@fs works for absolute paths).
  const asciiParam = ascii ? `&asciiUrl=${encodeURIComponent(`/@fs${resolve(ascii)}`)}` : '';
  if (ascii) readFileSync(ascii); // fail early on a bad path
  for (const theme of themes)
    for (const mode of modes) {
      await page.goto(`${server.url}/dev/render.html?theme=${theme}&mode=${mode}&px=${px}${asciiParam}${extra ? `&${extra}` : ''}`, 200);
      await page.waitFor('document.title === "done"', 20000);
      const size = await page.eval(`(() => { const c = document.querySelector('#c'); return { w: c.width, h: c.height }; })()`);
      await page.resize(size.w, size.h);
      await new Promise((r) => setTimeout(r, 100));
      files.push(await page.screenshot(`${out}/${theme}-${mode}.png`, { x: 0, y: 0, width: size.w, height: size.h }));
    }
  if (page.errors.length) console.log(`! page errors:\n${page.errors.join('\n')}`);
} finally {
  await page.close();
  await server.close();
}

const magick = spawnSync('magick', ['-version']).status === 0;
if (magick && files.length > 1) {
  spawnSync('magick', ['montage', ...files, '-tile', `${modes.length}x`, '-geometry', '420x420>+6+6', '-background', '#888', `${out}/contact.png`]);
  console.log(`${out}/contact.png  (all ${files.length}, ${modes.join('/')} per row)`);
}
for (const f of files) console.log(f);
