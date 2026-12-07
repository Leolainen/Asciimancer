// Validates a commit message against Conventional Commits and this repo's scopes.
// Used by .githooks/commit-msg; also: node scripts/commit-msg.mjs <file-with-message>
import { readFileSync } from 'node:fs';

export const TYPES = ['feat', 'fix', 'refactor', 'perf', 'test', 'docs', 'style', 'build', 'chore'];
export const SCOPES = ['parser', 'model', 'render', 'export', 'storage', 'app', 'docs', 'deps', 'scripts'];
/** Longest subject line allowed (the user's choice: 72 was too strict). */
export const MAX_SUBJECT = 120;

/** Returns a list of problems (empty = valid). */
export function lint(message) {
  const lines = message.split('\n').filter((l) => !l.startsWith('#'));
  const subject = lines[0] ?? '';
  if (/^(Merge|Revert|fixup!|squash!) /.test(subject)) return [];
  const m = /^(\w+)(?:\(([^)]+)\))?(!)?: (.+)$/.exec(subject);
  if (!m) return [`Subject must look like "type(scope): summary", got: "${subject}"`];
  const [, type, scope, , summary] = m;
  const problems = [];
  if (!TYPES.includes(type)) problems.push(`Unknown type "${type}". Use one of: ${TYPES.join(', ')}`);
  if (scope && !SCOPES.includes(scope)) problems.push(`Unknown scope "${scope}". Use one of: ${SCOPES.join(', ')}`);
  if (subject.length > MAX_SUBJECT) problems.push(`Subject is ${subject.length} chars; keep it ≤ ${MAX_SUBJECT}`);
  if (/^[A-Z]/.test(summary) && !/^[A-Z0-9]{2,}/.test(summary)) problems.push('Start the summary in lower case');
  if (summary.endsWith('.')) problems.push('No period at the end of the summary');
  if (lines[1] !== undefined && lines[1].trim() !== '') problems.push('Leave a blank line after the subject');
  if (m[3] && !/BREAKING CHANGE: /.test(message)) problems.push('A "!" subject needs a "BREAKING CHANGE: ..." footer');
  return problems;
}

if (process.argv[2]) {
  const problems = lint(readFileSync(process.argv[2], 'utf8'));
  if (problems.length) {
    console.error(`Commit message rejected (Conventional Commits, see AGENTS.md):\n- ${problems.join('\n- ')}`);
    process.exit(1);
  }
}
