import { footprint, propDef, type Prop } from '../model/props';
import css from './inspector.module.css';

export interface PropPanelProps {
  prop: Prop;
  /** Label of the room the prop stands in, if any. */
  roomLabel: string | null;
  onRotate: (dir: 1 | -1) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onClose: () => void;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export function renderPropPanel(el: HTMLElement, p: PropPanelProps) {
  const def = propDef(p.prop.kind);
  const fp = footprint(p.prop.kind, p.prop.rot);
  el.innerHTML = `
    <div class="${css.header}">
      <h2 class="${css.title}">${esc(def.name)}</h2>
      <button class="${css.close}" data-close aria-label="Close prop panel">×</button>
    </div>
    <p class="${css.meta}">${fp.w * 5} × ${fp.h * 5} ft · ${p.roomLabel ? `in ${esc(p.roomLabel)}` : 'outside any room'}</p>
    <section class="${css.section}">
      <h3 class="${css.label}">Rotate</h3>
      <div class="${css.colorRow}">
        <button class="${css.small}" data-rot="-1">↺ Left</button>
        <button class="${css.small}" data-rot="1">↻ Right</button>
        <span class="${css.hint}">${p.prop.rot}°</span>
      </div>
    </section>
    <section class="${css.section}">
      <div class="${css.colorRow}">
        <button class="${css.small}" data-dup>Duplicate</button>
        <button class="${css.small}" data-del>Delete</button>
      </div>
    </section>
    <p class="${css.hint}">Drag to move (hold Alt to move freely, off the grid).<br />
      Keys: R rotate · arrows nudge · Ctrl+D duplicate · Delete remove · Esc deselect</p>
  `;
  el.querySelector('[data-close]')!.addEventListener('click', p.onClose);
  for (const b of el.querySelectorAll<HTMLButtonElement>('[data-rot]')) {
    b.addEventListener('click', () => p.onRotate(Number(b.dataset.rot) as 1 | -1));
  }
  el.querySelector('[data-dup]')!.addEventListener('click', p.onDuplicate);
  el.querySelector('[data-del]')!.addEventListener('click', p.onDelete);
}
