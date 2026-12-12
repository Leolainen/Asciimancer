# PLAN.md: roadmap after v1

The work agreed with the user on 2026-12-07, in the order to build it. Each feature has a
**Status** line. Keep it current: `todo` → `in progress` → `done` (set `done` in the feature's
own commit; `git log` shows which one).

**Start here:** run `npm run plan`. It prints every feature's status and the line range of
the next one, so you can read only that section (`sed -n 'A,Bp' PLAN.md`) instead of this
whole file. Read [AGENTS.md](AGENTS.md) first if you haven't: it has the conventions, the
scripts and the definition of done.

## Ground rules for this plan

- **Asciimancer is a map generator, not a play aid.** The user decided this: no features for
  use *during* a session (no fog of war, no reveal mode, no initiative, no tokens). The user's
  group plays **in person**, so print output matters most, and VTT export is lower priority.
- **One feature per branch of work, one or more conventional commits per feature.** Only commit
  or push when the user asks (see AGENTS.md).
- **Interview first.** Every feature lists *open questions*. Ask the user those before building,
  then write the answers into the feature's *Decisions* and into SPEC.md.
- **Scripts, not hand-work.** The user wants repeatable tasks done by scripts, to be faster and
  cost fewer tokens. For each feature:
  1. Use the existing scripts (`check`, `e2e`, `shots`, `pdf:preview`, `parse`, `rooms`, `plan`).
  2. Write the scripts listed under *Scripts to add* **before** the feature code, and use them
     while building. A script prints one line per step on success and details only on failure,
     like the existing ones.
  3. If you catch yourself repeating a manual step (opening a file to check a value, writing a
     throwaway browser snippet, counting things in output), turn it into a script or an e2e
     flow, and add it to the AGENTS.md command table.
  4. Never write throwaway scripts into the repo root or `/tmp`; scratch goes in `.artifacts/`.
- **Agent tooling (Claude Code):** `.claude/` wires the scripts into Claude Code; it holds no
  logic of its own. **Logic goes in `scripts/`** (so people, CI and other AI tools can run it);
  `.claude/` only decides when to run what:
  - A `SessionStart` hook prints `scripts/agent/session-start.mjs`: git state + `npm run plan`.
    Don't re-read files to find out where the work stands.
  - Skills: `/next-feature` (read one PLAN.md section, ask its open questions, record answers,
    build), `/verify` (`npm run verify`), `/finish-feature` (definition of done, docs, status,
    proposed commit).
  - `settings.json` pre-allows the read-only and checking commands; commit and push always ask.
  - Add to it the same way: write the script in `scripts/` (or `scripts/agent/` if it only makes
    sense for agents), then reference it from a skill or hook.
- **Definition of done** is AGENTS.md's, plus: the feature's *Done when* list is met, its Status
  line is updated, and README "Behaviour to know" describes it for users.

---

### 1. Undo / redo
Status: done

**Decisions (user):** keyboard shortcuts **and** ↶ ↷ toolbar buttons (needed on phones). History
**survives reloads**: stored per project in IndexedDB (not localStorage: size limit, and its
writes block the page), up to 100 steps.

**Why:** prop moves and deletes, room-style changes and "Reset room" can't be taken back.
The ASCII editor only has the browser's own undo, which knows nothing about the rest.

**Open questions:** none expected. Confirm the shortcuts (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z and
Ctrl+Y) and whether toolbar buttons are wanted (suggest: yes, also needed on phones).

**Design:**
- New pure module `src/model/history.ts`: a bounded stack (e.g. 100 steps) of snapshots of the
  *project data* (`levels`, `active`, `themeId`, `playerLabels`, `projectName`). Not view state
  (zoom, selection, open panels).
- Snapshots are cheap: the data is small JSON. Store `structuredClone`d copies.
- **Coalescing:** typing in the ASCII editor or a text field, and dragging a prop, must each make
  *one* undo step, not one per keystroke or pointer move. Push a step at the *start* of a change
  burst; merge changes within ~800 ms that share a "group key" (e.g. `ascii:<levelId>`,
  `prop-drag:<id>`, `room-name:<key>`).
- **Hook point:** `save()` in `src/app/app.ts` is called after every data change (17 call sites).
  Record history there, or in a small `commit(groupKey)` wrapper that calls `save()`. Prefer the
  wrapper, so the group key is explicit at each call site.
- Undo/redo replaces the project data, re-renders, and calls `save()` *without* recording.
- The ASCII textarea: when undo changes `ascii`, set `editor.value` and keep the caret near
  where it was. Our Ctrl+Z handles the textarea too (`preventDefault` stops the browser's native
  undo), so there is only one undo stack and the two can't disagree.
- History is per project and saved in IndexedDB (see Decisions), so it survives reloads and
  project switches.
- Toolbar: ↶ / ↷ icon buttons with `aria-label`s, disabled when there's nothing to undo or redo.

**Scripts to add:** none; extend `scripts/e2e.mjs` with an `undo` flow.

**Tests:**
- Unit (`tests/history.test.ts`): push/undo/redo, the bound, coalescing by group key and time,
  redo cleared by a new change.
- e2e `undo` flow: place a prop → undo removes it → redo restores it; type in the ASCII editor →
  one undo reverts the whole burst; drag a prop → one undo puts it back.

**Done when:** every data-changing action in the UI can be undone and redone, and the e2e flow
passes.

---

### 2. Collapse the ASCII panel on desktop
Status: done

**Why (user request, 2026-12-07):** on desktop the ASCII map column takes a third of the width.
When the user is working on the map itself (styling rooms, placing props), it should fold away
to give the map the room. Phones already fold it vertically (the `[data-collapse]` buttons);
the desktop layout is side by side, so desktop gets a **horizontal** collapse: the column
shrinks to a thin strip at the left edge.

**Decisions (user):**
- The collapsed state **survives reloads** (view state in the draft, like `showPalette`; not part
  of the project or its undo history).
- **Keep the map's zoom** when the panel collapses or expands. No refit: "it is annoying when one
  action affects another part of an application."
- **No keyboard shortcut** for now.

**Design:**
- Desktop only (`min-width: 761px`): the phone layout and its fold buttons stay as they are.
- **Expanded:** a small "‹" collapse button at the right end of the "ASCII map" heading row
  (`aria-label="Hide ASCII map"`, `aria-expanded="true"`).
- **Collapsed:** the column becomes a strip about 36 px wide. It holds a "›" expand button and the
  label "ASCII map" written vertically (`writing-mode: vertical-rl`); clicking anywhere on the
  strip expands it. The textarea, status line and warnings are hidden, not removed, so the
  editor keeps its text, caret and scroll position.
- **Warnings stay visible:** when the map has parser or stairs warnings, the strip shows a
  warning badge with the count (`title` lists them), so collapsing never hides a problem.
- **Layout:** `.main` gets a class toggling `grid-template-columns` from
  `minmax(280px, 34%) 1fr` to `36px 1fr`, and `.withInspector` from `minmax(240px, 28%) 1fr 300px`
  to `36px 1fr 300px`. No animation needed (optional: a short `transition` if it stays smooth;
  the viewer re-renders on resize, so test that it doesn't stutter).
- **State:** `state.asciiCollapsed: boolean` in `ViewState` (saved in the localStorage draft;
  old drafts without it default to expanded). Toggling calls `save()`, which doesn't record an
  undo step, because view state isn't project data.
- Undo that changes the ASCII while the panel is collapsed doesn't expand it.
- Feature 7 (clickable warnings) must expand the panel before jumping to a line.

**Scripts to add:** none; add an e2e flow `collapse`.

**Tests:** e2e `collapse` at 1440 × 900:
- Collapse: the ASCII column is ≤ 40 px wide, the map viewport got wider, the map zoom is
  unchanged, and there is still no sideways scrolling.
- A map with a warning shows the badge on the strip, with the right count.
- Expand: the editor is back with the same text; the state survives a reload.
- At 390 px (phone) the strip and collapse button are hidden and the existing fold buttons work.

**Done when:** the ASCII panel folds to a strip on desktop and back, warnings stay visible when
folded, the choice survives a reload, and the phone layout is unchanged. Check the look with
a screenshot of both states (one image each) before calling it done.

---

### 3. Share by link
Status: done

**Decisions (user):** share the **whole project** (all levels, styles and props). Opening a link
always creates a **new** project; it never overwrites one.

**Why:** the app is hosted on GitHub Pages now. A link is the easiest way to send a map to a
co-GM, with nothing uploaded anywhere.

**Open questions:**
- Share the whole project (all levels, styles, props) or only the current level? (Suggest:
  whole project.)
- Opening a link: import it as a *new* project in the recipient's browser (suggest: yes, never
  overwrite), and show a short "Imported from link" note.

**Design:**
- Encode the project's `.json` (the same `projectToJson` format, so the format stays single) →
  compress with the browser's built-in `CompressionStream('deflate-raw')` → base64url → put it in
  the URL **hash** (`#p=…`). The hash never reaches a server, so the data stays private.
- No new dependency: `CompressionStream`/`DecompressionStream` exist in all current browsers and
  in Node ≥ 18, so the codec is testable in Vitest.
- Pure codec in `src/storage/shareLink.ts`: `encodeProject(data) → string`,
  `decodeProject(hash) → ProjectData` (reuses `projectFromJson` for validation).
- On load, `main.ts`/`app.ts` checks `location.hash`, imports, then clears the hash with
  `history.replaceState` so a reload doesn't import twice.
- UI: a "Copy share link" button in the Projects dialog. Warn when the link is very long
  (> 8 000 chars; some chat apps cut long links) and suggest the `.json` file instead.

**Scripts to add:**
- `npm run link -- <project.json | map.txt>`: prints the share link's length and compression
  ratio, and checks the round trip (decode(encode(x)) equals x). Use it to check real map sizes
  instead of reasoning about them; e.g. try a large real map from the user's private folder
  (`../dungeon-mapgen-private/`, next to the repo) locally. Never commit anything from it.

**Tests:** unit round trip (å/ä/ö, multiple levels, props), corrupt or foreign hashes give a
readable error; e2e flow: copy the link, open it in a fresh page, the project appears.

**Done when:** a link opened in another browser recreates the project exactly.

---

### 4. Secret doors and traps
Status: done

**Decisions (user):** `S` = secret door (in a wall line, like `D`), `^` = trap (inside a room). GM
map: a secret door is the wall drawn unbroken with a small **S** across it; a trap is a **T in a
square**. Player map: secret doors are plain wall, traps are hidden.

**Why:** secret doors are a dungeon staple, and the legend has no symbol for one. Traps are the
other common GM-only marking.

**Open questions:**
- Symbols. Suggest `S` for a secret door (in a wall line, like `D`) and `^` for a trap (inside a
  room). Check they don't clash with labels: `S` in a capitalised label sitting on a wall
  corner is the same risk as `D`, which the run-end trimming already handles.
- GM map drawing: secret door as a door with an "S" mark? Trap as a small ⚠ or a classic "T"
  square?
- Player map: secret door drawn as plain wall (suggest: yes, always), traps hidden (yes).

**Design:**
- Legend first (`src/parser/legend.ts`): add both entries. That automatically updates the AI
  prompt, whose example-map test then protects the parser.
- Parser: `S` becomes a new `Edge.Secret` kind (check the "higher wins" merge order: a secret
  door should beat a wall but lose to a real door?). `^` becomes a feature (`kind: 'trap'`),
  like trees.
- Render: per-theme drawing in `render/walls.ts` / features. `hideRooms`-style player
  transform: `Edge.Secret` → `Edge.Wall`, traps removed. Keep this in one function next to
  `hideRooms` in `render/geometry.ts`, so every exporter gets it for free.
- VTT export (feature 9) will map secret doors to its secret-door type.

**Scripts to add:** none; `npm run parse` and `npm run shots` cover it. Add a small fixture
`tests/fixtures/secrets.txt` and render it with `npm run shots -- --ascii tests/fixtures/secrets.txt`.

**Tests:** parser (edge kind, the label `S` that must not become a door, feature placement),
player transform (no secret or trap visible), prompt example still parses with zero warnings,
`shots` checked by eye in all three themes and both modes.

**Done when:** GM maps show secret doors and traps, player maps and exports never do.

---

### 5. GM key in the handout PDF (optional)
Status: done

**Why:** a printed cheat sheet that matches the map: each room's number, name and GM notes.

**Decisions (user):**
- It must be **optional**: a checkbox in the export dialog, off by default.
- **List every room**, including rooms without notes (number and name only), so the key matches the map.
- **Handout only**, not room battle maps.
- The notes come from the room panel's **GM notes** textarea (`resolveRoom().notes`). That textarea
  replaces the ASCII notes once edited; untouched rooms fall back to the ASCII notes. The ASCII can't hold
  much text, so the textarea is where real notes live.

**Design:**
- Only offered for the **GM** version (never the player handout: notes are secret).
- Pure layout in `src/export/key.ts`: rooms sorted by number then name → text lines, wrapped to
  the page width, split over as many pages as needed. Unit-testable without canvas.
- `exportHandout` appends the key pages after each level's map page. The PDF writer uses
  Helvetica WinAnsi: å/ä/ö work, other characters become `?` (see AGENTS.md); test with notes
  containing å/ä/ö.

**Scripts to add:** none; check output with `npm run e2e -- --only export --keep` and
`npm run pdf:preview -- .artifacts/e2e/downloads/<file>.pdf`.

**Tests:** unit for wrapping and page breaks (a long note list spans pages); e2e export case with
the option on (page count = map pages + key pages) and off (unchanged).

**Done when:** the checkbox adds readable key pages to the GM handout, and nothing changes when
it's off.

---

### 6. Works offline, installable
Status: later (user decision 2026-12-09: a luxury, do it last)

**Why:** usable at the table without wifi, and from the phone's home screen.

**Open questions:** an app icon. Suggest a simple generated one (a stylised map tile in the
accent colour) unless the user has art.

**Design:**
- Web app manifest (`public/manifest.webmanifest`: name, short name "Asciimancer", icons,
  `display: standalone`, theme colour from `tokens.css`).
- A small hand-written service worker (`public/sw.js`, no Workbox: keep it dependency-free).
  Cache-first for the built assets, network-first for `index.html`. Include the build hash in
  the cache name, so a new deploy replaces the old cache.
- The Vite build has hashed asset names: generate the list of files to pre-cache at build time
  (a tiny Vite plugin in `vite.config.ts` that writes the list into `sw.js`), so it can't drift.
- Register the service worker only in production builds (not in dev or e2e servers, where it
  would cache stale code).
- Keep `base: './'`: all paths in the manifest and service worker must be relative, since Pages
  serves the app from `/Asciimancer/`.

**Scripts to add:**
- `npm run preview:pages`: builds, serves `dist/` from a `/Asciimancer/` subfolder (like GitHub
  Pages) and prints the URL. Use it for every check of the built app instead of hand-serving.
- An e2e flow `offline` that runs against that production build: load once, go offline (CDP
  `Network.emulateNetworkConditions`), reload, and the app still works. Since this needs the
  production build, give e2e a `--prod` option rather than a separate script.

**Tests:** the `offline` e2e flow; manifest is valid JSON with the icon files present (unit
test reading `public/`).

**Done when:** after one visit the app loads and exports with the network off, and browsers offer
to install it.

---

### 7. Clickable warnings
Status: done

**Why:** parser warnings say what's wrong but not where. Clicking one should jump to the line in
the ASCII editor.

**Design:**
- Warnings are plain strings today (`warnings.push('…')` in `parser/parse.ts`, `text.ts`,
  `ruler.ts`). Change them to `{ message: string; line?: number; col?: number }` (line and col
  0-based in the *original* text, including ruler lines). Snap warnings can point at the wall
  run; room warnings at the label.
- This changes `MapModel.warnings`, so update every consumer: the app's warning list, level
  stairs warnings (`model/project.ts`), `scripts/debug-parse.ts`, and tests (`m.warnings`
  assertions; most compare to `[]` and keep working).
- In the app, a warning with a line becomes a button: it selects that line in the textarea,
  scrolls it into view and focuses it. Unfold the ASCII section first (phones), and expand the
  collapsed ASCII panel first (desktop, feature 2).

**Scripts to add:** none; `npm run parse` should print `line:col` for each warning (update it).

**Tests:** parser unit tests check line numbers for a few warning kinds; e2e: paste a map with a
bad ruler, click the warning, the caret is on that line.

**Done when:** every warning that has a position is clickable and lands on the right line.

---

### 8. Example maps
Status: done

**Why:** new users shouldn't face an empty editor. A few good samples also show off the format.

**Open questions:** which maps? Suggest four: the current abbey (`tests/fixtures/sample.txt`), a
natural cave (organic walls approximated with corners), a three-storey tower (shows levels and
stairs), a tavern (shows props and room styles). All original and generic: **never** the user's
campaign maps.

**Design:**
- Samples live in `src/samples/` as `.json` project files (so they can include styles and props),
  plus a `samples/index.ts` listing name, description and thumbnail.
- Projects dialog: "New from example…" shows the list; choosing one creates a new project
  (never overwrites).
- Thumbnails: small PNGs generated by a script, not by hand.

**Scripts to add:**
- `npm run samples`: parses every sample (fails on any warning), renders a thumbnail for each
  into `src/samples/thumbs/` via the existing render page, and prints one line per sample with
  its size and room count. Run it after editing any sample.

**Tests:** a unit test that every sample parses with zero warnings and passes `projectFromJson`;
e2e: create a project from an example and check its name and level count.

**Done when:** the four examples open as new projects and look good in all three themes.

**Decided:** five examples: the four above plus a boss room (one big encounter room marked as a
battle map, with a secret vault and a trap). Each has its own drawing style (abbey ink, cave and
boss stippled ink, tower classic blue, tavern parchment). Thumbnails are WebP (240×180 at 2×).
The cave is blockier than a hand-drawn cave: bumps narrower than 30 ft read as openings and
become separate rooms, so cave walls step in 35 ft+ chunks.

---

### 9. Export for virtual tabletops (Universal VTT)
Status: todo

**Why:** lets the map be used in Foundry VTT, Roll20 (via importers), Owlbear Rodeo, and so on,
with walls, doors and windows already in place. Lower priority: the user's group plays in
person.

**Open questions:** none needed to start. Confirm whether to include light sources (braziers,
campfires) as lights (suggest: yes, they're props we already know).

**Design:**
- Format: `.dd2vtt` / `.uvtt` (Universal VTT, JSON): `resolution` (map origin, size in squares,
  `pixels_per_grid`), `line_of_sight` (wall polylines), `portals` (doors and windows: position,
  bounds, rotation, `closed`, `freestanding`), `lights`, and `image` (base64 PNG of the map).
- Pure converter `src/export/uvtt.ts`: `MapModel` (+ props) → the JSON minus the image. It works
  in squares, which is what the format wants. Walls come from `vEdges`/`hEdges`, merged into
  long polylines; doors and windows become portals; drapes don't block sight; secret doors
  (feature 4) become walls in player exports.
- The exporter adds the image using the existing PNG export (GM or player version), so the
  picture matches.
- Export dialog: a new "VTT file (.dd2vtt)" format.

**Scripts to add:**
- `npm run vtt -- <map.txt> [--out file.dd2vtt]`: writes the file and prints wall, portal and
  light counts, plus a validation of the structure (required keys, all coordinates inside the
  map). It also renders a debug PNG (map image with walls and portals drawn on top) into
  `.artifacts/vtt/` so the result can be checked by eye with one image.

**Tests:** unit tests on the sample dungeon (counts of portals match doors + windows, walls
merged into the expected number of polylines, all coordinates in range); e2e export case
downloads a `.dd2vtt` and checks that it's valid JSON with an image.

**Done when:** the file imports into Foundry VTT (with the Universal Battlemap Importer module)
with walls and doors where they belong. This can't be checked automatically: ask the user to try
it, and say so in the report.

---

### 10. Props from keywords
Status: todo

**Why:** a note like "barrels" could place barrels automatically. In SPEC.md's "Later" list.
Lowest priority: guesses are often wrong, and placing props by hand is quick.

**Open questions:** automatic on every parse, or a button ("Suggest props") that the user
applies? (Suggest: a button, so nothing appears unexpectedly and it can be undone as one step.)
Swedish keywords too (the user's maps use Swedish)? (Suggest: yes, English and Swedish lists.)

**Design:**
- Pure `src/model/keywords.ts`: a keyword table (word stems → prop kind, e.g. `barrel|tunn` →
  barrel), and `suggestProps(room, existingProps) → Prop[]` that places a few props along the
  walls of the room without overlapping existing ones (deterministic: seeded, like rendering).
- UI: a "Suggest props" button in the room panel and for the whole level; one undo step
  (feature 1).

**Scripts to add:**
- `npm run keywords -- <map.txt>`: dry run that prints, per room, which keywords matched and which
  props would be placed, and renders the result to `.artifacts/keywords.png`. Tune the keyword
  table with this, not by trial in the browser.

**Tests:** unit tests for matching (English and Swedish, plurals) and placement (inside the room,
no overlaps, deterministic).

**Done when:** the button places sensible props for the sample dungeon's notes, and one undo
removes them.

---

## Not doing

- **Play-time features** (reveal / fog of war, initiative, tokens, a "present" mode): out of
  scope by the user's decision. Asciimancer stays a map generator.
