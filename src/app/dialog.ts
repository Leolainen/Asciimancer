import css from './dialog.module.css';

export { css as dialogCss };

/** Opens a modal <dialog>; the returned element is removed from the page when closed. */
export function openDialog(title: string, body: string, o: { wide?: boolean } = {}) {
  const d = document.createElement('dialog');
  d.className = `${css.dialog} ${o.wide ? css.wide : ''}`;
  d.innerHTML = `
    <div class="${css.inner}">
      <div class="${css.header}">
        <h2 class="${css.title}">${title}</h2>
        <button class="${css.close}" data-dialog-close aria-label="Close">×</button>
      </div>
      ${body}
    </div>`;
  document.body.append(d);
  d.querySelector('[data-dialog-close]')!.addEventListener('click', () => d.close());
  // Click on the backdrop closes.
  d.addEventListener('click', (e) => e.target === d && d.close());
  d.addEventListener('close', () => d.remove());
  d.showModal();
  return d;
}

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
