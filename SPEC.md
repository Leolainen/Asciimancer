# Asciimancer — Spec (v1)

Browser app: paste an ASCII dungeon map, get a styled D&D 5e map image.
Decided in interview 2026-12-07.

## Stack
- Vite + TypeScript, static, runs locally (`npm run dev` / built folder). No backend.
- Plain CSS Modules + `tokens.css` of CSS variables (no Tailwind/shadcn).
- UI language: English. Map text kept verbatim (UTF-8, å/ä/ö).

## Input: ASCII
- **Source of truth.** Layout changes are made by editing the ASCII (side-by-side editor with live preview).
  Styling, props and labels are attached to rooms by label and kept when the ASCII is regenerated.
- **Scale**
  - Rulers (top: `0  50  100 ft` with `|` ticks; left: `0 -+`, `50 -|`) → scale detected per axis.
    Example map: 1 char = 2.5 ft horizontally, 1 row = 5 ft vertically.
  - No rulers → default 2 chars × 1 row = 5 ft.
  - Walls are lines through character centers (from `|` to `|` = room width).
  - Snap all geometry to the 5 ft grid; show a warning listing adjusted rooms.
- **Symbols (default legend)**
  | Symbol | Meaning |
  |---|---|
  | `+ - \|` | wall corners / walls |
  | gap in a wall line | opening |
  | `D` (in wall) | door |
  | `)` (wall) | drapes / curtain wall |
  | `:` (wall) | window |
  | `S` (wall) | secret door: wall with an S on GM maps, plain wall on player maps |
  | `#` (fill) | solid block (void by default; can be restyled e.g. as bookshelves) |
  | `*` | tree / bush |
  | `^` | trap: a T in a square on GM maps, hidden on player maps |
  | `( o )` | fountain |
  | `<` / `>` | stairs up / down; optional target level, e.g. `>2` |
- **Wall symbols vs text:** `D`, `S`, `:` and `)` only count as wall symbols in a wall line with no
  letter directly beside them; touching a letter, they're text (so words lined up with walls don't
  become doors). The AI prompt tells the AI to keep letters away from them.
- **Text**
  - `NN NAME` = room number + name; may wrap over lines (`02 GUARD-` / `ROOM`).
  - Other text in a room = GM notes (`statues, cobwebs`, `(sealed)`, `(garden)`).
- Rooms found by flood fill; non-rectangular rooms supported (L-shapes, corridors).

## Rendering
- Whole-map styles: **Hand-drawn ink** (crosshatch surround), **Stippled ink** (old-school stippled surround with pebbles, ink grid, floor cracks, flat gray shadows cast to the south-east by walls, solid features and props), **Parchment/sepia**, **Classic blue**.
- 5 ft grid.

## Room editing (click a room)
- Floor type + color (stone, wood, grass/garden, dirt, water, flagstone cell, tiles, custom tint).
- Indoor / outdoor (outdoor: faint or no grid, no crosshatch, soft edges).
- Wall style per room (stone, wood, iron bars, hedge, ruined).
- Label, name, GM notes, visible on player map yes/no.
- Presets: Garden, Prison cell, Library, Courtyard, Crypt, …

## Props
- Manual palette only (crates, barrels, tables, beds, bookshelves, statues, …); place/move/rotate/delete.
- Notes never auto-generate props.

## Levels
- Multiple levels per project, each with its own ASCII; stairs link levels.

## Output
- GM version (numbers + names, notes optional) and Player version (no labels or numbers only).
- PNG for phone/laptop viewing (high-res).
- Print PDF:
  - Handout: whole level fit to one A4/A3 page.
  - Battle map: 1 in = 5 ft, tiled across A4 pages with overlap + alignment marks.

## Saving
- Autosave projects in browser (IndexedDB), project list in app.
- Export/import `.json` project file.

## "Prompt for your AI" dialog
- A toolbar button opens a dialog containing a ready-made prompt for an LLM agent to write ASCII maps this app can parse.
  It has a **Copy** button.
- The prompt is generated from the same legend/parser config the app uses, so it can't drift out of sync. It includes:
  - the scale rules (rulers, or the 2 chars × 1 row = 5 ft default) and the 5 ft grid
  - the wall/door/window/drape/opening symbols and the fill/feature symbols
  - the `NN NAME` label format, and how to write notes
  - how to mark stairs between levels
  - rules: closed rooms, walls on character centers, monospace only, no tabs
  - a short valid example map
- Options in the dialog: "with rulers" / "without rulers", and a free-text field ("describe your dungeon") that gets inserted into the prompt.

## After v1 (decided 2026-12-07)
- **Asciimancer is a map generator, not a play aid.** No features for use during a session (fog of
  war, reveal mode, initiative, tokens). The user's group plays in person, so print output comes first.
- Hosted on GitHub Pages, with a phone layout and pinch zoom: done.
- Undo/redo: shortcuts and toolbar buttons; per-project history of 100 steps that survives reloads
  (IndexedDB).
- Desktop: the ASCII panel folds to a strip (remembered; the map keeps its zoom; no shortcut).
- Share by link: the whole project in the URL hash; opening a link always creates a new project.
- GM key (optional, GM handout only): after each map page, every room's number, name and GM notes (room panel
  notes, else ASCII notes); rooms without notes listed too.
- Example maps: Projects → "New from example…" opens one of five examples (abbey, cave, three-storey
  tower, tavern, boss room) as a new project; never overwrites.
- Secret doors (`S` in a wall) and traps (`^` in a room): GM-only marks; player maps show plain wall and no trap.
- Agreed roadmap, in order, with designs and open questions: [PLAN.md](PLAN.md). Undo/redo, a collapsible
  ASCII panel on desktop, share by link, secret doors and traps, an **optional** GM key in the handout PDF (off by default), offline
  and installable, clickable warnings, example maps, Universal VTT export, props from keywords.
- Still later: visual layout editing, Swedish UI.
