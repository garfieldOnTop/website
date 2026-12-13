import { products, formatPrice } from '../data/products.js';
import { local, session } from './store.js';
import { escapeHtml, openDialog, closeDialog, showToast } from './ui.js';
import { track } from './analytics.js';

const BAG_KEY = 'ma:bag:v1';
const CHECKOUT_KEY = 'ma:checkout:v1';
const MAX_QTY = 20;

const byId = new Map(products.map((product) => [product.id, product]));
const imageBase = `${import.meta.env.BASE_URL}assets/img`;

const cleanItems = (value) => {
  if (!Array.isArray(value)) return [];
  const merged = new Map();

  value.forEach((entry) => {
    if (!entry || typeof entry !== 'object') return;
    const product = byId.get(String(entry.id));
    if (!product) return;
    const qty = Math.min(MAX_QTY, Math.max(1, Number.parseInt(entry.qty, 10) || 1));
    merged.set(product.id, Math.min(MAX_QTY, (merged.get(product.id) || 0) + qty));
  });

  return [...merged].map(([id, qty]) => ({ id, qty }));
};

let items = cleanItems(local.get(BAG_KEY, []));

const save = () => {
  local.set(BAG_KEY, items);
  document.dispatchEvent(new CustomEvent('ma:bag-change', { detail: { items } }));
};

export const bag = {
  get items() {
    return items.map((item) => ({ ...item }));
  },
  get count() {
    return items.reduce((total, item) => total + item.qty, 0);
  },
  get subtotal() {
    return items.reduce((total, item) => {
      const product = byId.get(item.id);
      return total + (product ? product.price * item.qty : 0);
    }, 0);
  },
  add(id, qty = 1) {
    const product = byId.get(id);
    if (!product) return false;

    const existing = items.find((item) => item.id === id);
    if (existing) {
      existing.qty = Math.min(MAX_QTY, existing.qty + qty);
    } else {
      items.push({ id, qty: Math.min(MAX_QTY, qty) });
    }

    save();
    render();
    track('add_to_bag', { product: product.name });
    return true;
  },
  setQty(id, qty) {
    const item = items.find((entry) => entry.id === id);
    if (!item) return;
    if (qty <= 0) {
      items = items.filter((entry) => entry.id !== id);
    } else {
      item.qty = Math.min(MAX_QTY, qty);
    }
    save();
    render();
  },
  remove(id) {
    items = items.filter((entry) => entry.id !== id);
    save();
    render();
  },
};

const bagDialog = () => document.getElementById('bag-dialog');

function itemMarkup({ id, qty }) {
  const product = byId.get(id);
  if (!product) return '';

  return `<li class="bag-item" data-bag-item="${product.id}">
          <img class="bag-item__img" src="${imageBase}/${product.image}-480.webp" alt="" width="74" height="92" loading="lazy" decoding="async" />
          <div class="bag-item__body">
            <div class="bag-item__top">
              <p class="bag-item__name">${escapeHtml(product.name)}</p>
              <p class="bag-item__price">${formatPrice(product.price * qty)}</p>
            </div>
            <p class="bag-item__notes">${escapeHtml(product.notes)}</p>
            <div class="bag-item__controls">
              <div class="qty" role="group" aria-label="Quantity for ${escapeHtml(product.name)}">
                <button type="button" data-qty="-1" aria-label="Decrease quantity of ${escapeHtml(product.name)}">−</button>
                <span aria-live="polite">${qty}</span>
                <button type="button" data-qty="1" aria-label="Increase quantity of ${escapeHtml(product.name)}">+</button>
              </div>
              <button class="bag-item__remove" type="button" data-remove>Remove</button>
            </div>
          </div>
        </li>`;
}

function render() {
  const count = bag.count;
  const subtotal = bag.subtotal;

  document.querySelectorAll('[data-bag-count]').forEach((el) => {
    el.textContent = String(count);
  });
  document.querySelectorAll('[data-bag-inline-count]').forEach((el) => {
    el.textContent = `(${count})`;
  });
  document.querySelectorAll('[data-bag-open]').forEach((el) => {
    el.setAttribute('aria-label', `Open your bag, ${count} ${count === 1 ? 'item' : 'items'}`);
  });

  const list = document.querySelector('[data-bag-items]');
  if (list) list.innerHTML = items.map(itemMarkup).join('');

  const empty = document.querySelector('[data-bag-empty]');
  if (empty) empty.hidden = count > 0;

  const foot = document.querySelector('[data-bag-foot]');
  if (foot) foot.hidden = count === 0;

  const total = document.querySelector('[data-bag-subtotal]');
  if (total) total.textContent = formatPrice(subtotal);
}

function openBag() {
  render();
  openDialog(bagDialog());
}

function requestCheckout() {
  if (!bag.count) return;

  const checkoutUrl = import.meta.env.VITE_CHECKOUT_URL;
  if (checkoutUrl) {
    track('checkout_start', { items: bag.count });
    window.location.assign(new URL(checkoutUrl, document.baseURI).href);
    return;
  }

  // No payment provider is configured: hand the bag to the contact form so a
  // person can confirm availability and send a secure payment link.
  session.set(CHECKOUT_KEY, {
    items: bag.items.map(({ id, qty }) => {
      const product = byId.get(id);
      return `${product ? product.name : id} × ${qty}`;
    }),
    subtotal: bag.subtotal,
    createdAt: Date.now(),
  });

  track('checkout_request', { items: bag.count });
  closeDialog(bagDialog());
  window.location.assign(new URL('contact.html?topic=order#contact-form', document.baseURI).href);
}

export function initBag() {
  render();

  document.addEventListener('click', (event) => {
    const add = event.target.closest('[data-add-to-bag]');
    if (add) {
      const id = add.dataset.addToBag;
      if (bag.add(id)) {
        const product = byId.get(id);
        showToast(`${product ? product.name : 'Item'} added to your bag.`);
      }
      return;
    }

    if (event.target.closest('[data-bag-open]')) {
      event.preventDefault();
      openBag();
      return;
    }

    if (event.target.closest('[data-bag-close]') || event.target.closest('[data-bag-close-link]')) {
      const dialog = bagDialog();
      if (event.target.closest('[data-bag-close-link]')) {
        closeDialog(dialog);
      } else {
        closeDialog(dialog);
      }
      return;
    }

    if (event.target.closest('[data-bag-checkout]')) {
      requestCheckout();
      return;
    }

    const row = event.target.closest('[data-bag-item]');
    if (!row) return;
    const id = row.dataset.bagItem;

    const qtyButton = event.target.closest('[data-qty]');
    if (qtyButton) {
      const current = items.find((item) => item.id === id);
      if (!current) return;
      bag.setQty(id, current.qty + Number(qtyButton.dataset.qty));
      return;
    }

    if (event.target.closest('[data-remove]')) {
      bag.remove(id);
      showToast('Removed from your bag.');
    }
  });

  // Other tabs may change the bag; keep the badge honest.
  window.addEventListener('storage', (event) => {
    if (event.key !== BAG_KEY) return;
    items = cleanItems(local.get(BAG_KEY, []));
    render();
  });

  document.addEventListener('ma:bag-change', render);
}
