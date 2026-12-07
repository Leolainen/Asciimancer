// Blocks commits that contain text from the user's private campaign maps (spoilers; the repo is public).
// The words to look for are read at run time from the private folder, so the repo itself never holds them:
//   $ASCIIMANCER_PRIVATE, default: ../dungeon-mapgen-private (next to the repo).
// Usage: node scripts/private-check.mjs            → checks the staged files (git pre-commit hook)
//        node scripts/private-check.mjs --all      → checks every tracked and untracked file
// Exit 1 with the file and line of each hit; exit 0 (silently) if the private folder doesn't exist.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { ROOT } from './lib/server.mjs';

const dir = resolve(process.env.ASCIIMANCER_PRIVATE ?? join(ROOT, '..', 'dungeon-mapgen-private'));
if (!existsSync(dir)) process.exit(0);

// Fingerprints: file names, capitalised label words (≥ 4 letters in a row) and lowercase note lines (≥ 8 chars).
const privateFiles = readdirSync(dir).filter((f) => statSync(join(dir, f)).isFile());
const needles = new Set(privateFiles.map((f) => basename(f).toLowerCase()));
for (const f of privateFiles) {
  const text = readFileSync(join(dir, f), 'utf8');
  for (const w of text.match(/\p{Lu}{4,}/gu) ?? []) needles.add(w.toLowerCase());
  for (const m of text.matchAll(/(?<=\s)(\(?\p{Ll}[\p{Ll},() ]{6,}\p{Ll}\)?)(?=\s)/gu)) needles.add(m[1].toLowerCase());
}
// Words too generic to mean anything on their own.
for (const w of ['ruler', 'level', 'north', 'south', 'east', 'west']) needles.delete(w);

const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' });
const all = process.argv.includes('--all');
const files = (all ? git('ls-files', '--cached', '--others', '--exclude-standard') : git('diff', '--cached', '--name-only', '--diff-filter=ACMR'))
  .split('\n')
  .filter((f) => f && !f.endsWith('package-lock.json'));

const hits = [];
for (const f of files) {
  if (needles.has(basename(f).toLowerCase())) hits.push(`${f}: file name matches a private file`);
  let text;
  try {
    text = all ? readFileSync(join(ROOT, f), 'utf8') : git('show', `:${f}`);
  } catch {
    continue; // deleted or unreadable
  }
  if (text.includes('\0')) continue; // binary
  text.split('\n').forEach((line, i) => {
    const l = line.toLowerCase();
    for (const n of needles) if (l.includes(n)) hits.push(`${f}:${i + 1}: contains private text`);
  });
}
if (hits.length) {
  console.error(`✗ private campaign text found (from ${dir}). Use the generic sample maps instead:`);
  for (const h of [...new Set(hits)].slice(0, 20)) console.error(`  ${h}`);
  process.exit(1);
}
console.log(`✓ no private text (${files.length} files, ${needles.size} fingerprints)`);
