import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { config } from './config.js';
import { handleRequest } from './entry.js';

const DIST = config.distDir;
const PORT = config.port;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

export const ADMIN_CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "frame-src 'self'",
  "object-src 'none'",
  "img-src 'self' data: blob:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self'",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
].join('; ');

const ROOT_PUBLIC_FILES = new Set([
  'favicon.svg',
  'favicon-32.png',
  'apple-touch-icon.png',
  'icon-192.png',
  'icon-512.png',
  'fallback.css',
  'site.webmanifest',
]);

function resolveStatic(pathname) {
  let rel = '';
  let adminHtml = false;
  if (pathname === '/admin' || pathname === '/admin/' || pathname === '/admin/index.html') {
    rel = 'admin/index.html';
    adminHtml = true;
  } else if (pathname.startsWith('/admin/')) {
    rel = pathname.slice(1);
  } else if (pathname.startsWith('/assets/') || pathname.startsWith('/fonts/')) {
    rel = pathname.slice(1);
  } else if (ROOT_PUBLIC_FILES.has(pathname.slice(1))) {
    rel = pathname.slice(1);
  } else {
    return null;
  }
  const filePath = path.resolve(DIST, rel);
  const distRoot = path.resolve(DIST);
  if (!filePath.startsWith(distRoot + path.sep) && filePath !== distRoot) return null;
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return null;
  }
  if (!stat.isFile()) return null;
  return { filePath, stat, adminHtml, rel };
}

function serveStatic(req, res, entry, method) {
  const ext = path.extname(entry.filePath).toLowerCase();
  const headers = {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': String(entry.stat.size),
    'X-Content-Type-Options': 'nosniff',
  };
  if (entry.adminHtml) {
    headers['Cache-Control'] = 'no-cache';
    headers['Content-Security-Policy'] = ADMIN_CSP;
    headers['X-Robots-Tag'] = 'noindex, nofollow';
  } else if (entry.rel.startsWith('admin/')) {
    headers['Cache-Control'] = 'public, max-age=31536000, immutable';
  } else {
    headers['Cache-Control'] = 'public, max-age=31536000, immutable';
  }
  res.writeHead(200, headers);
  if (method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(entry.filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const method = (req.method || 'GET').toUpperCase();
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname);
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad request');
      return;
    }

    if (method === 'GET' || method === 'HEAD') {
      const entry = resolveStatic(pathname);
      if (entry) {
        serveStatic(req, res, entry, method);
        return;
      }
    }

    const host = req.headers.host || `localhost:${PORT}`;
    const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim() || 'http';
    const url = `${proto}://${host}${req.url || '/'}`;
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (value === undefined) continue;
      if (Array.isArray(value)) for (const v of value) headers.append(key, v);
      else headers.set(key, value);
    }
    const init = { method, headers };
    if (method !== 'GET' && method !== 'HEAD') {
      init.body = (await import('node:stream')).Readable.toWeb(req);
      init.duplex = 'half';
    }
    const request = new Request(url, init);
    const response = await handleRequest(request);
    const outHeaders = {};
    const setCookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
    response.headers.forEach((value, key) => {
      if (key.toLowerCase() === 'set-cookie') return;
      outHeaders[key] = value;
    });
    if (setCookies.length) outHeaders['set-cookie'] = setCookies;
    res.writeHead(response.status, outHeaders);
    if (method === 'HEAD' || response.status === 204 || response.status === 304) {
      res.end();
      return;
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    res.end(buffer);
  } catch (error) {
    console.error('[local] request failed:', error);
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Internal server error');
  }
});

server.listen(PORT, () => {
  console.log(`MercyAmoure running at http://localhost:${PORT} (admin at /admin)`);
});
