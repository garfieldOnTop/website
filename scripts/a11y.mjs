/**
 * Production smoke test: serves dist/ the way GitHub Pages does, checks every
 * page with axe-core at desktop and mobile widths, exercises the shop, bag,
 * search and forms, records LCP/CLS, and saves screenshots to tests/screenshots.
 *
 * Run `npm run build` first, then `npm run test:a11y`.
 * Browser: `npx playwright install chromium` (set PLAYWRIGHT_BROWSERS_PATH if
 * you keep browsers off the system drive).
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { site } from '../site.config.js';

const DIST = path.resolve('dist');
// Matches the base used for the build: /website on GitHub Pages, '' on Vercel.
const BASE = site.base.replace(/\/$/, '');
const OUT = path.resolve('tests');
const SHOTS = path.join(OUT, 'screenshots');

if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error('dist/ not found — run `npm run build` first.');
  process.exit(1);
}

fs.mkdirSync(SHOTS, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
};

const server = http.createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost');
  let pathname = decodeURIComponent(url.pathname);

  if (!pathname.startsWith(BASE)) {
    response.writeHead(302, { Location: `${BASE}/` });
    response.end();
    return;
  }

  let rel = pathname.slice(BASE.length);
  if (!rel || rel.endsWith('/')) rel += 'index.html';
  if (rel.startsWith('/')) rel = rel.slice(1);

  const file = path.join(DIST, rel);
  if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    const notFound = path.join(DIST, '404.html');
    response.writeHead(404, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store' });
    response.end(fs.readFileSync(notFound));
    return;
  }

  response.writeHead(200, {
    'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': 'no-store',
  });
  response.end(fs.readFileSync(file));
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}${BASE}`;

const browser = await chromium.launch();

const results = { pages: [], interactions: [], violations: [], console: [], perf: {} };
const failures = [];

const addPage = async (page, name, viewport = 'desktop') => {
  const url = `${origin}/${name}`;
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);

  // Dismiss the consent banner so it does not cover the page in screenshots.
  const banner = page.locator('[data-cookie-banner]:not([hidden])');
  if (await banner.count()) {
    await page.locator('[data-consent="essential"]').click();
  }

  // Trigger scroll reveals and lazy images, then return to the top.
  await page.evaluate(async () => {
    window.maLenis?.stop();
    const step = window.innerHeight * 0.8;
    for (let y = 0; y < document.body.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 70));
    }
    window.scrollTo(0, 0);
    window.maLenis?.start();
  });
  await page.waitForTimeout(450);

  const images = await page.evaluate(() =>
    [...document.images].filter((image) => !image.complete || image.naturalWidth === 0).length
  );
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );

  const axe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();

  const serious = axe.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical'
  );
  const entry = {
    page: name,
    url,
    imagesNotLoaded: images,
    horizontalOverflow: overflow,
    violations: axe.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      nodes: violation.nodes.map((node) => node.target.join(' ')),
    })),
  };
  results.pages.push(entry);
  axe.violations.forEach((violation) => results.violations.push({ page: name, ...violation }));

  if (images) failures.push(`${name}: ${images} image(s) did not load`);
  if (overflow > 1) failures.push(`${name}: ${overflow}px horizontal overflow`);
  if (serious.length) {
    failures.push(`${name}: ${serious.length} serious/critical axe violation(s)`);
  }

  await page.screenshot({
    path: path.join(SHOTS, `${viewport}-${name.replace('.html', '')}.png`),
    fullPage: true,
  });
};

let context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  deviceScaleFactor: 1,
  reducedMotion: 'no-preference',
});
let page = await context.newPage();

page.on('console', (message) => {
  if (message.type() === 'error') results.console.push({ page: page.url(), text: message.text() });
});
page.on('pageerror', (error) => results.console.push({ page: page.url(), text: error.message }));

// Layout stability and paint timing on the home page.
await page.addInitScript(() => {
  window.__cls = 0;
  window.__lcp = 0;
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (!entry.hadRecentInput) window.__cls += entry.value;
    }
  }).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((list) => {
    const entries = list.getEntries();
    window.__lcp = entries[entries.length - 1]?.startTime || 0;
  }).observe({ type: 'largest-contentful-paint', buffered: true });
});

for (const name of [
  'index.html',
  'shop.html',
  'about.html',
  'contact.html',
  'privacy.html',
  'terms.html',
  'cookies.html',
  '404.html',
]) {
  await addPage(page, name);
}

results.perf.desktop = await page.evaluate(() => {
  const nav = performance.getEntriesByType('navigation')[0];
  const resources = performance.getEntriesByType('resource');
  return {
    domContentLoaded: Math.round(nav.domContentLoadedEventEnd),
    load: Math.round(nav.loadEventEnd),
    lcp: Math.round(window.__lcp),
    cls: Number(window.__cls.toFixed(4)),
    resourceCount: resources.length,
    transferKb: Math.round(
      resources.reduce((total, entry) => total + (entry.transferSize || 0), 0) / 1024
    ),
  };
});

// Interaction pass: bag, search, filters, wishlist and form validation.
await page.goto(`${origin}/shop.html`, { waitUntil: 'networkidle' });
await page.waitForTimeout(600);

const addButton = page.locator('[data-add-to-bag]').first();
await addButton.click();
await page.waitForTimeout(200);
const bagCount = await page.locator('[data-bag-count]').textContent();
if (bagCount.trim() !== '1') failures.push(`bag: expected 1 item, got ${bagCount}`);

await page.locator('[data-bag-open]').click();
await page.waitForTimeout(300);
const bagOpen = await page.locator('#bag-dialog').evaluate((el) => el.open);
if (!bagOpen) failures.push('bag: dialog did not open');
await page.locator('#bag-dialog [data-qty="1"]').click();
await page.waitForTimeout(200);
const bagTotal = await page.locator('[data-bag-subtotal]').textContent();
if (!bagTotal.includes('76')) failures.push(`bag: quantity did not update total (${bagTotal})`);
await page.locator('[data-bag-close]').click();

await page.locator('[data-search-open]').click();
await page.waitForTimeout(250);
await page.locator('[data-search-input]').fill('rose');
await page.waitForTimeout(300);
const searchResults = await page.locator('[data-search-results] .search-result').count();
if (searchResults < 1) failures.push('search: no results for "rose"');
await page.locator('[data-search-close]').click();

await page.locator('[data-filter="candles"]').click();
await page.waitForTimeout(200);
const visibleCandles = await page
  .locator('[data-product-card]:not(.is-filtered-out)')
  .count();
if (visibleCandles !== 4) failures.push(`filters: expected 4 candles, got ${visibleCandles}`);

await page.locator('[data-shop-search-input]').fill('fig');
await page.waitForTimeout(300);
const visibleFig = await page.locator('[data-product-card]:not(.is-filtered-out)').count();
if (visibleFig !== 1) failures.push(`shop search: expected 1 result for "fig", got ${visibleFig}`);

await page.locator('[data-clear-filters]').first().click();
await page.waitForTimeout(200);
const visibleAll = await page.locator('[data-product-card]:not(.is-filtered-out)').count();
if (visibleAll !== 8) failures.push(`filters: expected 8 products after clear, got ${visibleAll}`);

await page.locator('[data-wishlist]').first().click();
await page.waitForTimeout(200);
const savedCount = await page.locator('[data-saved-count]').first().textContent();
if (savedCount.trim() !== '1') failures.push(`wishlist: expected saved count 1, got ${savedCount}`);
await page.locator('[data-filter="saved"]').click();
await page.waitForTimeout(200);
const savedVisible = await page.locator('[data-product-card]:not(.is-filtered-out)').count();
if (savedVisible !== 1) failures.push(`wishlist filter: expected 1 saved product, got ${savedVisible}`);

results.interactions.push({ name: 'shop', bagCount, bagTotal, searchResults, visibleCandles, visibleFig, visibleAll, savedCount });

// Contact validation.
await page.goto(`${origin}/contact.html`, { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
await page.locator('[data-contact-form]').scrollIntoViewIfNeeded();
await page.waitForTimeout(400);
await page.locator('[data-contact-form] button[type="submit"]').click();
await page.waitForTimeout(300);
const summaryVisible = await page.locator('[data-form-summary]').isVisible();
const invalidFields = await page.locator('[data-invalid="true"]').count();
if (!summaryVisible) failures.push('contact: validation summary did not appear');
if (invalidFields < 4) failures.push(`contact: expected 4+ invalid fields, got ${invalidFields}`);

await page.locator('#contact-name').fill('Ada Lovelace');
await page.locator('#contact-email').fill('not-an-email');
await page.locator('#contact-topic').selectOption('events');
await page.locator('#contact-message').fill('We are planning a small wedding in June and would love a quote.');
await page.locator('#contact-consent').check();
await page.locator('[data-contact-form] button[type="submit"]').click();
await page.waitForTimeout(300);
const emailInvalid = await page.locator('#contact-email').getAttribute('aria-invalid');
if (emailInvalid !== 'true') failures.push('contact: invalid email was not flagged');

// Honeypot path: a bot fills the hidden company field and should see success.
await page.locator('#contact-email').fill('ada@example.com');
await page.locator('#contact-company').evaluate((input) => {
  input.value = 'Bot Co';
});
await page.locator('[data-contact-form] button[type="submit"]').click();
await page.waitForTimeout(300);

// Newsletter validation on the home page (the form lives there).
await page.goto(`${origin}/index.html`, { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
await page.locator('#newsletter-email').fill('reader@example.com');
await page.locator('[data-newsletter] button[type="submit"]').click();
await page.waitForTimeout(300);
const consentInvalid = await page.locator('#newsletter-consent').getAttribute('aria-invalid');
if (consentInvalid !== 'true') failures.push('newsletter: unchecked consent was not flagged');

results.interactions.push({ name: 'contact', summaryVisible, invalidFields, emailInvalid, consentInvalid });

// Mobile pass.
await context.close();
context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  reducedMotion: 'no-preference',
});
page = await context.newPage();
page.on('console', (message) => {
  if (message.type() === 'error') results.console.push({ page: page.url(), text: message.text() });
});
page.on('pageerror', (error) => results.console.push({ page: page.url(), text: error.message }));

await page.addInitScript(() => {
  window.__cls = 0;
  window.__lcp = 0;
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (!entry.hadRecentInput) window.__cls += entry.value;
    }
  }).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((list) => {
    const entries = list.getEntries();
    window.__lcp = entries[entries.length - 1]?.startTime || 0;
  }).observe({ type: 'largest-contentful-paint', buffered: true });
});

for (const name of ['index.html', 'shop.html', 'contact.html', '404.html']) {
  await addPage(page, name, 'mobile');
}

results.perf.mobile = await page.evaluate(() => {
  const nav = performance.getEntriesByType('navigation')[0];
  return {
    domContentLoaded: Math.round(nav.domContentLoadedEventEnd),
    load: Math.round(nav.loadEventEnd),
    lcp: Math.round(window.__lcp || 0),
    cls: Number((window.__cls || 0).toFixed(4)),
  };
});

// Mobile menu opens and closes.
await page.goto(`${origin}/index.html`, { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
await page.locator('[data-menu-open]').click();
await page.waitForTimeout(300);
const menuOpen = await page.locator('#menu-dialog').evaluate((el) => el.open);
if (!menuOpen) failures.push('mobile: menu did not open');
await page.locator('[data-menu-close]').click();

await browser.close();
server.close();

if (results.console.length) {
  failures.push(`${results.console.length} console error(s)`);
}

fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(results, null, 2));

console.log('\nPage checks');
for (const entry of results.pages) {
  console.log(
    `  ${entry.page.padEnd(13)} images:${entry.imagesNotLoaded}  overflow:${entry.horizontalOverflow}px  axe:${entry.violations.length}`
  );
}

console.log('\nPerformance');
console.log('  desktop', results.perf.desktop);
console.log('  mobile ', results.perf.mobile);

if (results.violations.length) {
  console.log('\nAccessibility findings');
  for (const violation of results.violations) {
    console.log(`  [${violation.impact}] ${violation.page}: ${violation.id} — ${violation.help}`);
    violation.nodes.slice(0, 4).forEach((node) => console.log(`      ${node.target.join(' ')}`));
  }
}

if (results.console.length) {
  console.log('\nConsole errors');
  results.console.forEach((entry) => console.log(`  ${entry.page}: ${entry.text}`));
}

console.log(`\nScreenshots: ${path.relative(process.cwd(), SHOTS)}`);

if (failures.length) {
  console.error(`\n${failures.length} failure(s):`);
  failures.forEach((entry) => console.error(`  · ${entry}`));
  process.exit(1);
}

console.log('\nAll smoke tests passed.');
