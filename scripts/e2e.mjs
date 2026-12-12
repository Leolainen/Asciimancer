// End-to-end UI flows in headless Chromium against a throwaway Vite server.
// Usage: npm run e2e [-- --only props,export] [--keep]   (--keep: leave downloads in .artifacts/e2e)
// Prints one line per flow; on failure also the reason and a screenshot path. Exit code 1 on failure.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launch, sleep } from './lib/browser.mjs';
import { ROOT, startServer } from './lib/server.mjs';

const OUT = resolve(ROOT, '.artifacts/e2e');
const DL = join(OUT, 'downloads');
const only = (() => {
  const i = process.argv.indexOf('--only');
  return i >= 0 ? process.argv[i + 1].split(',') : null;
})();

/** Small map for export flows (default scale; all sizes multiples of 5 ft). */
const SMALL_MAP = `+-------------------+---------------+
|1 GUARD ROOM       |2 ARMOURY      |
|                   |               :
|  guards play dice )               |
|                   |               |
+-------D-----------+---    --------+
|3 GREAT HALL                       |
|                                   |
:    *         ( o )        >       |
|                                   |
+-----------------------------------+`;

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}
const eq = (a, b, what) => assert(JSON.stringify(a) === JSON.stringify(b), `${what}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);

// ---------------------------------------------------------------- page helpers (app-specific)
function app(page) {
  const h = {
    draft: () => page.eval(`JSON.parse(localStorage.getItem('dungeon-mapgen:draft') || '{}')`),
    /** Fresh app: no draft, no projects. */
    async reset(url) {
      await page.goto(url, 500);
      await page.eval(`(async () => { localStorage.clear(); await new Promise(r => { const q = indexedDB.deleteDatabase('dungeon-mapgen'); q.onsuccess = q.onerror = q.onblocked = r; }); })()`);
      await page.reload();
      await page.waitFor('window.__dmg && document.querySelector("canvas[data-map]")');
    },
    async roomPoint(key) {
      const p = await page.eval(`window.__dmg.roomPoint(${JSON.stringify(key)})`);
      assert(p, `room ${key} not found`);
      return p;
    },
    point: (x, y) => page.eval(`window.__dmg.point(${x}, ${y})`),
    async clickRoom(key) {
      const p = await h.roomPoint(key);
      await page.clickAt(p.x, p.y);
      await sleep(250);
    },
    panelTitle: () => page.eval(`document.querySelector('[data-inspector]:not([hidden]) h2')?.textContent ?? null`),
    async setAscii(text) {
      await page.fill('[data-ascii]', text);
      await sleep(500); // editor debounce
    },
    radio: (name, value) => page.fill(`dialog input[name="${name}"][value="${value}"]`, true),
    dialogText: (sel) => page.eval(`document.querySelector('dialog ${sel}')?.innerText ?? null`),
    async exportAndWait() {
      await page.eval(`document.querySelector('dialog [data-status]').textContent = ''`);
      await page.click('dialog [data-go]');
      await page.waitFor(`/^(Done|Export failed)/.test(document.querySelector('dialog [data-status]')?.textContent ?? '')`, 90000);
      const status = await h.dialogText('[data-status]');
      assert(status.startsWith('Done'), status);
    },
  };
  return h;
}

/** Waits for a finished download whose name matches, returns its bytes. */
async function download(match) {
  for (let i = 0; i < 100; i++) {
    const f = existsSync(DL) ? readdirSync(DL).find((n) => match.test(n) && !n.endsWith('.crdownload')) : null;
    if (f) return { name: f, bytes: readFileSync(join(DL, f)) };
    await sleep(150);
  }
  throw new Error(`No download matching ${match}`);
}
const pdfPages = (bytes) => (bytes.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;
const isPdf = (bytes) => bytes.subarray(0, 8).toString('latin1') === '%PDF-1.4' && bytes.toString('latin1').trimEnd().endsWith('%%EOF');

// ---------------------------------------------------------------- flows
const flows = {
  async rooms(page, a) {
    const squarePx = async () => (await a.point(1, 0)).x - (await a.point(0, 0)).x;
    const zoom = await squarePx();
    await a.clickRoom('05');
    await sleep(200);
    eq(Math.round(await squarePx()), Math.round(zoom), 'map zoom unchanged when the panel opens');
    eq(await a.panelTitle(), '05 · CLOISTER', 'room panel title');
    await page.click('[data-preset="garden"]');
    eq((await a.draft()).levels[0].roomStyles['05']?.preset, 'garden', 'preset saved');
    await page.fill('[data-battle]', true);
    eq((await a.draft()).levels[0].roomStyles['05']?.battleMap, true, 'battle-map mark saved');
    await page.click('[data-reset]');
    eq((await a.draft()).levels[0].roomStyles['05'], { battleMap: true }, 'reset keeps only the mark');
    await page.key('Escape', { vk: 27 });
    eq(await a.panelTitle(), null, 'panel closed by Esc');
  },

  async props(page, a) {
    await page.click('[data-palette] button[aria-label="Barrel"]');
    const c = await a.roomPoint('05');
    await page.clickAt(c.x, c.y);
    let d = await a.draft();
    eq(d.levels[0].props.length, 1, 'placed props');
    eq(d.levels[0].props[0].room, '05', 'prop attached to room');
    const before = { x: d.levels[0].props[0].x, y: d.levels[0].props[0].y };
    // The prop panel opened and resized the viewport: look the prop up again.
    const from = await page.eval(`window.__dmg.propPoint(${JSON.stringify(d.levels[0].props[0].id)})`);
    const square = (await a.point(1, 0)).x - (await a.point(0, 0)).x;
    await page.drag(from, { x: from.x + 3 * square, y: from.y });
    d = await a.draft();
    eq(d.levels[0].props[0].x - before.x, 3, 'dragged 3 squares');
    await page.key('r', { code: 'KeyR', vk: 82 });
    eq((await a.draft()).levels[0].props[0].rot, 90, 'R rotates');
    await page.key('d', { code: 'KeyD', vk: 68, modifiers: 2 });
    eq((await a.draft()).levels[0].props.length, 2, 'Ctrl+D duplicates');
    await page.key('Delete', { vk: 46 });
    d = await a.draft();
    eq([d.levels[0].props.length, d.selectedProp], [1, null], 'Delete removes the selected prop');
  },

  async levels(page, a) {
    await page.click('[data-add]');
    eq((await a.draft()).levels.length, 2, 'levels after add');
    const warnings = await page.eval(`[...document.querySelectorAll('[data-warnings] li')].map(l => l.textContent)`);
    assert(warnings.some((w) => /no stairs back/.test(w)), `expected a one-way stairs warning, got ${JSON.stringify(warnings)}`);
    await a.clickRoom('1');
    eq(await page.eval(`[...document.querySelectorAll('[data-goto]')].map(b => b.textContent.trim())`), ['↑ Up to level 1 →'], 'stairs button');
    await page.click('[data-goto]');
    eq((await a.draft()).active, 0, 'jumped to level 1');
    await page.eval(`document.querySelector('[data-select="0"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
    await page.eval(`(() => { const i = document.querySelector('[data-levels] input'); i.value = 'Old Abbey'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`);
    await sleep(200);
    eq((await a.draft()).levels.map((l) => l.name), ['Old Abbey', 'Level 2'], 'renamed level');
  },

  async migration(page, a, url) {
    const old = { ascii: SMALL_MAP, roomStyles: { 1: { floor: 'wood' } }, props: [{ id: 'x', kind: 'crate', room: '1', x: 1, y: 1, rot: 0 }] };
    await page.eval(`localStorage.setItem('dungeon-mapgen:draft', ${JSON.stringify(JSON.stringify(old))})`);
    await page.reload();
    const d = await a.draft();
    eq(d.levels?.length, 1, 'migrated into one level');
    eq([d.levels[0].roomStyles, d.levels[0].props.length, 'ascii' in d], [{ 1: { floor: 'wood' } }, 1, false], 'migrated data');
    assert(d.projectId, 'migrated draft got a project id');
    void url;
  },

  async projects(page, a) {
    await page.fill('[data-project-name]', 'Old Abbey');
    await sleep(900); // autosave debounce
    await page.click('[data-projects]');
    await page.waitFor(`document.querySelector('dialog [data-list]') && !document.querySelector('dialog [data-list]').textContent.includes('Loading')`);
    await page.click('dialog [data-export]');
    const json = JSON.parse((await download(/^old-abbey\.json$/)).bytes.toString('utf8'));
    eq([json.format, json.name, json.levels.length], ['dungeon-mapgen', 'Old Abbey', 1], 'exported json');
    await page.click('dialog [data-new]');
    await sleep(500);
    eq(await page.eval(`document.querySelector('[data-project-name]').value`), 'Untitled dungeon', 'new project');
    await page.click('[data-projects]');
    await page.waitFor(`document.querySelectorAll('dialog [data-open]').length === 1`);
    await page.click('dialog [data-open]');
    await sleep(700);
    eq(await page.eval(`document.querySelector('[data-project-name]').value`), 'Old Abbey', 'reopened project');
    await page.click('[data-projects]');
    await page.waitFor(`document.querySelector('dialog [data-file]')`);
    await page.setFiles('dialog [data-file]', [join(DL, 'old-abbey.json')]);
    await sleep(800);
    await page.click('[data-projects]');
    await page.waitFor(`document.querySelectorAll('dialog li').length === 3`, 5000);
    await page.click('dialog [data-dialog-close]');
  },

  async export(page, a) {
    await a.setAscii(SMALL_MAP);
    // 2 ARMOURY is 40 × 25 ft: with its border it just fits one A4 page.
    await a.clickRoom('2');
    await page.fill('[data-battle]', true);
    // GM notes for the key; the box grows with the text (and stops growing at its cap).
    const notesHeight = () => page.eval(`document.querySelector('textarea[data-notes]').getBoundingClientRect().height`);
    const before = await notesHeight();
    await page.fill('textarea[data-notes]', 'rack of halberds\nlocked chest, key with the sergeant\none\ntwo\nthree');
    const grown = await notesHeight();
    assert(grown > before + 20, `notes box grows with text (${before} → ${grown})`);
    await page.fill('textarea[data-notes]', Array.from({ length: 40 }, (_, i) => `line ${i}`).join('\n'));
    assert((await notesHeight()) < 400, 'notes box stops growing at its cap');
    await page.fill('textarea[data-notes]', 'rack of halberds\nlocked chest, key with the sergeant');
    await page.key('Escape', { vk: 27 });
    await page.click('[data-export]');
    const cases = [
      ['png', {}, /-player\.png$|-gm\.png$/, null],
      ['rooms', { paper: 'a4' }, /-rooms-gm\.pdf$/, 1],
      ['battle', { paper: 'a4', overlap: '0' }, /-battlemap-gm\.pdf$/, null],
      ['poster', { poster: 'actual' }, /-poster-actual-gm\.pdf$/, 1],
      ['handout', { paper: 'a4' }, /-handout-gm\.pdf$/, 1],
    ];
    for (const [kind, opts, file, pages] of cases) {
      await a.radio('kind', kind);
      for (const [k, v] of Object.entries(opts)) await a.radio(k, v);
      if (kind === 'rooms') {
        const rec = await page.eval(`[...document.querySelectorAll('dialog [data-rec]')].filter(b => !b.hidden).map(b => b.dataset.rec)`);
        eq(rec, ['paper:a4'], 'recommended paper for a small room');
      }
      await a.exportAndWait();
      const { bytes } = await download(file);
      if (kind === 'png') assert(bytes.subarray(1, 4).toString() === 'PNG', 'png signature');
      else {
        assert(isPdf(bytes), `${kind}: not a well-formed PDF`);
        if (pages) eq(pdfPages(bytes), pages, `${kind} pages`);
      }
    }
    // GM key: offered for the GM handout only; adds a key page with every room and its notes.
    const keyShown = () => page.eval(`!document.querySelector('dialog [data-key-field]').hidden`);
    eq(await keyShown(), true, 'key offered for the GM handout');
    await page.fill('dialog [data-key]', true);
    assert((await page.eval(`document.querySelector('dialog [data-plan]').textContent`)).includes('1 key page'), 'plan counts the key page');
    await a.exportAndWait();
    const keyed = (await download(/-handout-gm\.pdf$/)).bytes;
    eq(pdfPages(keyed), 2, 'handout + key pages');
    const text = keyed.toString('latin1');
    for (const t of ['GM key', '1 GUARD ROOM', '2 ARMOURY', '3 GREAT HALL', 'locked chest, key with the sergeant', 'guards play dice'])
      assert(text.includes(t), `key contains "${t}"`);
    await a.radio('mode', 'player');
    eq(await keyShown(), false, 'no key for the player handout');
    await a.exportAndWait();
    const player = (await download(/-handout-player\.pdf$/)).bytes;
    eq(pdfPages(player), 1, 'player handout has no key, even with the box ticked');
    assert(!player.toString('latin1').includes('locked chest'), 'player handout has no notes');
    await a.radio('kind', 'battle');
    eq(await keyShown(), false, 'no key for other formats');
    await page.click('dialog [data-dialog-close]');
  },

  async undo(page, a) {
    const steps = () => page.eval('window.__dmg.history()');
    const disabled = () => page.eval(`[document.querySelector('[data-undo]').disabled, document.querySelector('[data-redo]').disabled]`);
    // CDP modifiers: 2 = Ctrl, 8 = Shift.
    const undoKey = () => page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2 });
    const redoKey = () => page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2 | 8 });
    eq([await steps(), await disabled()], [{ undo: 0, redo: 0 }, [true, true]], 'fresh project: nothing to undo');

    // View changes are not undo steps.
    await page.click('[data-mode] [data-value="player"]');
    await page.click('[data-mode] [data-value="gm"]');
    eq(await steps(), { undo: 0, redo: 0 }, 'switching GM/player is not a step');

    // Place a prop, undo, redo.
    await page.click('[data-palette] button[aria-label="Barrel"]');
    const c = await a.roomPoint('05');
    await page.clickAt(c.x, c.y); // placing a prop puts the tool down
    eq([(await a.draft()).levels[0].props.length, await disabled()], [1, [false, true]], 'placed a prop');
    await page.key('Escape', { vk: 27 });
    await undoKey();
    eq((await a.draft()).levels[0].props.length, 0, 'Ctrl+Z removes the prop');
    await redoKey();
    eq((await a.draft()).levels[0].props.length, 1, 'Ctrl+Shift+Z puts it back');

    // A drag is one step. The prop is not selected, so this also checks that the panel opening on
    // selection doesn't move the map under the pointer mid-drag.
    const d = await a.draft();
    const prop = d.levels[0].props[0];
    const from = await page.eval(`window.__dmg.propPoint(${JSON.stringify(prop.id)})`);
    const square = (await a.point(1, 0)).x - (await a.point(0, 0)).x;
    await page.drag(from, { x: from.x + 3 * square, y: from.y });
    eq((await a.draft()).levels[0].props[0].x - prop.x, 3, 'dragged 3 squares');
    await page.key('Escape', { vk: 27 });
    await undoKey();
    eq((await a.draft()).levels[0].props[0].x, prop.x, 'one undo puts the dragged prop back');

    // Typing in the ASCII editor: a burst is one step, even across the editor's save debounce.
    const before = (await a.draft()).levels[0].ascii;
    await page.eval(`document.querySelector('[data-ascii]').focus(); document.querySelector('[data-ascii]').setSelectionRange(0, 0)`);
    for (const ch of 'abc') {
      await page.send('Input.insertText', { text: ch });
      await sleep(400); // longer than the 250 ms save debounce, shorter than the 1 s merge window
    }
    await sleep(300);
    eq((await a.draft()).levels[0].ascii, `abc${before}`, 'typed');
    await undoKey(); // focus is in the editor: our undo, not the browser's
    eq([(await a.draft()).levels[0].ascii, await page.eval(`document.querySelector('[data-ascii]').value === window.__dmg.state.levels[0].ascii`)], [before, true], 'one undo reverts the whole typing burst');

    // The toolbar buttons (phones have no shortcuts).
    await page.eval('document.activeElement.blur()');
    await page.click('[data-redo]');
    eq((await a.draft()).levels[0].ascii, `abc${before}`, 'redo button');
    await page.click('[data-undo]');
    eq((await a.draft()).levels[0].ascii, before, 'undo button');

    // History survives a reload.
    const kept = await steps();
    await sleep(1300); // history is written to IndexedDB 1 s after a change
    await page.reload();
    await page.waitFor('window.__dmg && document.querySelector("canvas[data-map]")');
    await sleep(300);
    eq(await steps(), kept, 'history kept across a reload');
    await page.click('[data-undo]');
    eq((await a.draft()).levels[0].props.length, 0, 'undo after reload removes the prop');
  },

  async share(page, a, url) {
    // The sender: a named project with a prop.
    await page.fill('[data-project-name]', 'Shared Abbey');
    await page.click('[data-palette] button[aria-label="Barrel"]');
    const c = await a.roomPoint('05');
    await page.clickAt(c.x, c.y);
    await sleep(900); // autosave
    const sender = await a.draft();
    await page.click('[data-projects]');
    await page.click('dialog [data-share]');
    await page.waitFor(`!document.querySelector('dialog [data-share-link]').hidden`);
    const link = await page.eval(`document.querySelector('dialog [data-share-link]').value`);
    assert(link.startsWith(`${url.replace(/\/$/, '')}/#p=`), `share link format: ${link.slice(0, 60)}…`);
    assert(/copied|Copy the link/.test(await a.dialogText('[data-share-status]')), 'share status shown');
    await page.click('dialog [data-dialog-close]');

    const notice = () => page.eval(`(() => { const n = document.querySelector('[data-notice]'); return n.hidden ? null : n.textContent.trim(); })()`);
    const projectCount = () =>
      page.eval(`new Promise(r => { const q = indexedDB.open('dungeon-mapgen'); q.onsuccess = () => { const t = q.result.transaction('projects').objectStore('projects').count(); t.onsuccess = () => { r(t.result); q.result.close(); }; }; })`);
    const checkImported = async (what) => {
      await page.waitFor(`!document.querySelector('[data-notice]').hidden`, 10000);
      assert((await notice()).startsWith('Opened the shared project "Shared Abbey"'), `${what}: notice: ${await notice()}`);
      const d = await a.draft();
      eq([d.projectName, d.levels.length, d.levels[0].props.length, d.levels[0].ascii === sender.levels[0].ascii], ['Shared Abbey', 1, 1, true], `${what}: imported project`);
      assert(d.projectId !== sender.projectId, `${what}: imported as a new project`);
      eq(await page.eval('location.hash'), '', `${what}: hash cleared`);
    };

    // 1. Pasted into the tab that is already open (only the hash changes: no reload).
    await page.eval(`location.hash = ${JSON.stringify(link.slice(link.indexOf('#')))}`);
    await checkImported('same tab');
    eq(await projectCount(), 2, 'sender project kept, shared one added');
    await page.reload();
    await sleep(500);
    eq(await projectCount(), 2, 'a reload does not import it again');

    // 2. Opened in a fresh browser (no projects yet): a full page load.
    await page.eval(`(async () => { localStorage.clear(); await new Promise(r => { const q = indexedDB.deleteDatabase('dungeon-mapgen'); q.onsuccess = q.onerror = q.onblocked = r; }); })()`);
    await page.goto('about:blank', 100);
    await page.goto(link, 1500);
    await checkImported('fresh browser');

    // 3. A damaged link explains itself and changes nothing.
    const before = (await a.draft()).projectId;
    await page.eval(`location.hash = '#p=AAAA'`);
    await page.waitFor(`!document.querySelector('[data-notice]').hidden && /Couldn't open/.test(document.querySelector('[data-notice]').textContent)`, 5000);
    assert(/damaged or incomplete/.test(await notice()), `damaged-link notice: ${await notice()}`);
    eq((await a.draft()).projectId, before, 'a damaged link leaves the open project alone');
    await page.click('[data-notice-close]');
    eq(await notice(), null, 'notice dismissed');
  },

  async examples(page, a) {
    await page.fill('[data-project-name]', 'My map');
    await sleep(900); // autosave debounce
    await page.click('[data-projects]');
    await page.waitFor(`document.querySelector('dialog [data-examples]')`);
    await page.click('dialog [data-examples]');
    await page.waitFor(`document.querySelectorAll('dialog [data-example]').length === 5`);
    // Every thumbnail loads.
    await page.waitFor(`[...document.querySelectorAll('dialog [data-example] img')].every(i => i.complete && i.naturalWidth > 0)`, 8000);
    const box = await page.eval(`(() => { const r = document.querySelector('dialog[open]').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`);
    await page.screenshot(join(OUT, 'examples.png'), box);
    await page.click('dialog [data-example="tower"]');
    await sleep(800);
    eq(await page.eval(`document.querySelector('[data-project-name]').value`), "The Wizard's Tower", 'example opened');
    const d = await a.draft();
    eq([d.levels.length, d.themeId], [3, 'classic-blue'], 'example levels and style');
    assert(/Opened the example/.test(await page.eval(`document.querySelector('[data-notice]')?.textContent ?? ''`)), 'notice says what opened');
    // The old project is still there.
    await page.click('[data-projects]');
    await page.waitFor(`document.querySelectorAll('dialog [data-open]').length === 1`);
    eq(await page.eval(`document.querySelector('dialog [data-list]').textContent.includes('My map')`), true, 'own project kept');
    await page.click('dialog [data-dialog-close]');
  },

  async warnings(page, a) {
    // Stray text on line 8 (0-based 7) of a map whose room 1 also snaps (its label is on line 2).
    const map = ['+------------+', '|1 HALL      |', '|            |', '+------------+', '', '', '', '   lost words'].join('\n');
    await a.setAscii(map);
    const items = await page.eval(
      `[...document.querySelectorAll('[data-warnings] li')].map(l => ({ text: l.textContent, link: !!l.querySelector('[data-warning]') }))`,
    );
    assert(items.length >= 2, `expected two warnings, got ${JSON.stringify(items)}`);
    assert(items.every((w) => w.link), `every positioned warning is clickable: ${JSON.stringify(items)}`);
    // Fold the panel first: clicking a warning (via the strip it is still in the DOM) must unfold it.
    await page.click('[data-ascii-hide]');
    await sleep(200);
    await page.eval(`[...document.querySelectorAll('[data-warning]')].find(b => /outside any room/.test(b.textContent)).click()`);
    await sleep(200);
    const sel = await page.eval(`(() => { const e = document.querySelector('[data-ascii]');
      return { focused: document.activeElement === e, text: e.value.slice(e.selectionStart, e.selectionEnd),
               open: document.querySelector('[data-ascii-panel]').getBoundingClientRect().width > 200 }; })()`);
    eq(sel, { focused: true, text: '   lost words', open: true }, 'warning selects its line in an unfolded editor');
    await page.eval(`[...document.querySelectorAll('[data-warning]')].find(b => /Snapped/.test(b.textContent)).click()`);
    await sleep(100);
    eq(
      await page.eval(`(() => { const e = document.querySelector('[data-ascii]'); return e.value.slice(e.selectionStart, e.selectionEnd); })()`),
      '|1 HALL      |',
      'snap warning selects the label line',
    );
    // For a look with --keep: the editor with its clickable warnings.
    const box = await page.eval(`(() => { const r = document.querySelector('[data-ascii-panel]').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`);
    await page.screenshot(join(OUT, 'warnings.png'), box);
  },

  async collapse(page, a) {
    const width = (sel) => page.eval(`Math.round(document.querySelector('${sel}').getBoundingClientRect().width)`);
    const panel = '[data-ascii-panel]';
    const map = 'canvas[data-map]';
    const squarePx = async () => (await a.point(1, 0)).x - (await a.point(0, 0)).x;
    const viewport = async () => page.eval(`Math.round(document.querySelector('${map}').parentElement.getBoundingClientRect().width)`);
    const before = { panel: await width(panel), viewport: await viewport(), square: await squarePx() };
    assert(before.panel > 280, `ASCII panel starts open (${before.panel} px)`);

    await page.click('[data-ascii-hide]');
    await sleep(300);
    const folded = { panel: await width(panel), viewport: await viewport(), square: await squarePx() };
    assert(folded.panel <= 40, `folded ASCII panel is a strip (${folded.panel} px)`);
    assert(folded.viewport > before.viewport + 200, `map got the room (${before.viewport} → ${folded.viewport} px)`);
    eq(Math.round(folded.square), Math.round(before.square), 'map zoom unchanged when folding');
    eq(await page.eval('document.documentElement.scrollWidth'), 1440, 'no sideways scrolling');
    eq((await a.draft()).asciiCollapsed, true, 'folded state saved');
    eq(await a.draft().then((d) => d.levels[0].ascii.length > 0), true, 'map text kept');
    eq(await page.eval(`document.querySelector('[data-ascii-badge]').hidden`), true, 'no warning badge for a clean map');

    // A map with a problem: the strip shows a badge with the count.
    await page.eval(`(() => { const e = document.querySelector('[data-ascii]'); e.value = '+--+\\n|  |\\n+--+\\n\\tx'; e.dispatchEvent(new Event('input')); })()`);
    await sleep(500);
    const n = await page.eval(`document.querySelectorAll('[data-warnings] li').length`);
    assert(n > 0, 'the test map has a warning');
    eq(await page.eval(`[document.querySelector('[data-ascii-badge]').hidden, document.querySelector('[data-ascii-badge]').textContent]`), [false, `⚠ ${n}`], 'warning badge on the strip');
    await page.key('z', { code: 'KeyZ', vk: 90, modifiers: 2 });
    eq(await width(panel) <= 40, true, 'undo leaves the panel folded');

    // Survives a reload, then expands with the editor intact.
    await page.reload();
    await page.waitFor('window.__dmg && document.querySelector("canvas[data-map]")');
    assert((await width(panel)) <= 40, 'still folded after a reload');
    const reloaded = await squarePx(); // the reload fitted the map to the wider view
    await page.click('[data-ascii-show]');
    await sleep(300);
    eq(await width(panel), before.panel, 'expanded to its old width');
    eq(Math.round(await squarePx()), Math.round(reloaded), 'map zoom unchanged when expanding');
    eq((await a.draft()).asciiCollapsed, false, 'expanded state saved');

    // Phones keep their own fold buttons; the desktop strip and fold button are hidden there.
    await page.resize(390, 844);
    try {
      await sleep(300);
      eq(await page.eval(`[...document.querySelectorAll('[data-ascii-hide], [data-ascii-show]')].map(b => b.offsetWidth)`), [0, 0], 'no desktop fold controls on a phone');
      eq(await page.eval(`document.querySelector('[data-collapse]').offsetWidth > 0`), true, 'phone fold button shown');
    } finally {
      await page.resize(1440, 900);
    }
  },

  async mobile(page, a) {
    await page.resize(390, 844);
    try {
      await sleep(300);
      const pageWidth = () => page.eval('document.documentElement.scrollWidth');
      eq(await pageWidth(), 390, 'no sideways scrolling on a phone');
      const sections = () => page.eval(`[...document.querySelectorAll('[data-collapse]')].map(b => [b.textContent, b.getAttribute('aria-expanded'), b.closest('section').hasAttribute('data-collapsed')])`);
      eq(await sections(), [['ASCII map', 'true', false], ['Map', 'true', false]], 'both sections open');
      await page.click('[data-collapse]');
      eq((await sections())[0], ['ASCII map', 'false', true], 'ASCII map folded');
      assert(await page.eval(`document.querySelector('[data-ascii]').offsetHeight === 0`), 'editor hidden when folded');
      await page.eval(`document.querySelector('canvas[data-map]').scrollIntoView({ block: 'center' })`);
      await sleep(200);
      await a.clickRoom('05');
      eq(await a.panelTitle(), '05 · CLOISTER', 'room panel opens on a phone');
      eq(await pageWidth(), 390, 'room panel stays within the screen');
      await page.key('Escape', { vk: 27 });
      // Pinch zoom: doubling the finger distance doubles the zoom and keeps the map point between the fingers in place.
      const square = async () => (await a.point(1, 0)).x - (await a.point(0, 0)).x;
      const before = await square();
      const anchor = await a.point(12, 15);
      await page.pinch(anchor, 60, 120);
      eq(Math.round(((await square()) / before) * 10) / 10, 2, 'pinch out doubles the zoom');
      const after = await a.point(12, 15);
      assert(Math.hypot(after.x - anchor.x, after.y - anchor.y) < 3, `map point under the fingers moved: ${JSON.stringify([anchor, after])}`);
      eq(await page.eval(`window.__dmg.state.selected ?? null`), null, 'a pinch does not select a room');
      await page.pinch(anchor, 120, 60);
      eq(Math.round(((await square()) / before) * 10) / 10, 1, 'pinch in zooms back');
      // One finger still pans, and a tap still selects.
      const o = await a.point(0, 0);
      await page.touchDrag(anchor, { x: anchor.x - 40, y: anchor.y });
      eq(Math.round((await a.point(0, 0)).x - o.x), -40, 'one-finger drag pans');
      const room = await a.roomPoint('05');
      await page.touchDrag(room, room);
      eq(await a.panelTitle(), '05 · CLOISTER', 'tap selects a room');
      await page.eval(`document.querySelectorAll('[data-collapse]')[1].click()`);
      assert(await page.eval(`document.querySelector('canvas[data-map]').closest('[data-stage]').offsetHeight < 80`), 'map folded');
      await page.click('[data-export]');
      eq(await pageWidth(), 390, 'export dialog fits');
      await page.click('dialog [data-dialog-close]');
    } finally {
      await page.resize(1440, 900);
    }
  },

  async prompt(page) {
    await page.click('[data-ai-prompt]');
    await page.fill('dialog [data-desc]', 'A small goblin cave.');
    await page.fill('dialog input[name="rulers"][value="yes"]', true);
    const text = await page.eval(`document.querySelector('dialog [data-prompt]').value`);
    assert(text.includes('A small goblin cave.'), 'description in prompt');
    assert(/Top ruler/.test(text), 'ruler instructions in prompt');
    await page.click('dialog [data-dialog-close]');
  },
};

// ---------------------------------------------------------------- runner
rmSync(OUT, { recursive: true, force: true });
mkdirSync(DL, { recursive: true });
const server = await startServer();
const page = await launch({ downloads: DL });
const a = app(page);
let failures = 0;
try {
  for (const [name, flow] of Object.entries(flows)) {
    if (only && !only.includes(name)) continue;
    const t = Date.now();
    try {
      await a.reset(server.url);
      page.errors.length = 0;
      await flow(page, a, server.url);
      assert(page.errors.length === 0, `page errors: ${page.errors.join(' | ')}`);
      console.log(`✓ ${name} ${((Date.now() - t) / 1000).toFixed(1)}s`);
    } catch (e) {
      failures++;
      const shot = await page.screenshot(join(OUT, `${name}-failure.png`)).catch(() => null);
      console.log(`✗ ${name}: ${e instanceof Error ? e.message : e}${shot ? `\n  screenshot: ${shot}` : ''}`);
    }
  }
} finally {
  await page.close();
  await server.close();
  if (!process.argv.includes('--keep') && failures === 0) rmSync(OUT, { recursive: true, force: true });
}
process.exit(failures ? 1 : 0);
