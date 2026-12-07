import { buildPrompt } from '../model/prompt';
import { dialogCss as css, openDialog } from './dialog';

let lastDescription = '';
let lastRulers = false;

export function openPromptDialog() {
  const d = openDialog(
    'Prompt for your AI',
    `
    <p class="${css.text}">Give this prompt to ChatGPT, Claude or another AI to get ASCII maps this app can read.
      Describe your dungeon below and it's added to the prompt.</p>
    <label class="${css.fieldset}">
      <span class="${css.legend}">Describe your dungeon (optional)</span>
      <textarea class="${css.textarea}" rows="3" data-desc placeholder="e.g. A ruined dwarven mine in two levels: a guard post and forge above, flooded tunnels and a hidden shrine below."></textarea>
    </label>
    <fieldset class="${css.fieldset}">
      <legend class="${css.legend}">Scale</legend>
      <label class="${css.option}"><input type="radio" name="rulers" value="no" /> Without rulers (2 characters × 1 row = 5 ft)</label>
      <label class="${css.option}"><input type="radio" name="rulers" value="yes" /> With rulers (feet written along the top and left)</label>
    </fieldset>
    <textarea class="${css.textarea} ${css.code}" readonly data-prompt aria-label="Prompt"></textarea>
    <div class="${css.footer}">
      <span class="${css.status}" data-status></span>
      <button class="${css.primary}" data-copy>Copy prompt</button>
    </div>`,
    { wide: true },
  );
  const desc = d.querySelector<HTMLTextAreaElement>('[data-desc]')!;
  const out = d.querySelector<HTMLTextAreaElement>('[data-prompt]')!;
  const status = d.querySelector<HTMLElement>('[data-status]')!;
  const radios = [...d.querySelectorAll<HTMLInputElement>('input[name="rulers"]')];
  desc.value = lastDescription;
  radios.find((r) => r.value === (lastRulers ? 'yes' : 'no'))!.checked = true;

  const update = () => {
    lastDescription = desc.value;
    lastRulers = radios.find((r) => r.checked)?.value === 'yes';
    out.value = buildPrompt({ rulers: lastRulers, description: lastDescription });
    status.textContent = '';
  };
  desc.addEventListener('input', update);
  for (const r of radios) r.addEventListener('change', update);
  update();

  d.querySelector('[data-copy]')!.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(out.value);
    } catch {
      out.select();
      document.execCommand('copy');
    }
    status.textContent = 'Copied to the clipboard.';
  });
}
