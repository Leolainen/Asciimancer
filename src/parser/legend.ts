/**
 * The ASCII legend. Single source of truth for the parser and for the
 * "Prompt for your AI" dialog, so the two can't drift apart.
 */

export interface LegendEntry {
  symbol: string;
  meaning: string;
  /** Where the symbol is valid. */
  placement: 'wall' | 'room' | 'anywhere';
}

export const LEGEND: readonly LegendEntry[] = [
  { symbol: '+', meaning: 'wall corner or junction', placement: 'wall' },
  { symbol: '-', meaning: 'horizontal wall', placement: 'wall' },
  { symbol: '|', meaning: 'vertical wall', placement: 'wall' },
  { symbol: 'D', meaning: 'door (placed in a wall line)', placement: 'wall' },
  { symbol: ':', meaning: 'window (placed in a wall line)', placement: 'wall' },
  { symbol: ')', meaning: 'drapes / curtain wall (placed in a wall line)', placement: 'wall' },
  { symbol: 'S', meaning: 'secret door (placed in a wall line; players see a plain wall)', placement: 'wall' },
  { symbol: '(spaces)', meaning: 'a gap of spaces in a straight wall line is an opening (max 30 ft)', placement: 'wall' },
  { symbol: '#', meaning: 'solid block: fill a walled area with # to make it solid (e.g. rock, shelves)', placement: 'room' },
  { symbol: '*', meaning: 'tree or bush', placement: 'room' },
  { symbol: '^', meaning: 'trap (GM map only)', placement: 'room' },
  { symbol: '( o )', meaning: 'fountain', placement: 'room' },
  { symbol: '<', meaning: 'stairs up; optional target level, e.g. <1', placement: 'room' },
  { symbol: '>', meaning: 'stairs down; optional target level, e.g. >2', placement: 'room' },
];

/** Characters that can form wall lines. */
export const WALL_CHARS = {
  corner: '+',
  horizontal: '-',
  vertical: '|',
  door: 'D',
  window: ':',
  drape: ')',
  secret: 'S',
} as const;

/** Default scale when the map has no rulers: 2 chars × 1 row = 5 ft. */
export const DEFAULT_FT_PER_COL = 2.5;
export const DEFAULT_FT_PER_ROW = 5;

/** Grid size everything snaps to. */
export const GRID_FT = 5;

/** Longest gap in a wall that is still read as an opening. */
export const MAX_OPENING_FT = 30;
