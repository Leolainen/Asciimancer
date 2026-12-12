# Asciimancer

**[▶ Try it in your browser](https://leolainen.github.io/Asciimancer/)**

**ASCII to dungeon map generator.** Sketch it in text, play it on a real map.

Scribble your dungeon with `+`, `-`, `|` and a few letters, and Asciimancer conjures it into a
gorgeous D&D 5e battle map in seconds. Pick hand-drawn ink, stippled old-school ink, weathered
parchment or classic blueprint blue. Dress the rooms with floors, braziers, barrels and treasure
chests, stack whole levels connected by stairs, and print it: full-size battle maps, a single
poster, handouts for your players, or one page for each encounter room.

No ASCII map yet? Asciimancer writes the prompt for you: describe your dungeon, paste the prompt
into your favourite AI chatbot, and paste the map it draws back in.

- **Fast:** change a line of text, see the map redraw instantly.
- **Table-ready:** true 1-inch squares, GM and player versions. Secret rooms, secret doors and
  traps stay off the player map.
- **Yours:** runs entirely in your browser. No account, no server, no upload. Projects autosave,
  and a share link carries a whole project to a co-GM.

## Getting started

```sh
npm install
npm run dev     # open the printed address
npm test        # parser and model tests
npm run build   # static build in dist/
npm run check   # typecheck + tests + build, one line each
npm run verify  # everything a change needs (picks checks from the changed files)
npm run e2e     # UI flows in headless Chromium
npm run shots   # screenshots of every style (GM/player) in .artifacts/shots
npm run samples # check the example maps and redraw their thumbnails
```

Development workflow and conventions (for people and AI agents) are in [AGENTS.md](AGENTS.md).

The full feature spec is in [SPEC.md](SPEC.md).

## Behaviour to know

### Warnings
- Problems with the ASCII (snapped rooms, text outside any room, uneven rulers, stairs to a missing
  level…) are listed under the editor. A warning underlined with dots knows where it is: click it to
  select that line in the editor. If the ASCII panel is folded, it opens first.

### Rooms and styling
- Room styles (floor, walls, indoor/outdoor, label overrides, player visibility) are stored
  by the room's **number**, or its **name** if it has no number. They survive edits to the
  ASCII as long as the room keeps that number/name. Renumbering a room drops its styling.
- **GM notes** in the room panel replace the notes written in the ASCII for that room, one note
  per line. Meant for short notes: the box grows to about 12 lines, then scrolls (drag its corner
  to make it bigger). They show on the GM map with "Show notes", and in the handout's GM key.

### Letters next to wall symbols
- `D`, `S`, `:` and `)` are wall symbols *and* ordinary characters in labels and notes. In a
  wall line they only count when they have no letter right beside them: a door is `--D--` or
  `|`/`D`/`|` with space on both sides, never touching a word.
- So letters in words are never read as doors, even when a word lines up with walls above and
  below it (e.g. the D of a corridor named CORRIDOR sitting where two walls end).
- To be safe, keep text from touching walls, and if a word's letter lines up with a vertical
  wall, shift the word by one character. The AI prompt tells the AI the same.

### Secret doors and traps
- Put **`S`** in a wall line (like `D`) for a secret door, and **`^`** inside a room for a trap
  (`^^` covers two squares).
- GM maps show the wall unbroken with an **S** across it, and a **T** in a square for a trap.
- Player maps and every player export show a plain wall and no trap.

### Levels and stairs
- Each level has its own ASCII map, room styles and props. Levels are numbered by their
  position in the tab bar (1, 2, 3…), and stairs use those numbers.
- `>` leads down to the next level and `<` up to the previous one. `>3` / `<1` lead to a
  specific level. The number is drawn next to the stairs on the map.
- The warning list flags stairs that lead to a level that doesn't exist, and stairs whose
  target level has no stairs leading back.
- Selecting a room with stairs shows a "Down to level N →" button that jumps to that level.
- **Deleting a level renumbers the levels after it.** Explicit targets like `>3` are not
  updated automatically, so check the warnings afterwards.
- Room styles and props belong to their level; room 5 on level 1 and room 5 on level 2 are
  styled separately.

### Props
- **Props stay with their room.** Each prop is saved relative to the room it stands in, so it
  moves along when that room moves in the ASCII. Dragging a prop into another room reattaches
  it there. If its room disappears from the ASCII, the prop stops being drawn but stays saved.
- **Hidden rooms hide their props.** On the player map, props inside a room marked
  "Hide room (secret)" are not drawn.
- **Layering:** rugs always lie under other props; props are drawn on top of walls.
- Deleting a prop can be undone like any other change (see "Undo and redo").

### Example maps

Projects → **New from example…** shows five ready-made maps: an abbey, a cave, a three-storey tower,
a tavern and a boss room set up as a battle map. Picking one opens it as a new project of your own;
your other projects are untouched.

### Saving
- Projects are **saved automatically** in this browser (IndexedDB) as you work. **Projects**
  lists them; open, delete, start a new one, or import/export `.json` files there.
- Browser storage belongs to this browser and this address. Clearing site data deletes the
  projects, and a different browser (or the built app opened from another address) won't see them.
  Export a `.json` to back up or move a project.
- Importing a `.json` always creates a new project; it never overwrites one.

### Share by link
- **Projects → Copy share link** copies a link that holds the whole project: every level, room
  style and prop. Send it to a co-GM or player.
- Opening the link (in any browser) adds the project as a **new project** in that browser. It
  never overwrites anything, and a note at the top says what was opened.
- Nothing is uploaded anywhere: the project is packed into the link itself (after the `#`, which
  browsers never send to a server). A typical map makes a link of about 1,000 characters.
- Very large projects make long links that some chat apps cut off; the dialog warns you, and a
  `.json` file works instead.

### Undo and redo
- **Ctrl+Z** (⌘Z on a Mac) undoes, **Ctrl+Shift+Z** or **Ctrl+Y** (⌘⇧Z) redoes, or use the ↶ ↷
  buttons next to the project name.
- Everything that changes the project can be undone: the ASCII map, props, room styles, levels,
  the style and the project name. Viewing choices (GM/player map, selection, zoom) are not steps.
- A burst of typing, nudging a prop with the arrow keys, or editing a room's text is one step.
  Pause for a second and the next change is a new step.
- Up to 100 steps per project. The history is kept in this browser with the project, so it
  survives a reload and switching projects. It is not part of exported `.json` files.

### Room battle maps
- Tick **"Print a battle map of this room"** in the room panel for each encounter room. Marked
  rooms get a small red crossed-swords badge in the editor (never in exports).
- Export → **Room battle maps PDF** prints each marked room at 1 inch = 5 ft with one square of
  context around it. Neighbouring rooms inside that border are faded so the room stands out.
- A room bigger than one sheet is split over a few pages (same overlap/trim marks as the full
  battle map) rather than shrunk, because miniatures need 1 inch squares. The dialog lists the
  page count per room before you export. **A3 fits far more rooms on one page than A4.**
- Player-map headers show only the room number, not its name. A room hidden from players
  prints as solid rock on the player version (the dialog warns about this).
- The mark is kept when you apply a preset or reset the room.

### Export
- **Image (PNG)**: 70 px per square, for phone and laptop. One file per level.
- **Battle map PDF**: 1 inch = 5 ft. Print at **100 % / actual size**, not "fit to page", and
  check that a grid square measures 1 inch. Pages are named A1, B1… (column letter, row number).
  - *Overlap 1 square*: trim the next page's margin and lay its edge on the dashed line.
  - *Overlap none*: fewer pages; trim along the corner marks and butt the edges together.
- **Poster PDF**: one large page per level, for a print shop (wide-format printer).
  - *Actual size*: the page is exactly the map at 1 inch = 5 ft, no margin. This is the one for
    playing with miniatures. Ask the shop to print at 100 % without scaling.
  - *A0–A3*: the map is scaled down to fit the paper (never up past 1 inch per square). The
    dialog shows the resulting square size and says whether miniatures fit (they need ~25 mm).
  - Rendered at 150 dpi; very large maps get a lower resolution, which the dialog mentions.
- **Handout PDF**: each level fitted to one page (A4, A3 or Letter) with a title.
  - **Add a GM key** (GM version only, off by default) puts a key after each map page: every room's
    number and name, in order, with its GM notes. Rooms without notes are listed too, so the key
    matches the map. A long key continues on more pages; a room is never split between pages.
- **Recommended sizes**: for Room battle maps and Poster PDF the dialog marks a recommended
  size and preselects it until you pick one yourself.
  - Room battle maps: A4 if every marked room fits one A4 page, otherwise A3. Rooms that still
    need several pages say which single sheet would hold them (e.g. "fits on one A2 sheet").
  - Poster: the smallest of A3–A0 that keeps 1 inch squares, else actual size.
  - A whole-level battle map over 12 pages suggests a Poster PDF instead.
- Paper sizes A2, A1 and A0 are listed for paged exports too; they need a print shop.
- Every export can be the GM or the player version. The player version uses the current
  "Player labels" setting; GM exports include notes only if "Show notes" is on.

### ASCII panel (desktop)
- **‹** next to the "ASCII map" heading folds the editor to a thin strip at the left, so the map
  gets the room. Click the strip to bring it back; the text and your place in it are kept.
- While folded, a **⚠ count** on the strip shows if the map has warnings (hover it to read them).
- The map keeps its zoom when the panel folds or opens; use **Fit** to fill the new space.
- The app remembers whether the panel was folded.

### Phones
- On screens up to 760 px wide everything stacks in one scrolling column. The **ASCII map**
  and **Map** sections fold away with a tap on their headings.
- Drag with one finger to pan the map and pinch with two to zoom. **Fit** shows the whole map.
- Tapping a room opens its panel below the map.

### AI prompt
- **AI prompt** gives you a prompt to paste into ChatGPT, Claude or another AI so it writes
  ASCII maps this app can read. It's generated from the same legend the parser uses, and its
  example map is checked by the tests, so it stays in sync with the app.
- It also tells the AI to keep letters away from `D`, `S`, `:` and `)` in wall lines, and not to
  line a word's letters up with vertical walls (see "Letters next to wall symbols").

## License

[MIT](LICENSE). Use, copy, change and share it freely. The bundled fonts (Patrick Hand,
IM Fell English, Cinzel, Roboto Condensed) are under the SIL Open Font License.
