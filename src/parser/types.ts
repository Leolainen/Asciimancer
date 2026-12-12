/** Edge kinds between two 5 ft squares. Higher value wins when several overlap. */
export const Edge = {
  None: 0,
  Opening: 1,
  Wall: 2,
  Drape: 3,
  Window: 4,
  Door: 5,
  /** Secret door: wall on player maps, wall with an S on GM maps. */
  Secret: 6,
} as const;
export type EdgeKind = (typeof Edge)[keyof typeof Edge];

/** Special values in MapModel.cells. Non-negative values are room ids. */
export const Cell = {
  Outside: -1,
  Solid: -2,
} as const;

export interface Room {
  id: number;
  /** Stable key for attaching user styling across re-parses: number, else name, else position. */
  key: string;
  number: string | null;
  name: string | null;
  notes: string[];
  /** Number of 5 ft squares. */
  cellCount: number;
  /** Bounding box in squares. */
  bounds: { x: number; y: number; w: number; h: number };
  /** Where the label text sat in the ASCII, in squares (fractional). Null if unlabeled. */
  labelAt: { x: number; y: number } | null;
}

export type FeatureKind = 'tree' | 'fountain' | 'stairs-up' | 'stairs-down' | 'block' | 'trap';

/** A place in the ASCII text as the user typed it: 0-based line and column (in characters). */
export interface TextPos {
  line: number;
  col: number;
}

/** A parser warning; `at` points at the text it is about, when there is one. */
export interface ParseWarning {
  message: string;
  at?: TextPos;
}

export interface Feature {
  kind: FeatureKind;
  /** Square coordinates. */
  x: number;
  y: number;
  roomId: number | null;
  targetLevel?: number;
  /** Where its symbol is in the ASCII (not set for `#` blocks, which are per square). */
  at?: TextPos;
}

export interface ScaleInfo {
  ftPerCol: number;
  ftPerRow: number;
  source: { x: 'ruler' | 'default' | 'option'; y: 'ruler' | 'default' | 'option' };
}

export interface MapModel {
  /** Size in 5 ft squares. */
  width: number;
  height: number;
  /** Room id per square (row-major), or Cell.Outside / Cell.Solid. */
  cells: Int32Array;
  /** Vertical edges: (width + 1) × height, index y * (width + 1) + x = left edge of square x. */
  vEdges: Uint8Array;
  /** Horizontal edges: width × (height + 1), index y * width + x = top edge of square row y. */
  hEdges: Uint8Array;
  rooms: Room[];
  features: Feature[];
  scale: ScaleInfo;
  warnings: ParseWarning[];
}

export interface ParseOptions {
  /** Override scale (otherwise rulers, otherwise defaults). */
  ftPerCol?: number;
  ftPerRow?: number;
}
