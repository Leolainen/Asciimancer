// Room sizes and battle-map pages per paper, at 1 inch = 5 ft (one square of border).
// Usage: npm run rooms [-- path/to/map.txt]   (default: the sample dungeon)
import { readFileSync } from 'node:fs';
import { PAPERS, type PaperId } from '../src/export/layout';
import { smallestIsoSheet } from '../src/export/recommend';
import { planRoomMaps } from '../src/export/rooms';
import { parseAscii } from '../src/parser';

const m = parseAscii(readFileSync(process.argv[2] ?? 'tests/fixtures/sample.txt', 'utf8'));
const styles = Object.fromEntries(m.rooms.map((r) => [r.key, { battleMap: true }]));
const papers: PaperId[] = ['a4', 'a3', 'letter'];
const plans = papers.map((p) => planRoomMaps([{ name: '', model: m, styles }], p, 1, 'gm'));
console.log(['room'.padEnd(24), 'size ft'.padEnd(10), ...papers.map((p) => PAPERS[p].name.padEnd(9)), '1 sheet'].join(' '));
plans[0]!.forEach((r, i) => {
  const pages = plans.map((pl) => String(pl[i]!.cols * pl[i]!.rows).padEnd(9));
  const ft = `${(r.squares.w - 2) * 5}×${(r.squares.h - 2) * 5}`;
  console.log([r.title.padEnd(24), ft.padEnd(10), ...pages, smallestIsoSheet(r.squares) ?? 'roll'].join(' '));
});
