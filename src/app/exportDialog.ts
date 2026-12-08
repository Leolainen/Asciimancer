import {
  effectiveDpi,
  exportBattleMap,
  exportHandout,
  handoutKeyPages,
  exportPng,
  exportPoster,
  exportRoomMaps,
  planBattleMap,
  type ExportLevel,
  type ExportSettings,
} from '../export/exporters';
import { fitPoster, MINI_SQUARE_PT, PAPERS, POSTER_SIZES, ptToMm, type PaperId, type PosterSize } from '../export/layout';
import { MANY_PAGES, recommendPoster, recommendRoomPaper, smallestIsoSheet } from '../export/recommend';
import { planRoomMaps } from '../export/rooms';
import { download, slug } from '../storage/projects';
import { dialogCss as css, esc, openDialog } from './dialog';

export interface ExportDialogProps {
  settings: Omit<ExportSettings, 'mode'>;
  mode: 'gm' | 'player';
  levelCount: number;
  currentLevel: number;
  levels: (which: 'current' | 'all') => ExportLevel[];
}

type Kind = 'png' | 'rooms' | 'battle' | 'poster' | 'handout';

const remembered: { kind: Kind; paper: PaperId; which: 'current' | 'all'; overlap: string; poster: PosterSize; key: boolean } = {
  kind: 'png',
  paper: 'a4',
  which: 'current',
  overlap: '1',
  poster: 'actual',
  key: false,
};

const cm = (pt: number) => `${Math.round(ptToMm(pt) / 10)}`;

/** One line per level: printed size, square size and whether miniatures fit. */
function posterPlan(l: ExportLevel, size: PosterSize) {
  const squares = { w: l.model.width + 2, h: l.model.height + 2 };
  const lay = fitPoster(squares, size);
  const sq = ptToMm(lay.squarePt);
  const mapSize = `${cm(lay.w)} × ${cm(lay.h)} cm`;
  const dpi = Math.round(effectiveDpi({ w: lay.w, h: lay.h }, 150));
  const lowRes = dpi < 140 ? ` Resolution about ${dpi} dpi (the map is very large).` : '';
  let verdict: string;
  if (lay.squarePt >= MINI_SQUARE_PT - 0.01) verdict = '<strong>right for miniatures</strong> (1 inch squares)';
  else if (sq >= 20) verdict = `squares of ${sq.toFixed(0)} mm: <strong>tight for miniatures</strong> (they need 25 mm)`;
  else verdict = `squares of ${sq.toFixed(0)} mm: <strong>too small for miniatures</strong> (they need 25 mm); fine as a wall map or handout`;
  const where =
    size === 'actual'
      ? `page ${mapSize}`
      : `map ${mapSize} on ${POSTER_SIZES[size].name} ${lay.landscape ? 'landscape' : 'portrait'}`;
  const clamp = lay.clamped ? ' Too big for one PDF page, so it was scaled down.' : '';
  return `${esc(l.name)}: ${where}, ${verdict}.${clamp}${lowRes}`;
}

const radio = (name: string, value: string, label: string, hint = '') =>
  `<label class="${css.option}"><input type="radio" name="${name}" value="${value}" /> ${label}` +
  `<span class="${css.recommended}" data-rec="${name}:${value}" hidden>recommended</span>` +
  `${hint ? ` <span class="${css.itemMeta}">${hint}</span>` : ''}</label>`;

/** One page at full scale on a print-shop sheet, or "a custom size from a roll". */
const shopSize = (sq: { w: number; h: number }) => {
  const iso = smallestIsoSheet(sq);
  return iso ? `one ${iso} sheet` : 'one custom-size sheet from a print shop roll';
};

export function openExportDialog(p: ExportDialogProps) {
  const d = openDialog(
    'Export',
    `
    <fieldset class="${css.fieldset}" style="flex-direction: column">
      <legend class="${css.legend}">Format</legend>
      ${radio('kind', 'png', 'Image (PNG)', 'for phone and laptop')}
      ${radio('kind', 'rooms', 'Room battle maps PDF', 'marked encounter rooms, a page each at 1 inch = 5 ft')}
      ${radio('kind', 'battle', 'Battle map PDF', 'the whole level at 1 inch = 5 ft, split over pages')}
      ${radio('kind', 'poster', 'Poster PDF', 'one large page for a print shop')}
      ${radio('kind', 'handout', 'Handout PDF', 'each level on one page')}
    </fieldset>
    <fieldset class="${css.fieldset}">
      <legend class="${css.legend}">Version</legend>
      ${radio('mode', 'gm', 'GM map')}
      ${radio('mode', 'player', 'Player map')}
    </fieldset>
    <fieldset class="${css.fieldset}" data-which-field>
      <legend class="${css.legend}">Levels</legend>
      ${radio('which', 'current', `Current level (${p.currentLevel})`)}
      ${radio('which', 'all', `All ${p.levelCount} levels`)}
    </fieldset>
    <fieldset class="${css.fieldset}" data-paper-field>
      <legend class="${css.legend}">Paper</legend>
      ${(Object.keys(PAPERS) as PaperId[]).map((id) => radio('paper', id, PAPERS[id].name, PAPERS[id].shop ? 'print shop' : '')).join('')}
    </fieldset>
    <fieldset class="${css.fieldset}" data-poster-field>
      <legend class="${css.legend}">Poster size</legend>
      ${radio('poster', 'actual', 'Actual size', '1 inch = 5 ft, page sized to the map')}
      ${(Object.keys(POSTER_SIZES) as (keyof typeof POSTER_SIZES)[]).map((id) => radio('poster', id, POSTER_SIZES[id].name)).join('')}
    </fieldset>
    <fieldset class="${css.fieldset}" data-overlap-field>
      <legend class="${css.legend}">Overlap between pages</legend>
      ${radio('overlap', '1', '1 square', 'easier to line up')}
      ${radio('overlap', '0', 'None', 'fewer pages; trim and butt the edges')}
    </fieldset>
    <fieldset class="${css.fieldset}" data-key-field>
      <legend class="${css.legend}">GM key</legend>
      <label class="${css.option}"><input type="checkbox" data-key /> Add a GM key
        <span class="${css.itemMeta}">every room's number, name and GM notes, after each map page</span></label>
    </fieldset>
    <p class="${css.text}" data-plan></p>
    <div class="${css.footer}">
      <span class="${css.status}" data-status></span>
      <button class="${css.primary}" data-go>Export</button>
    </div>`,
  );
  const value = (name: string) => d.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)?.value;
  const check = (name: string, v: string) => {
    const el = d.querySelector<HTMLInputElement>(`input[name="${name}"][value="${v}"]`);
    if (el) el.checked = true;
  };
  check('kind', remembered.kind);
  check('mode', p.mode);
  check('which', p.levelCount > 1 ? remembered.which : 'current');
  check('paper', remembered.paper);
  check('overlap', remembered.overlap);
  check('poster', remembered.poster);
  const posterField = d.querySelector<HTMLElement>('[data-poster-field]')!;
  const overlapField = d.querySelector<HTMLElement>('[data-overlap-field]')!;
  const whichField = d.querySelector<HTMLElement>('[data-which-field]')!;
  const paperField = d.querySelector<HTMLElement>('[data-paper-field]')!;
  const keyField = d.querySelector<HTMLElement>('[data-key-field]')!;
  const keyBox = d.querySelector<HTMLInputElement>('[data-key]')!;
  keyBox.checked = remembered.key;
  const plan = d.querySelector<HTMLElement>('[data-plan]')!;
  const status = d.querySelector<HTMLElement>('[data-status]')!;
  const go = d.querySelector<HTMLButtonElement>('[data-go]')!;
  whichField.hidden = p.levelCount < 2;

  const read = () => ({
    kind: value('kind') as Kind,
    mode: value('mode') as 'gm' | 'player',
    which: (value('which') ?? 'current') as 'current' | 'all',
    paper: value('paper') as PaperId,
    overlap: Number(value('overlap') ?? 1),
    poster: (value('poster') ?? 'actual') as PosterSize,
    /** Only for the GM handout: notes are secret. */
    key: value('kind') === 'handout' && value('mode') === 'gm' && keyBox.checked,
  });

  // Recommendations are preselected until the user picks a size themselves.
  let paperTouched = false;
  let posterTouched = false;
  d.addEventListener('change', (e) => {
    const name = (e.target as HTMLInputElement).name;
    if (name === 'paper') paperTouched = true;
    if (name === 'poster') posterTouched = true;
  });
  const recommend = (name: 'paper' | 'poster', value: string, touched: boolean) => {
    d.querySelector<HTMLElement>(`[data-rec="${name}:${value}"]`)!.hidden = false;
    if (!touched) check(name, value);
  };

  const update = () => {
    for (const b of d.querySelectorAll<HTMLElement>('[data-rec]')) b.hidden = true;
    const pre = read();
    const preLevels = p.levels(pre.which);
    if (pre.kind === 'rooms') {
      const rooms = planRoomMaps(preLevels, pre.paper, pre.overlap, pre.mode);
      if (rooms.length) recommend('paper', recommendRoomPaper(rooms.map((r) => r.squares)).paper, paperTouched);
    } else if (pre.kind === 'poster') {
      recommend('poster', recommendPoster(preLevels.map((l) => ({ w: l.model.width + 2, h: l.model.height + 2 }))), posterTouched);
    }
    const o = read();
    Object.assign(remembered, { kind: o.kind, paper: o.paper, which: o.which, overlap: String(o.overlap), poster: o.poster, key: keyBox.checked });
    keyField.hidden = o.kind !== 'handout' || o.mode !== 'gm';
    paperField.hidden = o.kind === 'png' || o.kind === 'poster';
    posterField.hidden = o.kind !== 'poster';
    overlapField.hidden = o.kind !== 'battle' && o.kind !== 'rooms';
    go.disabled = false;
    const levels = p.levels(o.which);
    if (o.kind === 'battle') {
      const bp = planBattleMap(levels, o.paper, o.overlap);
      plan.innerHTML =
        `<strong>${bp.pages} page${bp.pages === 1 ? '' : 's'}</strong>: ` +
        bp.perLevel.map((l) => `${esc(l.name)} ${l.cols} × ${l.rows} ${l.landscape ? 'landscape' : 'portrait'}`).join(', ') +
        '. Print at 100 % (“actual size”), not “fit to page”.' +
        (bp.pages > MANY_PAGES
          ? `<br />That's a lot of paper. A <strong>Poster PDF</strong> at actual size gives the same scale on ` +
            `${levels.map((l) => shopSize({ w: l.model.width + 2, h: l.model.height + 2 })).join(' / ')}.`
          : '');
    } else if (o.kind === 'rooms') {
      const rooms = planRoomMaps(levels, o.paper, o.overlap, o.mode);
      if (!rooms.length) {
        go.disabled = true;
        plan.innerHTML =
          `<strong>No rooms are marked${o.which === 'current' && p.levelCount > 1 ? ' on this level' : ''}.</strong> ` +
          'Click a room on the map and tick “Print a battle map of this room” in the room panel.';
      } else {
        const pages = rooms.reduce((n, r) => n + r.cols * r.rows, 0);
        const multi = levels.length > 1;
        plan.innerHTML =
          `<strong>${rooms.length} room${rooms.length === 1 ? '' : 's'}, ${pages} page${pages === 1 ? '' : 's'}</strong>:<br />` +
          rooms
            .map((r) => {
              const pg = r.cols * r.rows;
              const size = `${r.squares.w - 2} × ${r.squares.h - 2} squares`;
              const pagesText =
                pg === 1 ? '1 page' : `${pg} pages (${r.cols} × ${r.rows}); fits on ${shopSize(r.squares)}`;
              const hidden = r.hiddenForPlayers && o.mode === 'player' ? ' <em>(secret room: prints as solid rock on the player map)</em>' : '';
              return `${multi ? `${esc(r.level)} · ` : ''}${esc(r.title)}: ${size}, ${pagesText}${hidden}`;
            })
            .join('<br />') +
          '<br />Print at 100 % (“actual size”), not “fit to page”.';
      }
    } else if (o.kind === 'poster') {
      const why =
        o.poster === 'actual' && recommendPoster(levels.map((l) => ({ w: l.model.width + 2, h: l.model.height + 2 }))) === 'actual'
          ? '<br />Even A0 is too small for 1 inch squares here, so actual size (a custom length from a roll) is recommended.'
          : '';
      plan.innerHTML =
        levels.map((l) => posterPlan(l, o.poster)).join('<br />') +
        why +
        '<br />Ask the print shop to print at 100 %, without scaling.';
    } else if (o.kind === 'handout') {
      const keyPages = o.key ? levels.reduce((n, l) => n + handoutKeyPages(l, o.paper).pages.length, 0) : 0;
      const pages = levels.length + keyPages;
      plan.textContent =
        `${pages} page${pages === 1 ? '' : 's'}: ` +
        (keyPages
          ? `${levels.length === 1 ? 'the map' : `${levels.length} maps`} and ${keyPages} key page${keyPages === 1 ? '' : 's'}.`
          : `one per level.`);
    } else {
      plan.textContent = levels.length > 1 ? `${levels.length} PNG files, one per level.` : '';
    }
  };
  d.addEventListener('change', update);
  update();

  go.addEventListener('click', async () => {
    const o = read();
    const settings: ExportSettings = { ...p.settings, mode: o.mode };
    const levels = p.levels(o.which);
    const base = slug(p.settings.projectName);
    const suffix = o.mode === 'gm' ? 'gm' : 'player';
    const progress = (t: string) => (status.textContent = t);
    go.disabled = true;
    status.classList.remove(css.error!);
    try {
      if (o.kind === 'png') {
        for (const l of levels) {
          progress(`Rendering ${l.name}…`);
          await new Promise((r) => setTimeout(r, 0));
          download(await exportPng(l, settings), `${base}-${slug(l.name)}-${suffix}.png`);
        }
      } else if (o.kind === 'battle') {
        const blob = await exportBattleMap(levels, settings, o.paper, o.overlap, progress);
        const lv = levels.length === 1 ? `-${slug(levels[0]!.name)}` : '';
        download(blob, `${base}${lv}-battlemap-${suffix}.pdf`);
      } else if (o.kind === 'rooms') {
        const blob = await exportRoomMaps(levels, settings, o.paper, o.overlap, progress);
        const lv = levels.length === 1 && p.levelCount > 1 ? `-${slug(levels[0]!.name)}` : '';
        download(blob, `${base}${lv}-rooms-${suffix}.pdf`);
      } else if (o.kind === 'poster') {
        const blob = await exportPoster(levels, settings, o.poster, progress);
        const lv = levels.length === 1 ? `-${slug(levels[0]!.name)}` : '';
        download(blob, `${base}${lv}-poster-${o.poster}-${suffix}.pdf`);
      } else {
        const blob = await exportHandout(levels, settings, o.paper, progress, o.key);
        const lv = levels.length === 1 ? `-${slug(levels[0]!.name)}` : '';
        download(blob, `${base}${lv}-handout-${suffix}.pdf`);
      }
      progress('Done – check your downloads.');
    } catch (e) {
      status.classList.add(css.error!);
      progress(`Export failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      go.disabled = false;
    }
  });
}
