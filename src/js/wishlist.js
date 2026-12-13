import { products } from '../data/products.js';
import { local } from './store.js';
import { showToast } from './ui.js';

const WISH_KEY = 'ma:wishlist:v1';
const valid = new Set(products.map((product) => product.id));

const clean = (value) =>
  Array.isArray(value) ? [...new Set(value.map(String).filter((id) => valid.has(id)))] : [];

let saved = clean(local.get(WISH_KEY, []));

const save = () => {
  local.set(WISH_KEY, saved);
  document.dispatchEvent(new CustomEvent('ma:wishlist-change', { detail: { saved: [...saved] } }));
};

export const wishlist = {
  get ids() {
    return [...saved];
  },
  has: (id) => saved.includes(id),
  get count() {
    return saved.length;
  },
  toggle(id) {
    if (!valid.has(id)) return false;
    const product = products.find((entry) => entry.id === id);
    const index = saved.indexOf(id);

    if (index === -1) {
      saved.push(id);
      showToast(`${product ? product.name : 'Item'} saved for later.`);
    } else {
      saved.splice(index, 1);
      showToast('Removed from your saved list.');
    }

    save();
    render();
    return index === -1;
  },
};

function render() {
  document.querySelectorAll('[data-wishlist]').forEach((button) => {
    const active = saved.includes(button.dataset.wishlist);
    button.setAttribute('aria-pressed', String(active));
    const product = products.find((entry) => entry.id === button.dataset.wishlist);
    if (product) {
      button.setAttribute(
        'aria-label',
        active ? `Remove ${product.name} from your list` : `Save ${product.name} to your list`
      );
    }
  });

  document.querySelectorAll('[data-saved-count]').forEach((el) => {
    el.textContent = String(saved.length);
  });

  const savedFilter = document.querySelector('[data-filter="saved"]');
  if (savedFilter) savedFilter.hidden = saved.length === 0;
}

export function initWishlist() {
  render();

  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-wishlist]');
    if (!button) return;
    wishlist.toggle(button.dataset.wishlist);
  });

  window.addEventListener('storage', (event) => {
    if (event.key !== WISH_KEY) return;
    saved = clean(local.get(WISH_KEY, []));
    render();
  });

  document.addEventListener('ma:wishlist-change', render);
}
