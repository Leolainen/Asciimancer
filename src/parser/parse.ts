/**
 * ASCII → MapModel.
 *
 * Model of the ASCII:
 *  - Wall characters are zero-thickness lines through character centres.
 *  - Work happens on a "half grid" (D-grid): every character is split into 2×2 half-cells,
 *    so wall lines through character centres lie exactly on D-grid edges.
 *  - Rooms are flood-filled regions of D-cells; regions touching the border are outside.
 *  - Geometry is then resampled onto 5 ft squares: each square takes the D-cell under its
 *    centre, which is equivalent to snapping every wall line to the nearest 5 ft grid line
 *    (ties go right/down).
 */

import { DEFAULT_FT_PER_COL, DEFAULT_FT_PER_ROW, GRID_FT, MAX_OPENING_FT } from './legend';
import { extractRulers } from './ruler';
import { assignText, type Phrase } from './text';
import { Cell, Edge, type EdgeKind, type Feature, type MapModel, type ParseOptions, type ParseWarning, type Room, type TextPos } from './types';

const H_CAP = new Set(['-', '+', 'D', ':', ')', 'S']);
const V_CAP = new Set(['|', '+', 'D', ':', ')', 'S']);
/** Symbols that sit inside a wall line (door, window, drape, secret door). */
const INLINE = new Set(['D', ':', ')', 'S']);
const EPS = 1e-9;

function kindOfChar(ch: string): EdgeKind {
  switch (ch) {
    case 'D':
      return Edge.Door;
    case ':':
      return Edge.Window;
    case ')':
      return Edge.Drape;
    case 'S':
      return Edge.Secret;
    default:
      return Edge.Wall;
  }
}

/** Lines as arrays of characters, plus how many blank lines were dropped from the top. */
function normalize(text: string, warnings: ParseWarning[]): { lines: string[][]; leading: number } {
  let src = text.normalize('NFC');
  if (src.includes('\t')) {
    const raw = src.split(/\r?\n/);
    const line = raw.findIndex((l) => l.includes('\t'));
    warnings.push({
      message: 'Tabs found and replaced with 4 spaces. Use spaces only for reliable alignment.',
      at: { line, col: Array.from(raw[line]!.slice(0, raw[line]!.indexOf('\t'))).length },
    });
    src = src.replace(/\t/g, '    ');
  }
  const lines = src.split(/\r?\n/).map((l) => l.replace(/\s+$/u, ''));
  let leading = 0;
  while (lines.length && lines[0] === '') {
    lines.shift();
    leading++;
  }
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return { lines: lines.map((l) => Array.from(l)), leading };
}

export function parseAscii(text: string, options: ParseOptions = {}): MapModel {
  const warnings: ParseWarning[] = [];
  const norm = normalize(text, warnings);
  const ruler = extractRulers(norm.lines);
  /** A char in the ruler-stripped grid → where it is in the text the user typed. */
  const posOf = (row: number, col: number): TextPos => ({
    line: norm.leading + (ruler.removed && row >= ruler.removedAt ? row + ruler.removed : row),
    col: Math.floor(col),
  });
  for (const w of ruler.warnings) warnings.push(w.at ? { ...w, at: { ...w.at, line: w.at.line + norm.leading } } : w);

  const rows = ruler.lines;
  const H = rows.length;
  const W = rows.reduce((m, l) => Math.max(m, l.length), 0);
  const ch = (c: number, r: number): string => (c < 0 || r < 0 || c >= W || r >= H ? ' ' : (rows[r]![c] ?? ' '));
  const at = (c: number, r: number) => r * W + c;

  // ---------------------------------------------------------------- walls
  const wall = new Uint8Array(W * H); // EdgeKind per char, 0 = not a wall

  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const x = ch(c, r);
      if (x === '|' || x === '+') wall[at(c, r)] = Edge.Wall;
    }
  }
  // Horizontal runs: a run of H_CAP chars is a wall if it has a corner or at least two dashes.
  for (let r = 0; r < H; r++) {
    let c = 0;
    while (c < W) {
      if (!H_CAP.has(ch(c, r))) {
        c++;
        continue;
      }
      let end = c;
      while (end < W && H_CAP.has(ch(end, r))) end++;
      const next = end;
      // Doors/windows/drapes need wall on both sides, so text like "ROOM D" next to a corner isn't a door.
      let s = c;
      while (s < end && INLINE.has(ch(s, r))) s++;
      while (end > s && INLINE.has(ch(end - 1, r))) end--;
      let dashes = 0;
      let corner = false;
      for (let k = s; k < end; k++) {
        if (ch(k, r) === '-') dashes++;
        if (ch(k, r) === '+') corner = true;
      }
      if (corner || dashes >= 2) {
        for (let k = s; k < end; k++) wall[at(k, r)] = kindOfChar(ch(k, r));
      }
      c = next;
    }
  }
  // Vertical runs: a run of V_CAP chars is a wall if it contains | or +.
  // A door/window/drape/secret symbol with a letter right beside it is part of a word (e.g. the D
  // of "CORRIDOR" lined up between two wall ends), not a symbol in a vertical wall: a real one
  // has room on both sides. (Horizontal walls are safe: their symbols sit between dashes.)
  const isLetter = (x: string) => /\p{L}/u.test(x);
  const vCap = (c: number, r: number) =>
    V_CAP.has(ch(c, r)) && !(INLINE.has(ch(c, r)) && (isLetter(ch(c - 1, r)) || isLetter(ch(c + 1, r))));
  for (let c = 0; c < W; c++) {
    let r = 0;
    while (r < H) {
      if (!vCap(c, r)) {
        r++;
        continue;
      }
      let end = r;
      while (end < H && vCap(c, end)) end++;
      const next = end;
      let s = r;
      while (s < end && INLINE.has(ch(c, s))) s++;
      while (end > s && INLINE.has(ch(c, end - 1))) end--;
      let solid = false;
      for (let k = s; k < end; k++) if (ch(c, k) === '|' || ch(c, k) === '+') solid = true;
      if (solid) {
        for (let k = s; k < end; k++) wall[at(c, k)] = kindOfChar(ch(c, k));
      }
      r = next;
    }
  }

  // Openings: virtual wall chars filling gaps in straight wall lines.
  // 1 = horizontal opening, 2 = vertical opening.
  const opening = new Uint8Array(W * H);
  const isWall = (c: number, r: number) => c >= 0 && r >= 0 && c < W && r < H && wall[at(c, r)]! > 0;

  const hconn = (a: number, b: number, r: number): boolean => {
    if (!isWall(a, r) || !isWall(b, r)) return false;
    const oa = opening[at(a, r)];
    const ob = opening[at(b, r)];
    if (oa === 2 || ob === 2) return false;
    if (oa === 1 || ob === 1) return true;
    const x = ch(a, r);
    const y = ch(b, r);
    if (x === '|' || y === '|') {
      const other = x === '|' ? y : x;
      return other === '-' || other === '+';
    }
    return H_CAP.has(x) && H_CAP.has(y);
  };
  const vconn = (c: number, a: number, b: number): boolean => {
    if (!isWall(c, a) || !isWall(c, b)) return false;
    const oa = opening[at(c, a)];
    const ob = opening[at(c, b)];
    if (oa === 1 || ob === 1) return false;
    if (oa === 2 || ob === 2) return true;
    const x = ch(c, a);
    const y = ch(c, b);
    if (x === '-' || y === '-') {
      const other = x === '-' ? y : x;
      return other === '|' || other === '+';
    }
    return V_CAP.has(x) && V_CAP.has(y);
  };

  // ---------------------------------------------------------------- scale
  const ftPerCol = options.ftPerCol ?? ruler.x?.ftPer ?? DEFAULT_FT_PER_COL;
  const ftPerRow = options.ftPerRow ?? ruler.y?.ftPer ?? DEFAULT_FT_PER_ROW;
  let minWallCol = W;
  let minWallRow = H;
  for (let r = 0; r < H; r++)
    for (let c = 0; c < W; c++)
      if (wall[at(c, r)]) {
        minWallCol = Math.min(minWallCol, c);
        minWallRow = Math.min(minWallRow, r);
      }
  if (minWallCol === W) {
    warnings.push({ message: 'No walls found. Draw rooms with + - | characters.' });
    minWallCol = 0;
    minWallRow = 0;
  }
  const originCol = options.ftPerCol == null && ruler.x ? ruler.x.origin : minWallCol;
  const originRow = options.ftPerRow == null && ruler.y ? ruler.y.origin : minWallRow;

  const maxGapCols = Math.floor(MAX_OPENING_FT / ftPerCol + EPS);
  const maxGapRows = Math.floor(MAX_OPENING_FT / ftPerRow + EPS);

  interface OpeningGroup {
    cells: number[];
    dir: 1 | 2;
  }
  const groups: OpeningGroup[] = [];
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      if (!isWall(c, r) || ch(c, r) === '|' || !hconn(c - 1, c, r)) continue;
      let j = c + 1;
      while (j < W && ch(j, r) === ' ' && !isWall(j, r)) j++;
      const gap = j - c - 1;
      if (gap >= 1 && gap <= maxGapCols && isWall(j, r) && ch(j, r) !== '|' && hconn(j, j + 1, r)) {
        const cells: number[] = [];
        for (let k = c + 1; k < j; k++) cells.push(at(k, r));
        groups.push({ cells, dir: 1 });
      }
    }
  }
  for (let c = 0; c < W; c++) {
    for (let r = 0; r < H; r++) {
      if (!isWall(c, r) || ch(c, r) === '-' || !vconn(c, r - 1, r)) continue;
      let j = r + 1;
      while (j < H && ch(c, j) === ' ' && !isWall(c, j)) j++;
      const gap = j - r - 1;
      if (gap >= 1 && gap <= maxGapRows && isWall(c, j) && ch(c, j) !== '-' && vconn(c, j, j + 1)) {
        const cells: number[] = [];
        for (let k = r + 1; k < j; k++) cells.push(at(c, k));
        groups.push({ cells, dir: 2 });
      }
    }
  }

  // ---------------------------------------------------------------- D-grid
  const DW = 2 * W;
  const DH = 2 * H;
  // hBlock[dy * DW + dx]: edge on D-vertex-row dy, between D-cells (dx, dy-1) and (dx, dy). Size (DH+1)*DW.
  // vBlock[dy * (DW+1) + dx]: edge on D-vertex-col dx, between D-cells (dx-1, dy) and (dx, dy). Size DH*(DW+1).
  let hBlock = new Uint8Array((DH + 1) * DW);
  let vBlock = new Uint8Array(DH * (DW + 1));
  let region = new Int32Array(DW * DH);
  let regionCount = 0;
  let exterior: boolean[] = [];

  const buildAndFlood = () => {
    hBlock = new Uint8Array((DH + 1) * DW);
    vBlock = new Uint8Array(DH * (DW + 1));
    for (let r = 0; r < H; r++) {
      for (let c = 0; c < W; c++) {
        if (hconn(c, c + 1, r)) {
          hBlock[(2 * r + 1) * DW + 2 * c + 1] = wall[at(c, r)]!;
          hBlock[(2 * r + 1) * DW + 2 * c + 2] = wall[at(c + 1, r)]!;
        }
        if (vconn(c, r, r + 1)) {
          vBlock[(2 * r + 1) * (DW + 1) + 2 * c + 1] = wall[at(c, r)]!;
          vBlock[(2 * r + 2) * (DW + 1) + 2 * c + 1] = wall[at(c, r + 1)]!;
        }
      }
    }
    region = new Int32Array(DW * DH).fill(-1);
    exterior = [];
    regionCount = 0;
    const stack: number[] = [];
    for (let start = 0; start < DW * DH; start++) {
      if (region[start] !== -1) continue;
      const id = regionCount++;
      let touchesBorder = false;
      region[start] = id;
      stack.push(start);
      while (stack.length) {
        const p = stack.pop()!;
        const x = p % DW;
        const y = (p - x) / DW;
        if (x === 0 || y === 0 || x === DW - 1 || y === DH - 1) touchesBorder = true;
        const visit = (q: number) => {
          if (region[q] === -1) {
            region[q] = id;
            stack.push(q);
          }
        };
        if (x + 1 < DW && !vBlock[y * (DW + 1) + x + 1]) visit(p + 1);
        if (x > 0 && !vBlock[y * (DW + 1) + x]) visit(p - 1);
        if (y + 1 < DH && !hBlock[(y + 1) * DW + x]) visit(p + DW);
        if (y > 0 && !hBlock[y * DW + x]) visit(p - DW);
      }
      exterior.push(touchesBorder);
    }
  };

  // Activate all candidate openings, then drop those that face the outside, until stable.
  for (const g of groups) for (const p of g.cells) {
    wall[p] = Edge.Opening;
    opening[p] = g.dir;
  }
  let active = [...groups];
  for (let pass = 0; pass < 8; pass++) {
    buildAndFlood();
    const keep: OpeningGroup[] = [];
    const drop: OpeningGroup[] = [];
    for (const g of active) {
      const facesOutside = g.cells.some((p) => {
        const c = p % W;
        const r = (p - c) / W;
        // Half-cells on either side of the opening line.
        const sides =
          g.dir === 1
            ? [region[2 * r * DW + 2 * c]!, region[(2 * r + 1) * DW + 2 * c]!]
            : [region[2 * r * DW + 2 * c]!, region[2 * r * DW + 2 * c + 1]!];
        return sides.some((s) => exterior[s]);
      });
      (facesOutside ? drop : keep).push(g);
    }
    if (!drop.length) break;
    for (const g of drop) for (const p of g.cells) {
      wall[p] = 0;
      opening[p] = 0;
    }
    active = keep;
  }

  // ---------------------------------------------------------------- text & features
  const regionOfChar = (c: number, r: number) => region[2 * r * DW + 2 * c]!;
  const phrases: Phrase[] = [];
  for (let r = 0; r < H; r++) {
    let c = 0;
    while (c < W) {
      if (isWall(c, r) || ch(c, r) === ' ') {
        c++;
        continue;
      }
      const start = c;
      let end = c;
      // Extend over single spaces; stop at double space or wall.
      while (end + 1 < W) {
        const n = ch(end + 1, r);
        if (isWall(end + 1, r)) break;
        if (n !== ' ') {
          end++;
          continue;
        }
        const n2 = ch(end + 2, r);
        if (n2 !== ' ' && !isWall(end + 2, r) && end + 2 < W) {
          end += 2;
          continue;
        }
        break;
      }
      phrases.push({
        text: rows[r]!.slice(start, end + 1).join(''),
        row: r,
        start,
        end,
        region: regionOfChar(start, r),
      });
      c = end + 1;
    }
  }

  // Character statistics per region (for solid-block detection).
  const charCount = new Map<number, number>();
  const hashCount = new Map<number, number>();
  for (let r = 0; r < H; r++)
    for (let c = 0; c < W; c++) {
      if (isWall(c, r)) continue;
      const reg = regionOfChar(c, r);
      if (exterior[reg]) continue;
      charCount.set(reg, (charCount.get(reg) ?? 0) + 1);
      if (ch(c, r) === '#') hashCount.set(reg, (hashCount.get(reg) ?? 0) + 1);
    }

  const textInfo = assignText(
    phrases.filter((p) => !exterior[p.region]),
    (reg) => (hashCount.get(reg) ?? 0) / (charCount.get(reg) ?? 1) >= 0.5,
  );
  const stray = phrases.filter((p) => exterior[p.region]);
  if (stray.length) {
    warnings.push({
      message: `Text outside any room was ignored: ${stray.map((p) => p.text).join(', ')}`,
      at: posOf(stray[0]!.row, stray[0]!.start),
    });
  }
  // Where a warning about a room points: its label, else its first character.
  const firstChar = new Map<number, TextPos>();
  for (let r = 0; r < H; r++)
    for (let c = 0; c < W; c++) {
      if (isWall(c, r)) continue;
      const reg = regionOfChar(c, r);
      if (!firstChar.has(reg)) firstChar.set(reg, posOf(r, c));
    }
  const roomPos = (reg: number): TextPos | undefined => {
    const l = textInfo.regions.get(reg)?.labelStart;
    return l ? posOf(l.row, l.col) : firstChar.get(reg);
  };
  const regionOfRoom: number[] = [];

  // ---------------------------------------------------------------- resample to 5 ft squares
  const xOfVertex = (v: number) => ((v - 1) / 2 - originCol) * ftPerCol;
  const yOfVertex = (v: number) => ((v - 1) / 2 - originRow) * ftPerRow;
  // D-cell whose span (X(d), X(d+1)] contains the square centre.
  const dColOf = (i: number) => Math.ceil(2 * ((GRID_FT * i + GRID_FT / 2) / ftPerCol + originCol) + 1 - EPS) - 1;
  const dRowOf = (j: number) => Math.ceil(2 * ((GRID_FT * j + GRID_FT / 2) / ftPerRow + originRow) + 1 - EPS) - 1;

  const iMin = Math.floor(xOfVertex(0) / GRID_FT);
  const iMax = Math.ceil(xOfVertex(DW) / GRID_FT) - 1;
  const jMin = Math.floor(yOfVertex(0) / GRID_FT);
  const jMax = Math.ceil(yOfVertex(DH) / GRID_FT) - 1;

  const regionAtSquare = (i: number, j: number): number => {
    const dx = dColOf(i);
    const dy = dRowOf(j);
    if (dx < 0 || dy < 0 || dx >= DW || dy >= DH) return -1;
    return region[dy * DW + dx]!;
  };

  // Crop to squares that are inside something.
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  for (let j = jMin; j <= jMax; j++)
    for (let i = iMin; i <= iMax; i++) {
      const reg = regionAtSquare(i, j);
      if (reg >= 0 && !exterior[reg]) {
        bx0 = Math.min(bx0, i);
        by0 = Math.min(by0, j);
        bx1 = Math.max(bx1, i);
        by1 = Math.max(by1, j);
      }
    }
  if (bx0 === Infinity) {
    bx0 = by0 = 0;
    bx1 = by1 = -1;
  }
  const width = bx1 - bx0 + 1;
  const height = by1 - by0 + 1;

  // Region → room id / solid.
  const roomIdOfRegion = new Map<number, number>();
  const rooms: Room[] = [];
  const regionsWithSquares = new Set<number>();
  for (let j = by0; j <= by1; j++)
    for (let i = bx0; i <= bx1; i++) {
      const reg = regionAtSquare(i, j);
      if (reg >= 0 && !exterior[reg]) regionsWithSquares.add(reg);
    }

  // Order rooms: numbered first (by number), then by position.
  const allRegions = new Set<number>([...regionsWithSquares, ...textInfo.regions.keys()]);
  const ordered = [...allRegions].filter((reg) => !exterior[reg] && !textInfo.regions.get(reg)?.solid);
  ordered.sort((a, b) => {
    const na = textInfo.regions.get(a)?.number;
    const nb = textInfo.regions.get(b)?.number;
    if (na && nb) return na.localeCompare(nb, undefined, { numeric: true });
    if (na) return -1;
    if (nb) return 1;
    return a - b;
  });
  for (const reg of ordered) {
    const info = textInfo.regions.get(reg);
    if (!regionsWithSquares.has(reg)) {
      const label = info?.number ?? info?.name ?? 'An unlabeled room';
      warnings.push({ message: `${label} disappeared when snapping to the 5 ft grid (it is narrower than 5 ft).`, at: roomPos(reg) });
      continue;
    }
    const id = rooms.length;
    roomIdOfRegion.set(reg, id);
    regionOfRoom[id] = reg;
    rooms.push({
      id,
      key: '',
      number: info?.number ?? null,
      name: info?.name ?? null,
      notes: info?.notes ?? [],
      cellCount: 0,
      bounds: { x: 0, y: 0, w: 0, h: 0 },
      labelAt: info?.labelAt
        ? {
            x: ((info.labelAt.col - originCol) * ftPerCol) / GRID_FT - bx0,
            y: ((info.labelAt.row - originRow) * ftPerRow) / GRID_FT - by0,
          }
        : null,
    });
  }

  const cells = new Int32Array(width * height).fill(Cell.Outside);
  const blockFeatures: Feature[] = [];
  const minX = new Array<number>(rooms.length).fill(Infinity);
  const minY = new Array<number>(rooms.length).fill(Infinity);
  const maxX = new Array<number>(rooms.length).fill(-Infinity);
  const maxY = new Array<number>(rooms.length).fill(-Infinity);
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const reg = regionAtSquare(i + bx0, j + by0);
      if (reg < 0 || exterior[reg]) continue;
      if (textInfo.regions.get(reg)?.solid) {
        cells[j * width + i] = Cell.Solid;
        continue;
      }
      const id = roomIdOfRegion.get(reg);
      if (id == null) continue;
      cells[j * width + i] = id;
      // Loose # under the square centre → block.
      if (ch(dColOf(i + bx0) >> 1, dRowOf(j + by0) >> 1) === '#') {
        blockFeatures.push({ kind: 'block', x: i, y: j, roomId: id });
      }
      const room = rooms[id]!;
      room.cellCount++;
      minX[id] = Math.min(minX[id]!, i);
      minY[id] = Math.min(minY[id]!, j);
      maxX[id] = Math.max(maxX[id]!, i);
      maxY[id] = Math.max(maxY[id]!, j);
    }

  // Edges: scan the D-grid between the sample points of neighbouring squares.
  const vEdges = new Uint8Array((width + 1) * height);
  const hEdges = new Uint8Array(width * (height + 1));
  for (let j = 0; j < height; j++) {
    const dy = dRowOf(j + by0);
    for (let i = 0; i <= width; i++) {
      const d0 = Math.max(dColOf(i - 1 + bx0), -1);
      const d1 = Math.min(dColOf(i + bx0), DW);
      let best = 0;
      if (dy >= 0 && dy < DH) for (let v = d0 + 1; v <= d1; v++) best = Math.max(best, vBlock[dy * (DW + 1) + v] ?? 0);
      vEdges[j * (width + 1) + i] = best;
    }
  }
  for (let j = 0; j <= height; j++) {
    const d0 = Math.max(dRowOf(j - 1 + by0), -1);
    const d1 = Math.min(dRowOf(j + by0), DH);
    for (let i = 0; i < width; i++) {
      const dx = dColOf(i + bx0);
      let best = 0;
      if (dx >= 0 && dx < DW) for (let v = d0 + 1; v <= d1; v++) best = Math.max(best, hBlock[v * DW + dx] ?? 0);
      hEdges[j * width + i] = best;
    }
  }

  // Doors/windows/drapes narrower than the sampling step (e.g. a `D` exactly on a square
  // corner) can fall between the sample points. Give each one to the edge containing its
  // centre (ties right/down, like walls).
  const edgeColFor = (v: number) => {
    for (let i = 0; i <= width; i++) if (v <= dColOf(i + bx0)) return i;
    return width;
  };
  const edgeRowFor = (v: number) => {
    for (let j = 0; j <= height; j++) if (v <= dRowOf(j + by0)) return j;
    return height;
  };
  for (let r = 0; r < H; r++)
    for (let c = 0; c < W; c++) {
      if (!INLINE.has(ch(c, r))) continue;
      const kind = wall[at(c, r)]!;
      if (kind <= Edge.Wall) continue;
      const vx = 2 * c + 1;
      const vy = 2 * r + 1;
      const onH = hBlock[vy * DW + vx - 1] === kind || hBlock[vy * DW + vx] === kind;
      const onV = vBlock[(vy - 1) * (DW + 1) + vx] === kind || vBlock[vy * (DW + 1) + vx] === kind;
      if (onH) {
        const i = Math.floor(xOfVertex(vx) / GRID_FT + EPS) - bx0;
        const j = edgeRowFor(vy);
        if (i >= 0 && i < width && j >= 0 && j <= height && hEdges[j * width + i]! < kind) hEdges[j * width + i] = kind;
      } else if (onV) {
        const i = edgeColFor(vx);
        const j = Math.floor(yOfVertex(vy) / GRID_FT + EPS) - by0;
        if (i >= 0 && i <= width && j >= 0 && j < height && vEdges[j * (width + 1) + i]! < kind) {
          vEdges[j * (width + 1) + i] = kind;
        }
      }
    }

  // Finish rooms: bounds, keys, snapping report.
  const usedKeys = new Set<string>();
  for (const room of rooms) {
    const id = room.id;
    room.bounds = { x: minX[id]!, y: minY[id]!, w: maxX[id]! - minX[id]! + 1, h: maxY[id]! - minY[id]! + 1 };
    let key = room.number ?? room.name ?? `room@${room.bounds.x},${room.bounds.y}`;
    while (usedKeys.has(key)) key += "'";
    usedKeys.add(key);
    room.key = key;
  }
  // Size before snapping, from the D-cells of each region.
  const dBounds = new Map<number, [number, number, number, number]>();
  for (let dy = 0; dy < DH; dy++)
    for (let dx = 0; dx < DW; dx++) {
      const id = roomIdOfRegion.get(region[dy * DW + dx]!);
      if (id == null) continue;
      const b = dBounds.get(id) ?? [Infinity, Infinity, -Infinity, -Infinity];
      b[0] = Math.min(b[0], dx);
      b[1] = Math.min(b[1], dy);
      b[2] = Math.max(b[2], dx + 1);
      b[3] = Math.max(b[3], dy + 1);
      dBounds.set(id, b);
    }
  const fmt = (n: number) => String(Math.round(n * 10) / 10);
  for (const room of rooms) {
    const b = dBounds.get(room.id);
    if (!b) continue;
    const wFt = xOfVertex(b[2]) - xOfVertex(b[0]);
    const hFt = yOfVertex(b[3]) - yOfVertex(b[1]);
    const sw = room.bounds.w * GRID_FT;
    const sh = room.bounds.h * GRID_FT;
    if (Math.abs(wFt - sw) > EPS || Math.abs(hFt - sh) > EPS) {
      const label = [room.number, room.name].filter(Boolean).join(' ') || room.key;
      warnings.push({ message: `Snapped ${label}: ${fmt(wFt)}×${fmt(hFt)} ft → ${sw}×${sh} ft.`, at: roomPos(regionOfRoom[room.id]!) });
    }
  }

  // Features → squares (a point on a grid line goes right/down).
  const features: Feature[] = [...blockFeatures];
  for (const f of textInfo.features) {
    const x = Math.floor(((f.col - originCol) * ftPerCol) / GRID_FT + EPS) - bx0;
    const y = Math.floor(((f.row - originRow) * ftPerRow) / GRID_FT + EPS) - by0;
    const cell = x >= 0 && y >= 0 && x < width && y < height ? cells[y * width + x]! : Cell.Outside;
    const feature: Feature = { kind: f.kind, x, y, roomId: cell >= 0 ? cell : null, at: posOf(f.row, f.col) };
    if (f.targetLevel != null) feature.targetLevel = f.targetLevel;
    // Avoid duplicates when two chars land on the same square (e.g. ## at 2 chars per square).
    if (!features.some((g) => g.kind === feature.kind && g.x === x && g.y === y)) features.push(feature);
  }

  for (const w of textInfo.warnings) warnings.push({ message: w.message, at: posOf(w.row, w.col) });

  return {
    width,
    height,
    cells,
    vEdges,
    hEdges,
    rooms,
    features,
    scale: {
      ftPerCol,
      ftPerRow,
      source: {
        x: options.ftPerCol != null ? 'option' : ruler.x ? 'ruler' : 'default',
        y: options.ftPerRow != null ? 'option' : ruler.y ? 'ruler' : 'default',
      },
    },
    warnings,
  };
}
