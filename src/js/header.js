/**
 * Sticky header: gains a border and more opaque background once the page has
 * scrolled, without doing layout work in the scroll handler itself.
 */
export function initHeader() {
  const header = document.querySelector('[data-header]');
  if (!header) return;

  let ticking = false;
  let scrolled = false;

  const update = () => {
    const next = window.scrollY > 8;
    if (next !== scrolled) {
      scrolled = next;
      header.classList.toggle('is-scrolled', next);
    }
    ticking = false;
  };

  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(update);
  };

  update();
  window.addEventListener('scroll', onScroll, { passive: true });
}
