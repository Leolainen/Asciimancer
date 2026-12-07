import { exportBattleMap, exportHandout, exportPng, planBattleMap, type ExportLevel, type ExportSettings } from '../export/exporters';
import { PAPERS, type PaperId } from '../export/layout';
import { download, slug } from '../storage/projects';
import { dialogCss as css, esc, openDialog } from './dialog';

export interface ExportDialogProps {
  settings: Omit<ExportSettings, 'mode'>;
  mode: 'gm' | 'player';
  levelCount: number;
  currentLevel: number;
  levels: (which: 'current' | 'all') => ExportLevel[];
}

type Kind = 'png' | 'battle' | 'handout';

const remembered: { kind: Kind; paper: PaperId; which: 'current' | 'all'; overlap: string } = {
  kind: 'png',
  paper: 'a4',
  which: 'current',
  overlap: '1',
};

const radio = (name: string, value: string, label: string, hint = '') =>
  `<label class="${css.option}"><input type="radio" name="${name}" value="${value}" /> ${label}${hint ? ` <span class="${css.itemMeta}">${hint}</span>` : ''}</label>`;

export function openExportDialog(p: ExportDialogProps) {
  const d = openDialog(
    'Export',
    `
    <fieldset class="${css.fieldset}" style="flex-direction: column">
      <legend class="${css.legend}">Format</legend>
      ${radio('kind', 'png', 'Image (PNG)', 'for phone and laptop')}
      ${radio('kind', 'battle', 'Battle map PDF', '1 inch = 5 ft, split over several pages')}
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
      ${(Object.keys(PAPERS) as PaperId[]).map((id) => radio('paper', id, PAPERS[id].name)).join('')}
    </fieldset>
    <fieldset class="${css.fieldset}" data-overlap-field>
      <legend class="${css.legend}">Overlap between pages</legend>
      ${radio('overlap', '1', '1 square', 'easier to line up')}
      ${radio('overlap', '0', 'None', 'fewer pages; trim and butt the edges')}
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
  const overlapField = d.querySelector<HTMLElement>('[data-overlap-field]')!;
  const whichField = d.querySelector<HTMLElement>('[data-which-field]')!;
  const paperField = d.querySelector<HTMLElement>('[data-paper-field]')!;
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
  });

  const update = () => {
    const o = read();
    Object.assign(remembered, { kind: o.kind, paper: o.paper, which: o.which, overlap: String(o.overlap) });
    paperField.hidden = o.kind === 'png';
    overlapField.hidden = o.kind !== 'battle';
    const levels = p.levels(o.which);
    if (o.kind === 'battle') {
      const bp = planBattleMap(levels, o.paper, o.overlap);
      plan.innerHTML =
        `<strong>${bp.pages} page${bp.pages === 1 ? '' : 's'}</strong>: ` +
        bp.perLevel.map((l) => `${esc(l.name)} ${l.cols} × ${l.rows} ${l.landscape ? 'landscape' : 'portrait'}`).join(', ') +
        '. Print at 100 % (“actual size”), not “fit to page”.';
    } else if (o.kind === 'handout') {
      plan.textContent = `${levels.length} page${levels.length === 1 ? '' : 's'}, one per level.`;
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
      } else {
        const blob = await exportHandout(levels, settings, o.paper, progress);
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
