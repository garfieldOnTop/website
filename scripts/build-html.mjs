import fs from 'node:fs';
import path from 'node:path';
import { loadEnv } from 'vite';
import { site, pages } from '../site.config.js';
import { products, formatPrice } from '../src/data/products.js';

const ROOT = process.cwd();
const isDev = process.argv.includes('--dev');
const env = loadEnv(isDev ? 'development' : 'production', ROOT, '');

const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const escapeAttr = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');

const svgArrow = `<svg class="icon" width="16" height="16" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M3 10h13M11 4.5 16.5 10 11 15.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const svgHeart = `<svg width="18" height="18" viewBox="0 0 22 22" aria-hidden="true" focusable="false"><path d="M11 18.6S3.4 13.4 3.4 8.6A4 4 0 0 1 11 6a4 4 0 0 1 7.6 2.6c0 4.8-7.6 10-7.6 10Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>`;

const card = (product) => {
  const search = [product.name, product.notes, product.categoryLabel, product.blurb]
    .join(' ')
    .toLowerCase()
    .replaceAll('"', '&quot;');
  const tag = product.tag
    ? `<span class="product-card__tag">${escapeAttr(product.tag)}</span>`
    : '';
  return `<article class="product-card" id="product-${product.id}" data-product-card data-category="${product.category}" data-search="${search}">
        <div class="product-card__media">
          <a class="product-card__link" href="shop.html#product-${product.id}" aria-label="View ${escapeAttr(product.name)}">
            <picture>
              <source type="image/webp" srcset="/assets/img/${product.image}-480.webp 480w, /assets/img/${product.image}-800.webp 800w" sizes="(max-width: 640px) 90vw, (max-width: 1000px) 44vw, 23vw" />
              <img src="/assets/img/${product.image}-800.jpg" alt="${escapeAttr(product.alt)}" width="800" height="1000" loading="lazy" decoding="async" />
            </picture>
          </a>
          ${tag}
          <button class="wish" type="button" data-wishlist="${product.id}" aria-pressed="false" aria-label="Save ${escapeAttr(product.name)} to your list">
            ${svgHeart}
          </button>
        </div>
        <div class="product-card__body">
          <div class="product-card__top">
            <h3 class="product-card__name"><a href="shop.html#product-${product.id}">${escapeAttr(product.name)}</a></h3>
            <p class="price">${formatPrice(product.price)}</p>
          </div>
          <p class="product-card__notes">${escapeAttr(product.notes)}</p>
          <button class="product-card__add" type="button" data-add-to-bag="${product.id}" aria-label="Add to bag — ${escapeAttr(product.name)}">
            <span>Add to bag</span>
            ${svgArrow}
          </button>
        </div>
      </article>`;
};

const head = read('src/partials/head.html');
const header = read('src/partials/header.html');
const footer = read('src/partials/footer.html');
const dialogs = read('src/partials/dialogs.html');
const cookie = read('src/partials/cookie.html');

const origins = new Set(['https://plausible.io']);
const addOrigin = (value) => {
  if (!value) return;
  try {
    origins.add(new URL(value, site.url + '/').origin);
  } catch {
    /* ignore malformed optional values */
  }
};
addOrigin(env.VITE_FORM_ENDPOINT);
addOrigin(env.VITE_ANALYTICS_SCRIPT);

const csp = isDev
  ? ''
  : `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; base-uri 'self'; object-src 'none'; img-src 'self' data:; font-src 'self'; style-src 'self'; script-src 'self' ${[...origins].join(
      ' '
    )}; connect-src 'self' ${[...origins].join(' ')}; form-action 'self'; upgrade-insecure-requests" />`;

const active = (nav, page) =>
  nav === page ? 'aria-current="page"' : '';

const genericSchema = (page) => ({
  '@context': 'https://schema.org',
  '@type': 'WebPage',
  name: page.title,
  url: `${site.url}/${page.slug === 'index' ? '' : page.slug + '.html'}`,
  description: page.description,
  isPartOf: { '@type': 'WebSite', name: site.name, url: site.url + '/' },
});

const applyTokens = (template, tokens) => {
  let rendered = template;
  for (const [key, value] of Object.entries(tokens)) {
    rendered = rendered.replaceAll(`{{${key}}}`, value);
  }
  return rendered;
};

for (const page of pages) {
  const canonical = `${site.url}/${page.slug === 'index' ? '' : page.slug + '.html'}`;
  const content = read(`src/content/${page.slug}.html`);

  const schema = page.schema ?? genericSchema(page);
  const schemaTag = `<script type="application/ld+json">${JSON.stringify(schema).replaceAll('</', '<\\/')}</script>`;

  const preload = '';

  const tokens = {
    TITLE: escapeAttr(page.title),
    DESCRIPTION: escapeAttr(page.description),
    ROBOTS: page.robots ?? 'index, follow, max-image-preview:large',
    CANONICAL: escapeAttr(canonical),
    OG_IMAGE: escapeAttr(site.url + site.ogImage),
    OG_TYPE: page.slug === 'index' ? 'website' : 'website',
    CSP: csp,
    PRELOAD: preload,
    SCHEMA: schemaTag,
    NAV_SHOP: active('shop', page.nav),
    NAV_ABOUT: active('about', page.nav),
    NAV_CONTACT: active('contact', page.nav),
    LOGO_CURRENT: page.nav === 'home' ? 'aria-current="page"' : '',
    YEAR: String(new Date().getFullYear()),
    BASE_TAG: page.slug === '404' ? `<base href="${site.base}" />` : '',
  };

  let renderedHead = head;
  for (const [key, value] of Object.entries(tokens)) {
    renderedHead = renderedHead.replaceAll(`{{${key}}}`, value);
  }

  let renderedContent = content
    .replaceAll('{{PRODUCTS_HOME}}', products.filter((p) => p.featured).map(card).join('\n      '))
    .replaceAll('{{PRODUCTS_SHOP}}', products.map(card).join('\n      '));

  const html = `${renderedHead}
<body class="page-${page.slug}" data-page="${page.slug}">
  ${tokens.BASE_TAG}
  <a class="skip-link" href="#main">Skip to content</a>
  ${applyTokens(header, tokens)}
  <main id="main" tabindex="-1">
${renderedContent}
  </main>
  ${applyTokens(footer, tokens)}
  ${dialogs}
  ${cookie}
</body>
</html>
`;

  const leftovers = html.match(/\{\{[A-Z_]+\}\}/g);
  if (leftovers) throw new Error(`Unreplaced tokens in ${page.slug}: ${leftovers.join(', ')}`);
  fs.writeFileSync(path.join(ROOT, `${page.slug}.html`), html);
  console.log('page', `${page.slug}.html`);
}

// sitemap.xml
const lastmod = new Date().toISOString().slice(0, 10);
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages
  .filter((p) => p.priority)
  .map(
    (p) => `  <url>
    <loc>${site.url}/${p.slug === 'index' ? '' : p.slug + '.html'}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>${p.changefreq}</changefreq>
    <priority>${p.priority}</priority>
  </url>`
  )
  .join('\n')}
</urlset>
`;
fs.writeFileSync(path.join(ROOT, 'public/sitemap.xml'), sitemap);

fs.writeFileSync(
  path.join(ROOT, 'public/robots.txt'),
  `User-agent: *
Allow: /
Disallow: /404.html

Sitemap: ${site.url}/sitemap.xml
`
);

fs.writeFileSync(
  path.join(ROOT, 'public/site.webmanifest'),
  JSON.stringify(
    {
      name: 'MercyAmoure',
      short_name: 'MercyAmoure',
      description: 'Hand-tied flowers and slow-poured candles from Copenhagen.',
      start_url: '.',
      scope: '.',
      display: 'standalone',
      background_color: '#fbf6f1',
      theme_color: '#5a1e2f',
      icons: [
        { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml' },
      ],
    },
    null,
    2
  )
);

console.log(`\nBuilt ${pages.length} pages${isDev ? ' (development CSP)' : ''}.`);
