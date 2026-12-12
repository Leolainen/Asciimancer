import {
  footprint,
  fromAbsolute,
  hitProp,
  newPropId,
  snapCentre,
  toPlaced,
  type PlacedProp,
  type Prop,
  type PropKind,
  type Rotation,
} from '../model/props';
import { newLevel, stairsOf, stairWarnings, type Level } from '../model/project';
import type { RoomStyle, RoomStyles } from '../model/roomStyle';
import { Cell, modelToDebugAscii, parseAscii, type MapModel, type ParseWarning } from '../parser';
import { textRange } from '../model/textPos';
import { DEFAULT_RENDER, solidOwners, THEMES, themeById } from '../render';
import css from './app.module.css';
import { renderInspector } from './inspector';
import { renderLevelTabs } from './levels';
import { openExportDialog } from './exportDialog';
import { openExamplesDialog } from './examplesDialog';
import { openProjectsDialog } from './projectsDialog';
import { openPromptDialog } from './promptDialog';
import {
  download,
  getHistory,
  getProject,
  newProjectId,
  projectToJson,
  putHistory,
  putProject,
  slug,
  UNTITLED,
  type ProjectData,
} from '../storage/projects';
import inspectorCss from './inspector.module.css';
import { renderPalette } from './palette';
import { renderPropPanel } from './propPanel';
import { History, type HistoryEntry } from '../model/history';
import { decodeProject, encodeProject, isShareHash, shareUrl } from '../storage/shareLink';
import { Viewer, type MapPoint } from './viewer';

export interface ViewState {
  /** IndexedDB id of the open project. */
  projectId: string;
  projectName: string;
  levels: Level[];
  /** Index of the level being edited. */
  active: number;
  themeId: string;
  mode: 'gm' | 'player';
  playerLabels: 'none' | 'numbers';
  showNotes: boolean;
  panel: 'map' | 'parser';
  /** Room.key of the selected room (in the active level). */
  selected: string | null;
  selectedProp: string | null;
  showPalette: boolean;
  /** Desktop: the ASCII column folded to a thin strip (view state, not undoable). */
  asciiCollapsed: boolean;
}

/** Temporary persistence of the current draft until projects/saving land (step 6). */
const DRAFT_KEY = 'dungeon-mapgen:draft';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export function mountApp(root: HTMLElement, defaultAscii: string) {
  const saved = (() => {
    try {
      const raw = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null') as
        | (Partial<ViewState> & { ascii?: string; roomStyles?: RoomStyles; props?: Prop[] })
        | null;
      // Drafts from before levels existed: their map becomes level 1.
      if (raw && !raw.levels && typeof raw.ascii === 'string') {
        raw.levels = [{ ...newLevel(0, raw.ascii), roomStyles: raw.roomStyles ?? {}, props: raw.props ?? [] }];
        raw.active = 0;
        delete raw.ascii;
        delete raw.roomStyles;
        delete raw.props;
      }
      return raw;
    } catch {
      return null;
    }
  })();
  const state: ViewState = {
    projectId: newProjectId(),
    projectName: UNTITLED,
    levels: [newLevel(0, defaultAscii)],
    active: 0,
    themeId: 'ink',
    mode: 'gm',
    playerLabels: 'none',
    showNotes: false,
    panel: 'map',
    selected: null,
    selectedProp: null,
    showPalette: true,
    asciiCollapsed: false,
    ...saved,
  };
  state.active = Math.min(Math.max(0, state.active), state.levels.length - 1);
  /** The level being edited. */
  const lvl = () => state.levels[state.active]!;
  /** Prop kind being placed (not saved). */
  let tool: PropKind | null = null;

  root.innerHTML = `
    <div class="${css.app}">
      <header class="${css.toolbar}">
        <div class="${css.brandBlock}">
          <h1 class="${css.brand}">Asciimancer</h1>
          <span class="${css.tagline}">ASCII to dungeon map generator</span>
        </div>
        <input class="${css.projectName}" data-project-name aria-label="Project name" spellcheck="false" />
        <div class="${css.history}" role="group" aria-label="Undo and redo">
          <button class="${css.button}" data-undo aria-label="Undo" title="Undo (Ctrl+Z / ⌘Z)" disabled>↶</button>
          <button class="${css.button}" data-redo aria-label="Redo" title="Redo (Ctrl+Shift+Z / ⌘⇧Z)" disabled>↷</button>
        </div>
        <button class="${css.button}" data-projects>Projects</button>
        <label class="${css.field}">Style
          <select class="${css.select}" data-theme>
            ${THEMES.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}
          </select>
        </label>
        <div class="${css.segmented}" role="group" aria-label="Map version" data-mode>
          <button class="${css.segment}" data-value="gm">GM map</button>
          <button class="${css.segment}" data-value="player">Player map</button>
        </div>
        <label class="${css.field}" data-player-labels-field>Player labels
          <select class="${css.select}" data-player-labels>
            <option value="none">None</option>
            <option value="numbers">Room numbers</option>
          </select>
        </label>
        <label class="${css.field}" data-notes-field>
          <input type="checkbox" data-notes /> Show notes
        </label>
        <div class="${css.spacer}"></div>
        <div class="${css.segmented}" role="group" aria-label="Panel" data-panel>
          <button class="${css.segment}" data-value="map">Map</button>
          <button class="${css.segment}" data-value="parser">Parser view</button>
        </div>
        <button class="${css.button}" data-props-toggle aria-pressed="false">Props</button>
        <button class="${css.button}" data-fit>Fit</button>
        <button class="${css.button}" data-ai-prompt title="A prompt that teaches an AI to write maps for this app">AI prompt</button>
        <button class="${css.primary}" data-export>Export</button>
      </header>
      <div class="${css.notice}" data-notice role="status" hidden>
        <span data-notice-text></span>
        <button class="${css.noticeClose}" data-notice-close aria-label="Dismiss">×</button>
      </div>
      <nav data-levels></nav>
      <main class="${css.main}">
        <section class="${css.column}" data-ascii-panel>
          <div class="${css.headingRow}">
            <h2 class="${css.heading}">ASCII map</h2>
            <button class="${css.sideToggle}" data-ascii-hide aria-label="Hide ASCII map" title="Hide ASCII map">‹</button>
          </div>
          <button class="${css.strip}" data-ascii-show aria-label="Show ASCII map" title="Show ASCII map">
            <span class="${css.stripArrow}" aria-hidden="true">›</span>
            <span class="${css.stripLabel}">ASCII map</span>
            <span class="${css.stripBadge}" data-ascii-badge hidden></span>
          </button>
          <button class="${css.collapse}" data-collapse aria-expanded="true">ASCII map</button>
          <textarea class="${css.editor}" spellcheck="false" data-ascii></textarea>
          <div class="${css.status}" data-status></div>
          <ul class="${css.warnings}" data-warnings hidden></ul>
        </section>
        <section class="${css.column}" data-stage>
          <button class="${css.collapse}" data-collapse aria-expanded="true">Map</button>
          <div data-palette></div>
          <pre class="${css.parser}" data-parser hidden></pre>
        </section>
        <aside class="${inspectorCss.panel}" data-inspector hidden></aside>
      </main>
    </div>`;

  const $ = <T extends Element>(sel: string) => root.querySelector<T>(sel)!;
  const themeSelect = $<HTMLSelectElement>('[data-theme]');
  const modeGroup = $<HTMLElement>('[data-mode]');
  const panelGroup = $<HTMLElement>('[data-panel]');
  const playerLabelsField = $<HTMLElement>('[data-player-labels-field]');
  const playerLabels = $<HTMLSelectElement>('[data-player-labels]');
  const notesField = $<HTMLElement>('[data-notes-field]');
  const notes = $<HTMLInputElement>('[data-notes]');
  const editor = $<HTMLTextAreaElement>('[data-ascii]');
  const status = $<HTMLElement>('[data-status]');
  const warnings = $<HTMLUListElement>('[data-warnings]');
  const stage = $<HTMLElement>('[data-stage]');
  const parserView = $<HTMLElement>('[data-parser]');
  const inspector = $<HTMLElement>('[data-inspector]');
  const palette = $<HTMLElement>('[data-palette]');
  const levelTabs = $<HTMLElement>('[data-levels]');
  const propsToggle = $<HTMLButtonElement>('[data-props-toggle]');
  const asciiShow = $<HTMLButtonElement>('[data-ascii-show]');
  const asciiBadge = $<HTMLElement>('[data-ascii-badge]');
  // Desktop: fold the ASCII column to a strip and back. The viewer keeps the map's zoom on resize.
  const setAsciiCollapsed = (collapsed: boolean) => {
    state.asciiCollapsed = collapsed;
    syncControls();
    save();
  };
  $<HTMLButtonElement>('[data-ascii-hide]').addEventListener('click', () => setAsciiCollapsed(true));
  // Clicking a warning selects its line in the editor, unfolding the editor first if needed.
  let shownWarnings: ParseWarning[] = [];
  warnings.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-warning]');
    const at = b && shownWarnings[Number(b.dataset.warning)]?.at;
    if (!at) return;
    if (state.asciiCollapsed) setAsciiCollapsed(false);
    const fold = root.querySelector<HTMLButtonElement>('[data-ascii-panel] [data-collapse]');
    if (fold?.getAttribute('aria-expanded') === 'false') fold.click();
    const r = textRange(editor.value, at);
    editor.focus({ preventScroll: true });
    editor.setSelectionRange(r.start, r.end);
    // Scroll the line into view (a third from the top) and the column into view sideways.
    const style = getComputedStyle(editor);
    const lineH = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2;
    editor.scrollTop = Math.max(0, at.line * lineH - editor.clientHeight / 3);
    const longest = Math.max(1, ...editor.value.split('\n').map((l) => Array.from(l).length));
    const charW = editor.scrollWidth / longest;
    editor.scrollLeft = Math.max(0, at.col * charW - editor.clientWidth / 3);
    editor.scrollIntoView({ block: 'nearest' });
  });
  asciiShow.addEventListener('click', () => setAsciiCollapsed(false));
  // Phone layout only (the buttons are hidden on desktop): fold the ASCII editor or the map away.
  for (const b of root.querySelectorAll<HTMLButtonElement>('[data-collapse]')) {
    b.addEventListener('click', () => {
      const open = b.getAttribute('aria-expanded') !== 'true';
      b.setAttribute('aria-expanded', String(open));
      b.closest('section')!.toggleAttribute('data-collapsed', !open);
    });
  }
  const main = $<HTMLElement>('main');
  const projectName = $<HTMLInputElement>('[data-project-name]');

  const viewer = new Viewer();
  stage.append(viewer.el);

  /** Parsed models by ASCII text, so other levels aren't re-parsed on every keystroke. */
  const parsed = new Map<string, MapModel>();
  const parseCached = (ascii: string) => {
    let m = parsed.get(ascii);
    if (!m) {
      m = parseAscii(ascii);
      if (parsed.size > 50) parsed.clear();
      parsed.set(ascii, m);
    }
    return m;
  };
  let model: MapModel = parseCached(lvl().ascii);
  const selectedRoom = () => model.rooms.find((r) => r.key === state.selected) ?? null;
  const selectedPropData = () => lvl().props.find((p) => p.id === state.selectedProp) ?? null;
  const placed = (): PlacedProp[] => lvl().props.flatMap((p) => toPlaced(model, p) ?? []);
  let ghost: PlacedProp | null = null;
  const overlay = () => ({ props: placed(), selectedProp: state.selectedProp, ghost });

  const projectData = (): ProjectData => ({
    name: state.projectName,
    themeId: state.themeId,
    playerLabels: state.playerLabels,
    levels: state.levels,
  });
  // --- undo history: per project, saved in IndexedDB so it survives reloads
  const undoButton = $<HTMLButtonElement>('[data-undo]');
  const redoButton = $<HTMLButtonElement>('[data-redo]');
  const dataJson = () => JSON.stringify(projectData());
  let history = new History();
  /** Project data as of the last save: the "before" of the next recorded change. */
  let lastData = dataJson();
  let historyTimer = 0;
  const syncHistory = () => {
    undoButton.disabled = !history.canUndo;
    redoButton.disabled = !history.canRedo;
  };
  const saveHistory = () => {
    window.clearTimeout(historyTimer);
    return putHistory(state.projectId, history.toJSON()).catch(() => undefined);
  };
  const saveHistorySoon = () => {
    window.clearTimeout(historyTimer);
    historyTimer = window.setTimeout(saveHistory, 1000);
  };
  /** Loads a project's saved history, unless the user has already made changes since opening it. */
  const loadHistory = (id: string) =>
    void getHistory(id)
      .then((h) => {
        if (!h || id !== state.projectId || history.canUndo || history.canRedo) return;
        history = new History(h);
        syncHistory();
      })
      .catch(() => undefined);

  let dbTimer = 0;
  let dbWarned = false;
  /** Writes the project (and its undo history) to IndexedDB now. */
  const flush = async () => {
    window.clearTimeout(dbTimer);
    try {
      await Promise.all([putProject({ ...projectData(), id: state.projectId, updatedAt: Date.now() }), saveHistory()]);
    } catch (e) {
      if (!dbWarned) console.warn('Could not save the project to browser storage:', e);
      dbWarned = true;
    }
  };
  /**
   * Saves the draft and schedules the IndexedDB write. If the project data changed since the last
   * save, that's an undo step; `group` merges a burst of changes (typing, nudging) into one step.
   */
  const save = (group?: string) => {
    const now = dataJson();
    if (now !== lastData) {
      history.record({ data: lastData, active: state.active }, group, Date.now());
      lastData = now;
      saveHistorySoon();
      syncHistory();
    }
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(state));
    } catch {
      /* storage full or blocked: IndexedDB still has the project */
    }
    window.clearTimeout(dbTimer);
    dbTimer = window.setTimeout(flush, 600);
  };
  window.addEventListener('pagehide', () => void flush());

  const syncControls = () => {
    themeSelect.value = state.themeId;
    if (document.activeElement !== projectName) projectName.value = state.projectName;
    playerLabels.value = state.playerLabels;
    notes.checked = state.showNotes;
    for (const [group, value] of [
      [modeGroup, state.mode],
      [panelGroup, state.panel],
    ] as const) {
      for (const b of group.querySelectorAll<HTMLButtonElement>('button')) {
        const on = b.dataset.value === value;
        b.classList.toggle(css.segmentActive!, on);
        b.setAttribute('aria-pressed', String(on));
      }
    }
    playerLabelsField.hidden = state.mode !== 'player';
    notesField.hidden = state.mode !== 'gm';
    viewer.el.hidden = state.panel !== 'map';
    parserView.hidden = state.panel !== 'parser';
    const open = selectedRoom() != null || selectedPropData() != null;
    inspector.hidden = !open;
    main.classList.toggle(css.withInspector!, open);
    main.classList.toggle(css.asciiCollapsed!, state.asciiCollapsed);
    palette.hidden = !state.showPalette || state.panel !== 'map';
    propsToggle.setAttribute('aria-pressed', String(state.showPalette));
    propsToggle.classList.toggle(css.buttonActive!, state.showPalette);
    viewer.setCursor(tool ? 'crosshair' : '');
  };

  const showPalette = () => renderPalette(palette, themeById(state.themeId), tool, pickTool);
  const pickTool = (kind: PropKind | null) => {
    tool = kind;
    ghost = null;
    showPalette();
    syncControls();
    viewer.setOverlay(overlay());
  };

  /** Rebuild the room panel for the current selection. */
  const showInspector = () => {
    const prop = selectedPropData();
    if (prop) {
      const inRoom = prop.room ? model.rooms.find((r) => r.key === prop.room) : null;
      renderPropPanel(inspector, {
        prop,
        roomLabel: inRoom ? [inRoom.number, inRoom.name].filter(Boolean).join(' ') || 'unnamed room' : null,
        onRotate: rotateProp,
        onDuplicate: duplicateProp,
        onDelete: deleteProp,
        onClose: () => selectProp(null),
      });
      return;
    }
    const room = selectedRoom();
    if (!room) {
      inspector.hidden = true;
      inspector.innerHTML = '';
      return;
    }
    const owners = solidOwners(model);
    const hasBlocks =
      owners.includes(room.id) || model.features.some((f) => f.kind === 'block' && f.roomId === room.id);
    renderInspector(inspector, {
      room,
      style: lvl().roomStyles[room.key] ?? {},
      hasBlocks,
      stairs: stairsOf(model, state.active + 1, state.levels.length).filter((st) => st.roomId === room.id),
      onGoToLevel: (n) => switchLevel(n - 1),
      onChange: (style: RoomStyle, rebuild: boolean) => {
        if (Object.keys(style).length) lvl().roomStyles[room.key] = style;
        else delete lvl().roomStyles[room.key];
        draw();
        // Text edits (rebuild false) arrive per keystroke: one undo step per burst.
        save(rebuild ? undefined : `room:${room.key}`);
        if (rebuild) showInspector();
      },
      onClose: () => select(null),
    });
  };

  const select = (key: string | null) => {
    state.selected = key;
    if (key) state.selectedProp = null;
    showInspector();
    draw();
    save();
  };

  // --- props
  const selectProp = (id: string | null) => {
    state.selectedProp = id;
    if (id) state.selected = null;
    showInspector();
    draw();
    save();
  };
  /** Replace a prop, re-attaching it to whichever room its centre is now in. */
  const putProp = (p: Prop, x: number, y: number) => {
    const next = fromAbsolute(model, { id: p.id, kind: p.kind, rot: p.rot }, x, y);
    const i = lvl().props.findIndex((q) => q.id === p.id);
    if (i >= 0) lvl().props[i] = next;
    else lvl().props.push(next);
  };
  const snapped = (kind: PropKind, rot: Rotation, pt: MapPoint, free: boolean) => {
    if (free) return pt;
    const fp = footprint(kind, rot);
    return { x: snapCentre(pt.x, fp.w), y: snapCentre(pt.y, fp.h) };
  };
  const rotateProp = (dir: 1 | -1) => {
    const p = selectedPropData();
    const at = p && toPlaced(model, p);
    if (!p || !at) return;
    const rot = (((p.rot + dir * 90) % 360) + 360) % 360 as Rotation;
    const pos = snapped(p.kind, rot, at, false);
    putProp({ ...p, rot }, pos.x, pos.y);
    showInspector();
    draw();
    save();
  };
  const duplicateProp = () => {
    const p = selectedPropData();
    const at = p && toPlaced(model, p);
    if (!p || !at) return;
    const copy: Prop = { ...p, id: newPropId() };
    putProp(copy, at.x + footprint(p.kind, p.rot).w, at.y);
    selectProp(copy.id);
  };
  const deleteProp = () => {
    lvl().props = lvl().props.filter((p) => p.id !== state.selectedProp);
    selectProp(null);
  };
  const nudgeProp = (dx: number, dy: number) => {
    const p = selectedPropData();
    const at = p && toPlaced(model, p);
    if (!p || !at) return;
    putProp(p, at.x + dx, at.y + dy);
    viewer.setOverlay(overlay());
    save(`nudge:${p.id}`);
  };

  const draw = () => {
    syncControls();
    if (state.panel === 'map') {
      viewer.setScene({
        model,
        theme: themeById(state.themeId),
        options: {
          ...DEFAULT_RENDER,
          mode: state.mode,
          playerLabels: state.playerLabels,
          showNotes: state.showNotes,
          selectedRoom: selectedRoom()?.id ?? null,
          markBattleRooms: true,
          level: state.active + 1,
        },
        styles: lvl().roomStyles,
      }, overlay());
    } else {
      parserView.textContent = modelToDebugAscii(model);
    }
  };

  const reparse = () => {
    model = parseCached(lvl().ascii);
    const s = model.scale;
    status.textContent =
      `${model.width * 5} × ${model.height * 5} ft · ${model.rooms.length} room${model.rooms.length === 1 ? '' : 's'} · ` +
      `1 char = ${s.ftPerCol} ft (${s.source.x}), 1 row = ${s.ftPerRow} ft (${s.source.y})`;
    const all = [...model.warnings, ...stairWarnings(state.levels.map((l) => parseCached(l.ascii)), state.active + 1)];
    shownWarnings = all;
    warnings.hidden = all.length === 0;
    // Warnings that know where they are become buttons that jump there in the editor.
    warnings.innerHTML = all
      .map((w, i) =>
        w.at
          ? `<li><button class="${css.warningLink}" data-warning="${i}" title="Show line ${w.at.line + 1} in the ASCII map">${esc(w.message)}</button></li>`
          : `<li>${esc(w.message)}</li>`,
      )
      .join('');
    // The folded ASCII strip still shows that there are problems.
    asciiBadge.hidden = all.length === 0;
    asciiBadge.textContent = `⚠ ${all.length}`;
    asciiShow.title = all.length ? `Show ASCII map\n${all.map((w) => w.message).join('\n')}` : 'Show ASCII map';
    if (state.selected && !selectedRoom()) state.selected = null;
    showInspector();
    draw();
  };

  // --- levels
  const showLevels = () =>
    renderLevelTabs(levelTabs, {
      levels: state.levels,
      active: state.active,
      onSelect: switchLevel,
      onAdd: () => {
        state.levels.push(newLevel(state.levels.length));
        switchLevel(state.levels.length - 1);
      },
      onRename: (i, name) => {
        state.levels[i]!.name = name;
        showLevels();
        save();
      },
      onDelete: (i) => {
        state.levels.splice(i, 1);
        switchLevel(Math.min(i, state.levels.length - 1), true);
      },
    });
  function switchLevel(index: number, force = false) {
    if (index < 0 || index >= state.levels.length || (index === state.active && !force)) return;
    window.clearTimeout(typingTimer);
    state.active = index;
    state.selected = null;
    state.selectedProp = null;
    tool = null;
    ghost = null;
    editor.value = lvl().ascii;
    showLevels();
    showPalette();
    reparse();
    viewer.fit();
    save();
  }

  // --- projects
  const loadProject = (data: ProjectData, id: string) => {
    window.clearTimeout(typingTimer);
    Object.assign(state, {
      projectId: id,
      projectName: data.name,
      themeId: data.themeId,
      playerLabels: data.playerLabels,
      levels: data.levels.length ? data.levels : [newLevel(0)],
    });
    // A different project: its own history, and loading it is not an undo step.
    history = new History();
    lastData = dataJson();
    syncHistory();
    loadHistory(id);
    switchLevel(0, true);
    syncControls();
  };

  // --- undo / redo
  /** Records typing that is still waiting for its debounce, so undo includes it. */
  const commitTyping = () => {
    if (!typingTimer) return;
    window.clearTimeout(typingTimer);
    typingTimer = 0;
    reparse();
    save(`ascii:${lvl().id}`);
  };
  /** Puts the project data back to a history entry, without recording a new step. */
  const restore = (e: HistoryEntry) => {
    const d = JSON.parse(e.data) as ProjectData;
    lastData = e.data;
    Object.assign(state, { projectName: d.name, themeId: d.themeId, playerLabels: d.playerLabels, levels: d.levels });
    projectName.value = state.projectName;
    const active = Math.min(Math.max(0, e.active), state.levels.length - 1);
    if (active !== state.active) {
      switchLevel(active, true);
    } else {
      if (editor.value !== lvl().ascii) {
        const caret = editor.selectionStart;
        editor.value = lvl().ascii;
        editor.setSelectionRange(Math.min(caret, editor.value.length), Math.min(caret, editor.value.length));
      }
      if (state.selectedProp && !selectedPropData()) state.selectedProp = null;
      showLevels();
      showPalette();
      reparse();
      save();
    }
    syncHistory();
    saveHistorySoon();
  };
  const undo = () => {
    commitTyping();
    const e = history.undo({ data: dataJson(), active: state.active });
    if (e) restore(e);
  };
  const redo = () => {
    commitTyping();
    const e = history.redo({ data: dataJson(), active: state.active });
    if (e) restore(e);
  };
  undoButton.addEventListener('click', undo);
  redoButton.addEventListener('click', redo);

  // --- notices (a one-line bar under the toolbar)
  const notice = $<HTMLElement>('[data-notice]');
  let noticeTimer = 0;
  const notify = (text: string, error = false) => {
    $<HTMLElement>('[data-notice-text]').textContent = text;
    notice.classList.toggle(css.noticeError!, error);
    notice.hidden = false;
    window.clearTimeout(noticeTimer);
    if (!error) noticeTimer = window.setTimeout(() => (notice.hidden = true), 10_000);
  };
  $<HTMLButtonElement>('[data-notice-close]').addEventListener('click', () => (notice.hidden = true));

  // --- share links: #p=… holds a whole project; opening one imports it as a new project
  const openSharedLink = async () => {
    if (!isShareHash(location.hash)) return;
    const hash = location.hash;
    // Drop the hash first, so a reload doesn't import the project a second time.
    window.history.replaceState(null, '', location.pathname + location.search);
    try {
      const data = await decodeProject(hash);
      await flush();
      loadProject(data, newProjectId());
      await flush();
      notify(`Opened the shared project "${data.name}". It's saved in this browser as a new project.`);
    } catch (e) {
      notify(`Couldn't open the share link: ${e instanceof Error ? e.message : e}`, true);
    }
  };
  window.addEventListener('hashchange', () => void openSharedLink());
  const exportJson = () =>
    download(new Blob([projectToJson(projectData())], { type: 'application/json' }), `${slug(state.projectName)}.json`);
  const openProjects = () =>
    openProjectsDialog({
      currentId: state.projectId,
      flush,
      onOpen: async (id) => {
        await flush();
        const rec = await getProject(id);
        if (rec) loadProject(rec, rec.id);
      },
      onNew: async () => {
        await flush();
        loadProject({ name: UNTITLED, themeId: state.themeId, playerLabels: 'none', levels: [newLevel(0)] }, newProjectId());
      },
      onImport: async (data) => {
        await flush();
        loadProject(data, newProjectId());
        await flush();
      },
      onExamples: () =>
        openExamplesDialog(async (data) => {
          await flush();
          loadProject(data, newProjectId());
          await flush();
          notify(`Opened the example "${data.name}" as a new project.`);
        }),
      onExportJson: exportJson,
      shareLink: async () => shareUrl(location.href, await encodeProject(projectData())),
    });
  $<HTMLButtonElement>('[data-projects]').addEventListener('click', openProjects);
  projectName.addEventListener('input', () => {
    state.projectName = projectName.value.trim() || UNTITLED;
    save('name');
  });
  projectName.addEventListener('change', () => (projectName.value = state.projectName));
  projectName.addEventListener('keydown', (e) => e.key === 'Enter' && projectName.blur());

  $<HTMLButtonElement>('[data-ai-prompt]').addEventListener('click', openPromptDialog);
  $<HTMLButtonElement>('[data-export]').addEventListener('click', () =>
    openExportDialog({
      settings: {
        projectName: state.projectName,
        theme: themeById(state.themeId),
        playerLabels: state.playerLabels,
        showNotes: state.showNotes,
      },
      mode: state.mode,
      levelCount: state.levels.length,
      currentLevel: state.active + 1,
      levels: (which) =>
        state.levels
          .map((l, i) => ({ number: i + 1, name: l.name, model: parseCached(l.ascii), styles: l.roomStyles, props: l.props }))
          .filter((_, i) => which === 'all' || i === state.active),
    }),
  );

  // --- events
  let typingTimer = 0;
  editor.value = lvl().ascii;
  editor.addEventListener('input', () => {
    lvl().ascii = editor.value;
    window.clearTimeout(typingTimer);
    typingTimer = window.setTimeout(() => {
      typingTimer = 0;
      reparse();
      save(`ascii:${lvl().id}`);
    }, 250);
  });
  editor.addEventListener('keydown', (e) => {
    // Tab inserts spaces instead of leaving the editor.
    if (e.key === 'Tab') {
      e.preventDefault();
      editor.setRangeText('  ', editor.selectionStart, editor.selectionEnd, 'end');
      editor.dispatchEvent(new Event('input'));
    }
  });
  themeSelect.addEventListener('change', () => {
    state.themeId = themeSelect.value;
    showPalette();
    draw();
    save();
  });
  playerLabels.addEventListener('change', () => {
    state.playerLabels = playerLabels.value as ViewState['playerLabels'];
    draw();
    save();
  });
  notes.addEventListener('change', () => {
    state.showNotes = notes.checked;
    draw();
    save();
  });
  modeGroup.addEventListener('click', (e) => {
    const v = (e.target as HTMLElement).closest('button')?.dataset.value;
    if (v !== 'gm' && v !== 'player') return;
    state.mode = v;
    draw();
    save();
  });
  panelGroup.addEventListener('click', (e) => {
    const v = (e.target as HTMLElement).closest('button')?.dataset.value;
    if (v !== 'map' && v !== 'parser') return;
    state.panel = v;
    draw();
    save();
  });
  $<HTMLButtonElement>('[data-fit]').addEventListener('click', () => viewer.fit());
  propsToggle.addEventListener('click', () => {
    state.showPalette = !state.showPalette;
    if (!state.showPalette) pickTool(null);
    syncControls();
    save();
  });

  const roomAt = (pt: MapPoint): string | null => {
    const x = Math.floor(pt.x);
    const y = Math.floor(pt.y);
    if (x < 0 || y < 0 || x >= model.width || y >= model.height) return null;
    const cell = model.cells[y * model.width + x]!;
    const id = cell >= 0 ? cell : cell === Cell.Solid ? solidOwners(model)[y * model.width + x]! : -1;
    return id >= 0 ? model.rooms[id]!.key : null;
  };

  let dragging: { prop: Prop; dx: number; dy: number } | null = null;
  viewer.handler = {
    down(pt, e) {
      if (tool) {
        const kind = tool;
        const pos = snapped(kind, 0, pt, e.altKey);
        const prop: Prop = { id: newPropId(), kind, room: null, x: 0, y: 0, rot: 0 };
        putProp(prop, pos.x, pos.y);
        if (!e.shiftKey) {
          tool = null;
          ghost = null;
          showPalette();
        }
        selectProp(prop.id);
        return true;
      }
      const hit = hitProp(placed(), pt.x, pt.y);
      if (!hit) return false;
      const prop = lvl().props.find((p) => p.id === hit.id)!;
      if (state.selectedProp !== hit.id) {
        // Select now, but open the panel on release (up): opening it resizes the map, which would
        // move the map under the pointer in the middle of the drag.
        state.selectedProp = hit.id;
        state.selected = null;
        viewer.setOverlay(overlay());
      }
      dragging = { prop, dx: pt.x - hit.x, dy: pt.y - hit.y };
      return true;
    },
    drag(pt, e) {
      if (!dragging) return;
      const { prop, dx, dy } = dragging;
      const pos = snapped(prop.kind, prop.rot, { x: pt.x - dx, y: pt.y - dy }, e.altKey);
      putProp(prop, pos.x, pos.y);
      viewer.setOverlay(overlay());
    },
    up() {
      if (!dragging) return;
      dragging = null;
      showInspector();
      draw();
      save();
    },
    click(pt) {
      select(roomAt(pt));
      if (!state.selected && state.selectedProp) selectProp(null);
    },
    hover(pt, e) {
      if (tool && pt) {
        const pos = snapped(tool, 0, pt, e?.altKey ?? false);
        ghost = { id: 'ghost', kind: tool, x: pos.x, y: pos.y, rot: 0, roomId: null };
        viewer.setOverlay(overlay());
        return;
      }
      if (ghost) {
        ghost = null;
        viewer.setOverlay(overlay());
      }
      if (!tool) viewer.setCursor(pt && hitProp(placed(), pt.x, pt.y) ? 'move' : '');
    },
  };

  document.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    // Dialogs handle their own keys (Esc closes them).
    if (document.querySelector('dialog[open]')) return;
    // Undo/redo everywhere, including the ASCII editor: one history, so the browser's own
    // undo for text fields is replaced (it would disagree with ours).
    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === 'z' || key === 'y')) {
      e.preventDefault();
      if (key === 'y' || e.shiftKey) redo();
      else undo();
      return;
    }
    if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) {
      if (e.key === 'Escape') t.blur();
      return;
    }
    if (e.key === 'Escape') {
      if (tool) pickTool(null);
      else if (state.selectedProp) selectProp(null);
      else if (state.selected) select(null);
      return;
    }
    if (!state.selectedProp) return;
    const step = e.shiftKey ? 1 : 0.5;
    const nudge: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    if (e.key in nudge) {
      e.preventDefault();
      nudgeProp(...nudge[e.key]!);
    } else if (e.key === 'r' || e.key === 'R') {
      rotateProp(e.shiftKey ? -1 : 1);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      deleteProp();
    } else if ((e.ctrlKey || e.metaKey) && e.key === 'd') {
      e.preventDefault();
      duplicateProp();
    }
  });

  // Dev-only hook for scripts/e2e.mjs: lets tests find rooms by key instead of guessing pixels.
  if (import.meta.env.DEV) {
    (window as unknown as { __dmg: unknown }).__dmg = {
      state,
      model: () => model,
      /** Client pixels of the room's square nearest its bounding-box centre. */
      roomPoint: (key: string) => {
        const room = model.rooms.find((r) => r.key === key);
        if (!room) return null;
        const b = room.bounds;
        let best: { x: number; y: number; d: number } | null = null;
        for (let y = b.y; y < b.y + b.h; y++)
          for (let x = b.x; x < b.x + b.w; x++) {
            if (model.cells[y * model.width + x] !== room.id) continue;
            const d = (x + 0.5 - (b.x + b.w / 2)) ** 2 + (y + 0.5 - (b.y + b.h / 2)) ** 2;
            if (!best || d < best.d) best = { x: x + 0.5, y: y + 0.5, d };
          }
        return best && viewer.toScreen(best);
      },
      point: (x: number, y: number) => viewer.toScreen({ x, y }),
      /** Undo/redo step counts. */
      history: () => ({ undo: history.past.length, redo: history.future.length }),
      /** Client pixels of a prop's centre. */
      propPoint: (id: string) => {
        const p = placed().find((q) => q.id === id);
        return p ? viewer.toScreen({ x: p.x, y: p.y }) : null; // PlacedProp x/y is the centre
      },
    };
  }

  showPalette();
  showLevels();
  reparse();
  showInspector();
  save();
  loadHistory(state.projectId);
  void openSharedLink();
}
