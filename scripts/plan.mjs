// Roadmap status from PLAN.md: one line per feature, then where the next one to work on is.
// Usage: npm run plan   → then read only that section: sed -n 'A,Bp' PLAN.md
import { readFileSync } from 'node:fs';
import { ROOT } from './lib/server.mjs';

const lines = readFileSync(new URL('../PLAN.md', `file://${ROOT}/`), 'utf8').split('\n');
const features = [];
lines.forEach((l, i) => {
  const h = /^### (\d+)\. (.+)$/.exec(l);
  if (h) features.push({ n: h[1], title: h[2], start: i + 1, status: '?' });
  const s = /^Status: (.+)$/.exec(l);
  if (s && features.length) features.at(-1).status = s[1].trim();
});
features.forEach((f, i) => {
  // A section ends at the line before the next feature heading or the next "---"/"## " after it.
  const next = features[i + 1]?.start ?? lines.length + 1;
  const end = lines.slice(f.start, next - 1).findIndex((l) => /^(---|## )/.test(l));
  f.end = end >= 0 ? f.start + end : next - 1;
});
if (!features.length) {
  console.log('✗ no features found in PLAN.md (expected "### N. Title" headings with a "Status:" line)');
  process.exit(1);
}
const mark = (s) => (s.startsWith('done') ? '✓' : s.startsWith('in progress') ? '▶' : '·');
for (const f of features) console.log(`${mark(f.status)} ${f.n}. ${f.title}  [${f.status}]  lines ${f.start}-${f.end}`);
// "later" features are skipped until every "todo" is done.
const open = (f) => !f.status.startsWith('done');
const next =
  features.find((f) => f.status.startsWith('in progress')) ??
  features.find((f) => open(f) && !f.status.startsWith('later')) ??
  features.find(open);
console.log(next ? `next: ${next.n}. ${next.title} → sed -n '${next.start},${next.end}p' PLAN.md` : 'all features done');
