/**
 * "Prompt for your AI": instructions for an LLM to write ASCII maps this app parses.
 * Built from the parser's legend and constants so it can't drift out of sync (and the
 * example map is checked by a test to parse without warnings).
 */

import { DEFAULT_FT_PER_COL, DEFAULT_FT_PER_ROW, GRID_FT, LEGEND, MAX_OPENING_FT, WALL_CHARS } from '../parser/legend';

/** Example map at the default scale (2 chars × 1 row = 5 ft). */
export const EXAMPLE_MAP = `+-------------------+---------------+
|1 GUARD ROOM       |2 ARMOURY      |
|                   |               :
|  guards play dice )               |
|                   S               |
+-------D-----------+---    --------+
|3 GREAT HALL                       |
|                        ^          |
:    *         ( o )        >       |
|                                   |
+-----------------------------------+`;

const LEFT_PREFIX = 5;

/** Adds a top ruler (every 25 ft) and a left ruler (every 10 ft) to a default-scale map. */
export function withRulers(map: string): string {
  const lines = map.split('\n');
  const width = Math.max(...lines.map((l) => l.length));
  const ftPerTick = 25;
  const colsPerTick = ftPerTick / DEFAULT_FT_PER_COL;
  let numbers = ' '.repeat(LEFT_PREFIX);
  let ticks = ' '.repeat(LEFT_PREFIX);
  for (let c = 0; c < width; c += colsPerTick) {
    const label = String((c / colsPerTick) * ftPerTick);
    numbers = numbers.padEnd(LEFT_PREFIX + c) + label;
    ticks = ticks.padEnd(LEFT_PREFIX + c) + '|';
  }
  const rows = lines.map((l, r) => {
    const ft = r * DEFAULT_FT_PER_ROW;
    const prefix = r % 2 === 0 ? `${String(ft).padStart(LEFT_PREFIX - 2)} -` : `${' '.repeat(LEFT_PREFIX - 1)}-`;
    return prefix + l;
  });
  return [`${numbers} ft`, ticks, ...rows].join('\n');
}

export interface PromptOptions {
  rulers: boolean;
  /** "Describe your dungeon" text; may be empty. */
  description: string;
}

export function buildPrompt(o: PromptOptions): string {
  const charsPerSquare = GRID_FT / DEFAULT_FT_PER_COL;
  const rowsPerSquare = GRID_FT / DEFAULT_FT_PER_ROW;
  const wallSymbols = LEGEND.filter((e) => e.placement === 'wall');
  const roomSymbols = LEGEND.filter((e) => e.placement !== 'wall');
  const table = (list: typeof LEGEND) => list.map((e) => `  ${e.symbol.padEnd(9)} ${e.meaning}`).join('\n');
  const example = o.rulers ? withRulers(EXAMPLE_MAP) : EXAMPLE_MAP;
  const description = o.description.trim();
  /** Symbols that sit in a wall line, as `D`, `S`, `:` and `)`: built from the legend so it can't drift. */
  const inline = [WALL_CHARS.door, WALL_CHARS.secret, WALL_CHARS.window, WALL_CHARS.drape].map((c) => `\`${c}\``);
  const inlineList = `${inline.slice(0, -1).join(', ')} and ${inline.at(-1)}`;

  return `You are drawing a D&D 5e dungeon map as plain ASCII text. The text will be pasted into a map generator that turns it into a battle map, so it must follow these rules exactly.

## Scale
- Every room and corridor is measured in feet and must be a multiple of ${GRID_FT} ft (one battle-map square).
- ${o.rulers ? `Draw rulers so the scale is explicit. Use ${DEFAULT_FT_PER_COL} ft per character horizontally and ${DEFAULT_FT_PER_ROW} ft per row vertically (as in the example):
  - Top ruler: a line of foot values (e.g. every 25 ft), each number starting exactly on the character column it measures, followed by a line with a \`|\` tick under each number.
  - Left ruler: a prefix on map rows like \`  0 -\`, \` 10 -\`, giving the foot value of that row, with the \`-\` directly before the first map character. Rows without a number get spaces and \`-\`.
  - Rulers may use another scale if they're consistent, but keep the numbers evenly spaced.` : `There are no rulers, so the fixed scale applies: ${charsPerSquare} characters horizontally = ${GRID_FT} ft, and ${rowsPerSquare} row vertically = ${GRID_FT} ft (characters are about twice as tall as they are wide, so this keeps rooms in proportion).`}
- A room 30 ft wide and 20 ft deep is ${30 / DEFAULT_FT_PER_COL} characters between its wall lines and ${20 / DEFAULT_FT_PER_ROW} rows between its wall lines.
- Walls have no thickness: the wall line runs through the middle of its characters, so measure from wall character to wall character.

## Walls and openings (placed on wall lines)
${table(wallSymbols)}

Walls use \`${WALL_CHARS.corner}\` at every corner, T-junction and crossing, \`${WALL_CHARS.horizontal}\` for horizontal runs and \`${WALL_CHARS.vertical}\` for vertical runs. A door, secret door, window or drape replaces one wall character in the middle of a straight wall (not at a corner). In a wall line, ${inlineList} must never have a letter directly beside them: a symbol with a letter beside it is read as part of a word, not as a door. Openings longer than ${MAX_OPENING_FT} ft are not allowed, and an opening in an outer wall (leading outside the map) is ignored: use a door there instead.

## Inside rooms
${table(roomSymbols)}

## Labels and notes
- Put the room label inside the room, near its top-left: a number then the name in CAPITALS, e.g. \`1 GUARD ROOM\` or \`04 BARRACKS\`. A long name may continue in capitals on the next line.
- Any other text inside a room (lowercase) is a GM note, e.g. \`guards play dice\`. Notes are hidden on the player map.
- Text must stay inside its room and must not touch walls.
- Labels and notes can contain the same characters as the wall symbols (${inlineList}). Never let a word's letter sit in the same column as a vertical wall directly above or below it (for example the D of CORRIDOR lined up with the walls that end at a corridor): shift the word by a character instead.

## Levels
- Draw each level (floor) as a separate map. Stairs \`>\` lead down to the next level and \`<\` up to the previous one. Add a number to point at a specific level: \`>3\` leads to level 3.
- Every staircase should have a matching staircase on the level it leads to.

## Rules
- Every room must be fully enclosed by walls, doors, windows, drapes or openings.
- Use only the symbols above, letters and spaces. Use a monospace layout, spaces only (no tabs), and no box-drawing characters.
- Keep every line of the map the same style; trailing spaces are fine.
- Output only the map(s) in a code block, one code block per level, with a short heading per level.

## Example${o.rulers ? ' (with rulers)' : ''}
\`\`\`
${example}
\`\`\`
${description ? `\n## The dungeon to draw\n${description}\n` : ''}`;
}
