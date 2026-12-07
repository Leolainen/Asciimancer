import type { Level } from '../model/project';
import css from './levels.module.css';

export interface LevelTabsProps {
  levels: Level[];
  active: number;
  onSelect: (index: number) => void;
  onAdd: () => void;
  onRename: (index: number, name: string) => void;
  onDelete: (index: number) => void;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** Level tabs. Double-click (or ✎) renames inline; × deletes after confirming. */
export function renderLevelTabs(el: HTMLElement, p: LevelTabsProps) {
  el.className = css.bar!;
  el.setAttribute('role', 'tablist');
  el.setAttribute('aria-label', 'Levels');
  el.innerHTML = `
    ${p.levels
      .map(
        (l, i) => `
      <div class="${css.tab} ${i === p.active ? css.active : ''}" data-index="${i}">
        <button class="${css.name}" role="tab" aria-selected="${i === p.active}" data-select="${i}">
          <span class="${css.num}">${i + 1}</span>${esc(l.name)}
        </button>
        ${
          i === p.active
            ? `<button class="${css.icon}" data-rename="${i}" aria-label="Rename level" title="Rename">✎</button>
               ${p.levels.length > 1 ? `<button class="${css.icon}" data-delete="${i}" aria-label="Delete level" title="Delete">×</button>` : ''}`
            : ''
        }
      </div>`,
      )
      .join('')}
    <button class="${css.add}" data-add>+ Add level</button>
    <span class="${css.hint}">Stairs: <code>&gt;</code> down to the next level, <code>&lt;</code> up, <code>&gt;3</code> to level 3</span>
  `;

  const startRename = (i: number) => {
    const tab = el.querySelector<HTMLElement>(`[data-index="${i}"]`)!;
    const input = document.createElement('input');
    input.className = css.input!;
    input.value = p.levels[i]!.name;
    input.setAttribute('aria-label', 'Level name');
    tab.replaceChildren(input);
    input.focus();
    input.select();
    let done = false;
    const finish = (commit: boolean) => {
      if (done) return;
      done = true;
      const name = input.value.trim();
      if (commit && name) p.onRename(i, name);
      else renderLevelTabs(el, p);
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') finish(true);
      if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
  };

  el.querySelectorAll<HTMLButtonElement>('[data-select]').forEach((b) => {
    const i = Number(b.dataset.select);
    b.addEventListener('click', () => i !== p.active && p.onSelect(i));
    b.addEventListener('dblclick', () => startRename(i));
  });
  el.querySelector('[data-rename]')?.addEventListener('click', () => startRename(p.active));
  el.querySelector('[data-delete]')?.addEventListener('click', () => {
    const later = p.levels.length - 1 - p.active;
    const renumber = later > 0 ? ` Levels after it are renumbered, so check stairs like ">${p.active + 2}".` : '';
    if (window.confirm(`Delete "${p.levels[p.active]!.name}" with its map, room styles and props?${renumber}`)) {
      p.onDelete(p.active);
    }
  });
  el.querySelector('[data-add]')!.addEventListener('click', p.onAdd);
}
