// Runs only the checks that the changed files need, then prints one summary line.
// Usage: npm run verify [-- --dry] [--all] [--base <ref>]
//   --dry   only print which steps would run and why
//   --all   run every step
//   --base  compare against <ref> (e.g. origin/master) instead of the last commit, to cover committed work
// Changed files = git diff against the base + untracked files.
import { spawnSync, execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './lib/server.mjs';

const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : null;
};
const dry = process.argv.includes('--dry');
const everything = process.argv.includes('--all');
const base = arg('--base') ?? 'HEAD';
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
const changed = [...new Set([...git('diff', '--name-only', base), ...git('ls-files', '--others', '--exclude-standard')])];

const any = (re) => everything || changed.some((f) => re.test(f));
/** Which steps the change needs. Order matters: cheap first, so failures show up fast. */
const code = any(/\.(ts|mjs|css|html)$|^package(-lock)?\.json$/);
const build = any(/^(src\/|index\.html|vite\.config\.ts|package(-lock)?\.json|public\/)/);
const ui = any(/^(src\/(app|storage|main\.ts|styles)|index\.html|vite\.config\.ts|scripts\/(e2e\.mjs|lib\/))|\.css$/);
const exportOnly = !ui && any(/^src\/export\//);
const pdf = any(/^src\/export\//);
const visual = any(/^(src\/(parser|render|fonts\.ts|model\/(roomStyle|props)\.ts)|tests\/fixtures\/|dev\/)/);

const steps = [['private text', 'node', ['scripts/private-check.mjs', '--all'], 'always']];
if (code) steps.push(['check', 'node', ['scripts/check.mjs', ...(build ? [] : ['--no-build'])], build ? 'code + app/build files' : 'code']);
if (ui) steps.push(['e2e', 'node', ['scripts/e2e.mjs', ...(pdf ? ['--keep'] : [])], 'UI, storage or e2e files']);
else if (exportOnly) steps.push(['e2e export', 'node', ['scripts/e2e.mjs', '--only', 'export', '--keep'], 'export code']);
if (pdf) steps.push(['pdf preview', null, null, 'export code']);
if (visual) steps.push(['shots', 'node', ['scripts/shots.mjs'], 'parser, render or fixtures']);

console.log(`verify (${changed.length} changed file${changed.length === 1 ? '' : 's'} vs ${base}${everything ? ', --all' : ''}): ${steps.map(([n, , , why]) => `${n} [${why}]`).join(', ')}`);
if (dry) process.exit(0);

const run = (cmd, args) => spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit' }).status === 0;
let ok = true;
for (const [name, cmd, args] of steps) {
  if (name === 'pdf preview') {
    // Preview every PDF the e2e export flow downloaded (one summary + contact sheet each).
    const dl = join(ROOT, '.artifacts/e2e/downloads');
    const pdfs = existsSync(dl) ? readdirSync(dl).filter((f) => f.endsWith('.pdf')) : [];
    if (!pdfs.length) console.log('✗ pdf preview: no PDFs downloaded (did the e2e export flow run?)');
    for (const f of pdfs) ok = run('node', ['scripts/pdf-preview.mjs', join(dl, f), '--dpi', '24']) && ok;
    continue;
  }
  console.log(`— ${name}`);
  if (!run(cmd, args)) {
    ok = false;
    break; // later steps would only repeat the failure
  }
}
console.log(ok ? '✓ verify passed' : '✗ verify failed (see above)');
if (ok && steps.some(([n]) => n === 'shots')) console.log('  look at .artifacts/shots/contact.png before calling rendering done');
process.exit(ok ? 0 : 1);
