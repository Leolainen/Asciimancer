// Short briefing for an AI agent at the start of a session (used by the Claude Code SessionStart hook
// in .claude/settings.json; works for any agent: `node scripts/agent/session-start.mjs`).
// Keeps the agent from re-reading files to find out where the work stands.
import { execFileSync } from 'node:child_process';
import { ROOT } from '../lib/server.mjs';

const sh = (cmd, args) => {
  try {
    return execFileSync(cmd, args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trimEnd();
  } catch {
    return '';
  }
};
const branch = sh('git', ['branch', '--show-current']) || '(detached)';
const ahead = sh('git', ['rev-list', '--count', '@{upstream}..HEAD']);
const dirty = sh('git', ['status', '--porcelain']).split('\n').filter(Boolean);
const last = sh('git', ['log', '-1', '--format=%h %s']);

console.log('Asciimancer session briefing (from scripts/agent/session-start.mjs)');
console.log(`git: ${branch}${ahead && ahead !== '0' ? `, ${ahead} commit(s) not pushed` : ''}; ${dirty.length ? `${dirty.length} uncommitted change(s): ${dirty.slice(0, 6).map((l) => l.slice(3)).join(', ')}${dirty.length > 6 ? ', …' : ''}` : 'clean'}; last: ${last}`);
console.log('roadmap (npm run plan):');
for (const l of sh('node', ['scripts/plan.mjs']).split('\n')) console.log(`  ${l}`);
console.log('rules: conventions in AGENTS.md; use npm scripts, not hand-work; `npm run verify` picks the checks a change needs;');
console.log('       commit/push only when the user asks; never commit the user\'s private maps (pre-commit hook blocks them).');
