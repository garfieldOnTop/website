import { wishlist } from './wishlist.js';
import { track } from './analytics.js';

const normalise = (value) =>
  String(value)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const validCategories = new Set(['all', 'bouquets', 'candles', 'gifts', 'saved']);

export function initShop() {
  const grid = document.querySelector('[data-shop-grid]');
  if (!grid) return;

  const cards = [...grid.querySelectorAll('[data-product-card]')];
  const filters = [...document.querySelectorAll('[data-filter]')];
  const searchForm = document.querySelector('[data-shop-search]');
  const searchInput = document.querySelector('[data-shop-search-input]');
  const countEl = document.querySelector('[data-result-count]');
  const clears = [...document.querySelectorAll('[data-clear-filters]')];
  const empty = document.querySelector('[data-empty]');

  const params = new URLSearchParams(window.location.search);
  let category = params.get('category') || 'all';
  let query = params.get('q') || '';

  if (!validCategories.has(category)) category = 'all';
  if (category === 'saved' && wishlist.count === 0) category = 'all';

  if (searchInput) searchInput.value = query;

  const syncUrl = () => {
    const url = new URL(window.location.href);
    if (category === 'all') url.searchParams.delete('category');
    else url.searchParams.set('category', category);
    if (query.trim()) url.searchParams.set('q', query.trim());
    else url.searchParams.delete('q');
    url.hash = '';
    window.history.replaceState(null, '', url);
  };

  const apply = () => {
    const words = normalise(query).trim().split(/\s+/).filter(Boolean);
    let visible = 0;

    cards.forEach((card) => {
      const id = card.id.replace(/^product-/, '');
      const matchesCategory =
        category === 'all' ||
        (category === 'saved' ? wishlist.has(id) : card.dataset.category === category);
      const haystack = normalise(card.dataset.search || '');
      const matchesQuery = words.every((word) => haystack.includes(word));
      const show = matchesCategory && matchesQuery;

      card.classList.toggle('is-filtered-out', !show);
      if (show) visible += 1;
    });

    filters.forEach((button) => {
      const active = button.dataset.filter === category;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });

    if (countEl) {
      if (!visible) countEl.textContent = 'Nothing found';
      else countEl.textContent = `${visible} ${visible === 1 ? 'piece' : 'pieces'}`;
    }

    clears.forEach((button) => {
      button.hidden = category === 'all' && !query.trim();
    });

    if (empty) empty.hidden = visible > 0;
    syncUrl();
  };

  const setCategory = (next) => {
    category = next;
    apply();
    track('filter_products', { category });
  };

  filters.forEach((button) => {
    button.addEventListener('click', () => setCategory(button.dataset.filter));
  });

  let timer = null;
  searchInput?.addEventListener('input', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      query = searchInput.value;
      apply();
    }, 150);
  });

  searchForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    query = searchInput?.value ?? '';
    apply();
    if (query.trim()) track('search', { query });
  });

  clears.forEach((button) => {
    button.addEventListener('click', () => {
      if (searchInput) searchInput.value = '';
      query = '';
      category = 'all';
      apply();
      searchInput?.focus();
    });
  });

  document.addEventListener('ma:wishlist-change', () => {
    if (category === 'saved' && wishlist.count === 0) category = 'all';
    apply();
  });

  apply();

  // Deep links such as shop.html?category=candles#product-rouge should still
  // land on the product even when a filter would hide it.
  if (window.location.hash.startsWith('#product-')) {
    const target = document.querySelector(window.location.hash);
    if (target?.classList.contains('is-filtered-out')) {
      if (searchInput) searchInput.value = '';
      query = '';
      category = 'all';
      apply();
    }
    target?.scrollIntoView({ block: 'center' });
  }
}
