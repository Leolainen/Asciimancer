// Summarizes a PDF and renders its pages into one contact-sheet PNG.
// Usage: npm run pdf:preview -- file.pdf [--pages 1-8] [--dpi 24]
// Needs poppler (pdfinfo, pdftoppm, pdfimages) and ImageMagick (magick) for the sheet.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { ROOT } from './lib/server.mjs';

const file = process.argv[2];
if (!file) {
  console.error('Usage: npm run pdf:preview -- file.pdf [--pages 1-8] [--dpi 24]');
  process.exit(2);
}
const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
};
const run = (cmd, args) => spawnSync(cmd, args, { encoding: 'utf8' });

const info = run('pdfinfo', [file]);
if (info.status !== 0) {
  console.error(info.stderr || 'pdfinfo failed (is poppler installed?)');
  process.exit(1);
}
const pages = Number(/Pages:\s+(\d+)/.exec(info.stdout)?.[1] ?? 0);
const sizes = run('pdfinfo', ['-f', '1', '-l', String(pages), file]).stdout.match(/Page\s+\d+ size:\s+([\d.]+) x ([\d.]+)/g) ?? [];
const distinct = [...new Set(sizes.map((s) => s.replace(/Page\s+\d+ size:\s+/, '')))].map((s) => {
  const [w, h] = s.split(' x ').map(Number);
  return `${Math.round((w / 72) * 25.4)}×${Math.round((h / 72) * 25.4)} mm`;
});
const imgs = run('pdfimages', ['-list', file]).stdout.split('\n').slice(2).filter(Boolean);
const ppi = [...new Set(imgs.map((l) => l.trim().split(/\s+/)[12]))].join(', ');
console.log(`${basename(file)}: ${pages} page${pages === 1 ? '' : 's'}; page sizes ${distinct.join(', ')}; image ppi ${ppi || '-'}`);

const [first, last] = arg('pages', `1-${Math.min(pages, 12)}`).split('-').map(Number);
const tmp = mkdtempSync(join(tmpdir(), 'dmg-pdf-'));
try {
  run('pdftoppm', ['-r', arg('dpi', '24'), '-png', '-f', String(first), '-l', String(last ?? first), file, join(tmp, 'p')]);
  const pngs = readdirSync(tmp).sort().map((f) => join(tmp, f));
  const outDir = resolve(ROOT, '.artifacts/pdf');
  mkdirSync(outDir, { recursive: true });
  const out = join(outDir, `${basename(file, '.pdf')}.png`);
  const r = run('magick', ['montage', ...pngs, '-tile', '4x', '-geometry', '+6+6', '-background', '#888', out]);
  console.log(r.status === 0 ? `${out}  (pages ${first}-${last ?? first})` : 'magick not available; no contact sheet');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
