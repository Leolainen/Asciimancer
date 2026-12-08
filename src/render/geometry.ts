import { Cell, Edge, type EdgeKind, type MapModel } from '../parser';

export interface Run {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface EdgeItem {
  /** Start corner of the 5 ft edge, in squares. */
  x: number;
  y: number;
  dir: 'h' | 'v';
  kind: EdgeKind;
}

export const cellAt = (m: MapModel, x: number, y: number): number =>
  x < 0 || y < 0 || x >= m.width || y >= m.height ? Cell.Outside : m.cells[y * m.width + x]!;

export const hEdge = (m: MapModel, x: number, y: number) => m.hEdges[y * m.width + x] ?? 0;
export const vEdge = (m: MapModel, x: number, y: number) => m.vEdges[y * (m.width + 1) + x] ?? 0;

/**
 * Straight wall runs. Doors, windows and drapes count as wall here so that the wall
 * passes behind them; their symbols are drawn on top.
 */
export function wallRuns(m: MapModel): Run[] {
  const solidish = (k: number) => k === Edge.Wall || k === Edge.Door || k === Edge.Window || k === Edge.Secret;
  const runs: Run[] = [];
  for (let y = 0; y <= m.height; y++) {
    let start = -1;
    for (let x = 0; x <= m.width; x++) {
      const on = x < m.width && solidish(hEdge(m, x, y));
      if (on && start < 0) start = x;
      if (!on && start >= 0) {
        runs.push({ x1: start, y1: y, x2: x, y2: y });
        start = -1;
      }
    }
  }
  for (let x = 0; x <= m.width; x++) {
    let start = -1;
    for (let y = 0; y <= m.height; y++) {
      const on = y < m.height && solidish(vEdge(m, x, y));
      if (on && start < 0) start = y;
      if (!on && start >= 0) {
        runs.push({ x1: x, y1: start, x2: x, y2: y });
        start = -1;
      }
    }
  }
  return runs;
}

/** Every non-plain edge (doors, windows, drapes, openings). */
export function specialEdges(m: MapModel): EdgeItem[] {
  const out: EdgeItem[] = [];
  for (let y = 0; y <= m.height; y++)
    for (let x = 0; x < m.width; x++) {
      const k = hEdge(m, x, y) as EdgeKind;
      if (k !== Edge.None && k !== Edge.Wall) out.push({ x, y, dir: 'h', kind: k });
    }
  for (let y = 0; y < m.height; y++)
    for (let x = 0; x <= m.width; x++) {
      const k = vEdge(m, x, y) as EdgeKind;
      if (k !== Edge.None && k !== Edge.Wall) out.push({ x, y, dir: 'v', kind: k });
    }
  return out;
}

/** One path with a rect per matching square (single fill → no seams). */
export function cellsPath(m: MapModel, match: (cell: number) => boolean): Path2D {
  const p = new Path2D();
  for (let y = 0; y < m.height; y++) {
    let start = -1;
    for (let x = 0; x <= m.width; x++) {
      const on = x < m.width && match(cellAt(m, x, y));
      if (on && start < 0) start = x;
      if (!on && start >= 0) {
        p.rect(start, y, x - start, 1);
        start = -1;
      }
    }
  }
  return p;
}

/** Distance (in squares, Chebyshev-ish via BFS) from each square to the nearest floor square. */
export function distanceToFloor(m: MapModel, maxDist: number): Float32Array {
  const d = new Float32Array(m.width * m.height).fill(Infinity);
  const floors: [number, number][] = [];
  for (let y = 0; y < m.height; y++)
    for (let x = 0; x < m.width; x++) if (cellAt(m, x, y) >= 0) floors.push([x, y]);
  const r = Math.ceil(maxDist);
  for (const [fx, fy] of floors)
    for (let y = Math.max(0, fy - r); y <= Math.min(m.height - 1, fy + r); y++)
      for (let x = Math.max(0, fx - r); x <= Math.min(m.width - 1, fx + r); x++) {
        const dist = Math.hypot(Math.max(0, Math.abs(x - fx) - 1), Math.max(0, Math.abs(y - fy) - 1));
        const i = y * m.width + x;
        if (dist < d[i]!) d[i] = dist;
      }
  return d;
}

/**
 * A good spot for the room label: where the label was in the ASCII if it is inside the room,
 * otherwise the room square deepest inside the room.
 */
export function labelPoint(m: MapModel, roomId: number): { x: number; y: number } {
  const room = m.rooms[roomId]!;
  if (room.labelAt) {
    const { x, y } = room.labelAt;
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    if (cellAt(m, cx, cy) === roomId) return { x: x, y: cy + 0.5 };
    if (cellAt(m, cx, cy - 1) === roomId) return { x: x, y: cy - 0.5 };
  }
  // Deepest square: max distance to a square of another room/outside.
  const { x: bx, y: by, w, h } = room.bounds;
  let best = { x: bx + w / 2, y: by + h / 2 };
  let bestScore = -1;
  for (let y = by; y < by + h; y++)
    for (let x = bx; x < bx + w; x++) {
      if (cellAt(m, x, y) !== roomId) continue;
      let r = 0;
      outer: for (r = 1; r < 50; r++)
        for (let dy = -r; dy <= r; dy++)
          for (let dx = -r; dx <= r; dx++)
            if (cellAt(m, x + dx, y + dy) !== roomId) break outer;
      const centre = -Math.hypot(x + 0.5 - (bx + w / 2), y + 0.5 - (by + h / 2)) / 100;
      if (r + centre > bestScore) {
        bestScore = r + centre;
        best = { x: x + 0.5, y: y + 0.5 };
      }
    }
  return best;
}

/**
 * For every Solid square, the room it belongs to: the room touching its solid area the most.
 * Returns -1 for solid areas touching no room.
 */
export function solidOwners(m: MapModel): Int32Array {
  const owner = new Int32Array(m.width * m.height).fill(-1);
  const seen = new Uint8Array(m.width * m.height);
  for (let start = 0; start < m.cells.length; start++) {
    if (seen[start] || m.cells[start] !== Cell.Solid) continue;
    const component: number[] = [];
    const contact = new Map<number, number>();
    const stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const p = stack.pop()!;
      component.push(p);
      const x = p % m.width;
      const y = (p - x) / m.width;
      for (const [nx, ny] of [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ] as const) {
        const c = cellAt(m, nx, ny);
        if (c >= 0) contact.set(c, (contact.get(c) ?? 0) + 1);
        else if (c === Cell.Solid) {
          const q = ny * m.width + nx;
          if (!seen[q]) {
            seen[q] = 1;
            stack.push(q);
          }
        }
      }
    }
    let best = -1;
    let bestCount = 0;
    for (const [room, n] of contact)
      if (n > bestCount) {
        best = room;
        bestCount = n;
      }
    for (const p of component) owner[p] = best;
  }
  return owner;
}

/**
 * Player version: hidden rooms become rock. Their doors and openings turn into plain walls,
 * so the players see nothing of them.
 */
export function hideRooms(m: MapModel, hidden: Set<number>): MapModel {
  if (!hidden.size) return m;
  // Hidden rooms become solid rock, so their shape doesn't show through the hatching.
  const cells = m.cells.map((c) => (hidden.has(c) ? Cell.Solid : c));
  const isFloor = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < m.width && y < m.height && cells[y * m.width + x]! >= 0;
  const touchesHidden = (a: number, b: number) => hidden.has(a) || hidden.has(b);
  const hEdges = m.hEdges.slice();
  const vEdges = m.vEdges.slice();
  for (let y = 0; y <= m.height; y++)
    for (let x = 0; x < m.width; x++) {
      const i = y * m.width + x;
      if (!touchesHidden(cellAt(m, x, y - 1), cellAt(m, x, y))) continue;
      const floors = Number(isFloor(x, y - 1)) + Number(isFloor(x, y));
      hEdges[i] = floors === 0 ? Edge.None : Edge.Wall;
    }
  for (let y = 0; y < m.height; y++)
    for (let x = 0; x <= m.width; x++) {
      const i = y * (m.width + 1) + x;
      if (!touchesHidden(cellAt(m, x - 1, y), cellAt(m, x, y))) continue;
      const floors = Number(isFloor(x - 1, y)) + Number(isFloor(x, y));
      vEdges[i] = floors === 0 ? Edge.None : Edge.Wall;
    }
  return {
    ...m,
    cells,
    hEdges,
    vEdges,
    features: m.features.filter((f) => f.roomId == null || !hidden.has(f.roomId)),
  };
}

/** Player version: secret doors become plain wall and traps disappear (GM-only knowledge). */
export function hideSecrets(m: MapModel): MapModel {
  const plain = (edges: Uint8Array) => edges.map((k) => (k === Edge.Secret ? Edge.Wall : k));
  return { ...m, hEdges: plain(m.hEdges), vEdges: plain(m.vEdges), features: m.features.filter((f) => f.kind !== 'trap') };
}

/** Outline (outer edges only) of the squares matching `match`. */
export function outlinePath(m: MapModel, match: (cell: number) => boolean): Path2D {
  const p = new Path2D();
  for (let y = 0; y < m.height; y++)
    for (let x = 0; x < m.width; x++) {
      if (!match(cellAt(m, x, y))) continue;
      if (!match(cellAt(m, x, y - 1))) {
        p.moveTo(x, y);
        p.lineTo(x + 1, y);
      }
      if (!match(cellAt(m, x, y + 1))) {
        p.moveTo(x, y + 1);
        p.lineTo(x + 1, y + 1);
      }
      if (!match(cellAt(m, x - 1, y))) {
        p.moveTo(x, y);
        p.lineTo(x, y + 1);
      }
      if (!match(cellAt(m, x + 1, y))) {
        p.moveTo(x + 1, y);
        p.lineTo(x + 1, y + 1);
      }
    }
  return p;
}
