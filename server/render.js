import { escapeHtml as e, safeUrl } from './sanitize.js';
import { publicMedia } from './content.js';
import { orderingState } from './content.js';
import { config } from './config.js';
import { requestOrigin } from './auth.js';

const money = (cents) =>
  new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2 }).format((Number(cents) || 0) / 100);
const formatDate = (value) => {
  try {
    return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(value));
  } catch {
    return '';
  }
};

const icons = {
  arrow: '<svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M3 10h13M11 4.5 16.5 10 11 15.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  bag: '<svg width="20" height="20" viewBox="0 0 22 22" aria-hidden="true" focusable="false"><path d="M5 7.5h12l-1 11H6l-1-11Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M8.5 8V6a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
  search: '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><circle cx="9" cy="9" r="5.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="m13.2 13.2 3.3 3.3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
  close: '<svg width="20" height="20" viewBox="0 0 22 22" aria-hidden="true" focusable="false"><path d="m5 5 12 12M17 5 5 17" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
  flower: '<svg class="wordmark__mark" width="34" height="34" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M32 12.5c10.2 0 18.5 8.3 18.5 18.5S42.2 49.5 32 49.5 13.5 41.2 13.5 31 19.8 16.5 27 16.5s12 4.8 12 10.7-4.3 9.8-9.5 9.8-7.7-3.3-7.7-7.2 2.7-6.2 5.8-6.2 4.8 1.9 4.8 4.3"/><path d="M32 49.5V57"/><path d="M32 53.5c-5.2 0-8.4-2.6-9.4-6.2 4.2-1 8.4.5 9.4 4.1"/><path d="M32 56c5.2 0 8.4-2.6 9.4-6.2-4.2-1-8.4.5-9.4 4.1"/></svg>',
};

function fnv1a(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

function getOrigin(request) {
  return (config.siteUrl || requestOrigin(request)).replace(/\/+$/, '');
}

function image(mediaMap, id) {
  if (!id || !mediaMap?.has(id)) return null;
  return publicMedia(mediaMap.get(id));
}

function imgTag(img, { className = '', sizes = '', eager = false, altFallback = '' } = {}) {
  if (!img) return '';
  const w = img.width || 1200;
  const h = img.height || 1500;
  return `<img${className ? ` class="${className}"` : ''} src="${e(img.url)}" alt="${e(img.alt || altFallback)}" width="${w}" height="${h}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"${sizes ? ` sizes="${e(sizes)}"` : ''} />`;
}

function logoMarkup(website, mediaMap) {
  const logo = image(mediaMap, website.logoMediaId);
  if (logo) return `<img class="wordmark__custom" src="${e(logo.url)}" alt="MercyAmoure" width="${logo.width || 160}" height="${logo.height || 40}" />`;
  return `${icons.flower}<span class="wordmark__text">Mercy<em>Amoure</em></span>`;
}

function contactEmail(website, business) {
  const value = String(business?.email || website?.contactEmail || '').trim();
  return /^[^\s@<>]+@[^\s@<>]+\.[A-Za-z]{2,}$/.test(value) ? value : '';
}

function contactPhone(website, business) {
  return String(business?.phone || website?.contactPhone || '').trim().slice(0, 40);
}

function businessAddress(business) {
  const lines = [];
  if (business?.street) lines.push(business.street);
  const cityLine = [business?.postalCode, business?.city].filter(Boolean).join(' ');
  if (cityLine) lines.push(cityLine);
  if (business?.country) lines.push(business.country);
  return lines;
}

function socialLinks(website) {
  const out = [];
  const labels = { instagram: 'Instagram', pinterest: 'Pinterest', facebook: 'Facebook', tiktok: 'TikTok' };
  for (const [key, label] of Object.entries(labels)) {
    const href = safeUrl(website.socials?.[key] || '', { allowRelative: false, allowMail: false, allowPhone: false });
    if (href) out.push({ label, href });
  }
  return out;
}

function announcementKey(announcement) {
  return `a${fnv1a(String(announcement?.text || ''))}`;
}

function countdownMarkup(announcement) {
  if (!announcement.countdownEnabled) return '';
  const target = announcement.countdownTarget;
  if (!target) return '';
  const t = new Date(target).getTime();
  if (!Number.isFinite(t)) return '';
  return `<div class="announcement__countdown" data-countdown-target="${e(new Date(t).toISOString())}" aria-label="${e(announcement.countdownLabel || 'Countdown to launch')}">
    <span data-unit="days">0</span>d <span data-unit="hours">00</span>h <span data-unit="minutes">00</span>m <span data-unit="seconds">00</span>s
  </div>`;
}

function announcementBar(data) {
  const { website } = data;
  const a = website.announcement || {};
  if (!a.enabled || !website.announcementBarEnabled) return '';
  const key = announcementKey(a);
  const href = a.linkUrl ? safeUrl(a.linkUrl) : '';
  return `<div class="announcement" data-announcement-key="${key}">
    <div class="container announcement__inner">
      <p><span class="announcement__dot" aria-hidden="true"></span><span>${e(a.text || '')}</span></p>
      ${countdownMarkup(a)}
      ${a.linkLabel && href ? `<a class="announcement__link" href="${e(href)}">${e(a.linkLabel)}</a>` : ''}
      ${a.dismissible ? `<button class="announcement__dismiss" type="button" data-dismiss-announcement="${key}" aria-label="Dismiss announcement">${icons.close}</button>` : ''}
    </div>
  </div>`;
}

function bagDialog(data, ordering) {
  const { checkout, website } = data;
  let buttonLabel = 'Add to bag';
  let note = checkout.cartNote || 'Delivery and any applicable taxes are confirmed before payment.';
  let disabled = true;
  if (ordering.open && ordering.mode === 'link') {
    buttonLabel = 'Continue to secure checkout';
    disabled = false;
  } else if (ordering.open) {
    buttonLabel = 'Send order request';
    disabled = false;
  } else if (ordering.reason === 'prelaunch') {
    buttonLabel = 'Ordering opens soon';
    note = 'We are preparing to launch. You can browse the collection and send us an enquiry — orders are not open yet.';
  } else {
    buttonLabel = 'Ordering not open yet';
    note = 'Ordering is not available right now. You can still browse the collection or contact us.';
  }
  return `<dialog class="bag-dialog" id="bag-dialog" aria-labelledby="bag-title">
    <div class="bag-dialog__panel">
      <header class="bag-dialog__head">
        <h2 id="bag-title">Your bag <span class="bag-dialog__count" data-bag-inline-count>(0)</span></h2>
        <button class="icon-btn" type="button" data-bag-close aria-label="Close bag">${icons.close}</button>
      </header>
      <div class="bag-dialog__body">
        <div class="bag-empty" data-bag-empty>
          <p class="eyebrow">Nothing picked yet</p>
          <h3>Your bag is empty.</h3>
          <p>Start with something that feels like the occasion.</p>
          <a class="btn btn--outline btn--small" href="shop.html" data-bag-close-link>Browse the collection</a>
        </div>
        <ul class="bag-items" data-bag-items></ul>
      </div>
      <footer class="bag-dialog__foot" data-bag-foot hidden>
        <div class="bag-total"><span>Subtotal</span><strong data-bag-subtotal>€0.00</strong></div>
        <p class="bag-dialog__note" data-bag-ordering-note>${e(note)}</p>
        <button class="btn btn--primary btn--full" type="button" data-bag-checkout${disabled ? ' disabled' : ''}>${e(buttonLabel)}</button>
        <p class="bag-dialog__small">Questions before ordering? <a href="contact.html">Write to us</a>.</p>
      </footer>
    </div>
  </dialog>`;
}

function header(data, activeNav) {
  const { website, mediaMap } = data;
  const logo = logoMarkup(website, mediaMap);
  const nav = [
    { key: 'shop', label: 'Shop', href: 'shop.html' },
    { key: 'about', label: 'The atelier', href: 'about.html' },
    { key: 'contact', label: 'Contact', href: 'contact.html' },
    { key: 'faq', label: 'FAQ', href: 'faq.html' },
  ];
  const mobileLinks = [...nav, { key: 'faq', label: 'FAQ', href: 'faq.html' }, { key: 'delivery', label: 'Delivery', href: 'delivery.html' }];
  return `<header class="site-header">
    <div class="container site-header__inner">
      <a class="wordmark" href="index.html" aria-label="MercyAmoure — home">${logo}</a>
      <nav class="primary-nav" aria-label="Primary">
        <ul>${nav.map((item) => `<li><a href="${item.href}"${activeNav === item.key ? ' aria-current="page"' : ''}>${item.label}</a></li>`).join('')}</ul>
      </nav>
      <div class="header-actions">
        <a class="header-link" href="shop.html#collection" aria-label="Search the collection">${icons.search}</a>
        <button class="bag-btn" type="button" data-bag-open aria-label="Open your bag, 0 items" aria-haspopup="dialog" aria-controls="bag-dialog">${icons.bag}<span class="bag-btn__label">Bag</span><span class="bag-count" data-bag-count>0</span></button>
        <button class="menu-btn" type="button" data-menu-toggle aria-label="Open menu" aria-expanded="false" aria-controls="mobile-nav"><span class="menu-btn__lines" aria-hidden="true"><span></span><span></span></span><span>Menu</span></button>
      </div>
    </div>
    <nav class="mobile-nav" id="mobile-nav" data-mobile-nav aria-label="Mobile">
      <ul>${mobileLinks.map((item, i) => `<li><a href="${item.href}"><span>${item.label}</span><span aria-hidden="true">0${i + 1}</span></a></li>`).join('')}</ul>
      <div class="mobile-nav__foot">
        ${contactEmail(website) ? `<a href="mailto:${e(contactEmail(website))}">${e(contactEmail(website))}</a>` : ''}
        ${[businessAddress(data.business).join(', ')].filter(Boolean).map((line) => `<span>${e(line)}</span>`).join('')}
      </div>
    </nav>
  </header>`;
}

function footer(data) {
  const { website, business, checkout, categories } = data;
  const year = new Date().getFullYear();
  const email = contactEmail(website, business);
  const phone = contactPhone(website, business);
  const address = businessAddress(business);
  const socials = socialLinks(website);
  const copyright = String(checkout.footerCopyright || '© {year} MercyAmoure').replaceAll('{year}', String(year));
  const legalLinks = (checkout.footerLegalLinks || []).filter((l) => l && l.label && safeUrl(l.url));
  const categoriesWithProducts = categories.filter((c) => c.count > 0).slice(0, 5);
  const showPayments =
    checkout.enabled && Array.isArray(checkout.paymentMethods) && checkout.paymentMethods.length > 0;
  const showTax = Boolean(checkout.showTaxText && checkout.taxText);
  const regLine = [
    business.showRegistrationCode && business.registrationCode ? `Reg. code ${business.registrationCode}` : '',
    business.showVatNumber && business.vatNumber ? `VAT ${business.vatNumber}` : '',
  ].filter(Boolean);
  const hasContact = email || phone || address.length || regLine.length || business.contactInfo;
  return `<footer class="footer">
    <div class="container">
      <div class="footer__top">
        <div class="footer__brand">
          <a class="wordmark" href="index.html" aria-label="MercyAmoure — home">${logoMarkup(website, data.mediaMap)}</a>
          <p>${e(checkout.footerDescription || '')}</p>
          ${socials.length ? `<div class="footer__social">${socials.map((s) => `<a href="${e(s.href)}" target="_blank" rel="noopener noreferrer">${e(s.label)} <span class="sr-only">(opens in a new tab)</span></a>`).join('')}</div>` : ''}
        </div>
        <nav class="footer__col" aria-label="Shop">
          <h2>Shop</h2>
          <ul>
            <li><a href="shop.html">Everything</a></li>
            ${categoriesWithProducts.map((c) => `<li><a href="shop.html?category=${e(c.slug)}">${e(c.name)}</a></li>`).join('')}
          </ul>
        </nav>
        <nav class="footer__col" aria-label="Atelier">
          <h2>Atelier</h2>
          <ul>
            <li><a href="about.html">Our story</a></li>
            <li><a href="contact.html">Contact</a></li>
            <li><a href="delivery.html">Delivery</a></li>
            <li><a href="faq.html">FAQ</a></li>
          </ul>
        </nav>
        <nav class="footer__col" aria-label="Legal">
          <h2>Fine print</h2>
          <ul>
            ${legalLinks.map((l) => `<li><a href="${e(safeUrl(l.url))}">${e(l.label)}</a></li>`).join('')}
            <li><button class="footer__button" type="button" data-open-consent>Cookie settings</button></li>
          </ul>
        </nav>
        ${hasContact ? `<div class="footer__col footer__contact">
          <h2>Write to us</h2>
          ${email ? `<p><a href="mailto:${e(email)}">${e(email)}</a></p>` : ''}
          ${phone ? `<p><a href="tel:${e(phone.replace(/[^\d+]/g, ''))}">${e(phone)}</a></p>` : ''}
          ${business.contactPerson ? `<p>${e(business.contactPerson)}</p>` : ''}
          ${business.contactInfo ? `<p>${e(business.contactInfo)}</p>` : ''}
          ${address.length ? `<p>${address.map((line) => e(line)).join('<br />')}</p>` : ''}
          ${regLine.length ? `<p>${regLine.map((line) => e(line)).join('<br />')}</p>` : ''}
        </div>` : ''}
      </div>
      <div class="footer__mark" aria-hidden="true">Mercy<em>Amoure</em></div>
      <div class="footer__bottom">
        <p>${e(copyright)}</p>
        ${showPayments || showTax ? `<p class="footer__payments">${showPayments ? checkout.paymentMethods.map((m) => `<span>${e(m)}</span>`).join('') : ''}${showTax ? `<span>${e(checkout.taxText)}</span>` : ''}</p>` : ''}
        ${checkout.footerCredit ? `<p>${e(checkout.footerCredit)}</p>` : ''}
      </div>
    </div>
  </footer>`;
}

function baseAssets() {
  return config._assets || { js: '/assets/public.js', css: [] };
}

function layout(data, request, { title, description, canonicalPath, content, activeNav = '', noindex = false, bodyClass = '' }) {
  const { website, mediaMap } = data;
  const origin = getOrigin(request);
  const fullTitle = title || website.seo?.title || website.title;
  const desc = (description || website.seo?.description || website.description || '').slice(0, 300);
  const canonical = `${origin}/${String(canonicalPath || '').replace(/^\/+/, '')}`;
  const assets = data.assets || baseAssets();
  const ogImage = image(mediaMap, website.seo?.ogMediaId) || image(mediaMap, 'img-hero');
  const favicon = image(mediaMap, website.faviconMediaId);
  const themeColor = /^#[0-9a-fA-F]{6}$/.test(website.colors?.paper || '') ? website.colors.paper : '#fbf6f1';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${e(fullTitle)}</title>
  <meta name="description" content="${e(desc)}" />
  <meta name="robots" content="${noindex || data.draft ? 'noindex, nofollow' : 'index, follow'}" />
  ${data.draft || canonicalPath === null ? '' : `<link rel="canonical" href="${e(canonical)}" />`}
  <meta name="theme-color" content="${e(themeColor)}" />
  <meta name="color-scheme" content="light" />
  <meta name="referrer" content="strict-origin-when-cross-origin" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="MercyAmoure" />
  <meta property="og:title" content="${e(fullTitle)}" />
  <meta property="og:description" content="${e(desc)}" />
  ${data.draft || canonicalPath === null ? '' : `<meta property="og:url" content="${e(canonical)}" />`}
  ${ogImage ? `<meta property="og:image" content="${e(origin + ogImage.url)}" />` : ''}
  <meta name="twitter:card" content="summary_large_image" />
  ${favicon ? `<link rel="icon" href="${e(favicon.url)}" />` : `<link rel="icon" href="/favicon.svg" type="image/svg+xml" /><link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png" />`}
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
  ${assets.css.map((href) => `<link rel="stylesheet" href="${e(href)}" />`).join('\n  ')}
  <link rel="stylesheet" href="/theme.css" />
  <script type="module" src="${e(assets.js)}"></script>
</head>
<body class="${e(bodyClass)}" data-page="${e(bodyClass.replace(/^page-/, ''))}">
  <a class="skip-link" href="#main">Skip to content</a>
  ${announcementBar(data)}
  ${header(data, activeNav)}
  <main id="main" tabindex="-1">
${content}
  </main>
  ${footer(data)}
  ${bagDialog(data, orderingState(website, data.checkout))}
  <div class="toast" id="toast" role="status" aria-live="polite" aria-atomic="true"></div>
  <aside class="cookie-banner" data-cookie-banner hidden aria-labelledby="cookie-title" aria-describedby="cookie-desc">
    <div class="cookie-banner__inner">
      <div>
        <p class="eyebrow">Your choice</p>
        <h2 id="cookie-title">A little storage, nothing sneaky.</h2>
        <p id="cookie-desc">We use essential browser storage to remember your bag and this choice. No advertising trackers are loaded. Read our <a href="cookies.html">cookie policy</a>.</p>
      </div>
      <div class="cookie-banner__actions">
        <button class="btn btn--primary btn--small" type="button" data-consent="essential">Okay</button>
        <a class="cookie-banner__link" href="cookies.html">Cookie policy</a>
      </div>
    </div>
  </aside>
</body>
</html>`;
}

/* ------------------------------------------------------------- components */
function productCard(product, ordering) {
  const img = product.image;
  const pricing = product.pricing;
  const search = [product.name, product.notes, product.description, product.categoryName].join(' ').toLowerCase();
  const cat = product.categorySlug || 'uncategorised';
  const priceBlock = pricing.isDiscounted
    ? `<del>${e(money(pricing.regularCents))}</del>
       <span class="price-now price-now--sale">${e(money(pricing.effectiveCents))}</span>
       <span class="price-save">−${pricing.discountPercent}%</span>`
    : `<span class="price-now">${e(money(pricing.regularCents))}</span>`;
  const priorLine =
    pricing.isDiscounted && product.prior && product.prior.priorCents > pricing.effectiveCents
      ? `<p class="product-card__prior">Lowest price in the last 30 days: ${e(money(product.prior.priorCents))}</p>`
      : '';
  const variations = Array.isArray(product.variations) ? product.variations.filter((v) => v && Array.isArray(v.options) && v.options.length) : [];
  const variationMarkup = variations
    .map(
      (v) => `<select class="product-card__variation" data-variation="${e(v.name || 'Option')}" aria-label="${e(v.name || 'Option')} for ${e(product.name)}">
        ${v.options.map((opt) => `<option value="${e(opt)}">${e(v.name ? `${v.name}: ` : '')}${e(opt)}</option>`).join('')}
      </select>`
    )
    .join('');
  const actions = ordering.open
    ? `<button class="btn btn--primary" type="button" data-add-to-bag="${e(product.id)}">Add to bag</button>
       <a class="btn btn--outline" href="contact.html?product=${e(product.slug)}">Ask a question</a>`
    : `<a class="btn btn--primary" href="contact.html?product=${e(product.slug)}">Enquire about this piece</a>`;
  return `<article class="product-card" data-product-card data-category="${e(cat)}" data-search="${e(search)}" data-name="${e(product.name)}" data-price="${Number(pricing.effectiveCents) || 0}">
    <div class="product-card__media">
      ${img ? `<img src="${e(img.url)}" alt="${e(img.alt || product.name)}" width="${img.width || 800}" height="${img.height || 1000}" loading="lazy" decoding="async" />` : ''}
      ${pricing.isDiscounted ? `<div class="product-card__badges"><span class="badge">${e(pricing.label || 'Offer')}</span><span class="badge badge--soft">−${pricing.discountPercent}%</span></div>` : ''}
    </div>
    <div class="product-card__body">
      ${product.categoryName ? `<p class="product-card__category">${e(product.categoryName)}</p>` : ''}
      <h3 class="product-card__name"><a href="shop.html?q=${e(encodeURIComponent(product.name))}">${e(product.name)}</a></h3>
      ${product.notes ? `<p class="product-card__notes">${e(product.notes)}</p>` : ''}
      ${product.description ? `<p class="product-card__desc">${e(product.description)}</p>` : ''}
    </div>
    <p class="product-card__price">${priceBlock}</p>
    ${priorLine}
    ${product.availability ? `<p class="product-card__avail">${e(product.availability)}</p>` : ''}
    ${variationMarkup}
    <div class="product-card__actions">${actions}</div>
  </article>`;
}

function productGrid(products, ordering) {
  return `<div class="product-grid">${products.map((p) => productCard(p, ordering)).join('\n')}</div>`;
}

function faqList(faqs, faqTitle) {
  return `<div class="faq-list">${faqs
    .map(
      (f) => `<details class="faq-item">
        <summary>${e(f.question)}</summary>
        <div class="faq-item__answer">${e(f.answer || '')}</div>
      </details>`
    )
    .join('')}</div>`;
}

function launchPanel(data) {
  const a = data.website.announcement || {};
  if (!a.enabled || !a.showOnHomepage) return '';
  const key = announcementKey(a);
  const href = a.linkUrl ? safeUrl(a.linkUrl) : '';
  const target = a.countdownEnabled && a.countdownTarget ? new Date(a.countdownTarget).getTime() : NaN;
  const countdown = Number.isFinite(target)
    ? `<div class="launch__countdown" data-countdown-target="${e(new Date(target).toISOString())}" role="timer" aria-label="${e(a.countdownLabel || 'Countdown to launch')}">
        <div class="launch__unit"><strong data-unit="days">0</strong><span>Days</span></div>
        <div class="launch__unit"><strong data-unit="hours">00</strong><span>Hours</span></div>
        <div class="launch__unit"><strong data-unit="minutes">00</strong><span>Minutes</span></div>
        <div class="launch__unit"><strong data-unit="seconds">00</strong><span>Seconds</span></div>
      </div>`
    : '';
  return `<section class="launch" aria-label="Launch announcement">
    <div class="container">
      <div class="launch__panel" data-announcement-key="${key}">
        ${a.dismissible ? `<button class="launch__dismiss" type="button" data-dismiss-announcement="${key}" aria-label="Dismiss launch announcement">${icons.close}</button>` : ''}
        <div class="launch__copy">
          <p class="launch__eyebrow">${e(a.countdownLabel || 'Launch announcement')}</p>
          <h2 class="launch__title">${e(a.text || '')}</h2>
        </div>
        <div class="launch__aside">
          ${countdown}
          ${a.linkLabel && href ? `<a class="btn btn--primary" href="${e(href)}">${e(a.linkLabel)} ${icons.arrow}</a>` : ''}
        </div>
      </div>
    </div>
  </section>`;
}

/* ------------------------------------------------------------------ pages */
export function renderHome(data, request) {
  const { homepage, products, categories, website, checkout } = data;
  const ordering = orderingState(website, checkout);
  const sections = homepage.sections || {};
  const hero = homepage.hero || {};
  const featured = products.filter((p) => p.featured);
  const bestsellers = products.filter((p) => p.bestseller);

  if (website.homepageVisible === false) {
    return layout(data, request, {
      title: `${website.title || 'MercyAmoure'}`,
      description: website.description,
      canonicalPath: '',
      activeNav: '',
      bodyClass: 'page-home',
      content: `${launchPanel(data)}
      <section class="status-page"><div class="container"><div class="status-page__inner">
        <p class="eyebrow">Coming soon</p>
        <h1>Something lovely is <em>taking shape.</em></h1>
        <p class="lede">${e(website.description || 'The MercyAmoure collection will be revealed soon.')}</p>
        <div class="status-page__actions">
          ${contactEmail(website, data.business) ? `<a class="btn btn--primary" href="mailto:${e(contactEmail(website, data.business))}">Write to us</a>` : `<a class="btn btn--primary" href="contact.html">Get in touch</a>`}
        </div>
      </div></div></section>`,
    });
  }

  const heroImage = image(data.mediaMap, hero.imageId);
  const heroParts = [];
  if (hero.eyebrow) heroParts.push(`<p class="eyebrow" data-reveal><span class="eyebrow__line" aria-hidden="true"></span>${e(hero.eyebrow)}</p>`);
  const heroTitle = `${e(hero.title || '')}${hero.titleItalic ? `${hero.title ? '<br />' : ''}<em>${e(hero.titleItalic)}</em>` : ''}`;
  heroParts.push(`<h1 class="hero__title" data-reveal>${heroTitle}</h1>`);
  if (hero.description) heroParts.push(`<p class="lede hero__lede" data-reveal>${e(hero.description)}</p>`);
  const primaryHref = safeUrl(hero.primaryUrl || 'shop.html');
  const secondaryHref = safeUrl(hero.secondaryUrl || '');
  if ((hero.primaryLabel && primaryHref) || (hero.secondaryLabel && secondaryHref)) {
    heroParts.push(`<div class="hero__actions" data-reveal>
      ${hero.primaryLabel && primaryHref ? `<a class="btn btn--primary" href="${e(primaryHref)}">${e(hero.primaryLabel)} ${icons.arrow}</a>` : ''}
      ${hero.secondaryLabel && secondaryHref ? `<a class="link-arrow" href="${e(secondaryHref)}">${e(hero.secondaryLabel)}</a>` : ''}
    </div>`);
  }
  const points = Array.isArray(hero.points) ? hero.points.filter(Boolean) : [];
  if (points.length) heroParts.push(`<ul class="hero__points" data-reveal>${points.map((p) => `<li>${e(p)}</li>`).join('')}</ul>`);

  let content = launchPanel(data);
  content += `<section class="hero${heroImage ? '' : ' hero--no-media'}">
    <div class="container hero__grid">
      <div class="hero__copy">${heroParts.join('\n')}</div>
      ${heroImage ? `<div class="hero__media" data-reveal>${imgTag(heroImage, { eager: true, altFallback: 'Handmade candles and flowers by MercyAmoure' })}${points.length ? `<span class="hero__stamp">${e(points[0])}</span>` : ''}</div>` : ''}
    </div>
  </section>`;

  if (sections.featured && featured.length) {
    const f = homepage.featured || {};
    const title = `${e(f.title || '')}${f.titleItalic ? ` <em>${e(f.titleItalic)}</em>` : ''}`;
    content += `<section class="products section" id="featured">
      <div class="container">
        <div class="section-head" data-reveal>
          <div class="section-head__text">
            ${f.eyebrow ? `<p class="eyebrow">${e(f.eyebrow)}</p>` : ''}
            <h2>${title}</h2>
            ${f.subtitle ? `<p class="section-sub">${e(f.subtitle)}</p>` : ''}
          </div>
          <a class="link-arrow" href="shop.html">View all pieces ${icons.arrow}</a>
        </div>
        ${productGrid(featured, ordering)}
      </div>
    </section>`;
  }

  if (sections.bestsellers && bestsellers.length) {
    const b = homepage.bestsellers || {};
    content += `<section class="products section pt-0" id="bestsellers">
      <div class="container">
        <div class="section-head" data-reveal>
          <div class="section-head__text">
            ${b.eyebrow ? `<p class="eyebrow">${e(b.eyebrow)}</p>` : ''}
            <h2>${e(b.title || '')}${b.titleItalic ? ` <em>${e(b.titleItalic)}</em>` : ''}</h2>
            ${b.subtitle ? `<p class="section-sub">${e(b.subtitle)}</p>` : ''}
          </div>
          <a class="link-arrow" href="shop.html">Shop everything ${icons.arrow}</a>
        </div>
        ${productGrid(bestsellers, ordering)}
      </div>
    </section>`;
  }

  const pricedCategories = categories.map((c) => ({ ...c, count: products.filter((p) => p.categoryId === c.id).length })).filter((c) => c.count > 0);
  if (sections.collections && pricedCategories.length) {
    content += `<section class="section" id="collections">
      <div class="container">
        <div class="section-head" data-reveal>
          <div class="section-head__text">
            <p class="eyebrow">Browse by collection</p>
            <h2>Find your <em>favourite.</em></h2>
          </div>
        </div>
        <div class="collection-grid" data-reveal>
          ${pricedCategories
            .map(
              (c, i) => `<a class="collection-card" href="shop.html?category=${e(c.slug)}">
                <span class="collection-card__num">${String(i + 1).padStart(2, '0')}</span>
                <h3>${e(c.name)}</h3>
                ${c.description ? `<p>${e(c.description)}</p>` : ''}
                <span class="collection-card__link">${c.count} ${c.count === 1 ? 'piece' : 'pieces'}</span>
              </a>`
            )
            .join('')}
        </div>
      </div>
    </section>`;
  }

  if (sections.story) {
    const s = homepage.story || {};
    const storyImage = image(data.mediaMap, s.imageId);
    const storyPoints = Array.isArray(s.points) ? s.points.filter((p) => p && p.label) : [];
    content += `<section class="story section" id="atelier">
      <div class="container split">
        ${storyImage ? `<div class="split__media" data-reveal>${imgTag(storyImage, { altFallback: 'Inside the MercyAmoure atelier' })}</div>` : ''}
        <div class="split__body" data-reveal>
          ${s.eyebrow ? `<p class="eyebrow">${e(s.eyebrow)}</p>` : ''}
          <h2>${e(s.title || '')}${s.titleItalic ? `<br /><em>${e(s.titleItalic)}</em>` : ''}</h2>
          ${s.body ? `<p class="lede">${e(s.body)}</p>` : ''}
          ${storyPoints.length ? `<ol class="numbers" role="list">${storyPoints.map((p, i) => `<li><span class="numbers__num">${e(p.num || String(i + 1).padStart(2, '0'))}</span><span class="numbers__label">${e(p.label)}</span></li>`).join('')}</ol>` : ''}
          ${s.linkLabel && safeUrl(s.linkUrl) ? `<a class="link-arrow" href="${e(safeUrl(s.linkUrl))}">${e(s.linkLabel)} ${icons.arrow}</a>` : ''}
        </div>
      </div>
    </section>`;
  }

  if (sections.gifting) {
    const g = homepage.gifting || {};
    const giftImage = image(data.mediaMap, g.imageId);
    const picks = (g.productIds || []).map((id) => products.find((p) => p.id === id)).filter(Boolean);
    content += `<section class="gifting section" id="gifting">
      <div class="container split">
        ${giftImage ? `<div class="split__media" data-reveal>${imgTag(giftImage, { altFallback: 'A hand-wrapped MercyAmoure gift' })}</div>` : ''}
        <div class="split__body" data-reveal>
          ${g.eyebrow ? `<p class="eyebrow">${e(g.eyebrow)}</p>` : ''}
          <h2>${e(g.title || '')}${g.titleItalic ? `<br /><em>${e(g.titleItalic)}</em>` : ''}</h2>
          ${g.body ? `<p class="lede">${e(g.body)}</p>` : ''}
          ${picks.length ? `<ul class="gift-picks" role="list">${picks.map((p) => `<li><a href="shop.html?q=${e(encodeURIComponent(p.name))}"><span>${e(p.name)}</span><span class="gift-picks__price">${e(money(p.pricing.effectiveCents))}</span></a></li>`).join('')}</ul>` : ''}
          ${g.buttonLabel && safeUrl(g.buttonUrl) ? `<a class="btn btn--outline" href="${e(safeUrl(g.buttonUrl))}">${e(g.buttonLabel)}</a>` : ''}
        </div>
      </div>
    </section>`;
  }

  if (sections.banner) {
    const b = homepage.banner || {};
    const bannerImage = image(data.mediaMap, b.imageId);
    content += `<section class="banner" aria-label="${e(b.eyebrow || 'MercyAmoure')}">
      ${bannerImage ? `<div class="banner__bg" aria-hidden="true"><img src="${e(bannerImage.url)}" alt="" width="${bannerImage.width || 1600}" height="${bannerImage.height || 1000}" loading="lazy" decoding="async" /></div>` : ''}
      <div class="container">
        ${b.eyebrow ? `<p class="eyebrow eyebrow--light" data-reveal>${e(b.eyebrow)}</p>` : ''}
        <h2 class="banner__quote" data-reveal>${e(b.quote || '')}</h2>
        ${b.after ? `<p class="banner__after" data-reveal>${e(b.after)}</p>` : ''}
        ${b.buttonLabel && safeUrl(b.buttonUrl) ? `<a class="btn btn--light" href="${e(safeUrl(b.buttonUrl))}" data-reveal>${e(b.buttonLabel)}</a>` : ''}
      </div>
    </section>`;
  }

  if (sections.newsletter) {
    const n = homepage.newsletter || {};
    content += `<section class="newsletter section" id="newsletter">
      <div class="container newsletter__grid">
        <div data-reveal>
          ${n.eyebrow ? `<p class="eyebrow">${e(n.eyebrow)}</p>` : ''}
          <h2>${e(n.title || '')}${n.titleItalic ? ` <em>${e(n.titleItalic)}</em>` : ''}</h2>
          ${n.body ? `<p class="newsletter__lede">${e(n.body)}</p>` : ''}
        </div>
        <form class="newsletter__form" data-newsletter novalidate data-reveal>
          <div class="field">
            <label for="newsletter-email">Email address</label>
            <input id="newsletter-email" name="email" type="email" autocomplete="email" inputmode="email" placeholder="you@example.com" required aria-describedby="newsletter-email-error" />
            <p class="field__error" id="newsletter-email-error" data-error-for="email"></p>
          </div>
          <div class="field field--check">
            <input id="newsletter-consent" name="consent" type="checkbox" required aria-describedby="newsletter-consent-error" />
            <label for="newsletter-consent">I agree to receive occasional notes and accept the <a href="privacy.html">privacy policy</a>.</label>
          </div>
          <p class="field__error" id="newsletter-consent-error" data-error-for="consent"></p>
          <div class="hp" aria-hidden="true"><label for="newsletter-company">Company</label><input id="newsletter-company" name="company" type="text" tabindex="-1" autocomplete="off" /></div>
          <div class="newsletter__submit">
            <button class="btn btn--primary" type="submit">${e(n.buttonLabel || 'Join the list')}</button>
            <p class="form-status" data-status role="status" aria-live="polite"></p>
          </div>
          <p class="form-fineprint">Unsubscribe at any time. We never sell your address.</p>
        </form>
      </div>
    </section>`;
  }

  const title = website.seo?.title || website.title;
  const description = website.seo?.description || website.description;
  return layout(data, request, { title, description, canonicalPath: '', activeNav: 'home', bodyClass: 'page-home', content });
}

export function renderShop(data, request) {
  const { products, categories, website, checkout } = data;
  const ordering = orderingState(website, checkout);
  const usedCategories = categories.map((c) => ({ ...c, count: products.filter((p) => p.categoryId === c.id).length })).filter((c) => c.count > 0);
  const notice = ordering.open
    ? ''
    : `<div class="notice" role="status">
        <p>${ordering.reason === 'prelaunch' ? '<strong>Pre-launch.</strong> You can browse the full collection. Ordering opens soon — send us an enquiry and we will let you know when it is available.' : '<strong>Ordering by enquiry.</strong> Online ordering is not switched on right now, but you can send us an enquiry about any piece.'}</p>
        <a class="link-arrow" href="contact.html">Contact us ${icons.arrow}</a>
      </div>`;
  const content = `<section class="page-hero">
    <div class="container">
      <nav class="breadcrumbs" aria-label="Breadcrumb"><a href="index.html">Home</a><span aria-hidden="true">/</span><span aria-current="page">Shop</span></nav>
      <div class="page-hero__inner">
        <div data-reveal><p class="eyebrow">The collection</p><h1>Flowers, candles,<br /><em>and small gestures.</em></h1></div>
        <p class="page-hero__lede" data-reveal>Handmade candles and seasonal flowers from a small Estonian business. Every piece is made in small batches, by hand.</p>
      </div>
    </div>
  </section>
  <section class="catalogue section" id="collection" data-shop>
    <div class="container">
      ${notice}
      <div class="catalogue__bar">
        <div class="filters" role="group" aria-label="Filter products by category">
          <button class="filter is-active" type="button" data-filter="all" aria-pressed="true">Everything</button>
          ${usedCategories.map((c) => `<button class="filter" type="button" data-filter="${e(c.slug)}" aria-pressed="false">${e(c.name)}</button>`).join('')}
        </div>
        <div class="catalogue__tools">
          <label class="sr-only" for="shop-search">Search the collection</label>
          <input id="shop-search" type="search" placeholder="Search candles, flowers, gifts…" autocomplete="off" data-shop-search-input />
          <label class="sr-only" for="shop-sort">Sort products</label>
          <select id="shop-sort" data-shop-sort>
            <option value="featured">Featured</option>
            <option value="price-asc">Price: low to high</option>
            <option value="price-desc">Price: high to low</option>
            <option value="name-asc">Name: A–Z</option>
          </select>
        </div>
      </div>
      <div class="catalogue__meta">
        <p data-result-count role="status" aria-live="polite">Showing all ${products.length} ${products.length === 1 ? 'piece' : 'pieces'}</p>
        <button class="filter" type="button" data-clear-filters>Clear filters</button>
      </div>
      <div class="product-grid" data-shop-grid>
        ${products.map((p) => productCard(p, ordering)).join('\n')}
      </div>
      <div class="empty-state${products.length ? '' : ' is-visible'}" data-shop-empty>
        <h2>Nothing on the shelf <em>just yet.</em></h2>
        <p>Try a different search, or write to us and we will help you find something.</p>
        <button class="btn btn--outline" type="button" data-clear-filters>Clear filters</button>
      </div>
    </div>
  </section>`;
  return layout(data, request, {
    title: `Shop handmade candles & flowers — MercyAmoure`,
    description: 'Browse handmade small-batch candles and seasonal flowers from MercyAmoure, a small Estonian business.',
    canonicalPath: 'shop.html',
    activeNav: 'shop',
    bodyClass: 'page-shop',
    content,
  });
}

export function renderAbout(data, request) {
  const { about } = data;
  const img = image(data.mediaMap, about.imageId);
  const facts = Array.isArray(about.facts) ? about.facts.filter(Boolean) : [];
  const content = `<section class="section">
    <div class="container about-grid">
      ${img ? `<div class="about-grid__media" data-reveal>${imgTag(img, { eager: true, altFallback: 'The MercyAmoure atelier' })}</div>` : ''}
      <div data-reveal>
        <nav class="breadcrumbs" aria-label="Breadcrumb"><a href="index.html">Home</a><span aria-hidden="true">/</span><span aria-current="page">The atelier</span></nav>
        ${about.eyebrow ? `<p class="eyebrow">${e(about.eyebrow)}</p>` : ''}
        <h1>${e(about.title || '')}${about.titleItalic ? `<br /><em>${e(about.titleItalic)}</em>` : ''}</h1>
        ${about.lede ? `<p class="lede">${e(about.lede)}</p>` : ''}
        ${facts.length ? `<ul class="facts" role="list">${facts.map((f) => `<li>${e(f)}</li>`).join('')}</ul>` : ''}
      </div>
    </div>
  </section>
  <section class="section pt-0">
    <div class="container narrow">
      <div class="prose" data-reveal>${about.bodyHtml || ''}</div>
      <p class="mt-lg"><a class="link-arrow" href="shop.html">Shop the collection ${icons.arrow}</a></p>
    </div>
  </section>`;
  return layout(data, request, {
    title: `Our atelier — MercyAmoure`,
    description: 'Meet MercyAmoure, a small Estonian business making handmade candles and seasonal flowers in small batches.',
    canonicalPath: 'about.html',
    activeNav: 'about',
    bodyClass: 'page-about',
    content,
  });
}

function contactCard(data) {
  const { business, website } = data;
  const email = contactEmail(website, business);
  const phone = contactPhone(website, business);
  const address = businessAddress(business);
  const hours = business.contactInfo;
  const rows = [];
  if (email) rows.push(`<h3>Email</h3><p><a href="mailto:${e(email)}">${e(email)}</a></p>`);
  if (phone) rows.push(`<h3>Phone</h3><p><a href="tel:${e(phone.replace(/[^\d+]/g, ''))}">${e(phone)}</a></p>`);
  if (business.contactPerson) rows.push(`<h3>Contact</h3><p>${e(business.contactPerson)}</p>`);
  if (hours) rows.push(`<h3>Good to know</h3><p>${e(hours)}</p>`);
  if (address.length) rows.push(`<h3>Address</h3><address>${address.map((line) => e(line)).join('<br />')}</address>`);
  if (business.showRegistrationCode && business.registrationCode) rows.push(`<h3>Registration</h3><p>${e(business.registrationCode)}</p>`);
  if (business.showVatNumber && business.vatNumber) rows.push(`<h3>VAT</h3><p>${e(business.vatNumber)}</p>`);
  if (business.shippingInfo) rows.push(`<h3>Delivery</h3><p>${e(business.shippingInfo)}</p>`);
  return `<aside class="contact-card" data-reveal>
    <h2>${e(business.businessName || 'MercyAmoure')}</h2>
    ${rows.length ? rows.join('') : `<p class="contact-empty">Full contact and business details are being confirmed. The form reaches us directly, so please write to us there.</p>`}
  </aside>`;
}

export function renderContact(data, request) {
  const { contact, faqs } = data;
  const content = `<section class="page-hero">
    <div class="container">
      <nav class="breadcrumbs" aria-label="Breadcrumb"><a href="index.html">Home</a><span aria-hidden="true">/</span><span aria-current="page">Contact</span></nav>
      <div class="page-hero__inner">
        <div data-reveal>${contact.eyebrow ? `<p class="eyebrow">${e(contact.eyebrow)}</p>` : ''}<h1>${e(contact.title || '')}${contact.titleItalic ? ` <em>${e(contact.titleItalic)}</em>` : ''}</h1></div>
        ${contact.lede ? `<p class="page-hero__lede" data-reveal>${e(contact.lede)}</p>` : ''}
      </div>
    </div>
  </section>
  <section class="section" id="contact-form">
    <div class="container contact-grid">
      <div data-reveal>
        <h2 class="section-title-lg">${e(contact.formTitle || 'Send a note')}</h2>
        <form class="form" data-contact-form novalidate>
          <div class="field">
            <label for="contact-name">Your name</label>
            <input id="contact-name" name="name" type="text" autocomplete="name" required minlength="2" maxlength="80" aria-describedby="contact-name-error" />
            <p class="field__error" id="contact-name-error" data-error-for="name"></p>
          </div>
          <div class="field">
            <label for="contact-email">Email address</label>
            <input id="contact-email" name="email" type="email" autocomplete="email" inputmode="email" required aria-describedby="contact-email-error" />
            <p class="field__error" id="contact-email-error" data-error-for="email"></p>
          </div>
          <div class="field">
            <label for="contact-topic">What is it about?</label>
            <select id="contact-topic" name="topic" required aria-describedby="contact-topic-error">
              <option value="">Choose a topic</option>
              <option value="general">A general question</option>
              <option value="order">An order enquiry</option>
              <option value="safety">Candle safety question</option>
              <option value="events">Events &amp; gifts</option>
              <option value="other">Something else</option>
            </select>
            <p class="field__error" id="contact-topic-error" data-error-for="topic"></p>
          </div>
          <div class="field">
            <label for="contact-message">Your message</label>
            <textarea id="contact-message" name="message" rows="6" required minlength="10" maxlength="5000" aria-describedby="contact-message-error"></textarea>
            <p class="field__error" id="contact-message-error" data-error-for="message"></p>
          </div>
          <div class="hp" aria-hidden="true"><label for="contact-company">Company</label><input id="contact-company" name="company" type="text" tabindex="-1" autocomplete="off" /></div>
          <button class="btn btn--primary" type="submit">Send message</button>
          <p class="form-status form-status--block" data-status role="status" aria-live="polite"></p>
          <p class="form-fineprint mt-sm">We use your details only to answer your message. See our <a href="privacy.html">privacy policy</a>.</p>
        </form>
      </div>
      ${contactCard(data)}
    </div>
  </section>
  ${faqs.length ? `<section class="section pt-0" id="faq">
    <div class="container">
      <div class="section-head" data-reveal><div class="section-head__text"><p class="eyebrow">FAQ</p><h2>${e(contact.faqTitle || 'Questions, answered.')}</h2></div></div>
      ${faqList(faqs)}
      <p class="mt-md"><a class="link-arrow" href="faq.html">See all questions ${icons.arrow}</a></p>
    </div>
  </section>` : ''}`;
  return layout(data, request, {
    title: 'Contact MercyAmoure',
    description: 'Questions about an order, a candle or a gift? Write to MercyAmoure.',
    canonicalPath: 'contact.html',
    activeNav: 'contact',
    bodyClass: 'page-contact',
    content,
  });
}

export function renderFaq(data, request) {
  const content = `<section class="page-hero">
    <div class="container">
      <nav class="breadcrumbs" aria-label="Breadcrumb"><a href="index.html">Home</a><span aria-hidden="true">/</span><span aria-current="page">FAQ</span></nav>
      <div class="page-hero__inner">
        <div data-reveal><p class="eyebrow">Good to know</p><h1>Questions,<br /><em>answered.</em></h1></div>
        <p class="page-hero__lede" data-reveal>Straight answers about our candles, flowers, delivery and how to reach us. Can’t find what you need? <a href="contact.html">Write to us</a>.</p>
      </div>
    </div>
  </section>
  <section class="section">
    <div class="container">
      ${data.faqs.length ? faqList(data.faqs) : `<div class="empty-state is-visible"><h2>Answers are <em>on their way.</em></h2><p>We are still writing this page. In the meantime, send us your question and we will reply personally.</p><a class="btn btn--primary" href="contact.html">Ask us a question</a></div>`}
    </div>
  </section>`;
  return layout(data, request, { title: 'FAQ — MercyAmoure', description: 'Answers about MercyAmoure candles, flowers, delivery and contact.', canonicalPath: 'faq.html', bodyClass: 'page-faq', content });
}

export function renderLegal(data, request, slug) {
  const doc = data.legal?.[slug];
  if (!doc) return renderNotFound(data, request);
  const toc = [];
  let n = 0;
  const html = String(doc.content || '').replace(/<h2(?:\s[^>]*)?>([\s\S]*?)<\/h2>/gi, (match, inner) => {
    n += 1;
    const id = `section-${n}`;
    toc.push({ id, text: inner.replace(/<[^>]+>/g, '').trim() });
    return `<h2 id="${id}">${inner}</h2>`;
  });
  const titles = {
    privacy: { eyebrow: 'Legal', heading: 'Privacy <em>policy.</em>', title: 'Privacy Policy — MercyAmoure' },
    terms: { eyebrow: 'Legal', heading: 'Terms of <em>sale.</em>', title: 'Terms of Sale — MercyAmoure' },
    cookies: { eyebrow: 'Legal', heading: 'Cookie <em>policy.</em>', title: 'Cookie Policy — MercyAmoure' },
    'delivery-policy': { eyebrow: 'Legal', heading: 'Delivery <em>policy.</em>', title: 'Delivery Policy — MercyAmoure' },
    returns: { eyebrow: 'Legal', heading: 'Returns &amp; <em>complaints.</em>', title: 'Returns and Complaints — MercyAmoure' },
  };
  const head = titles[slug] || { eyebrow: 'Legal', heading: e(doc.title), title: `${e(doc.title)} — MercyAmoure` };
  const content = `<section class="page-hero page-hero--legal">
    <div class="container">
      <nav class="breadcrumbs" aria-label="Breadcrumb"><a href="index.html">Home</a><span aria-hidden="true">/</span><span aria-current="page">${e(doc.title)}</span></nav>
      <p class="eyebrow" data-reveal>${head.eyebrow}</p>
      <h1 data-reveal>${head.heading}</h1>
      <p class="legal-hero__meta" data-reveal>Last updated ${e(formatDate(doc.publishedAt))}${doc.isTemplate ? ' · <strong>Draft template pending legal review</strong>' : ''}</p>
    </div>
  </section>
  <div class="container legal-layout">
    ${toc.length ? `<nav class="legal-toc" aria-label="On this page">
      <p class="legal-toc__title">On this page</p>
      <ol>${toc.map((t) => `<li><a href="#${t.id}">${e(t.text)}</a></li>`).join('')}</ol>
      <p class="legal-meta">${doc.isTemplate ? 'This document is a draft template. Replace the placeholders with your real business details before relying on it.' : 'This document is published by MercyAmoure.'}</p>
    </nav>` : '<div></div>'}
    <article class="prose" data-reveal>${html}</article>
  </div>`;
  return layout(data, request, {
    title: head.title,
    description: `${doc.title} for MercyAmoure.`,
    canonicalPath: `${slug}.html`,
    bodyClass: `page-${slug}`,
    content,
    noindex: Boolean(doc.isTemplate || data.draft),
  });
}

export function renderDelivery(data, request) {
  const { delivery, business, website } = data;
  const methods = (delivery.methods || []).filter((m) => m && m.enabled !== false && m.name);
  const email = contactEmail(website, business);
  const methodRows = methods
    .map((m) => {
      const price = m.priceCents === null || m.priceCents === undefined || m.priceCents === '' ? 'Price confirmed on enquiry' : Number(m.priceCents) === 0 ? 'Free' : money(m.priceCents);
      const threshold = Number(m.freeThresholdCents) > 0 ? `Free over ${money(m.freeThresholdCents)}` : '';
      return `<article class="delivery-method">
        <div class="delivery-method__top"><h3>${e(m.name)}</h3><span class="delivery-method__price">${e(price)}</span></div>
        ${m.area ? `<p>${e(m.area)}</p>` : ''}
        ${m.notes ? `<p>${e(m.notes)}</p>` : ''}
        <div class="delivery-meta">${m.eta ? `<span>Estimated time: ${e(m.eta)}</span>` : ''}${threshold ? `<span>${e(threshold)}</span>` : ''}</div>
      </article>`;
    })
    .join('');
  const content = `<section class="page-hero">
    <div class="container">
      <nav class="breadcrumbs" aria-label="Breadcrumb"><a href="index.html">Home</a><span aria-hidden="true">/</span><span aria-current="page">Delivery</span></nav>
      <div class="page-hero__inner">
        <div data-reveal><p class="eyebrow">Shipping &amp; delivery</p><h1>From our bench<br /><em>to your door.</em></h1></div>
        <p class="page-hero__lede" data-reveal>${e(delivery.intro || 'Delivery options are confirmed personally before any order is accepted.')}</p>
      </div>
    </div>
  </section>
  <section class="section">
    <div class="container delivery-grid">
      <div>
        ${methods.length ? `<div class="delivery-methods">${methodRows}</div>` : `<div class="empty-state is-visible empty-state--left"><h2>Delivery details are <em>being confirmed.</em></h2><p>We have not published fixed delivery prices or areas yet. Send us an enquiry with your location and we will confirm the available options and cost before any order is accepted.</p><p><a class="btn btn--primary" href="contact.html">Ask about delivery</a></p></div>`}
        ${delivery.areas ? `<div class="prose mt-lg"><h2>Delivery areas</h2><p>${e(delivery.areas)}</p></div>` : ''}
        ${delivery.notes ? `<div class="prose mt-md"><h2>Good to know</h2><p>${e(delivery.notes)}</p></div>` : ''}
      </div>
      <aside class="info-panel">
        <h2>How ordering works</h2>
        <p>${e(delivery.intro || '')}</p>
        <h3>Preparation</h3>
        <p>${e(delivery.preparation || '')}</p>
        ${delivery.leadTime ? `<h3>Lead time</h3><p>${e(delivery.leadTime)}</p>` : ''}
        ${delivery.pickup?.enabled ? `<h3>Pickup</h3>
          ${delivery.pickup.location ? `<p>${e(delivery.pickup.location)}</p>` : ''}
          ${delivery.pickup.hours ? `<p>${e(delivery.pickup.hours)}</p>` : ''}
          ${delivery.pickup.instructions ? `<p>${e(delivery.pickup.instructions)}</p>` : ''}` : ''}
        ${Number(delivery.freeThresholdCents) > 0 ? `<h3>Free delivery</h3><p>Free delivery on orders over ${money(delivery.freeThresholdCents)} where the selected method allows it. Ask us to confirm before ordering.</p>` : ''}
        <h3>Questions</h3>
        <p><a href="contact.html">Send us an enquiry</a>${email ? ` or write to <a href="mailto:${e(email)}">${e(email)}</a>` : ''}. Full terms are in our <a href="delivery-policy.html">delivery policy</a>.</p>
      </aside>
    </div>
  </section>`;
  return layout(data, request, { title: 'Delivery — MercyAmoure', description: 'Delivery information for MercyAmoure handmade candles and flowers.', canonicalPath: 'delivery.html', bodyClass: 'page-delivery', content });
}

export function renderNotFound(data, request) {
  const content = `<section class="status-page">
    <div class="container"><div class="status-page__inner">
      <p class="eyebrow">Error 404 — Page not found</p>
      <p class="status-page__code" aria-hidden="true">404</p>
      <h1>This page has <em>wilted.</em></h1>
      <p class="lede">The link may be old, the stem may have been cut, or the address may have a typo. The collection is still very much in bloom.</p>
      <div class="status-page__actions">
        <a class="btn btn--primary" href="index.html">Back to home ${icons.arrow}</a>
        <a class="btn btn--outline" href="shop.html">Browse the collection</a>
      </div>
    </div></div>
  </section>`;
  return layout(data, request, { title: 'Page not found — MercyAmoure', description: 'This page has wilted. Find the MercyAmoure collection instead.', canonicalPath: '404.html', bodyClass: 'page-404', noindex: true, content });
}

export function renderMaintenance(data, request) {
  const email = contactEmail(data.website, data.business);
  const content = `<section class="status-page">
    <div class="container"><div class="status-page__inner">
      <p class="eyebrow">Taking a short pause</p>
      <h1>We are tending to <em>things.</em></h1>
      <p class="lede">${e(data.website.maintenanceMessage || 'Our website is briefly closed for a little care and attention. Please come back soon.')}</p>
      <div class="status-page__actions">
        ${email ? `<a class="btn btn--primary" href="mailto:${e(email)}">Email us</a>` : `<a class="btn btn--primary" href="contact.html">Contact us</a>`}
      </div>
    </div></div>
  </section>`;
  return layout(data, request, { title: 'Back soon — MercyAmoure', description: 'The MercyAmoure website is briefly unavailable.', canonicalPath: '', bodyClass: 'page-maintenance', noindex: true, content });
}

function maskEmail(email) {
  const value = String(email || '').trim();
  const at = value.lastIndexOf('@');
  if (at < 1 || at === value.length - 1) return 'this email address';
  return `${value.slice(0, 1)}•••${value.slice(at)}`;
}

export function renderUnsubscribe(data, request, { state = 'invalid', token = '', email = '' } = {}) {
  const masked = maskEmail(email);
  const safeToken = e(token);
  const views = {
    confirm: {
      eyebrow: 'Newsletter preferences',
      title: 'Unsubscribe from <em>MercyAmoure?</em>',
      lede: `Confirm below and ${e(masked)} will stop receiving MercyAmoure newsletter emails.`,
      body: `<form class="status-page__form" method="post" action="/unsubscribe">
        <input type="hidden" name="token" value="${safeToken}" />
        <div class="status-page__actions">
          <button class="btn btn--primary" type="submit">Yes, unsubscribe me</button>
          <a class="btn btn--outline" href="index.html">Keep me subscribed</a>
        </div>
      </form>
      <p class="status-page__note">No account or sign-in is needed. This only affects newsletter emails — order and enquiry replies are not changed.</p>`,
    },
    done: {
      eyebrow: 'Unsubscribed',
      title: "You're <em>unsubscribed.</em>",
      lede: "We've removed this address from the MercyAmoure newsletter list. You won't receive any more newsletter emails from us.",
      body: `<div class="status-page__actions">
        <a class="btn btn--primary" href="index.html">Back to home</a>
        <a class="btn btn--outline" href="shop.html">Browse the collection</a>
      </div>
      <p class="status-page__note">Changed your mind later? You can join the newsletter again on the website at any time.</p>`,
    },
    already: {
      eyebrow: 'Already unsubscribed',
      title: "You're already <em>off the list.</em>",
      lede: "This email address is already unsubscribed and won't receive MercyAmoure newsletter emails. There is nothing more you need to do.",
      body: `<div class="status-page__actions">
        <a class="btn btn--primary" href="index.html">Back to home</a>
        <a class="btn btn--outline" href="shop.html">Browse the collection</a>
      </div>`,
    },
    invalid: {
      eyebrow: 'Unsubscribe link',
      title: "This link isn't <em>valid.</em>",
      lede: "This unsubscribe link is invalid or has expired. If you still receive emails you would like to stop, contact us and we will remove you from the list.",
      body: `<div class="status-page__actions">
        <a class="btn btn--primary" href="contact.html">Contact us</a>
        <a class="btn btn--outline" href="index.html">Back to home</a>
      </div>`,
    },
    missing: {
      eyebrow: 'Unsubscribe link',
      title: 'This link is <em>incomplete.</em>',
      lede: "The unsubscribe link is missing its secure code. Please use the Unsubscribe button in the email you received, or contact us and we will remove you from the list.",
      body: `<div class="status-page__actions">
        <a class="btn btn--primary" href="contact.html">Contact us</a>
        <a class="btn btn--outline" href="index.html">Back to home</a>
      </div>`,
    },
    limited: {
      eyebrow: 'One moment',
      title: 'Too many <em>requests.</em>',
      lede: 'Please wait a few minutes, then open the unsubscribe link in your email again.',
      body: `<div class="status-page__actions">
        <a class="btn btn--primary" href="index.html">Back to home</a>
      </div>`,
    },
  };
  const view = views[state] || views.invalid;
  const content = `<section class="status-page">
    <div class="container"><div class="status-page__inner">
      <p class="eyebrow">${view.eyebrow}</p>
      <h1>${view.title}</h1>
      <p class="lede">${view.lede}</p>
      ${view.body}
    </div></div>
  </section>`;
  return layout(data, request, {
    title: 'Unsubscribe — MercyAmoure',
    description: 'Manage your MercyAmoure newsletter subscription.',
    canonicalPath: null,
    bodyClass: 'page-unsubscribe',
    noindex: true,
    content,
  });
}

export function renderThemeCss(data) {
  const c = data.website.colors || {};
  const safe = (value, fallback) => (/^#[0-9a-fA-F]{6}$/.test(String(value || '')) ? value : fallback);
  return `:root{
  --paper:${safe(c.paper, '#fbf6f1')};
  --blush:${safe(c.blush, '#f0dad4')};
  --ink:${safe(c.ink, '#2b1f22')};
  --rose:${safe(c.rose, '#7a2b40')};
  --rose-deep:${safe(c.roseDeep, '#581d2e')};
  --gold:${safe(c.gold, '#8a6a3f')};
}
`;
}

export function renderSitemap(data, request) {
  const origin = getOrigin(request);
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    { path: '', priority: '1.0', freq: 'weekly' },
    { path: 'shop.html', priority: '0.9', freq: 'weekly' },
    { path: 'about.html', priority: '0.7', freq: 'monthly' },
    { path: 'contact.html', priority: '0.6', freq: 'monthly' },
    { path: 'faq.html', priority: '0.5', freq: 'monthly' },
    ...Object.keys(data.legal || {}).map((slug) => ({ path: `${slug}.html`, priority: '0.3', freq: 'yearly' })),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${e(`${origin}/${u.path}`)}</loc><lastmod>${today}</lastmod><changefreq>${u.freq}</changefreq><priority>${u.priority}</priority></url>`).join('\n')}
</urlset>
`;
}

export function renderRobots(data, request) {
  const origin = getOrigin(request);
  return `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nDisallow: /preview/\nDisallow: /unsubscribe\n\nSitemap: ${origin}/sitemap.xml\n`;
}
