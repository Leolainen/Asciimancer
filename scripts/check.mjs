// Typecheck + tests + build. Prints one line per step; full output only for a failing step.
// Usage: npm run check [-- --no-build]
import { spawnSync } from 'node:child_process';
import { ROOT } from './lib/server.mjs';

const steps = [
  ['typecheck', 'npx', ['tsc', '--noEmit', '-p', '.']],
  ['tests', 'npx', ['vitest', 'run']],
  ...(process.argv.includes('--no-build') ? [] : [['build', 'npx', ['vite', 'build', '--logLevel', 'error']]]),
];

let failed = false;
for (const [name, cmd, args] of steps) {
  const t = Date.now();
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' } });
  // eslint-disable-next-line no-control-regex
  const out = `${r.stdout}${r.stderr}`.replace(/\x1b\[[0-9;]*m/g, '');
  const secs = ((Date.now() - t) / 1000).toFixed(1);
  if (r.status === 0) {
    const tests = name === 'tests' ? /Tests\s+(\d+) passed/.exec(out)?.[1] : null;
    console.log(`✓ ${name}${tests ? ` (${tests} passed)` : ''} ${secs}s`);
  } else {
    failed = true;
    console.log(`✗ ${name} ${secs}s\n`);
    // Vitest: keep the failure section only.
    const fail = name === 'tests' ? out.slice(Math.max(0, out.indexOf('⎯⎯⎯'))) : out;
    console.log(fail.trim().split('\n').slice(-80).join('\n'));
    break;
  }
}
process.exit(failed ? 1 : 0);
