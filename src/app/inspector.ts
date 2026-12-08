import {
  applyPreset,
  BLOCK_STYLES,
  FLOORS,
  PRESETS,
  WALL_STYLES,
  type PlayerVisibility,
  type RoomStyle,
} from '../model/roomStyle';
import type { StairLink } from '../model/project';
import type { Room } from '../parser';
import css from './inspector.module.css';

export interface InspectorProps {
  room: Room;
  style: RoomStyle;
  /** Room owns # areas (so the block style matters). */
  hasBlocks: boolean;
  /** Stairs inside this room. */
  stairs: StairLink[];
  onGoToLevel: (level: number) => void;
  /** `rebuild` = the panel must be redrawn (preset/reset); text edits don't rebuild to keep focus. */
  onChange: (style: RoomStyle, rebuild: boolean) => void;
  onClose: () => void;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const options = (list: readonly { id: string; name: string }[], current: string) =>
  list.map((o) => `<option value="${o.id}" ${o.id === current ? 'selected' : ''}>${esc(o.name)}</option>`).join('');

export function renderInspector(el: HTMLElement, p: InspectorProps) {
  const { room, style } = p;
  const floor = style.floor ?? 'default';
  const color = style.tint ?? FLOORS.find((f) => f.id === floor)?.color ?? '#ffffff';
  const title = [style.number ?? room.number, style.name ?? room.name].filter(Boolean).join(' · ') || 'Unnamed room';

  el.innerHTML = `
    <div class="${css.header}">
      <h2 class="${css.title}">${esc(title)}</h2>
      <button class="${css.close}" data-close aria-label="Close room panel">×</button>
    </div>
    <p class="${css.meta}">${room.bounds.w * 5} × ${room.bounds.h * 5} ft · ${room.cellCount} squares</p>

    ${
      p.stairs.length
        ? `<section class="${css.section}">
            <h3 class="${css.label}">Stairs</h3>
            ${p.stairs
              .map((st) =>
                st.valid
                  ? `<button class="${css.small} ${css.stairs}" data-goto="${st.target}">${st.kind === 'stairs-down' ? '↓ Down' : '↑ Up'} to level ${st.target} →</button>`
                  : `<p class="${css.hint}">${st.kind === 'stairs-down' ? '↓ Down' : '↑ Up'} to level ${st.target}, which doesn't exist yet</p>`,
              )
              .join('')}
          </section>`
        : ''
    }

    <section class="${css.section}">
      <h3 class="${css.label}">Battle map</h3>
      <label class="${css.check}">
        <input type="checkbox" data-battle ${style.battleMap ? 'checked' : ''} />
        Print a battle map of this room
      </label>
      <p class="${css.hint}">Marked rooms go into Export → Room battle maps, one page each at 1 inch = 5 ft.</p>
    </section>

    <section class="${css.section}">
      <h3 class="${css.label}">Presets</h3>
      <div class="${css.presets}">
        ${PRESETS.map(
          (pr) =>
            `<button class="${css.preset} ${style.preset === pr.id ? css.presetActive : ''}" data-preset="${pr.id}">${esc(pr.name)}</button>`,
        ).join('')}
      </div>
    </section>

    <section class="${css.section}">
      <h3 class="${css.label}">Look</h3>
      <label class="${css.row}">Floor
        <select class="${css.input}" data-floor>${options(FLOORS, floor)}</select>
      </label>
      <div class="${css.row}">Floor colour
        <span class="${css.colorRow}">
          <input type="color" class="${css.color}" data-tint value="${color}" />
          <button class="${css.small}" data-clear-tint ${style.tint ? '' : 'disabled'}>Default</button>
        </span>
      </div>
      <div class="${css.row}">Setting
        <span class="${css.toggle}" role="group" aria-label="Indoor or outdoor">
          <button data-outdoor="false" class="${!style.outdoor ? css.toggleOn : ''}">Indoor</button>
          <button data-outdoor="true" class="${style.outdoor ? css.toggleOn : ''}">Outdoor</button>
        </span>
      </div>
      <label class="${css.row}">Walls
        <select class="${css.input}" data-walls>${options(WALL_STYLES, style.walls ?? 'default')}</select>
      </label>
      ${
        p.hasBlocks
          ? `<label class="${css.row}"># areas
              <select class="${css.input}" data-blocks>${options(BLOCK_STYLES, style.blocks ?? 'rock')}</select>
            </label>`
          : ''
      }
    </section>

    <section class="${css.section}">
      <h3 class="${css.label}">Label</h3>
      <label class="${css.row}">Number
        <input class="${css.input}" data-number value="${esc(style.number ?? room.number ?? '')}" />
      </label>
      <label class="${css.row}">Name
        <input class="${css.input}" data-name value="${esc(style.name ?? room.name ?? '')}" />
      </label>
      <label class="${css.stack}">GM notes <span class="${css.hint}">one per line</span>
        <textarea class="${css.textarea} ${css.notes}" rows="3" data-notes>${esc(style.notes ?? room.notes.join('\n'))}</textarea>
      </label>
      <label class="${css.row}">Player map
        <select class="${css.input}" data-player>
          ${options(
            [
              { id: 'default', name: 'Follow map setting' },
              { id: 'show-name', name: 'Show name to players' },
              { id: 'hidden', name: 'Hide room (secret)' },
            ],
            style.player ?? 'default',
          )}
        </select>
      </label>
    </section>

    <button class="${css.reset}" data-reset>Reset room to ASCII defaults</button>
  `;

  const $ = <T extends Element>(sel: string) => el.querySelector<T>(sel);
  /** The panel's working copy; every edit produces a new style from it. */
  let current: RoomStyle = { ...style };
  const commit = (next: RoomStyle, rebuild: boolean) => {
    for (const k of Object.keys(next) as (keyof RoomStyle)[]) if (next[k] === undefined) delete next[k];
    current = next;
    p.onChange(next, rebuild);
  };
  /** Manual look edits leave any preset. */
  const look = (patch: Partial<RoomStyle>, rebuild = true) => {
    const next: RoomStyle = { ...current, ...patch };
    delete next.preset;
    commit(next, rebuild);
  };
  /** Label edits: store an override only when it differs from the ASCII. */
  const label = (key: 'number' | 'name' | 'notes', value: string, ascii: string) =>
    commit({ ...current, [key]: value === ascii ? undefined : value }, false);

  $('[data-close]')!.addEventListener('click', p.onClose);
  for (const b of el.querySelectorAll<HTMLButtonElement>('[data-goto]')) {
    b.addEventListener('click', () => p.onGoToLevel(Number(b.dataset.goto)));
  }
  for (const b of el.querySelectorAll<HTMLButtonElement>('[data-preset]')) {
    b.addEventListener('click', () => commit(applyPreset(current, b.dataset.preset!), true));
  }
  $<HTMLSelectElement>('[data-floor]')!.addEventListener('change', (e) =>
    look({ floor: (e.target as HTMLSelectElement).value as RoomStyle['floor'] }),
  );
  const tint = $<HTMLInputElement>('[data-tint]')!;
  tint.addEventListener('input', () => look({ tint: tint.value }, false));
  tint.addEventListener('change', () => look({ tint: tint.value }, true));
  $('[data-clear-tint]')!.addEventListener('click', () => look({ tint: undefined }));
  for (const b of el.querySelectorAll<HTMLButtonElement>('[data-outdoor]')) {
    b.addEventListener('click', () => look({ outdoor: b.dataset.outdoor === 'true' ? true : undefined }));
  }
  $<HTMLSelectElement>('[data-walls]')!.addEventListener('change', (e) => {
    const v = (e.target as HTMLSelectElement).value as RoomStyle['walls'];
    look({ walls: v === 'default' ? undefined : v });
  });
  $<HTMLSelectElement>('[data-blocks]')?.addEventListener('change', (e) => {
    const v = (e.target as HTMLSelectElement).value as RoomStyle['blocks'];
    look({ blocks: v === 'rock' ? undefined : v });
  });
  $<HTMLInputElement>('[data-number]')!.addEventListener('input', (e) =>
    label('number', (e.target as HTMLInputElement).value, room.number ?? ''),
  );
  $<HTMLInputElement>('[data-name]')!.addEventListener('input', (e) =>
    label('name', (e.target as HTMLInputElement).value, room.name ?? ''),
  );
  // The notes box grows with its text (up to a cap set in CSS, then it scrolls).
  const notesBox = $<HTMLTextAreaElement>('[data-notes]')!;
  const grow = () => {
    notesBox.style.height = 'auto';
    notesBox.style.height = `${notesBox.scrollHeight + 2}px`;
  };
  requestAnimationFrame(grow); // after layout, so scrollHeight is real
  notesBox.addEventListener('input', () => {
    grow();
    label('notes', notesBox.value, room.notes.join('\n'));
  });
  $<HTMLSelectElement>('[data-player]')!.addEventListener('change', (e) => {
    const v = (e.target as HTMLSelectElement).value as PlayerVisibility;
    commit({ ...current, player: v === 'default' ? undefined : v }, false);
  });
  $<HTMLInputElement>('[data-battle]')!.addEventListener('change', (e) =>
    commit({ ...current, battleMap: (e.target as HTMLInputElement).checked || undefined }, false),
  );
  // Reset is about the room's look and labels; keep the battle-map mark.
  $('[data-reset]')!.addEventListener('click', () => commit({ battleMap: current.battleMap }, true));
}
