import '../styles/fonts.css';
import './public.css';

const BAG_KEY = 'ma:bag:v2';
const CONSENT_KEY = 'ma:consent:v1';
const ORDER_KEY = 'ma:order-request';
const PROFILE_KEY = 'ma:profile'; // bag id list? not used
const MAX_QTY = 20;

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const formatPrice = (cents) =>
  new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2 }).format((Number(cents) || 0) / 100);
const storage = {
  get(key, fallback = null) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
};

/* ------------------------------------------------------------------ toast */
let toastTimer = null;
function showToast(message) {
  const toast = $('#toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 3200);
}

/* ------------------------------------------------------------- announcement */
function initAnnouncement() {
  const dismissKey = 'ma:dismissed-announcement:v1';
  const dismissed = storage.get(dismissKey, {});
  $$('[data-announcement-key]').forEach((el) => {
    const key = el.dataset.announcementKey;
    if (key && dismissed[key]) el.hidden = true;
  });
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-dismiss-announcement]');
    if (!button) return;
    const key = button.dataset.dismissAnnouncement;
    const current = storage.get(dismissKey, {});
    current[key] = Date.now();
    storage.set(dismissKey, current);
    $$(`[data-announcement-key="${CSS.escape(key)}"]`).forEach((el) => {
      el.hidden = true;
    });
  });
}

function initCountdowns() {
  const targets = $$('[data-countdown-target]');
  if (!targets.length) return;
  const pad = (n) => String(Math.max(0, n)).padStart(2, '0');
  const tick = () => {
    const now = Date.now();
    targets.forEach((el) => {
      const target = new Date(el.dataset.countdownTarget).getTime();
      const diff = Number.isFinite(target) ? Math.max(0, target - now) : 0;
      const days = Math.floor(diff / 86400000);
      const hours = Math.floor((diff % 86400000) / 3600000);
      const minutes = Math.floor((diff % 3600000) / 60000);
      const seconds = Math.floor((diff % 60000) / 1000);
      const set = (unit, value) => {
        const node = el.querySelector(`[data-unit="${unit}"]`);
        if (node) node.textContent = unit === 'days' ? String(days) : pad(value);
      };
      set('days', days);
      set('hours', hours);
      set('minutes', minutes);
      set('seconds', seconds);
    });
  };
  tick();
  setInterval(tick, 1000);
}

/* ------------------------------------------------------------------- menu */
function initMenu() {
  const toggle = $('[data-menu-toggle]');
  const nav = $('[data-mobile-nav]');
  if (!toggle || !nav) return;
  const close = () => {
    nav.classList.remove('is-open');
    toggle.setAttribute('aria-expanded', 'false');
  };
  toggle.addEventListener('click', () => {
    const open = nav.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', String(open));
  });
  nav.addEventListener('click', (event) => {
    if (event.target.closest('a')) close();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
  });
}

/* --------------------------------------------------------------- reveal */
function initReveal() {
  const items = $$('[data-reveal]');
  if (!items.length) return;
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    items.forEach((el) => el.classList.add('is-visible'));
    return;
  }
  document.documentElement.classList.add('has-motion');
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.05 }
  );
  items.forEach((el) => observer.observe(el));
}

/* ------------------------------------------------------------ cookie banner */
function initConsent() {
  const banner = $('[data-cookie-banner]');
  if (!banner) return;
  const saved = storage.get(CONSENT_KEY, null);
  if (!saved) banner.hidden = false;
  banner.addEventListener('click', (event) => {
    const button = event.target.closest('[data-consent]');
    if (!button) return;
    storage.set(CONSENT_KEY, { choice: button.dataset.consent, at: Date.now() });
    banner.hidden = true;
  });
  $$('[data-open-consent]').forEach((button) =>
    button.addEventListener('click', () => {
      banner.hidden = false;
      banner.querySelector('[data-consent]')?.focus();
    })
  );
}

/* ------------------------------------------------------------------- bag */
let catalogPromise = null;
function loadCatalog() {
  if (!catalogPromise) {
    catalogPromise = fetch('/api/public/catalog', { headers: { Accept: 'application/json' } })
      .then((res) => {
        if (!res.ok) throw new Error('Could not load the catalogue.');
        return res.json();
      })
      .catch((error) => {
        catalogPromise = null;
        throw error;
      });
  }
  return catalogPromise;
}

function cleanBag(value) {
  if (!Array.isArray(value)) return [];
  const merged = new Map();
  value.forEach((entry) => {
    if (!entry || typeof entry !== 'object') return;
    const id = String(entry.id || '').slice(0, 80);
    if (!id) return;
    const qty = Math.min(MAX_QTY, Math.max(1, Number.parseInt(entry.qty, 10) || 1));
    merged.set(id, Math.min(MAX_QTY, (merged.get(id) || 0) + qty));
  });
  return [...merged].map(([id, qty]) => ({ id, qty }));
}

function initBag() {
  const dialog = $('#bag-dialog');
  if (!dialog) return;
  let items = cleanBag(storage.get(BAG_KEY, []));
  let catalog = null;

  const save = () => {
    storage.set(BAG_KEY, items);
    render();
  };
  const byId = (id) => catalog?.products?.find((p) => p.id === id) || null;

  function render() {
    let count = 0;
    let subtotal = 0;
    const rows = [];
    items.forEach((item) => {
      const product = byId(item.id);
      if (!product) return;
      count += item.qty;
      subtotal += product.effectiveCents * item.qty;
      rows.push({ item, product });
    });
    // Drop items that no longer exist in the published catalogue.
    if (catalog && rows.length !== items.length) {
      items = rows.map(({ item }) => item);
      storage.set(BAG_KEY, items);
    }
    $$('[data-bag-count]').forEach((el) => (el.textContent = String(count)));
    $$('[data-bag-inline-count]').forEach((el) => (el.textContent = `(${count})`));
    $$('[data-bag-open]').forEach((el) => el.setAttribute('aria-label', `Open your bag, ${count} ${count === 1 ? 'item' : 'items'}`));
    const list = $('[data-bag-items]', dialog);
    const empty = $('[data-bag-empty]', dialog);
    const foot = $('[data-bag-foot]', dialog);
    if (empty) empty.hidden = count > 0;
    if (foot) foot.hidden = count === 0;
    const total = $('[data-bag-subtotal]', dialog);
    if (total) total.textContent = formatPrice(subtotal);
    if (list) {
      list.innerHTML = rows
        .map(
          ({ item, product }) => `<li class="bag-item" data-bag-item="${escapeHtml(product.id)}">
            <img class="bag-item__img" src="${escapeHtml(product.image?.url || '')}" alt="" width="68" height="85" loading="lazy" decoding="async" />
            <div>
              <div class="bag-item__top">
                <p class="bag-item__name">${escapeHtml(product.name)}</p>
                <p class="bag-item__price">${escapeHtml(formatPrice(product.effectiveCents * item.qty))}</p>
              </div>
              ${product.notes ? `<p class="bag-item__notes">${escapeHtml(product.notes)}</p>` : ''}
              <div class="bag-item__controls">
                <div class="qty" role="group" aria-label="Quantity for ${escapeHtml(product.name)}">
                  <button type="button" data-qty="-1" aria-label="Decrease quantity of ${escapeHtml(product.name)}">−</button>
                  <span aria-live="polite">${item.qty}</span>
                  <button type="button" data-qty="1" aria-label="Increase quantity of ${escapeHtml(product.name)}">+</button>
                </div>
                <button class="bag-item__remove" type="button" data-remove>Remove</button>
              </div>
            </div>
          </li>`
        )
        .join('');
    }
    const checkout = $('[data-bag-checkout]', dialog);
    const note = $('[data-bag-ordering-note]', dialog);
    if (checkout && catalog) {
      const ordering = catalog.ordering || {};
      checkout.disabled = !ordering.open;
      if (ordering.open && ordering.mode === 'link') checkout.textContent = 'Continue to secure checkout';
      else if (ordering.open) checkout.textContent = 'Send order request';
      else if (ordering.reason === 'prelaunch') checkout.textContent = 'Ordering opens soon';
      else if (ordering.reason === 'maintenance') checkout.textContent = 'Ordering is paused';
      else checkout.textContent = 'Ordering not open yet';
      if (note) {
        note.textContent = ordering.open
          ? catalog.checkoutNote || 'Delivery and any applicable taxes are confirmed before payment.'
          : ordering.reason === 'prelaunch'
            ? 'We are preparing to launch. You can browse the collection and send us an enquiry — orders are not open yet.'
            : 'Ordering is not available right now. You can still browse the collection or contact us.';
      }
    }
  }

  async function ensureCatalog() {
    if (catalog) return catalog;
    catalog = await loadCatalog();
    render();
    return catalog;
  }

  async function add(id) {
    try {
      const data = await ensureCatalog();
      const product = data.products.find((p) => p.id === id);
      if (!product) return;
      if (!data.ordering?.open) {
        showToast('Ordering is not open yet — you can send an enquiry instead.');
        return;
      }
      const existing = items.find((entry) => entry.id === id);
      if (existing) existing.qty = Math.min(MAX_QTY, existing.qty + 1);
      else items.push({ id, qty: 1 });
      save();
      showToast(`${product.name} added to your bag.`);
    } catch {
      showToast('Could not reach the shop. Please try again.');
    }
  }

  function openDialog() {
    render();
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    document.body.classList.add('has-dialog');
  }
  function closeDialog() {
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
    document.body.classList.remove('has-dialog');
  }

  document.addEventListener('click', async (event) => {
    const addButton = event.target.closest('[data-add-to-bag]');
    if (addButton) {
      event.preventDefault();
      addButton.disabled = true;
      await add(addButton.dataset.addToBag);
      addButton.disabled = false;
      return;
    }
    if (event.target.closest('[data-bag-open]')) {
      event.preventDefault();
      await ensureCatalog().catch(() => null);
      openDialog();
      return;
    }
    if (event.target.closest('[data-bag-close]')) {
      closeDialog();
      return;
    }
    const row = event.target.closest('[data-bag-item]', dialog);
    if (!row) return;
    const id = row.dataset.bagItem;
    const current = items.find((entry) => entry.id === id);
    if (!current) return;
    const qtyButton = event.target.closest('[data-qty]');
    if (qtyButton) {
      current.qty = Math.min(MAX_QTY, current.qty + Number(qtyButton.dataset.qty));
      if (current.qty <= 0) items = items.filter((entry) => entry.id !== id);
      save();
      return;
    }
    if (event.target.closest('[data-remove]')) {
      items = items.filter((entry) => entry.id !== id);
      save();
      showToast('Removed from your bag.');
    }
  });

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) closeDialog();
    const checkout = event.target.closest('[data-bag-checkout]');
    if (!checkout || !catalog) return;
    const ordering = catalog.ordering || {};
    if (!ordering.open || !items.length) return;
    if (ordering.mode === 'link') {
      window.location.assign(catalog.paymentLink);
      return;
    }
    const summary = items
      .map((item) => {
        const product = byId(item.id);
        return product ? `${product.name} × ${item.qty} — ${formatPrice(product.effectiveCents * item.qty)}` : '';
      })
      .filter(Boolean);
    const subtotal = items.reduce((sum, item) => sum + (byId(item.id)?.effectiveCents || 0) * item.qty, 0);
    try {
      sessionStorage.setItem(ORDER_KEY, JSON.stringify({ lines: summary, subtotal: formatPrice(subtotal), at: Date.now() }));
    } catch {
      /* ignore */
    }
    closeDialog();
    window.location.assign('contact.html?topic=order#contact-form');
  });
  dialog.addEventListener('close', () => document.body.classList.remove('has-dialog'));
  render();

  // Warm the catalogue for the header/bag once the page is idle.
  if (document.querySelector('[data-bag-open], [data-add-to-bag]')) {
    const warm = () => ensureCatalog().catch(() => null);
    if ('requestIdleCallback' in window) requestIdleCallback(warm, { timeout: 2000 });
    else setTimeout(warm, 400);
  }
}

/* ------------------------------------------------------------------ shop */
function initShop() {
  const root = $('[data-shop]');
  if (!root) return;
  const grid = $('[data-shop-grid]', root);
  if (!grid) return;
  const cards = $$('[data-product-card]', grid);
  const filters = $$('[data-filter]', root);
  const searchInput = $('[data-shop-search-input]', root);
  const sortSelect = $('[data-shop-sort]', root);
  const countEl = $('[data-result-count]', root);
  const empty = $('[data-shop-empty]', root);
  const clearButtons = $$('[data-clear-filters]', root);
  const params = new URLSearchParams(window.location.search);
  const validCategories = new Set(['all', ...filters.map((button) => button.dataset.filter)]);
  let category = params.get('category') || 'all';
  if (!validCategories.has(category)) category = 'all';
  let query = (params.get('q') || '').slice(0, 80);
  let sort = 'featured';
  if (searchInput) searchInput.value = query;

  const originalOrder = [...cards];
  const searchText = new Map(cards.map((card) => [card, (card.dataset.search || '').toLowerCase()]));
  const norm = (value) => String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  function syncUrl() {
    const next = new URLSearchParams();
    if (category !== 'all') next.set('category', category);
    if (query.trim()) next.set('q', query.trim());
    const qs = next.toString();
    history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`);
  }

  function apply() {
    const q = norm(query.trim());
    const visible = [];
    cards.forEach((card) => {
      const matchesCategory = category === 'all' || card.dataset.category === category;
      const matchesQuery = !q || norm(searchText.get(card)).includes(q);
      const show = matchesCategory && matchesQuery;
      card.hidden = !show;
      if (show) visible.push(card);
    });
    const sorted = [...visible].sort((a, b) => {
      if (sort === 'price-asc') return Number(a.dataset.price) - Number(b.dataset.price);
      if (sort === 'price-desc') return Number(b.dataset.price) - Number(a.dataset.price);
      if (sort === 'name-asc') return (a.dataset.name || '').localeCompare(b.dataset.name || '');
      return originalOrder.indexOf(a) - originalOrder.indexOf(b);
    });
    sorted.forEach((card) => grid.appendChild(card));
    filters.forEach((button) => {
      const active = button.dataset.filter === category;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    if (countEl) {
      countEl.textContent =
        visible.length === cards.length
          ? `Showing all ${cards.length} ${cards.length === 1 ? 'piece' : 'pieces'}`
          : `Showing ${visible.length} of ${cards.length} pieces`;
    }
    if (empty) empty.classList.toggle('is-visible', visible.length === 0);
    syncUrl();
  }

  filters.forEach((button) =>
    button.addEventListener('click', () => {
      category = button.dataset.filter;
      apply();
    })
  );
  if (searchInput) {
    let timer = null;
    searchInput.addEventListener('input', () => {
      query = searchInput.value.slice(0, 80);
      clearTimeout(timer);
      timer = setTimeout(apply, 110);
    });
  }
  if (sortSelect) sortSelect.addEventListener('change', () => {
    sort = sortSelect.value;
    apply();
  });
  clearButtons.forEach((button) =>
    button.addEventListener('click', () => {
      category = 'all';
      query = '';
      sort = 'featured';
      if (searchInput) searchInput.value = '';
      if (sortSelect) sortSelect.value = 'featured';
      apply();
    })
  );
  apply();
}

/* ----------------------------------------------------------------- forms */
function fieldError(form, name, message) {
  const node = form.querySelector(`[data-error-for="${name}"]`);
  if (node) node.textContent = message || '';
  const input = form.elements[name];
  if (input && input.setAttribute) {
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }
}

function setStatus(form, message, state = '') {
  const node = form.querySelector('[data-status]');
  if (!node) return;
  node.textContent = message;
  if (state) node.dataset.state = state;
  else delete node.dataset.state;
}

async function postJson(url, payload) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload),
  });
  let data = {};
  try {
    data = await response.json();
  } catch {
    /* ignore non-json */
  }
  if (!response.ok) {
    const error = new Error(data.error || 'Something went wrong. Please try again.');
    error.fields = data.fields || null;
    error.status = response.status;
    throw error;
  }
  return data;
}

function initContactForm() {
  const form = $('[data-contact-form]');
  if (!form) return;
  const params = new URLSearchParams(window.location.search);
  const topic = params.get('topic');
  if (topic && form.elements.topic) {
    const option = [...form.elements.topic.options].find((opt) => opt.value === topic);
    if (option) form.elements.topic.value = topic;
  }
  const productSlug = params.get('product');
  const prefill = async () => {
    let text = '';
    if (topic === 'order') {
      try {
        const raw = sessionStorage.getItem(ORDER_KEY);
        if (raw) {
          const data = JSON.parse(raw);
          if (Array.isArray(data.lines) && data.lines.length && Date.now() - Number(data.at || 0) < 86400000) {
            text = `Hello MercyAmoure,\n\nI would like to order:\n${data.lines.map((line) => `• ${line}`).join('\n')}\n\nSubtotal shown in my bag: ${data.subtotal}\n\nMy name and delivery details:\n`;
          }
        }
      } catch {
        /* ignore */
      }
    }
    if (!text && productSlug) {
      try {
        const data = await loadCatalog();
        const product = data.products.find((p) => p.slug === productSlug || p.id === productSlug);
        if (product) text = `Hello MercyAmoure,\n\nI would like to ask about ${product.name} (${formatPrice(product.effectiveCents)}).\n\n`;
      } catch {
        /* ignore */
      }
    }
    if (text && form.elements.message && !form.elements.message.value) {
      form.elements.message.value = text;
      form.elements.message.focus({ preventScroll: true });
    }
  };
  prefill();

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = {
      name: form.elements.name.value.trim(),
      email: form.elements.email.value.trim(),
      topic: form.elements.topic.value,
      message: form.elements.message.value.trim(),
      company: form.elements.company?.value || '',
    };
    const errors = {};
    if (values.name.length < 2) errors.name = 'Please tell us your name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(values.email)) errors.email = 'Please enter a valid email address.';
    if (!values.topic) errors.topic = 'Please choose a topic.';
    if (values.message.length < 10) errors.message = 'Please add a little more detail (at least 10 characters).';
    ['name', 'email', 'topic', 'message'].forEach((name) => fieldError(form, name, errors[name]));
    if (Object.keys(errors).length) {
      setStatus(form, 'Please check the highlighted fields.', 'error');
      form.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }
    const button = form.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    setStatus(form, 'Sending…');
    try {
      const result = await postJson('/api/public/contact', values);
      setStatus(form, result.message || 'Thank you — your message has been received.', 'success');
      form.reset();
      try {
        sessionStorage.removeItem(ORDER_KEY);
      } catch {
        /* ignore */
      }
    } catch (error) {
      if (error.fields) Object.entries(error.fields).forEach(([name, message]) => fieldError(form, name, message));
      setStatus(form, error.message, 'error');
    } finally {
      if (button) button.disabled = false;
    }
  });
}

function initNewsletter() {
  const form = $('[data-newsletter]');
  if (!form) return;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = form.elements.email.value.trim();
    const consent = Boolean(form.elements.consent.checked);
    let valid = true;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      fieldError(form, 'email', 'Please enter a valid email address.');
      valid = false;
    } else fieldError(form, 'email', '');
    if (!consent) {
      fieldError(form, 'consent', 'Please confirm you agree to receive occasional emails.');
      valid = false;
    } else fieldError(form, 'consent', '');
    if (!valid) {
      setStatus(form, 'Please check the highlighted fields.', 'error');
      return;
    }
    const button = form.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    setStatus(form, 'Joining…');
    try {
      const result = await postJson('/api/public/newsletter', {
        email,
        consent,
        company: form.elements.company?.value || '',
      });
      setStatus(form, result.message || 'You are on the list. Thank you.', 'success');
      form.reset();
    } catch (error) {
      if (error.fields) Object.entries(error.fields).forEach(([name, message]) => fieldError(form, name, message));
      setStatus(form, error.message, 'error');
    } finally {
      if (button) button.disabled = false;
    }
  });
}

function init() {
  initAnnouncement();
  initCountdowns();
  initMenu();
  initReveal();
  initConsent();
  initBag();
  initShop();
  initContactForm();
  initNewsletter();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
