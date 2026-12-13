import { products, formatPrice } from '../data/products.js';
import { escapeHtml, openDialog, closeDialog } from './ui.js';
import { track } from './analytics.js';

const imageBase = `${import.meta.env.BASE_URL}assets/img`;
const dialog = () => document.getElementById('search-dialog');

const normalise = (value) =>
  String(value)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const haystack = (product) =>
  normalise(
    [product.name, product.notes, product.categoryLabel, product.blurb].join(' ')
  );

const matches = (query) => {
  const q = normalise(query).trim();
  if (!q) return [];
  const words = q.split(/\s+/).filter(Boolean);
  return products
    .filter((product) => words.every((word) => haystack(product).includes(word)))
    .slice(0, 6);
};

function resultMarkup(product) {
  return `<a class="search-result" href="shop.html#product-${product.id}">
    <img src="${imageBase}/${product.image}-480.webp" alt="" width="54" height="68" loading="lazy" decoding="async" />
    <span>
      <span class="search-result__name">${escapeHtml(product.name)}</span>
      <span class="search-result__meta">${escapeHtml(product.notes)}</span>
    </span>
    <span class="search-result__price">${formatPrice(product.price)}</span>
  </a>`;
}

function render(query) {
  const results = document.querySelector('[data-search-results]');
  if (!results) return;

  if (!query.trim()) {
    results.innerHTML = '';
    return;
  }

  const found = matches(query);
  results.innerHTML = found.length
    ? found.map(resultMarkup).join('')
    : `<p class="search-empty">No pieces match “${escapeHtml(query.trim())}”. Try “roses”, “candle” or “gift”.</p>`;
}

export function initSearch() {
  const el = dialog();
  if (!el) return;

  const input = el.querySelector('[data-search-input]');
  let timer = null;

  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-search-open]')) {
      event.preventDefault();
      openDialog(el);
      window.setTimeout(() => input?.focus({ preventScroll: true }), 40);
      return;
    }

    if (event.target.closest('[data-search-close]')) {
      closeDialog(el);
    }
  });

  const form = el.querySelector('[data-search-form]');
  form?.addEventListener('submit', (event) => {
    event.preventDefault();
    const query = input?.value.trim() ?? '';
    if (!query) {
      input?.focus();
      return;
    }
    track('search', { query });
    window.location.assign(new URL(`shop.html?q=${encodeURIComponent(query)}`, document.baseURI).href);
  });

  input?.addEventListener('input', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => render(input.value), 110);
  });

  el.addEventListener('close', () => {
    if (input) input.value = '';
    render('');
  });
}
