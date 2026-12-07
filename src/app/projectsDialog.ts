import { deleteProject, listProjects, projectFromJson, type ProjectData, type ProjectSummary } from '../storage/projects';
import { dialogCss as css, esc, openDialog } from './dialog';

export interface ProjectsDialogProps {
  currentId: string;
  /** Makes sure the current project is saved before listing. */
  flush: () => Promise<void>;
  onOpen: (id: string) => void;
  onNew: () => void;
  onImport: (data: ProjectData) => void;
  onExportJson: () => void;
}

const when = (t: number) =>
  new Date(t).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export async function openProjectsDialog(p: ProjectsDialogProps) {
  const d = openDialog(
    'Projects',
    `
    <p class="${css.text}">Projects are saved automatically in this browser. Export a project as a
      .json file to back it up or move it to another computer.</p>
    <div class="${css.row}">
      <button class="${css.button}" data-new>+ New project</button>
      <button class="${css.button}" data-import>Import .json…</button>
      <button class="${css.button}" data-export>Export current as .json</button>
      <input type="file" accept=".json,application/json" data-file hidden />
    </div>
    <ul class="${css.list}" data-list><li class="${css.item}">Loading…</li></ul>
    <p class="${css.status}" data-status></p>`,
  );
  const list = d.querySelector<HTMLUListElement>('[data-list]')!;
  const status = d.querySelector<HTMLElement>('[data-status]')!;
  const file = d.querySelector<HTMLInputElement>('[data-file]')!;
  const fail = (msg: string) => {
    status.classList.add(css.error!);
    status.textContent = msg;
  };

  const show = (items: ProjectSummary[]) => {
    list.innerHTML = items
      .map((it) => {
        const current = it.id === p.currentId;
        return `
        <li class="${css.item} ${current ? css.current : ''}">
          <span class="${css.itemName}">${esc(it.name)}</span>
          ${current ? `<span class="${css.badge}">open</span>` : ''}
          <span class="${css.itemMeta}">${it.levelCount} level${it.levelCount === 1 ? '' : 's'} · ${when(it.updatedAt)}</span>
          ${
            current
              ? ''
              : `<button class="${css.button}" data-open="${it.id}">Open</button>
                 <button class="${css.button} ${css.danger}" data-delete="${it.id}" aria-label="Delete ${esc(it.name)}">Delete</button>`
          }
        </li>`;
      })
      .join('');
    for (const b of list.querySelectorAll<HTMLButtonElement>('[data-open]')) {
      b.addEventListener('click', () => {
        d.close();
        p.onOpen(b.dataset.open!);
      });
    }
    for (const b of list.querySelectorAll<HTMLButtonElement>('[data-delete]')) {
      b.addEventListener('click', async () => {
        const it = items.find((x) => x.id === b.dataset.delete)!;
        if (!window.confirm(`Delete "${it.name}" from this browser? This can't be undone.`)) return;
        await deleteProject(it.id);
        show(await listProjects());
      });
    }
  };

  try {
    await p.flush();
    show(await listProjects());
  } catch (e) {
    list.innerHTML = '';
    fail(`Browser storage isn't available (${e instanceof Error ? e.message : e}). Use .json export to keep your work.`);
  }

  d.querySelector('[data-new]')!.addEventListener('click', () => {
    d.close();
    p.onNew();
  });
  d.querySelector('[data-export]')!.addEventListener('click', p.onExportJson);
  d.querySelector('[data-import]')!.addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    if (!f) return;
    try {
      const data = projectFromJson(await f.text());
      d.close();
      p.onImport(data);
    } catch (e) {
      fail(`Couldn't import ${f.name}: ${e instanceof Error ? e.message : e}`);
    }
    file.value = '';
  });
}
