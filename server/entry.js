import fs from 'node:fs';
import path from 'node:path';
import { app } from './app.js';
import { config } from './config.js';

/* ---------------------------------------------------------------------- */
/* Built public asset lookup (Vite manifest)                               */
/* ---------------------------------------------------------------------- */

function loadPublicAssets() {
  try {
    const manifestPath = path.join(config.distDir, '.vite', 'manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const entry = manifest['src/public/main.js'] || Object.values(manifest).find((item) => item.isEntry);
    if (!entry || !entry.file) return;
    const css = Array.isArray(entry.css) ? entry.css : [];
    config._assets = {
      js: `/${String(entry.file).replace(/^\/+/, '')}`,
      css: css.map((href) => `/${String(href).replace(/^\/+/, '')}`),
    };
  } catch {
    /* No manifest available: render.js falls back to /assets/public.js. */
  }
}

loadPublicAssets();

/* ---------------------------------------------------------------------- */
/* Vercel rewrite routing                                                  */
/*                                                                         */
/* Vercel rewrites every dynamic request to /api/index with capture values  */
/* in query markers (__api, __page, __slug, __target). This normalises the  */
/* request back to the real pathname before handing it to the Hono app.     */
/* ---------------------------------------------------------------------- */

const PAGE_FILES = {
  home: '/',
  shop: '/shop.html',
  about: '/about.html',
  contact: '/contact.html',
  faq: '/faq.html',
  delivery: '/delivery.html',
  theme: '/theme.css',
  sitemap: '/sitemap.xml',
  robots: '/robots.txt',
  unsubscribe: '/unsubscribe.html',
  notfound: '/__notfound__',
};

function cleanCapture(value) {
  return String(value || '')
    .replace(/^\/+/, '')
    .replace(/\/{2,}/g, '/');
}

export function normalizeRequest(request) {
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return request;
  }
  const api = url.searchParams.get('__api');
  const page = url.searchParams.get('__page');
  if (api === null && page === null) return request;

  const params = new URLSearchParams(url.searchParams);
  let pathname = url.pathname;
  let search = '';

  if (api !== null) {
    params.delete('__api');
    const rest = cleanCapture(api);
    pathname = rest ? `/api/${rest}` : '/api';
    const qs = params.toString();
    search = qs ? `?${qs}` : '';
  } else {
    params.delete('__page');
    if (page === 'preview') {
      const target = cleanCapture(params.get('__target') || '');
      params.delete('__target');
      pathname = `/preview/${target}`;
    } else if (page === 'legal') {
      const slug = cleanCapture(params.get('__slug') || '');
      params.delete('__slug');
      pathname = `/${slug}.html`;
    } else if (PAGE_FILES[page]) {
      pathname = PAGE_FILES[page];
    } else {
      pathname = '/__notfound__';
    }
    const qs = params.toString();
    search = qs ? `?${qs}` : '';
  }

  const nextUrl = new URL(url.origin);
  nextUrl.pathname = pathname;
  nextUrl.search = search;
  nextUrl.hash = url.hash;

  const method = request.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const init = {
    method,
    headers: request.headers,
    redirect: request.redirect,
  };
  if (hasBody) {
    init.body = request.body;
    init.duplex = 'half';
  }
  return new Request(nextUrl, init);
}

export async function handleRequest(request) {
  return app.fetch(normalizeRequest(request));
}

export default { fetch: handleRequest };
