import { SAMPLES } from '../samples';
import { projectFromJson, type ProjectData } from '../storage/projects';
import { dialogCss as css, esc, openDialog } from './dialog';

/** "New from example…": pick an example project; it opens as a new project (never overwrites). */
export function openExamplesDialog(onPick: (data: ProjectData) => void) {
  const examples = SAMPLES.map((s) => ({ ...s, data: projectFromJson(s.json) }));
  const d = openDialog(
    'New from example',
    `
    <p class="${css.text}">Each example opens as a new project of your own, to explore or change.</p>
    <ul class="${css.examples}">
      ${examples
        .map((e) => {
          const levels = e.data.levels.length;
          return `
        <li>
          <button class="${css.example}" data-example="${e.id}">
            <img class="${css.exampleThumb}" src="${e.thumb}" alt="" width="240" height="180" loading="lazy" />
            <span class="${css.exampleName}">${esc(e.data.name)}</span>
            <span class="${css.itemMeta}">${esc(e.description)}${levels > 1 ? ` ${levels} levels.` : ''}</span>
          </button>
        </li>`;
        })
        .join('')}
    </ul>`,
    { wide: true },
  );
  for (const b of d.querySelectorAll<HTMLButtonElement>('[data-example]')) {
    b.addEventListener('click', () => {
      const e = examples.find((x) => x.id === b.dataset.example)!;
      d.close();
      // A fresh copy: the example list keeps its own.
      onPick(projectFromJson(e.json));
    });
  }
}
