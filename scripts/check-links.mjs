/**
 * Verifies every internal href/src/srcset in the built site resolves to a file
 * that exists, and that fragment links point at real IDs. External links are
 * reported but not fetched, so the check is deterministic and offline.
 */
import fs from 'node:fs';
import path from 'node:path';
import { site } from '../site.config.js';

const DIST = path.resolve('dist');
const BASE = site.base;
const SITE_ORIGIN = new URL(site.url).origin;

if (!fs.existsSync(DIST)) {
  console.error('dist/ not found — run `npm run build` first.');
  process.exit(1);
}

const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });

const files = walk(DIST);
const htmlFiles = files.filter((file) => file.endsWith('.html'));
const htmlCache = new Map();

const readHtml = (file) => {
  if (!htmlCache.has(file)) htmlCache.set(file, fs.readFileSync(file, 'utf8'));
  return htmlCache.get(file);
};

const idsFor = (file) => {
  const ids = new Set();
  for (const match of readHtml(file).matchAll(/\bid="([^"]+)"/g)) ids.add(match[1]);
  return ids;
};

const decodeEntities = (value) =>
  value
    .replaceAll('&amp;', '&')
    .replaceAll('&#39;', "'")
    .replaceAll('&quot;', '"');

const isFile = (rel) => {
  const target = path.join(DIST, rel);
  return target.startsWith(DIST) && fs.existsSync(target) && fs.statSync(target).isFile();
};

const resolveTarget = (rel) => {
  if (!rel) return 'index.html';
  if (rel.endsWith('/')) return `${rel}index.html`;
  if (isFile(rel)) return rel;
  if (!path.extname(rel) && isFile(`${rel}.html`)) return `${rel}.html`;
  return rel;
};

let checked = 0;
let external = 0;
const broken = [];

const checkRef = (rawRef, pageFile, pageUrl, source) => {
  const ref = decodeEntities(rawRef.trim());
  if (!ref || ref === '#' || ref.startsWith('{{')) return;
  if (/^(mailto:|tel:|data:|blob:|javascript:)/i.test(ref)) return;

  let url;
  try {
    url = new URL(ref, pageUrl);
  } catch {
    broken.push(`${path.relative(DIST, pageFile)} → ${ref} (invalid URL)`);
    return;
  }

  if (url.origin !== SITE_ORIGIN) {
    external += 1;
    return;
  }

  if (!url.pathname.startsWith(BASE)) {
    broken.push(`${path.relative(DIST, pageFile)} → ${ref} (outside ${BASE})`);
    return;
  }

  const rel = decodeURIComponent(url.pathname.slice(BASE.length));
  const target = resolveTarget(rel);
  checked += 1;

  if (!isFile(target)) {
    broken.push(`${path.relative(DIST, pageFile)} → ${ref} (${source}: missing ${target})`);
    return;
  }

  if (url.hash.length > 1 && target.endsWith('.html')) {
    const id = decodeURIComponent(url.hash.slice(1));
    if (!idsFor(path.join(DIST, target)).has(id)) {
      broken.push(`${path.relative(DIST, pageFile)} → ${ref} (missing #${id} in ${target})`);
    }
  }
};

for (const file of htmlFiles) {
  const rel = path.relative(DIST, file).split(path.sep).join('/');
  const pageUrl = new URL(rel, `${site.url}/`).href;
  const html = readHtml(file);

  for (const match of html.matchAll(/\b(?:href|src)="([^"]*)"/g)) {
    checkRef(match[1], file, pageUrl, 'link');
  }

  for (const match of html.matchAll(/\bsrcset="([^"]*)"/g)) {
    const candidates = match[1]
      .split(',')
      .map((entry) => entry.trim().split(/\s+/)[0])
      .filter(Boolean);
    candidates.forEach((candidate) => checkRef(candidate, file, pageUrl, 'srcset'));
  }
}

// CSS assets (fonts, background images) use absolute public URLs too.
for (const file of files.filter((entry) => entry.endsWith('.css'))) {
  const css = fs.readFileSync(file, 'utf8');
  for (const match of css.matchAll(/url\((['"]?)([^'")]+)\1\)/g)) {
    const ref = match[2];
    if (ref.startsWith('data:') || !/^(https?:)?\//i.test(ref)) continue;
    const url = new URL(ref, `${site.url}/assets/`);
    if (url.origin !== SITE_ORIGIN) {
      external += 1;
      continue;
    }
    checked += 1;
    const rel = decodeURIComponent(url.pathname.slice(BASE.length));
    if (!isFile(rel)) broken.push(`${path.relative(DIST, file)} → ${ref} (css asset missing)`);
  }
}

// Sitemap entries should map to real pages.
const sitemapPath = path.join(DIST, 'sitemap.xml');
if (!fs.existsSync(sitemapPath)) {
  broken.push('sitemap.xml missing');
} else {
  const sitemap = fs.readFileSync(sitemapPath, 'utf8');
  for (const match of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const url = new URL(match[1]);
    const rel = resolveTarget(decodeURIComponent(url.pathname.slice(BASE.length)));
    if (!isFile(rel)) broken.push(`sitemap.xml → ${match[1]} (missing)`);
  }
}

const internalPages = htmlFiles.length;
console.log(`Checked ${checked} internal references across ${internalPages} pages.`);
console.log(`Skipped ${external} external references (not fetched).`);

if (broken.length) {
  console.error(`\n${broken.length} broken reference(s):`);
  broken.forEach((entry) => console.error(`  · ${entry}`));
  process.exit(1);
}

console.log('No broken internal links or anchors.');
