/**
 * Whole-map drawing styles. All sizes are in squares (1 = 5 ft) unless noted.
 */

export type OutsideKind = 'hatch' | 'solid' | 'stipple';

export interface Theme {
  id: string;
  name: string;
  paper: string;
  /** Procedural aged-paper texture under everything. */
  paperTexture: boolean;
  floor: string;
  /** `wobble` > 0 draws each grid line by hand (in squares, max sideways drift). */
  grid: { color: string; width: number; dash: number[]; wobble?: number };
  wall: { color: string; width: number; wobble: number; shadow: string | null };
  outside: { kind: OutsideKind; color: string; band: number; lineWidth: number };
  door: { fill: string; stroke: string };
  window: { glass: string };
  tree: { fill: string; stroke: string };
  water: string;
  /** How room floor colours are laid over the paper/floor. */
  material: { alpha: number; blend: GlobalCompositeOperation };
  text: { color: string; numberFont: string; nameFont: string; noteFont: string; halo: string | null };
  /**
   * Flat shadow cast by walls, rock, solid features and props, offset by (dx, dy) squares: positive
   * values put the light in the north-west. Multiplied onto the floor in `color`.
   */
  cast?: { color: string; dx: number; dy: number };
  /** Hairline cracks in plain indoor floors: share of squares with one, line colour and width. */
  cracks?: { chance: number; color: string; width: number };
}

export const THEMES: readonly Theme[] = [
  {
    id: 'ink',
    name: 'Hand-drawn ink',
    paper: '#fbfaf6',
    paperTexture: false,
    floor: '#ffffff',
    grid: { color: 'rgba(0,0,0,0.16)', width: 0.02, dash: [] },
    wall: { color: '#1d1b19', width: 0.2, wobble: 0.025, shadow: 'rgba(0,0,0,0.28)' },
    outside: { kind: 'hatch', color: '#2a2724', band: 1.1, lineWidth: 0.035 },
    door: { fill: '#ffffff', stroke: '#1d1b19' },
    window: { glass: '#e3eef3' },
    tree: { fill: '#f2f2ee', stroke: '#1d1b19' },
    water: '#dfe9ee',
    material: { alpha: 0.75, blend: 'source-over' },
    text: {
      color: '#1d1b19',
      numberFont: '"Patrick Hand", "Comic Sans MS", cursive',
      nameFont: '"Patrick Hand", "Comic Sans MS", cursive',
      noteFont: '"Patrick Hand", "Comic Sans MS", cursive',
      halo: '#ffffff',
    },
  },
  {
    id: 'stipple',
    name: 'Stippled ink',
    paper: '#ffffff',
    paperTexture: false,
    floor: '#ffffff',
    grid: { color: 'rgba(20,18,16,0.85)', width: 0.03, dash: [], wobble: 0.02 },
    wall: { color: '#141210', width: 0.2, wobble: 0.03, shadow: null },
    outside: { kind: 'stipple', color: '#141210', band: 0.95, lineWidth: 0 },
    door: { fill: '#ffffff', stroke: '#141210' },
    window: { glass: '#eef2f3' },
    tree: { fill: '#ffffff', stroke: '#141210' },
    water: '#e4ebee',
    material: { alpha: 0.6, blend: 'multiply' },
    text: {
      color: '#141210',
      numberFont: '"Patrick Hand", "Comic Sans MS", cursive',
      nameFont: '"Patrick Hand", "Comic Sans MS", cursive',
      noteFont: '"Patrick Hand", "Comic Sans MS", cursive',
      halo: '#ffffff',
    },
    cast: { color: '#b9b9b9', dx: 0.36, dy: 0.36 },
    cracks: { chance: 0.4, color: 'rgba(20,18,16,0.75)', width: 0.014 },
  },
  {
    id: 'parchment',
    name: 'Parchment / sepia',
    paper: '#e9d9b4',
    paperTexture: true,
    floor: 'rgba(250, 241, 216, 0.82)',
    grid: { color: 'rgba(92, 60, 28, 0.22)', width: 0.02, dash: [0.12, 0.08] },
    wall: { color: '#4b2e16', width: 0.17, wobble: 0.03, shadow: 'rgba(75, 46, 22, 0.25)' },
    outside: { kind: 'hatch', color: '#5c3b1c', band: 1.0, lineWidth: 0.035 },
    door: { fill: '#f3e6c4', stroke: '#4b2e16' },
    window: { glass: '#d9dcc8' },
    tree: { fill: 'rgba(132, 140, 84, 0.55)', stroke: '#4b2e16' },
    water: 'rgba(120, 150, 150, 0.35)',
    material: { alpha: 0.6, blend: 'multiply' },
    text: {
      color: '#3d2512',
      numberFont: '"Cinzel", Georgia, serif',
      nameFont: '"IM Fell English SC", Georgia, serif',
      noteFont: '"IM Fell English", Georgia, serif',
      halo: null,
    },
  },
  {
    id: 'classic-blue',
    name: 'Classic blue',
    paper: '#ffffff',
    paperTexture: false,
    floor: '#ffffff',
    grid: { color: 'rgba(60, 120, 190, 0.45)', width: 0.025, dash: [] },
    wall: { color: '#2f6db5', width: 0.14, wobble: 0, shadow: null },
    outside: { kind: 'solid', color: '#4f8fd6', band: 0.75, lineWidth: 0 },
    door: { fill: '#ffffff', stroke: '#2f6db5' },
    window: { glass: '#d6e6f7' },
    tree: { fill: '#ffffff', stroke: '#2f6db5' },
    water: '#cfe2f6',
    material: { alpha: 0.45, blend: 'source-over' },
    text: {
      color: '#1f4f8a',
      numberFont: '"Roboto Condensed", "Arial Narrow", sans-serif',
      nameFont: '"Roboto Condensed", "Arial Narrow", sans-serif',
      noteFont: '"Roboto Condensed", "Arial Narrow", sans-serif',
      halo: '#ffffff',
    },
  },
];

export const themeById = (id: string): Theme => THEMES.find((t) => t.id === id) ?? THEMES[0]!;
