let toastTimer = null;

export function showToast(message) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove('is-visible'), 3600);
}

export function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export function syncScrollLock() {
  const open = document.querySelector('dialog[open]');
  document.body.classList.toggle('is-locked', Boolean(open));
  if (open) {
    window.maLenis?.stop();
  } else {
    window.maLenis?.start();
  }
}

export function openDialog(dialog) {
  if (!dialog || dialog.open) return;
  dialog.showModal();
  syncScrollLock();
}

export function closeDialog(dialog) {
  if (!dialog || !dialog.open) return;
  dialog.close();
  syncScrollLock();
}

export function initDialogs() {
  document.querySelectorAll('dialog').forEach((dialog) => {
    dialog.addEventListener('close', syncScrollLock);
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) closeDialog(dialog);
    });
  });
}

export function resolvePage(path) {
  return new URL(path, document.baseURI).href;
}
