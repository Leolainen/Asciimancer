# AGENTS.md: working on Asciimancer

Read this before changing anything. [SPEC.md](SPEC.md) holds the product decisions (agreed
with the user in an interview). [README.md](README.md) holds user-facing behaviour.
This file covers how the code is built and the rules for changing it.

**What to work on next:** [PLAN.md](PLAN.md) is the agreed roadmap. Run `npm run plan` to see
each feature's status and the line range of the next one, then read only that section.

## What the app is

A local, static, browser-only app: paste an ASCII dungeon map, get a styled D&D 5e battle map.
- **Styling:** four drawing styles, with per-room styling.
- **Editing:** props, multiple levels, and GM/player versions.
- **Output:** PNG and print PDFs, with IndexedDB autosave and `.json` import/export.
- **Name:** Asciimancer ("ASCII to dungeon map generator"). The storage identifiers keep the old name `dungeon-mapgen` on purpose: the IndexedDB name, the `dungeon-mapgen:draft` localStorage key and the `.json` `format` field. Renaming them would lose users' saved projects and break exported files. Don't change them without a migration.
- **No backend.** UI text is in English, though the user's own maps use Swedish labels (å/ä/ö must work everywhere).

**Example projects** (`src/samples/*.json`, listed in `src/samples/index.ts`) are ordinary project files: edit
one in the app, export it over the file, then run `npm run samples` (checks zero warnings, rewrites the thumbnail).
`tests/samples.test.ts` checks every one loads, parses cleanly and only styles/props rooms that exist.

The sample dungeon `tests/fixtures/sample.txt` (also the app's default map) uses the user's map format:
1 char = 2.5 ft horizontally, 1 row = 5 ft vertically, with rulers. It is the main regression fixture:
**every parser or renderer change must keep it parsing and rendering correctly.** Never commit the user's
real campaign maps (they contain spoilers); test with them locally via `--ascii path`.

## Commands: use scripts, not hand-work

Every repeatable task has a script. **Run the script; don't redo its job by hand** (no ad-hoc
browser scripts, no manual dev-server juggling, no reading full tool output). Scripts print one
line per step on success and details only on failure.

| Task | Command | Output |
|---|---|---|
| Typecheck + tests + build | `npm run check` (`-- --no-build` to skip build) | `✓ typecheck / ✓ tests (N passed) / ✓ build` |
| UI flows in a real browser | `npm run e2e` (`-- --only props,export`, `--keep`) | `✓ flow 3.7s` per flow; failures give reason + screenshot path |
| Visual check of rendering | `npm run shots` (`-- --themes ink --modes gm --px 30 --ascii f.txt --query 'styles=…'`) | `.artifacts/shots/contact.png` (all variants, one small image) + single PNGs |
| Inspect an exported PDF | `npm run pdf:preview -- file.pdf` (`--pages 1-8 --dpi 24`) | page count, page sizes, image ppi, contact-sheet path |
| Dump a parsed map | `npm run parse -- map.txt` | debug grid, rooms, features, warnings |
| Share-link length and round trip | `npm run link [-- project.json map.txt …]` | `✓ file: link N chars (json → compressed, %)`, ⚠ if long |
| Check example projects + make thumbnails | `npm run samples` (`-- --only tavern,boss`, `--review`) | `✓ id: name, levels, sizes, rooms, props, style` per sample; WebP thumbs in `src/samples/thumbs/`; `--review` adds `.artifacts/samples-review/contact.png` |
| Room sizes × pages per paper | `npm run rooms [-- map.txt]` | table (defaults to the sample dungeon) |
| Update the sample snapshot | `npm run test:update` | only after checking the diff is intended; say so in the commit |
| Pick the checks a change needs, and run them | `npm run verify` (`-- --dry`, `--all`, `--base origin/master`) | the steps it chose and why, then each step's one-liners |
| Look for private campaign text | `npm run private:check` (also runs as the git pre-commit hook) | `✓ no private text` or file:line of each hit |
| Session briefing for agents | `node scripts/agent/session-start.mjs` (automatic in Claude Code) | git state + roadmap status |
| Roadmap status | `npm run plan` | one line per PLAN.md feature + the next section's line range |
| Commit message check | automatic (`.githooks/commit-msg`, enabled by `npm install`) | rejects non-conventional messages with reasons |

**Claude Code layer (`.claude/`):** a `SessionStart` hook prints the session briefing; skills
`/next-feature`, `/verify` and `/finish-feature` run the roadmap workflow; `settings.json`
pre-allows the checking commands (commit and push always ask). It contains no logic: **scripts
live in `scripts/`**, and `.claude/` only calls them, so everything here also works without
Claude Code.

**Rules that save time and tokens:**
- `e2e` and `shots` start their own Vite server on a free port and their own Chromium profile. Never kill the user's dev server (often on :5173), and you don't need one running.
- Look at `contact.png` first. Open single shots or PDF pages only to inspect a specific detail.
- New UI behaviour gets a flow in `scripts/e2e.mjs`, not a one-off script. Use the dev-only hook `window.__dmg`:
  - `roomPoint(key)` and `propPoint(id)` give screen positions; `point(x, y)` maps squares to pixels.
  - `state` and `model()` expose the app state and the parsed map.
  - Never hard-code pixel positions: panels resize the viewport.
- Scratch output goes to `.artifacts/` (git-ignored). Don't write into `/tmp` or the repo root.
- Read files in targeted ranges (`grep -n`, then read that part). Don't read `tests/__snapshots__/sample.debug.txt` or `package-lock.json`; use `npm run parse` / `npm ls` instead.
- Requirements: `chromium` (or `CHROME=/path`), Node ≥ 22. PDF previews also need poppler (`pdfinfo`, `pdftoppm`, `pdfimages`) and ImageMagick (`magick`).

**Deploy:** every push to `master` builds and publishes the app to GitHub Pages (`.github/workflows/pages.yml`, runs `npm test` first). `vite.config.ts` sets `base: './'` so the build works from the `/<repo>/` subfolder; keep asset paths relative.

`/dev/render.html` (dev server only) renders a map without the editor UI. `shots` uses it.
- Query parameters: `theme`, `mode`, `labels`, `notes`, `px`, `ascii`, `asciiUrl`, `styles` (JSON), `sel`, `props` (JSON) and `selprop`.
- `sample=<id>&level=<n>` renders an example project (`src/samples/<id>.json`) with its own style, room styles and props.
- It sets `document.title = 'done'` when finished.

## Definition of done

1. `npm run check` passes.
2. New logic has unit tests. Pure modules are tested in Vitest (node, no DOM).
3. UI changes pass `npm run e2e`, with a new or extended flow for new behaviour.
4. Rendering changes are checked by looking at `npm run shots` output ("it compiles" is not enough). Export changes are checked with `npm run pdf:preview` on a real export (`npm run e2e -- --only export --keep` leaves the files in `.artifacts/e2e/downloads`).
5. README "Behaviour to know" is updated when user-visible behaviour changes. SPEC.md is updated when a product decision changes. This file is updated when a workflow or script changes.

## Architecture

```
src/
  parser/   ASCII → MapModel. Pure, no DOM.
  model/    Pure domain logic: room styles/presets, props, levels/stairs, AI prompt.
  render/   MapModel (+ styles, props) → Canvas 2D. Needs a canvas context but no app state.
  export/   PDF writer + page layout (pure) and exporters (canvas → PNG/PDF).
  storage/  IndexedDB projects + undo history, .json format, share links (#p=…), download helper.
  app/      The editor UI: vanilla TS + CSS Modules. All state lives in app.ts.
  styles/   tokens.css (CSS variables) is the only global CSS.
```

Dependency direction is one way: `parser ← model ← render ← export ← app`, and `storage` is
used only by `app`. Never import `app/` from anything else. Never touch the DOM in
`parser/`, `model/`, `export/layout.ts` or `export/pdf.ts`; they must stay testable in node.

### Parser (`src/parser/`)
- **Single source of truth:** `legend.ts`. It lists symbols, wall chars, the default scale (2.5 ft/col, 5 ft/row), `GRID_FT = 5` and `MAX_OPENING_FT`.
  - The parser *and* the AI prompt (`model/prompt.ts`) read it, and they must never drift apart.
  - Adding a symbol means updating the legend, the parser, the prompt example (if relevant), and the tests.
- **Rulers:** `ruler.ts` reads them; when there are none the default scale applies.
- **Half grid ("D-grid"):** each char is split into 2×2 cells.
  - Walls are zero-thickness lines through char centres (`hBlock`/`vBlock`).
  - Rooms are flood-filled regions, and regions touching the border are exterior.
- **Openings** (space gaps in a wall line) are virtual walls.
  - They are validated iteratively.
  - Openings facing the exterior are dropped.
- **Resampling to 5 ft squares** (`dColOf`/`dRowOf`): each square takes the D-cell under its centre, which effectively snaps walls to the grid (ties go right/down). Snapping produces warnings, never errors.
  - A post-pass assigns every `D`/`:`/`)` to the edge containing its centre, so narrow symbols can't fall between samples.
- **Wall runs:**
  - An H-run is a wall if it has `+` or ≥2 `-`.
  - A V-run is a wall if it has `|` or `+`.
  - `D`/`S`/`:`/`)` at run ends are trimmed. This stops letters in labels (e.g. the `D` of `08 HOARD`, which sits on a wall corner) becoming doors.
  - In V-runs, a `D`/`S`/`:`/`)` with a **letter directly left or right** is text and breaks the run, so a word lined up between two wall ends (the `D` of `CORRIDOR`) isn't a door. H-runs don't need this: their symbols sit between dashes.
  - The AI prompt (`model/prompt.ts`) states both rules, built from `WALL_CHARS`; a test checks the wording is there. Keep the prompt in step with any new wall-symbol rule.
- **Text** (`text.ts`):
  - A label is `NN NAME` in capitals and may wrap onto the next line (hyphen joins).
  - Other text in a room becomes a GM note.
- **Output:** `MapModel`.
  - `cells`: a room id, `Cell.Outside` (-1) or `Cell.Solid` (-2).
  - `vEdges`/`hEdges`: `Uint8Array` of `Edge` kinds: None 0, Opening 1, Wall 2, Drape 3, Window 4, Door 5, Secret 6. Higher wins when merging.
  - Also `rooms`, `features`, `scale` and `warnings`.
  - `warnings` are `ParseWarning { message, at?: TextPos }`; `at` is a 0-based line and column (in characters)
    in the text **as typed**: `parseAscii` maps the ruler-stripped grid back through dropped blank lines and the
    removed top ruler (`posOf`). Give every new warning an `at` when it is about a place. Features carry `at`
    too, so model-level warnings (e.g. `stairWarnings`) can point at their symbol.
  - The app turns positioned warnings into buttons; `model/textPos.ts` (`textRange`) converts a `TextPos` into
    textarea offsets. `npm run parse` prints `line:col` before each warning.
- **The ASCII is the truth.** Anything the user sets in the UI is an *override keyed to the ASCII*, never a change to the model itself.

### Stable keys
- **Rooms:** user data attaches to a room by `Room.key`: its number, else its name, else `room@x,y`. Duplicates get a `'` suffix. This survives edits to the ASCII.
- **Room styles:** `RoomStyles = Record<roomKey, RoomStyle>`.
- **Props:** stored relative to their room's `bounds` origin (`room: key`), or absolute when `room` is `null`.
  - `toPlaced()` turns a stored prop into a map position, and `fromAbsolute()` does the reverse.
  - A prop whose room is gone isn't drawn, but it is kept.
- Keep this pattern for any new per-room data.

### Rendering (`src/render/`)
- **Units:** Canvas 2D in *square units* via `setTransform(px, 0, 0, px, ox, ox)` (`world()`). Text is drawn in pixels.
- **`renderBase`** is the slow layer: paper, hatching, floors, grid, blocks, features, walls and edge symbols. The viewer caches it.
- **`renderOverlay`** is the cheap layer: props, labels, room selection, selected prop and placement ghost.
  - Interaction changes only redraw the overlay (`viewer.setOverlay`).
  - Put new interactive visuals in the overlay.
- **Randomness:** always seeded (`rng.ts`: `mulberry32`, `seedOf`), so the same input renders identically. Never use `Math.random()` in render code.
- **Themes** (`themes.ts`): `ink`, `stipple`, `parchment`, `classic-blue`.
  - `stipple` ("Stippled ink") uses `ink.ts`: stippled outside band with pebbles (`outside.kind: 'stipple'`),
    hand-drawn grid (`grid.wobble`), floor cracks (`cracks`) and a flat cast shadow (`cast`): rock, walls and
    solid features (not stairs/traps) in `renderBase`, props (not rugs) in `renderOverlay`, light from the
    north-west, multiplied onto floor only. Any theme can opt into these via the Theme fields.
  - Everything visual comes from the `Theme` object; don't hard-code colours in draw code.
  - Prop palettes are per theme in `render/props.ts`.
- **Player mode:**
  - Hidden rooms become `Cell.Solid`, and their doors become walls (`hideRooms`).
  - Secret doors become plain wall and traps are dropped (`hideSecrets`). Put any new GM-only marking
    there too, so every exporter hides it.
  - Props in hidden rooms are skipped.
  - Notes are never shown.
- **Fonts** are bundled with `@fontsource` and loaded before first render (`fonts.ts`).
  - Parchment numbers use Cinzel, because IM Fell's old-style 1 looks like an I.
- **Export** calls the same `renderMap`, so what you see is what you export.

### App (`src/app/`)
- **No UI framework:** vanilla TypeScript, rendered with template strings plus `innerHTML`, then wired with `querySelector` / `addEventListener`.
  - Elements are found via `data-*` attributes (`data-export`, `data-levels`…), never via CSS class names.
- **Escape all user text** inserted into HTML with the local `esc()` helper.
- **State:** `app.ts` owns one `ViewState` object. Components are functions shaped like `renderX(el, props)` that receive data and callbacks. They don't hold app state.
  - Examples: `renderInspector`, `renderPropPanel`, `renderLevelTabs`, `renderPalette`.
  - The inspector edits a local copy and reports back through `onChange(style, rebuild)`. `rebuild` is false for text edits, so focus isn't lost.
- **Per-level data** (ascii, roomStyles, props) lives in `state.levels[i]`. Use `lvl()` for the active level.
  - `parseCached` memoizes models by ASCII text.
- **Persistence:**
  - `save()` writes the localStorage draft immediately and IndexedDB after a 600 ms debounce.
  - `flush()` forces the IndexedDB write (project and undo history). Call it before switching projects.
  - **Undo:** `save(group?)` compares the project data (`projectData()` as JSON) with the last save; if
    it changed, the old state becomes an undo step (`model/history.ts`, pure). View state never
    records. Pass a `group` for changes that arrive in bursts (`ascii:<levelId>`, `room:<key>`,
    `nudge:<propId>`, `name`) so they merge into one step. `restore()` puts data back without recording.
    History is stored per project in the IndexedDB `history` store (database version 2).
  - Don't change the layout (open a panel) while a pointer drag is running: the viewer keeps the map
    centre on resize, so the map would move under the pointer. Open panels on release instead.
  - Old draft formats are migrated on load; keep migrations when changing the state shape.
- **Dialogs** use `openDialog()` in `dialog.ts`: a native `<dialog>` with a shared `dialog.module.css`. Global keyboard shortcuts are disabled while a dialog is open.
- **Share links** (`storage/shareLink.ts`, pure): `#p=` + base64url(deflate-raw(compact project .json)),
  using the browser's `CompressionStream` (no dependency). It reuses `projectToJson`/`projectFromJson`, so
  there is one project format. The app imports a share hash on load and on `hashchange` as a *new*
  project, then clears the hash so a reload doesn't import again. Note: inside `mountApp`, `history` is
  the undo history; use `window.history` for the browser's.
- **Desktop ASCII fold:** `state.asciiCollapsed` (view state, saved in the draft, never an undo step) toggles
  `.asciiCollapsed` on `<main>`, which narrows the first grid column to a 36 px strip (`[data-ascii-show]`,
  with a warning badge). Its rules sit in `@media (min-width: 761px)`, so phones are unaffected. Folding must
  not refit the map (user decision: one action must not change another part of the app); the e2e
  `collapse` flow checks the zoom stays the same.
- **Phone layout** (`@media (max-width: 760px)` in the `*.module.css` files): one scrolling column with no sideways scroll. The `[data-collapse]` buttons fold the ASCII and map sections (`data-collapsed` on the section); they are hidden on desktop. The desktop layout must not change; the e2e `mobile` flow guards the phone layout.
- **Viewer:** `viewer.ts` handles pan/zoom/fit and pointer routing through `PointerHandler`.
  - A click is a press that moves less than 4 px.
  - `down()` returns true to take the drag (prop moves); otherwise the drag pans.
  - A second finger turns the gesture into a pinch zoom around the fingers' midpoint. A gesture that became a pinch never clicks.

### Export (`src/export/`)
- **No PDF library:** `pdf.ts` is a minimal hand-written PDF writer.
  - It supports JPEG images (DCTDecode), lines, rects and Helvetica text in WinAnsi, so å/ä/ö work and other characters become `?`.
  - Coordinates are in points with the origin at the top-left.
- **Page layout:** `layout.ts` does page math.
  - Battle map: 1 square = 72 pt (1 inch), tiled with an `overlap` option, and the orientation needing fewer pages wins.
  - Handout: fitted to one page.
- **Room battle maps:** `rooms.ts` (pure) picks the rooms marked `RoomStyle.battleMap`, crops each with a 1-square border and plans its pages.
  - `exportRoomMaps` fades everything outside the room (a paper-coloured mask with the room's squares and walls cut out), then reuses `addTiledPages`, the same tiling as the whole-level battle map.
- **GM key:** `key.ts` (pure) turns a level's rooms into sorted entries (`keyEntries`, via `resolveRoom`, so
  room-panel notes win) and lays them out as PDF text lines over pages (`layoutKey`, keeps a room on one page).
  `exportHandout(…, key)` adds the pages after each map page, GM version only.
- **Recommendations:** `recommend.ts` (pure) picks the recommended paper/poster size; the dialog shows a badge and preselects it until the user chooses.
- **Exporters:** `exporters.ts` renders at print resolution (100 px per inch for battle maps, ~200 dpi for handouts, 70 px per square for PNG).
  - Canvases are capped at 60 MP / 16k px per side.

## Coding conventions

- **TypeScript:** strict, with `noUncheckedIndexedAccess` and no unused locals/params.
  - Use `!` only where an index is known to be valid.
  - Prefer `type`-only imports for types.
- **Code style:**
  - Small pure functions.
  - Exported constants in SCREAMING_CASE for tunables.
  - Doc comments (`/** … */`) on exported functions and on any non-obvious line, explaining *why*.
  - Match the existing formatting: 2 spaces, single quotes, semicolons, trailing commas, ~120 columns.
- **Styling** (user preference, strict):
  - **No Tailwind, no shadcn, no CSS-in-JS.** Use plain **CSS Modules** (`*.module.css` next to the component) plus `src/styles/tokens.css` variables (`--color-*`, `--space-*`, `--radius`, `--font-*`).
  - Add new colours and spacings as tokens rather than literals where they're reused.
  - The `[hidden]` attribute is the way to show/hide elements (`display: none !important`).
- **Dependencies:** avoid new runtime ones; the app is deliberately dependency-light (only fonts). Ask the user before adding any.
- **UI copy:** short, plain English. Error messages say what happened and what to do.
- **Determinism:** the same ASCII + styles + props must always give the same image.
- **Accessibility:** buttons are `<button>`, icon buttons get `aria-label`, and toggles set `aria-pressed`.

## Testing

- Tests live in `tests/*.test.ts` (Vitest, node environment) and cover the parser, room styles, props, levels/stairs, PDF/layout and prompt.
- Build ASCII fixtures inline as template strings. Keep them small and aligned. Remember **2 chars = 5 ft** horizontally by default, so room widths in chars must be even multiples to avoid snap warnings.
- The prompt's `EXAMPLE_MAP` is tested to parse with zero warnings, with and without rulers. If you change the legend or the parser, that test protects the AI prompt.
- Browser-only code (canvas, IndexedDB, dialogs, downloads) is covered by `scripts/e2e.mjs`.
  - Its building blocks: `scripts/lib/browser.mjs` (a CDP driver with `eval`, `click`, `fill`, `clickAt`, `drag`, `touchDrag`, `pinch`, `key`, `setFiles` and `screenshot`) and `scripts/lib/server.mjs` (a throwaway Vite server).
  - Flows assert on the saved draft (`localStorage['dungeon-mapgen:draft']`), the DOM and downloaded files.
  - Each flow starts from a fresh app: storage is cleared and the page reloaded.

## Git: commit rules

- Follow **Conventional Commits** (https://www.conventionalcommits.org):
  `<type>(<optional scope>): <summary>`
  - **Types:** `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `style`, `build`, `chore`.
  - **Scopes** follow the source folders: `parser`, `model`, `render`, `export`, `storage`, `app`, `scripts`, plus `docs` and `deps`. The list is enforced by `scripts/commit-msg.mjs`; keep the two in sync.
  - **Summary:** imperative and lower-case, no trailing period, ≤ 120 chars (`MAX_SUBJECT` in `scripts/commit-msg.mjs`); shorter reads better. Examples:
    - `feat(export): add single-page poster PDF`
    - `fix(parser): keep doors that sit on a square corner`
    - `test(parser): update sample snapshot for snapped windows`
  - **Body (optional):** explain *why*. Mention snapshot updates and any user-visible behaviour change.
  - **Breaking changes** (e.g. the project `.json` format, the saved-state shape) get `!` after the type/scope plus a `BREAKING CHANGE:` footer, and must ship with a migration.
- One logical change per commit, with tests in the same commit as the code they cover.
- Only commit or push when the user asks. Never commit `node_modules/`, `dist/` or secrets.
- **Never commit the user's real campaign maps** or text from them. The `pre-commit` hook
  (`scripts/private-check.mjs`) builds its word list at run time from the private folder next to
  the repo (`../dungeon-mapgen-private/`, or `$ASCIIMANCER_PRIVATE`), so the repo never contains
  those words. If it fires, remove the text; never bypass it with `--no-verify`.

## Working with the user

- The user works step by step. Propose the next step and wait for "go". Then build it, verify it (`check`, `e2e`, `shots`) and report what changed and how to try it.
- The user wants repeatable work done by scripts, for speed and token cost. If you repeat a manual chore, turn it into a script (and a row in the table above).
- The user prefers to be interviewed before larger features. Record decisions in SPEC.md.
- Be honest in reports about anything that wasn't verified in a real browser.
- Out of scope for v1 (see SPEC.md "Later"): auto props from keywords, VTT export, a hosted/phone app, visual map editing, a Swedish UI.
