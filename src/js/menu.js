import { openDialog, closeDialog } from './ui.js';

const dialog = () => document.getElementById('menu-dialog');

export function initMenu() {
  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-menu-open]')) {
      event.preventDefault();
      const el = dialog();
      if (!el) return;
      openDialog(el);
      el.classList.add('is-open');
      return;
    }

    if (event.target.closest('[data-menu-close]')) {
      const el = dialog();
      if (!el) return;
      closeDialog(el);
    }
  });

  const el = dialog();
  if (el) {
    el.addEventListener('close', () => el.classList.remove('is-open'));
  }
}
