import { PROP_DEFS, type PropKind } from '../model/props';
import { drawPropThumbnail, type Theme } from '../render';
import css from './palette.module.css';

const THUMB = 40;

/** Strip of prop buttons with thumbnails drawn in the current map style. */
export function renderPalette(el: HTMLElement, theme: Theme, active: PropKind | null, onPick: (k: PropKind | null) => void) {
  el.innerHTML = '';
  el.className = css.palette!;
  const groups = [...new Set(PROP_DEFS.map((d) => d.group))];
  for (const group of groups) {
    const g = document.createElement('div');
    g.className = css.group!;
    g.setAttribute('role', 'group');
    g.setAttribute('aria-label', group);
    for (const def of PROP_DEFS.filter((d) => d.group === group)) {
      const b = document.createElement('button');
      b.className = `${css.item} ${def.id === active ? css.active : ''}`;
      b.title = `${def.name} (${def.w * 5}×${def.h * 5} ft)`;
      b.setAttribute('aria-label', def.name);
      b.setAttribute('aria-pressed', String(def.id === active));
      const dpr = window.devicePixelRatio || 1;
      const c = document.createElement('canvas');
      c.width = THUMB * dpr;
      c.height = THUMB * dpr;
      c.style.width = `${THUMB}px`;
      c.style.height = `${THUMB}px`;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = theme.floor.startsWith('rgba') ? theme.paper : theme.floor;
      ctx.fillRect(0, 0, c.width, c.height);
      drawPropThumbnail(ctx, def.id, theme, THUMB * dpr);
      b.append(c);
      b.addEventListener('click', () => onPick(def.id === active ? null : def.id));
      g.append(b);
    }
    el.append(g);
  }
  const hint = document.createElement('span');
  hint.className = css.hint!;
  hint.textContent = active
    ? 'Click the map to place · Shift-click to place several · Esc to stop'
    : 'Pick a prop, then click the map';
  el.append(hint);
}
