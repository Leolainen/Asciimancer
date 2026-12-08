import { Cell, Edge, type MapModel } from './types';

const H_EDGE: Record<number, string> = {
  [Edge.None]: '  ',
  [Edge.Opening]: '..',
  [Edge.Wall]: '--',
  [Edge.Drape]: '))',
  [Edge.Window]: '::',
  [Edge.Door]: 'DD',
  [Edge.Secret]: 'SS',
};
const V_EDGE: Record<number, string> = {
  [Edge.None]: ' ',
  [Edge.Opening]: '.',
  [Edge.Wall]: '|',
  [Edge.Drape]: ')',
  [Edge.Window]: ':',
  [Edge.Door]: 'D',
  [Edge.Secret]: 'S',
};
const FEATURE: Record<string, string> = {
  tree: '**',
  fountain: '()',
  'stairs-up': '<<',
  'stairs-down': '>>',
  block: '##',
  trap: '^^',
};

/**
 * Render the square model as text: each 5 ft square is 2 chars wide and shows the room
 * number (or `..` for unnumbered rooms, `##` for solid), with edges drawn between squares.
 */
export function modelToDebugAscii(m: MapModel): string {
  const out: string[] = [];
  const v = (x: number, y: number) => m.vEdges[y * (m.width + 1) + x] ?? 0;
  const h = (x: number, y: number) => m.hEdges[y * m.width + x] ?? 0;
  const featureAt = new Map(m.features.map((f) => [`${f.x},${f.y}`, FEATURE[f.kind] ?? '??']));

  for (let y = 0; y <= m.height; y++) {
    let line = '';
    for (let x = 0; x <= m.width; x++) {
      const touches =
        (y > 0 && v(x, y - 1)) || (y < m.height && v(x, y)) || (x > 0 && h(x - 1, y)) || (x < m.width && h(x, y));
      line += touches ? '+' : ' ';
      if (x < m.width) line += H_EDGE[h(x, y)] ?? '??';
    }
    out.push(line.trimEnd());
    if (y === m.height) break;

    line = '';
    for (let x = 0; x <= m.width; x++) {
      line += V_EDGE[v(x, y)] ?? '?';
      if (x === m.width) break;
      const cell = m.cells[y * m.width + x]!;
      const feature = featureAt.get(`${x},${y}`);
      if (feature) line += feature;
      else if (cell === Cell.Outside) line += '  ';
      else if (cell === Cell.Solid) line += '##';
      else {
        const num = m.rooms[cell]?.number;
        line += num ? num.slice(-2).padStart(2, '0') : '..';
      }
    }
    out.push(line.trimEnd());
  }
  return out.join('\n');
}
