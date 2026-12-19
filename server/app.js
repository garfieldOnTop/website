import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { Hono } from 'hono';
import { config } from './config.js';
import { all, getDb, one, tx, hashIp } from './db.js';
import {
  SESSION_COOKIE,
  adminCount,
  audit,
  clearSessionCookie,
  clientIp,
  consumeRate,
  createSession,
  csrfValid,
  getAuth,
  hashPassword,
  isSecureRequest,
  listSessions,
  normalizeEmail,
  parseCookies,
  requestOrigin,
  resetRate,
  sameOrigin,
  sessionCookie,
  validatePassword,
  verifyPassword,
} from './auth.js';
import { HttpError, badRequest, conflict, notFound, tooMany } from './errors.js';
import { isEmailConfigured, sendNewsletter } from './email.js';
import { cleanSingleLine, cleanText, isEmail, sanitizeRich, slugify, safeUrl } from './sanitize.js';
import {
  deleteMediaSafely,
  findMediaUsages,
  getFaqs,
  getLegalDoc,
  getPromotionsWithProducts,
  getPublishedLegalList,
  getSettingRow,
  getSiteData,
  orderingState,
  parseJson,
  publicMedia,
  snapshotPrices,
} from './content.js';
import {
  MAX_IMAGE_BYTES,
  createMedia,
  getMediaRow,
  getSafetyFile,
  listMedia,
  replaceMediaFile,
  saveSafetyFile,
  shapeMedia,
} from './media.js';
import {
  normalizeAbout,
  normalizeBusiness,
  normalizeCalculator,
  normalizeCheckout,
  normalizeContact,
  normalizeDelivery,
  normalizeHomepage,
  normalizeProduct,
  normalizePromotion,
  normalizeWebsite,
  uniqueSlug,
} from './normalize.js';
import { calculatePrice, effectivePricing } from './pricing.js';
import {
  renderAbout,
  renderContact,
  renderDelivery,
  renderFaq,
  renderHome,
  renderLegal,
  renderMaintenance,
  renderNotFound,
  renderRobots,
  renderShop,
  renderSitemap,
  renderThemeCss,
  renderUnsubscribe,
} from './render.js';

const app = new Hono();

/* ====================================================================== */
/*  Small helpers                                                          */
/* ====================================================================== */

const NO_STORE = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const MAX_JSON_BYTES = 1_000_000;

function jsonRes(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { ...NO_STORE, ...headers } });
}

function htmlRes(html, status = 200, cache = 'no-store', extraHeaders = null) {
  const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': cache };
  if (extraHeaders) Object.assign(headers, extraHeaders);
  return new Response(html, { status, headers });
}

function isDbNotConfigured(error) {
  if (!error) return false;
  return error.code === 'DB_NOT_CONFIGURED' || /DATABASE_URL is not configured/i.test(String(error.message || ''));
}

function deepEqual(a, b) {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
}

function safeEqual(a, b) {
  const A = Buffer.from(String(a ?? ''));
  const B = Buffer.from(String(b ?? ''));
  return A.length === B.length && A.length > 0 && timingSafeEqual(A, B);
}

async function readJson(c) {
  if (Number(c.req.header('content-length') || 0) > MAX_JSON_BYTES) {
    throw new HttpError(413, 'The request is too large.');
  }
  const contentType = c.req.header('content-type') || '';
  if (!/^application\/json\b/i.test(contentType)) throw badRequest('Expected a JSON request body.');
  let data;
  try {
    data = await c.req.json();
  } catch {
    throw badRequest('The request body is not valid JSON.');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw badRequest('Expected a JSON object.');
  return data;
}

async function readForm(c) {
  const contentType = c.req.header('content-type') || '';
  if (!/^multipart\/form-data\b/i.test(contentType)) throw badRequest('Expected a multipart form upload.');
  try {
    return await c.req.formData();
  } catch {
    throw badRequest('The upload could not be read. Please try again.');
  }
}

function formText(form, key, max = 2000) {
  const value = form.get(key);
  if (typeof value === 'string') return value.slice(0, max);
  return '';
}

async function formFile(form, key) {
  const value = form.get(key);
  if (!value || typeof value === 'string' || typeof value.arrayBuffer !== 'function') return null;
  const buffer = Buffer.from(await value.arrayBuffer());
  if (!buffer.length) return null;
  return { buffer, name: String(value.name || 'upload') };
}

/* ====================================================================== */
/*  Security headers                                                       */
/* ====================================================================== */

const baseSecurityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

function pageCsp(secure, { frameAncestors = "'none'" } = {}) {
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors ${frameAncestors}`,
    "object-src 'none'",
    "img-src 'self' data: blob:",
    "style-src 'self'",
    "script-src 'self'",
    "font-src 'self'",
    "connect-src 'self'",
    "manifest-src 'self'",
    secure ? 'upgrade-insecure-requests' : '',
  ]
    .filter(Boolean)
    .join('; ');
}

app.use('*', async (c, next) => {
  await next();
  const headers = c.res.headers;
  for (const [key, value] of Object.entries(baseSecurityHeaders)) {
    if (!headers.has(key)) headers.set(key, value);
  }
  const request = c.req.raw;
  const secure = isSecureRequest(request) || config.production;
  if (secure) headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains');
  const pathname = new URL(request.url).pathname;
  if (!headers.has('Content-Security-Policy')) {
    if (pathname.startsWith('/api/')) headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    else headers.set('Content-Security-Policy', pageCsp(secure));
  }
});

/* ====================================================================== */
/*  Public JSON API                                                        */
/* ====================================================================== */

function buildPublicCatalog(data) {
  const ordering = orderingState(data.website, data.checkout);
  return {
    currency: 'EUR',
    ordering: { open: ordering.open, mode: ordering.mode, reason: ordering.reason },
    checkoutNote: ordering.open
      ? data.checkout.cartNote || ''
      : ordering.reason === 'prelaunch'
        ? 'We are preparing to launch. You can browse the collection and send us an enquiry — orders are not open yet.'
        : 'Ordering is not available right now. You can still browse the collection or contact us.',
    paymentLink: ordering.open && ordering.mode === 'link' ? data.checkout.paymentLink : '',
    products: data.products.map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      notes: p.notes,
      categoryId: p.categoryId,
      categoryName: p.categoryName,
      categorySlug: p.categorySlug,
      effectiveCents: p.pricing.effectiveCents,
      regularCents: p.pricing.regularCents,
      pricing: {
        effectiveCents: p.pricing.effectiveCents,
        regularCents: p.pricing.regularCents,
        isDiscounted: p.pricing.isDiscounted,
        discountPercent: p.pricing.discountPercent,
        label: p.pricing.label,
      },
      image: p.image ? { url: p.image.url, alt: p.image.alt, width: p.image.width, height: p.image.height } : null,
    })),
    categories: data.categories.map((c) => ({ id: c.id, name: c.name, slug: c.slug })),
  };
}

app.get('/api/public/catalog', async (c) => {
  const data = await getSiteData({ draft: false, recordDaily: true });
  return jsonRes(buildPublicCatalog(data));
});

function rateLimited(c, retryAfter) {
  const seconds = Math.max(1, Math.ceil(Number(retryAfter) || 60));
  const response = jsonRes(
    { error: `Too many attempts. Please wait ${Math.ceil(seconds / 60)} minute${seconds > 60 ? 's' : ''} and try again.` },
    429,
    { 'Retry-After': String(seconds) }
  );
  return response;
}

const CONTACT_TOPICS = new Set(['general', 'order', 'safety', 'events', 'other']);

app.post('/api/public/contact', async (c) => {
  const request = c.req.raw;
  if (!sameOrigin(request) && request.headers.get('origin')) throw new HttpError(403, 'Request blocked.');
  const ipKey = `contact:${hashIp(clientIp(request))}`;
  const limit = await consumeRate(ipKey, 5, 10 * 60 * 1000, 10 * 60 * 1000);
  if (!limit.allowed) return rateLimited(c, limit.retryAfter);
  const body = await readJson(c);
  // Honeypot: bots that fill in the hidden "company" field are silently ignored.
  if (String(body.company || '').trim()) {
    return jsonRes({ ok: true, message: 'Thank you — your message has been received.' });
  }
  const name = cleanSingleLine(body.name, 80);
  const email = cleanSingleLine(body.email, 254).toLowerCase();
  const topic = CONTACT_TOPICS.has(body.topic) ? body.topic : '';
  const message = cleanText(body.message, 5000);
  const fields = {};
  if (name.length < 2) fields.name = 'Please tell us your name.';
  if (!isEmail(email)) fields.email = 'Please enter a valid email address.';
  if (!topic) fields.topic = 'Please choose a topic.';
  if (message.length < 10) fields.message = 'Please add a little more detail (at least 10 characters).';
  if (Object.keys(fields).length) throw badRequest('Please check the highlighted fields.', { fields });
  await getDb().then((db) =>
    db.query(
      `INSERT INTO messages (id, kind, name, email, topic, body, meta, read_at, created_at) VALUES ($1,'contact',$2,$3,$4,$5,$6::jsonb,NULL,$7)`,
      [randomUUID(), name, email, topic, message, JSON.stringify({ userAgent: String(request.headers.get('user-agent') || '').slice(0, 200) }), new Date().toISOString()]
    )
  );
  return jsonRes({
    ok: true,
    message: 'Thank you — your message has been received. We will reply as soon as we can.',
  });
});

/* ------------------------------------------------------- newsletter public */

const UNSUBSCRIBE_TOKEN_RE = /^[A-Za-z0-9_-]{20,128}$/;
const newUnsubscribeToken = () => randomBytes(24).toString('base64url');
const SIGNUP_MESSAGE = 'You are on the list. Thank you. Every email we send includes an unsubscribe button.';

async function renderUnsubscribePage(c, state, info = {}, status = 200, extraHeaders = {}) {
  const data = await getSiteData({ draft: false, recordDaily: false });
  const html = renderUnsubscribe(data, c.req.raw, { state, ...info });
  return htmlRes(html, status, 'no-store', {
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow',
    ...extraHeaders,
  });
}

async function readUnsubscribeRequest(c) {
  const request = c.req.raw;
  if (Number(request.headers.get('content-length') || 0) > 10_000) throw new HttpError(413, 'The request is too large.');
  let raw = '';
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    raw = (await request.text().catch(() => '')).slice(0, 10_000);
  }
  let token = cleanSingleLine(c.req.query('token') || '', 200);
  let oneClick = false;
  const contentType = (request.headers.get('content-type') || '').toLowerCase();
  if (raw) {
    if (contentType.includes('application/json')) {
      try {
        const data = JSON.parse(raw);
        if (!token && data && typeof data === 'object' && typeof data.token === 'string') token = cleanSingleLine(data.token, 200);
      } catch {
        /* ignore malformed JSON; token from query is still honoured */
      }
    } else {
      const params = new URLSearchParams(raw);
      if (!token && params.has('token')) token = cleanSingleLine(params.get('token') || '', 200);
      for (const [key, value] of params) {
        if (key.toLowerCase() === 'list-unsubscribe' && String(value).toLowerCase() === 'one-click') oneClick = true;
      }
    }
  }
  // RFC 8058 one-click unsubscribe: mail clients POST the body "List-Unsubscribe=One-Click".
  if (/^\s*List-Unsubscribe\s*=\s*One-Click\s*$/i.test(raw)) oneClick = true;
  return { token, oneClick };
}

async function findSubscriberByToken(token) {
  if (!UNSUBSCRIBE_TOKEN_RE.test(token)) return null;
  return one(`SELECT id, email, unsubscribed_at FROM newsletter_subscribers WHERE unsubscribe_token = $1`, [token]);
}

async function applyUnsubscribe(row, request, source) {
  const already = Boolean(row.unsubscribed_at);
  if (!already) {
    await getDb().then((db) =>
      db.query(`UPDATE newsletter_subscribers SET unsubscribed_at = COALESCE(unsubscribed_at, $2) WHERE id = $1`, [
        row.id,
        new Date().toISOString(),
      ])
    );
    await audit(null, { action: 'subscriber.unsubscribe', entity: 'subscriber', entityId: row.id, details: { source }, request });
  }
  return { already };
}

async function consumeUnsubscribeRate(c, max = 30) {
  const limit = await consumeRate(`unsubscribe:${hashIp(clientIp(c.req.raw))}`, max, 10 * 60 * 1000, 10 * 60 * 1000);
  return limit.allowed ? null : limit.retryAfter;
}

async function handleUnsubscribeGet(c) {
  const retryAfter = await consumeUnsubscribeRate(c);
  if (retryAfter) return renderUnsubscribePage(c, 'limited', {}, 429, { 'Retry-After': String(retryAfter) });
  const token = cleanSingleLine(c.req.query('token') || '', 200);
  if (!token) return renderUnsubscribePage(c, 'missing', {}, 400);
  const row = await findSubscriberByToken(token);
  if (!row) return renderUnsubscribePage(c, 'invalid', {}, 404);
  if (row.unsubscribed_at) return renderUnsubscribePage(c, 'already', { token, email: row.email });
  return renderUnsubscribePage(c, 'confirm', { token, email: row.email });
}

async function handleUnsubscribePost(c) {
  const request = c.req.raw;
  const retryAfter = await consumeUnsubscribeRate(c);
  if (retryAfter) return renderUnsubscribePage(c, 'limited', {}, 429, { 'Retry-After': String(retryAfter) });
  const { token, oneClick } = await readUnsubscribeRequest(c);
  if (!token) return renderUnsubscribePage(c, 'missing', {}, 400);
  const row = await findSubscriberByToken(token);
  if (!row) return renderUnsubscribePage(c, 'invalid', {}, 404);
  const { already } = await applyUnsubscribe(row, request, oneClick ? 'one-click' : 'link');
  return renderUnsubscribePage(c, already ? 'already' : 'done', { token, email: row.email });
}

app.get('/unsubscribe', handleUnsubscribeGet);
app.get('/unsubscribe.html', handleUnsubscribeGet);
app.post('/unsubscribe', handleUnsubscribePost);
app.post('/unsubscribe.html', handleUnsubscribePost);

app.post('/api/public/unsubscribe', async (c) => {
  const request = c.req.raw;
  if (!sameOrigin(request) && request.headers.get('origin')) throw new HttpError(403, 'Request blocked.');
  const retryAfter = await consumeUnsubscribeRate(c);
  if (retryAfter) return rateLimited(c, retryAfter);
  const { token, oneClick } = await readUnsubscribeRequest(c);
  if (!token) return jsonRes({ ok: false, error: 'The unsubscribe link is missing its secure code.' }, 400);
  const row = await findSubscriberByToken(token);
  if (!row) return jsonRes({ ok: false, error: 'This unsubscribe link is invalid or has expired.' }, 404);
  const { already } = await applyUnsubscribe(row, request, oneClick ? 'one-click' : 'api');
  return jsonRes({ ok: true, unsubscribed: true, already });
});

app.get('/api/public/unsubscribe', (c) => jsonRes({ ok: false, error: 'Use POST to unsubscribe.' }, 405, { Allow: 'POST' }));

app.post('/api/public/newsletter', async (c) => {
  const request = c.req.raw;
  if (!sameOrigin(request) && request.headers.get('origin')) throw new HttpError(403, 'Request blocked.');
  const ipKey = `newsletter:${hashIp(clientIp(request))}`;
  const limit = await consumeRate(ipKey, 5, 10 * 60 * 1000, 10 * 60 * 1000);
  if (!limit.allowed) return rateLimited(c, limit.retryAfter);
  const body = await readJson(c);
  if (String(body.company || '').trim()) return jsonRes({ ok: true, message: SIGNUP_MESSAGE });
  const email = cleanSingleLine(body.email, 254).toLowerCase();
  const consent = body.consent === true || body.consent === 'true';
  const fields = {};
  if (!isEmail(email)) fields.email = 'Please enter a valid email address.';
  if (!consent) fields.consent = 'Please confirm you agree to receive occasional emails.';
  if (Object.keys(fields).length) throw badRequest('Please check the highlighted fields.', { fields });
  await getDb().then((db) =>
    db.query(
      `INSERT INTO newsletter_subscribers (id, email, unsubscribe_token, created_at)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (email) DO UPDATE SET
         unsubscribed_at = NULL,
         unsubscribe_token = COALESCE(NULLIF(newsletter_subscribers.unsubscribe_token, ''), EXCLUDED.unsubscribe_token)`,
      [randomUUID(), email, newUnsubscribeToken(), new Date().toISOString()]
    )
  );
  return jsonRes({ ok: true, message: SIGNUP_MESSAGE });
});

app.get('/api/media/:id/file', async (c) => {
  const id = c.req.param('id');
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) return jsonRes({ error: 'Not found.' }, 404);
  const row = await one(`SELECT * FROM media WHERE id = $1`, [id]);
  if (!row) return jsonRes({ error: 'Not found.' }, 404);
  if (row.storage === 'static') {
    const target = safeUrl(row.url || `/assets/img/${row.filename}`, { allowRelative: true, allowMail: false, allowPhone: false });
    if (!target) return jsonRes({ error: 'Not found.' }, 404);
    return new Response(null, { status: 302, headers: { Location: target, 'Cache-Control': 'public, max-age=3600' } });
  }
  if (!row.data) return jsonRes({ error: 'Not found.' }, 404);
  const bytes = Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data);
  const versioned = c.req.query('v') !== undefined;
  return new Response(bytes, {
    status: 200,
    headers: {
      'Content-Type': row.mime || 'image/webp',
      'Content-Length': String(bytes.length),
      'Cache-Control': versioned ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate',
      'Content-Disposition': `inline; filename="${String(row.filename || 'image.webp').replace(/["\\\r\n]/g, '')}"`,
      'X-Content-Type-Options': 'nosniff',
    },
  });
});

/* ====================================================================== */
/*  Public admin endpoints (status / setup / login)                        */
/* ====================================================================== */

app.get('/api/admin/status', async (c) => {
  try {
    const count = await adminCount();
    const auth = await getAuth(c.req.raw);
    return jsonRes({
      ok: true,
      dbConfigured: true,
      needsSetup: count === 0,
      setupTokenRequired: Boolean(config.setupToken),
      authenticated: Boolean(auth),
      sessionHours: config.sessionHours,
    });
  } catch (error) {
    console.error('[status] database unavailable:', error.code || error.name);
    return jsonRes({
      ok: false,
      dbConfigured: false,
      needsSetup: false,
      setupTokenRequired: Boolean(config.setupToken),
      authenticated: false,
      message:
        'The content database is not available yet. Add a PostgreSQL DATABASE_URL to the environment (and redeploy), then reload this page to finish setup.',
    });
  }
});

app.post('/api/admin/setup', async (c) => {
  const request = c.req.raw;
  if (!sameOrigin(request) && request.headers.get('origin')) throw new HttpError(403, 'Request blocked.');
  const limit = await consumeRate(`setup:${hashIp(clientIp(request))}`, 10, 60 * 60 * 1000, 60 * 60 * 1000);
  if (!limit.allowed) return rateLimited(c, limit.retryAfter);
  if ((await adminCount()) > 0) throw conflict('Setup has already been completed. Please sign in instead.');
  const body = await readJson(c);
  if (config.setupToken && !safeEqual(body.setupToken || '', config.setupToken)) {
    throw new HttpError(403, 'The setup token is incorrect.');
  }
  const email = normalizeEmail(body.email);
  const password = String(body.password || '');
  if (!isEmail(email)) throw badRequest('Enter a valid email address.', { fields: { email: 'Enter a valid email address.' } });
  const pwError = validatePassword(password, email);
  if (pwError) throw badRequest(pwError, { fields: { password: pwError } });
  const now = new Date().toISOString();
  const adminId = randomUUID();
  const passwordHash = await hashPassword(password);
  await tx(async (q) => {
    const count = await q(`SELECT count(*)::int AS c FROM admins`);
    if (Number(count.rows[0]?.c || 0) > 0) throw conflict('Setup has already been completed. Please sign in instead.');
    await q(`INSERT INTO admins (id, email, password_hash, created_at, updated_at, last_login_at) VALUES ($1,$2,$3,$4,$4,$4)`, [
      adminId,
      email,
      passwordHash,
      now,
    ]);
  });
  const session = await createSession(adminId, request);
  await audit({ id: adminId, email }, { action: 'admin.setup', entity: 'admin', entityId: adminId, request });
  return jsonRes(
    { admin: { id: adminId, email }, csrfToken: session.csrf, expiresAt: session.expiresAt },
    201,
    { 'Set-Cookie': sessionCookie(request, session.token, session.maxAge) }
  );
});

let dummyHashPromise = null;

app.post('/api/admin/login', async (c) => {
  const request = c.req.raw;
  if (!sameOrigin(request) && request.headers.get('origin')) throw new HttpError(403, 'Request blocked.');
  const ipHash = hashIp(clientIp(request));
  const ipLimit = await consumeRate(`login-ip:${ipHash}`, 10, 15 * 60 * 1000, 15 * 60 * 1000);
  if (!ipLimit.allowed) return rateLimited(c, ipLimit.retryAfter);
  const body = await readJson(c);
  const email = normalizeEmail(body.email);
  const password = String(body.password || '');
  const emailLimit = await consumeRate(`login-email:${createHash('sha256').update(email).digest('hex').slice(0, 32)}`, 10, 15 * 60 * 1000, 15 * 60 * 1000);
  if (!emailLimit.allowed) return rateLimited(c, emailLimit.retryAfter);
  const admin = email ? await one(`SELECT id, email, password_hash FROM admins WHERE email = $1`, [email]) : null;
  let ok = false;
  if (admin) {
    ok = await verifyPassword(password, admin.password_hash);
  } else {
    // Spend comparable time hashing so response timing does not reveal accounts.
    if (!dummyHashPromise) dummyHashPromise = hashPassword('timing-equaliser-not-a-real-password-7');
    await verifyPassword(password, await dummyHashPromise);
  }
  if (!ok) {
    await audit(null, { action: 'auth.login_failed', entity: 'admin', details: { email: email ? email.slice(0, 3) + '…' : '' }, request });
    throw new HttpError(401, 'Incorrect email or password.');
  }
  await resetRate(`login-email:${createHash('sha256').update(email).digest('hex').slice(0, 32)}`);
  const now = new Date().toISOString();
  await getDb().then((db) => db.query(`UPDATE admins SET last_login_at = $2, updated_at = $2 WHERE id = $1`, [admin.id, now]));
  const session = await createSession(admin.id, request);
  await audit(admin, { action: 'auth.login', entity: 'admin', entityId: admin.id, request });
  return jsonRes(
    { admin: { id: admin.id, email: admin.email }, csrfToken: session.csrf, expiresAt: session.expiresAt },
    200,
    { 'Set-Cookie': sessionCookie(request, session.token, session.maxAge) }
  );
});

/* ====================================================================== */
/*  Authenticated admin API                                                */
/* ====================================================================== */

const admin = new Hono();

admin.use('*', async (c, next) => {
  const request = c.req.raw;
  const auth = await getAuth(request);
  if (!auth) return jsonRes({ error: 'Your session has ended. Please sign in again.', code: 'UNAUTHENTICATED' }, 401);
  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS' && !csrfValid(request, auth)) {
    return jsonRes({ error: 'Security check failed. Refresh the page and try again.', code: 'CSRF' }, 403);
  }
  c.set('auth', auth);
  await next();
});

const authOf = (c) => c.get('auth');

/* ---------------------------------------------------------------- session */

admin.get('/me', async (c) => {
  const auth = authOf(c);
  return jsonRes({
    admin: auth.admin,
    csrfToken: auth.csrf,
    expiresAt: auth.expiresAt,
    sessionId: auth.sessionId,
  });
});

admin.post('/logout', async (c) => {
  const auth = authOf(c);
  await getDb().then((db) => db.query(`DELETE FROM sessions WHERE id = $1`, [auth.sessionId]));
  await audit(auth.admin, { action: 'auth.logout', entity: 'admin', entityId: auth.admin.id, request: c.req.raw });
  return jsonRes({ ok: true }, 200, { 'Set-Cookie': clearSessionCookie(c.req.raw) });
});

admin.get('/sessions', async (c) => {
  const auth = authOf(c);
  const sessions = await listSessions(auth.admin.id, auth.sessionId);
  return jsonRes({ sessions });
});

admin.delete('/sessions/:id', async (c) => {
  const auth = authOf(c);
  const id = c.req.param('id');
  const row = await one(`SELECT id FROM sessions WHERE id = $1 AND admin_id = $2`, [id, auth.admin.id]);
  if (!row) throw notFound('Session not found.');
  await getDb().then((db) => db.query(`DELETE FROM sessions WHERE id = $1`, [id]));
  await audit(auth.admin, { action: 'session.revoke', entity: 'session', entityId: id, request: c.req.raw });
  const headers = id === auth.sessionId ? { 'Set-Cookie': clearSessionCookie(c.req.raw) } : {};
  return jsonRes({ ok: true, current: id === auth.sessionId }, 200, headers);
});

admin.post('/account/password', async (c) => {
  const auth = authOf(c);
  const body = await readJson(c);
  const currentPassword = String(body.currentPassword || '');
  const newPassword = String(body.newPassword || '');
  const row = await one(`SELECT password_hash FROM admins WHERE id = $1`, [auth.admin.id]);
  if (!row || !(await verifyPassword(currentPassword, row.password_hash))) {
    throw badRequest('Your current password is incorrect.', { fields: { currentPassword: 'Your current password is incorrect.' } });
  }
  const pwError = validatePassword(newPassword, auth.admin.email);
  if (pwError) throw badRequest(pwError, { fields: { newPassword: pwError } });
  if (newPassword === currentPassword) {
    throw badRequest('Choose a new password that is different from the current one.', { fields: { newPassword: 'Choose a different password.' } });
  }
  const hash = await hashPassword(newPassword);
  const newCsrf = randomUUID().replaceAll('-', '') + randomUUID().replaceAll('-', '');
  await tx(async (q) => {
    await q(`UPDATE admins SET password_hash = $2, updated_at = $3 WHERE id = $1`, [auth.admin.id, hash, new Date().toISOString()]);
    await q(`DELETE FROM sessions WHERE admin_id = $1 AND id <> $2`, [auth.admin.id, auth.sessionId]);
    await q(`UPDATE sessions SET csrf_token = $2 WHERE id = $1`, [auth.sessionId, newCsrf]);
  });
  await audit(auth.admin, { action: 'account.password_change', entity: 'admin', entityId: auth.admin.id, request: c.req.raw });
  return jsonRes({ ok: true, csrfToken: newCsrf });
});

/* ------------------------------------------------------------------ audit */

admin.get('/audit', async (c) => {
  const limit = Math.min(200, Math.max(1, Number.parseInt(c.req.query('limit') || '100', 10) || 100));
  const rows = await all(`SELECT id, admin_email, action, entity, entity_id, details, created_at FROM audit_logs ORDER BY created_at DESC, id DESC LIMIT $1`, [limit]);
  return jsonRes({
    entries: rows.map((r) => ({
      id: r.id,
      adminEmail: r.admin_email || '',
      action: r.action,
      entity: r.entity || '',
      entityId: r.entity_id || '',
      details: parseJson(r.details, {}),
      createdAt: r.created_at,
    })),
  });
});

/* ----------------------------------------------------------------- backup */

admin.get('/backup', async (c) => {
  const auth = authOf(c);
  const includeAssets = c.req.query('assets') === '1';
  const mediaCols = 'id, filename, original_name, title, alt, section, mime, width, height, size, storage, url, created_at, updated_at';
  const mediaRows = includeAssets
    ? await all(`SELECT ${mediaCols}, data FROM media ORDER BY created_at ASC`)
    : await all(`SELECT ${mediaCols} FROM media ORDER BY created_at ASC`);
  const tableRows = async (sql) => {
    const res = await getDb().then((db) => db.query(sql));
    return res.rows;
  };
  const payload = {
    format: 'mercyamoure-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    note: includeAssets
      ? 'Content and catalogue backup. Media image binaries are included as base64. Administrator credentials and sessions are never exported.'
      : 'Content and catalogue backup. Media image binaries are NOT included; request ?assets=1 or use pg_dump for a full database backup. Administrator credentials and sessions are never exported.',
    settings: await tableRows(`SELECT * FROM settings ORDER BY key`),
    content_blocks: await tableRows(`SELECT * FROM content_blocks ORDER BY key`),
    categories: await tableRows(`SELECT * FROM categories ORDER BY sort, created_at`),
    media: mediaRows.map((row) => ({
      ...row,
      data: includeAssets && row.data ? Buffer.from(row.data).toString('base64') : undefined,
    })),
    products: await tableRows(`SELECT * FROM products ORDER BY sort, created_at`),
    product_images: await tableRows(`SELECT * FROM product_images ORDER BY product_id, position`),
    promotions: await tableRows(`SELECT * FROM promotions ORDER BY created_at`),
    promotion_products: await tableRows(`SELECT * FROM promotion_products`),
    promotion_history: await tableRows(`SELECT * FROM promotion_history ORDER BY created_at`),
    price_history: await tableRows(`SELECT * FROM price_history ORDER BY created_at`),
    legal_docs: await tableRows(`SELECT * FROM legal_docs ORDER BY slug`),
    faqs: await tableRows(`SELECT * FROM faqs ORDER BY sort, created_at`),
    safety_docs: await tableRows(`SELECT * FROM safety_docs ORDER BY created_at`),
    safety_labels: await tableRows(`SELECT * FROM safety_labels ORDER BY created_at`),
    safety_files: includeAssets
      ? (await tableRows(`SELECT * FROM safety_files ORDER BY created_at`)).map((row) => ({ ...row, data: row.data ? Buffer.from(row.data).toString('base64') : undefined }))
      : await tableRows(`SELECT id, filename, original_name, mime, size, created_at FROM safety_files ORDER BY created_at`),
    messages: await tableRows(`SELECT * FROM messages ORDER BY created_at`),
    newsletter_subscribers: await tableRows(`SELECT id, email, unsubscribed_at, created_at FROM newsletter_subscribers ORDER BY created_at`),
    audit_logs: await tableRows(`SELECT * FROM audit_logs ORDER BY created_at`),
  };
  await audit(auth.admin, { action: 'backup.export', entity: 'backup', details: { includeAssets }, request: c.req.raw });
  const filename = `mercyamoure-backup-${new Date().toISOString().slice(0, 10)}.json`;
  return new Response(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
});

/* --------------------------------------------------------------- messages */

admin.get('/messages', async (c) => {
  const rows = await all(`SELECT id, kind, name, email, topic, body, meta, read_at, created_at FROM messages ORDER BY created_at DESC LIMIT 200`);
  const unreadRow = await one(`SELECT count(*)::int AS c FROM messages WHERE read_at IS NULL`);
  return jsonRes({
    unread: Number(unreadRow?.c || 0),
    messages: rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      name: r.name || '',
      email: r.email || '',
      topic: r.topic || '',
      body: r.body || '',
      meta: parseJson(r.meta, {}),
      readAt: r.read_at,
      createdAt: r.created_at,
    })),
  });
});

admin.post('/messages/:id/read', async (c) => {
  const id = c.req.param('id');
  const row = await one(`SELECT id FROM messages WHERE id = $1`, [id]);
  if (!row) throw notFound('Message not found.');
  await getDb().then((db) => db.query(`UPDATE messages SET read_at = COALESCE(read_at, $2) WHERE id = $1`, [id, new Date().toISOString()]));
  return jsonRes({ ok: true });
});

admin.delete('/messages/:id', async (c) => {
  const auth = authOf(c);
  const id = c.req.param('id');
  const row = await one(`SELECT id, name, email FROM messages WHERE id = $1`, [id]);
  if (!row) throw notFound('Message not found.');
  await getDb().then((db) => db.query(`DELETE FROM messages WHERE id = $1`, [id]));
  await audit(auth.admin, { action: 'message.delete', entity: 'message', entityId: id, request: c.req.raw });
  return jsonRes({ ok: true });
});

admin.get('/subscribers', async (c) => {
  // Unsubscribe tokens are intentionally never returned to the admin UI.
  const rows = await all(
    `SELECT id, email, unsubscribed_at, created_at FROM newsletter_subscribers ORDER BY created_at DESC LIMIT 500`
  );
  const shape = (r) => ({
    id: r.id,
    email: r.email,
    createdAt: r.created_at,
    unsubscribedAt: r.unsubscribed_at || null,
  });
  return jsonRes({
    subscribers: rows.filter((r) => !r.unsubscribed_at).map(shape),
    unsubscribed: rows.filter((r) => r.unsubscribed_at).map(shape),
  });
});

admin.delete('/subscribers/:id', async (c) => {
  const auth = authOf(c);
  const id = c.req.param('id');
  const row = await one(`SELECT id FROM newsletter_subscribers WHERE id = $1`, [id]);
  if (!row) throw notFound('Subscriber not found.');
  await getDb().then((db) => db.query(`DELETE FROM newsletter_subscribers WHERE id = $1`, [id]));
  await audit(auth.admin, { action: 'subscriber.delete', entity: 'subscriber', entityId: id, request: c.req.raw });
  return jsonRes({ ok: true });
});

/* ------------------------------------------------------------- newsletter */

admin.get('/newsletter', async (c) => {
  const row = await one(
    `SELECT count(*) FILTER (WHERE unsubscribed_at IS NULL)::int AS active,
            count(*) FILTER (WHERE unsubscribed_at IS NOT NULL)::int AS unsubscribed
     FROM newsletter_subscribers`
  );
  const configured = isEmailConfigured();
  return jsonRes({
    configured,
    from: configured ? config.mailFrom : '',
    replyTo: configured ? config.mailReplyTo : '',
    activeSubscribers: Number(row?.active || 0),
    unsubscribed: Number(row?.unsubscribed || 0),
  });
});

admin.post('/newsletter/send', async (c) => {
  const auth = authOf(c);
  const request = c.req.raw;
  const limit = await consumeRate(`newsletter-send:${auth.admin.id}`, 10, 60 * 60 * 1000, 60 * 60 * 1000);
  if (!limit.allowed) return rateLimited(c, limit.retryAfter);
  const body = await readJson(c);
  if (!isEmailConfigured()) {
    throw badRequest('Newsletter sending is not configured yet. Add RESEND_API_KEY and MAIL_FROM to the server environment, then try again.');
  }
  const subject = cleanSingleLine(body.subject, 150);
  const bodyHtml = sanitizeRich(String(body.bodyHtml || ''));
  const plain = bodyHtml
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const fields = {};
  if (subject.length < 2) fields.subject = 'Please write a subject line.';
  if (plain.length < 5) fields.bodyHtml = 'Please write a short message for the newsletter.';
  if (Object.keys(fields).length) throw badRequest('Please check the highlighted fields.', { fields });
  const subscribers = await all(
    `SELECT email, unsubscribe_token AS token FROM newsletter_subscribers
     WHERE unsubscribed_at IS NULL AND unsubscribe_token IS NOT NULL AND unsubscribe_token <> ''
     ORDER BY created_at ASC`
  );
  if (!subscribers.length) throw badRequest('There are no active newsletter subscribers to send to yet.');
  const origin = (config.siteUrl || requestOrigin(request)).replace(/\/+$/, '');
  const data = await getSiteData({ draft: false, recordDaily: false });
  let result;
  try {
    result = await sendNewsletter({
      subject,
      bodyHtml,
      origin,
      subscribers,
      website: data.website,
      apiKey: config.resendApiKey,
      from: config.mailFrom,
      replyTo: config.mailReplyTo,
    });
  } catch (error) {
    if (error?.code === 'EMAIL_NOT_CONFIGURED') throw badRequest('Newsletter sending is not configured yet.');
    throw error;
  }
  await audit(auth.admin, {
    action: 'newsletter.send',
    entity: 'newsletter',
    details: { subject, recipients: result.total, sent: result.sent, failed: result.failed },
    request,
  });
  if (result.sent === 0 && result.failed > 0) {
    throw new HttpError(502, `The newsletter could not be sent: ${result.errors[0] || 'the email service rejected the request.'}`);
  }
  const message =
    result.failed > 0
      ? `Newsletter sent to ${result.sent} of ${result.total} subscribers; ${result.failed} could not be delivered.`
      : `Newsletter sent to ${result.sent} subscriber${result.sent === 1 ? '' : 's'}. Every email automatically included an unsubscribe button.`;
  return jsonRes({ ok: true, ...result, message });
});

/* --------------------------------------------------------------- overview */

const SETTING_KEYS = ['website', 'business', 'delivery', 'checkout', 'calculator'];
const CONTENT_KEYS = ['homepage', 'about', 'contact'];

const PICTOGRAMS = [
  { code: 'GHS02', label: 'Flame' },
  { code: 'GHS07', label: 'Exclamation mark' },
  { code: 'GHS08', label: 'Health hazard' },
  { code: 'GHS09', label: 'Environment' },
  { code: 'GHS05', label: 'Corrosion' },
  { code: 'GHS06', label: 'Skull and crossbones' },
  { code: 'GHS04', label: 'Gas under pressure' },
  { code: 'GHS01', label: 'Exploding bomb' },
  { code: 'GHS03', label: 'Flame over circle' },
];
const PICTOGRAM_CODES = new Set(PICTOGRAMS.map((p) => p.code));
const SAFETY_SCOPES = [
  { value: 'wax', label: 'Wax' },
  { value: 'fragrance_oil', label: 'Fragrance oil' },
  { value: 'product', label: 'Finished product' },
  { value: 'other', label: 'Other material' },
];

const LABEL_REQUIRED = [
  ['candleName', 'Candle / product name'],
  ['fragrance', 'Fragrance name'],
  ['supplierInfo', 'Supplier details'],
  ['hazardClassification', 'Hazard classification'],
  ['hazardStatements', 'Hazard statements (H phrases)'],
  ['precautionaryStatements', 'Precautionary statements (P phrases)'],
  ['fireInstructions', 'Fire / safe-use instructions'],
];

function shapeSafetyDoc(row) {
  return {
    id: row.id,
    title: row.title,
    scope: row.scope,
    productId: row.product_id || null,
    productName: row.product_name || '',
    supplier: row.supplier || '',
    docDate: row.doc_date || '',
    notes: row.notes || '',
    file:
      row.media_id && row.file_filename
        ? {
            id: row.media_id,
            filename: row.file_filename,
            originalName: row.file_original_name || '',
            mime: row.file_mime || 'application/pdf',
            size: Number(row.file_size) || 0,
            url: `/api/admin/safety/docs/${row.id}/file`,
          }
        : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function shapeSafetyLabel(row) {
  const pictograms = parseJson(row.pictograms, []);
  return {
    id: row.id,
    productId: row.product_id || null,
    productName: row.product_name || '',
    candleName: row.candle_name || '',
    fragrance: row.fragrance || '',
    supplierInfo: row.supplier_info || '',
    hazardClassification: row.hazard_classification || '',
    hazardStatements: row.hazard_statements || '',
    precautionaryStatements: row.precautionary_statements || '',
    allergens: row.allergens || '',
    pictograms: Array.isArray(pictograms) ? pictograms.filter((p) => PICTOGRAM_CODES.has(p)) : [],
    fireInstructions: row.fire_instructions || '',
    reviewed: Boolean(row.reviewed),
    reviewNotes: row.review_notes || '',
    file:
      row.label_media_id && row.file_filename
        ? {
            id: row.label_media_id,
            filename: row.file_filename,
            originalName: row.file_original_name || '',
            mime: row.file_mime || 'image/png',
            size: Number(row.file_size) || 0,
            url: `/api/admin/safety/labels/${row.id}/file`,
          }
        : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function labelCompletion(label) {
  const missing = [];
  for (const [field, name] of LABEL_REQUIRED) {
    if (!String(label[field] || '').trim()) missing.push(name);
  }
  if (!label.reviewed) missing.push('Marked as reviewed / checked against supplier documentation');
  const advisory = [];
  if (!String(label.allergens || '').trim()) advisory.push('Allergen declaration (or state “none declared”)');
  if (!Array.isArray(label.pictograms) || !label.pictograms.length) advisory.push('Pictograms (if the classification requires any)');
  return { complete: missing.length === 0, missing, advisory };
}

async function getSafetyState() {
  const [docRows, labelRows, productRows] = await Promise.all([
    all(
      `SELECT d.*, p.name AS product_name, f.filename AS file_filename, f.original_name AS file_original_name,
              f.mime AS file_mime, f.size AS file_size
       FROM safety_docs d
       LEFT JOIN products p ON p.id = d.product_id
       LEFT JOIN safety_files f ON f.id = d.media_id
       ORDER BY d.created_at DESC`
    ),
    all(
      `SELECT l.*, p.name AS product_name, f.filename AS file_filename, f.original_name AS file_original_name,
              f.mime AS file_mime, f.size AS file_size
       FROM safety_labels l
       LEFT JOIN products p ON p.id = l.product_id
       LEFT JOIN safety_files f ON f.id = l.label_media_id
       ORDER BY l.created_at DESC`
    ),
    all(`SELECT p.id, p.name, p.status, c.slug AS category_slug, c.name AS category_name
         FROM products p LEFT JOIN categories c ON c.id = p.category_id
         ORDER BY p.sort ASC, p.created_at ASC`),
  ]);
  const docs = docRows.map(shapeSafetyDoc);
  const labels = labelRows.map((row) => {
    const shaped = shapeSafetyLabel(row);
    return { ...shaped, completion: labelCompletion(shaped) };
  });
  const checklist = productRows.map((p) => {
    const productDocs = docs.filter((d) => d.productId === p.id);
    const productLabels = labels.filter((l) => l.productId === p.id);
    const isCandle =
      p.category_slug === 'candles' || /candle|pillar|tealight|wax melt|taper/i.test(`${p.name} ${p.category_name || ''}`);
    const missing = [];
    if (!productDocs.length) missing.push('Safety data sheet (SDS)');
    else if (!productDocs.some((d) => d.file)) missing.push('SDS document file');
    if (!productLabels.length) missing.push('CLP label record');
    else if (!productLabels.some((l) => l.completion.complete && l.file)) missing.push('Complete CLP label with artwork');
    return {
      id: p.id,
      name: p.name,
      status: p.status,
      isCandle,
      hasSds: productDocs.some((d) => d.file),
      sdsCount: productDocs.length,
      hasLabel: productLabels.length > 0,
      labelComplete: productLabels.some((l) => l.completion.complete),
      hasLabelFile: productLabels.some((l) => l.file),
      missing,
    };
  });
  return {
    docs,
    labels,
    checklist,
    pictograms: PICTOGRAMS,
    scopes: SAFETY_SCOPES,
    products: productRows.map((p) => ({ id: p.id, name: p.name })),
    summary: {
      docs: docs.length,
      labels: labels.length,
      complete: checklist.filter((p) => p.missing.length === 0).length,
      incomplete: checklist.filter((p) => p.missing.length > 0).length,
      candlesIncomplete: checklist.filter((p) => p.isCandle && p.missing.length > 0).length,
    },
  };
}

admin.get('/overview', async (c) => {
  const auth = authOf(c);
  const [data, promoList, safety, unreadRow, msgRows, subRow, auditRows, mediaRow] = await Promise.all([
    getSiteData({ draft: true, recordDaily: true }),
    getPromotionsWithProducts(),
    getSafetyState(),
    one(`SELECT count(*)::int AS c FROM messages WHERE read_at IS NULL`),
    all(`SELECT id, kind, name, email, topic, body, read_at, created_at FROM messages ORDER BY created_at DESC LIMIT 5`),
    one(`SELECT count(*) FILTER (WHERE unsubscribed_at IS NULL)::int AS active, count(*) FILTER (WHERE unsubscribed_at IS NOT NULL)::int AS unsubscribed FROM newsletter_subscribers`),
    all(`SELECT id, admin_email, action, entity, entity_id, created_at FROM audit_logs ORDER BY created_at DESC, id DESC LIMIT 8`),
    one(`SELECT count(*)::int AS c, COALESCE(SUM(size), 0)::bigint AS bytes FROM media`),
  ]);

  const products = data.products;
  const now = Date.now();
  const publishedCount = products.filter((p) => p.status === 'published').length;
  const draftCount = products.length - publishedCount;
  const discounted = products.filter((p) => p.pricing.isDiscounted);
  const legal = (await getPublishedLegalList()).map((d) => ({ ...d }));
  const faqs = await getFaqs({ includeDrafts: true });
  const announcement = data.website.announcement || {};
  const targetMs = announcement.countdownEnabled && announcement.countdownTarget ? new Date(announcement.countdownTarget).getTime() : NaN;
  const daysToLaunch = Number.isFinite(targetMs) ? Math.max(0, Math.ceil((targetMs - now) / 86_400_000)) : null;

  const settings = [];
  for (const key of SETTING_KEYS) {
    const row = await getSettingRow(key);
    if (row) settings.push({ key, hasUnpublishedChanges: !deepEqual(row.draft, row.published), updatedAt: row.updated_at, publishedAt: row.published_at });
  }
  const blocks = [];
  for (const key of CONTENT_KEYS) {
    const row = await one(`SELECT key, draft, published, updated_at, published_at FROM content_blocks WHERE key = $1`, [key]);
    if (row) {
      blocks.push({
        key,
        hasUnpublishedChanges: !deepEqual(parseJson(row.draft, {}), parseJson(row.published, {})),
        updatedAt: row.updated_at,
        publishedAt: row.published_at,
      });
    }
  }

  return jsonRes({
    admin: { email: auth.admin.email },
    products: {
      total: products.length,
      published: publishedCount,
      draft: draftCount,
      featured: products.filter((p) => p.featured).length,
      bestsellers: products.filter((p) => p.bestseller).length,
      discounted: discounted.length,
    },
    categories: data.categories.length,
    media: { count: Number(mediaRow?.c || 0), bytes: Number(mediaRow?.bytes || 0) },
    promotions: {
      total: promoList.length,
      active: promoList.filter((p) => p.status === 'active').length,
      scheduled: promoList.filter((p) => p.status === 'scheduled').length,
      expired: promoList.filter((p) => p.status === 'expired').length,
      disabled: promoList.filter((p) => p.status === 'disabled').length,
      upcoming: promoList
        .filter((p) => p.status === 'active' || p.status === 'scheduled')
        .sort((a, b) => {
          const ta = a.status === 'active' ? 0 : new Date(a.startsAt || 0).getTime() || Number.MAX_SAFE_INTEGER;
          const tb = b.status === 'active' ? 0 : new Date(b.startsAt || 0).getTime() || Number.MAX_SAFE_INTEGER;
          return ta - tb;
        })
        .slice(0, 6),
    },
    launch: {
      status: data.website.status,
      announcementEnabled: Boolean(announcement.enabled),
      announcementText: announcement.text || '',
      countdownEnabled: Boolean(announcement.countdownEnabled),
      countdownTarget: announcement.countdownTarget || null,
      daysToLaunch,
      homepageVisible: data.website.homepageVisible !== false,
    },
    ordering: orderingState(data.website, data.checkout),
    legal: {
      total: legal.length,
      templates: legal.filter((d) => d.isTemplate).length,
      unpublishedChanges: legal.filter((d) => !d.inSync).length,
      docs: legal,
    },
    faqs: { total: faqs.length, published: faqs.filter((f) => f.published && f.answer).length },
    safety,
    messages: {
      unread: Number(unreadRow?.c || 0),
      subscribers: Number(subRow?.active || 0),
      unsubscribed: Number(subRow?.unsubscribed || 0),
      recent: msgRows.map((m) => ({ id: m.id, kind: m.kind, name: m.name || '', email: m.email || '', topic: m.topic || '', body: m.body || '', readAt: m.read_at, createdAt: m.created_at })),
    },
    settings,
    blocks,
    audit: auditRows.map((r) => ({ id: r.id, adminEmail: r.admin_email || '', action: r.action, entity: r.entity || '', entityId: r.entity_id || '', createdAt: r.created_at })),
    previewTargets: ['home', 'shop', 'about', 'contact', 'faq', 'delivery', ...legal.map((d) => d.slug)],
    now: new Date(now).toISOString(),
  });
});

/* --------------------------------------------------------------- settings */

function settingState(key, row) {
  return {
    key,
    draft: row.draft,
    published: row.published,
    updatedAt: row.updated_at,
    publishedAt: row.published_at,
    hasUnpublishedChanges: !deepEqual(row.draft, row.published),
  };
}

function normalizeSetting(key, input, existingDraft) {
  switch (key) {
    case 'website':
      return normalizeWebsite(input, existingDraft);
    case 'business':
      return normalizeBusiness(input);
    case 'delivery':
      return normalizeDelivery(input);
    case 'checkout':
      return normalizeCheckout(input);
    case 'calculator':
      return normalizeCalculator(input);
    default:
      throw notFound('Unknown setting.');
  }
}

function validateSetting(key, draft) {
  if (key === 'website') {
    if (!draft.title) throw badRequest('Site title cannot be empty.');
    if (draft.contactEmail && !isEmail(draft.contactEmail)) throw badRequest('Contact email is not valid.');
    if (draft.announcement.countdownEnabled) {
      if (!draft.announcement.countdownTarget) throw badRequest('Set a valid countdown target date, or turn the countdown off.');
      if (new Date(draft.announcement.countdownTarget).getTime() <= Date.now()) {
        throw badRequest('The countdown target must be in the future (or turn the countdown off).');
      }
    }
    if (draft.announcement.enabled && !draft.announcement.text) throw badRequest('Announcement text cannot be empty while the announcement is enabled.');
  }
  if (key === 'business') {
    const email = draft.email;
    if (email && !isEmail(email)) throw badRequest('Business email is not valid.');
  }
  return draft;
}

admin.get('/settings/:key', async (c) => {
  const key = c.req.param('key');
  if (!SETTING_KEYS.includes(key)) throw notFound('Unknown setting.');
  const row = await getSettingRow(key);
  if (!row) throw notFound('Setting not found.');
  return jsonRes(settingState(key, row));
});

admin.put('/settings/:key', async (c) => {
  const auth = authOf(c);
  const key = c.req.param('key');
  if (!SETTING_KEYS.includes(key)) throw notFound('Unknown setting.');
  const row = await getSettingRow(key);
  if (!row) throw notFound('Setting not found.');
  const body = await readJson(c);
  const draft = validateSetting(key, normalizeSetting(key, body, row.draft));
  const now = new Date().toISOString();
  await getDb().then((db) => db.query(`UPDATE settings SET draft = $2::jsonb, updated_at = $3 WHERE key = $1`, [key, JSON.stringify(draft), now]));
  await audit(auth.admin, { action: 'settings.save_draft', entity: 'settings', entityId: key, request: c.req.raw });
  return jsonRes(settingState(key, { ...row, draft, updated_at: now }));
});

admin.post('/settings/:key/publish', async (c) => {
  const auth = authOf(c);
  const key = c.req.param('key');
  if (!SETTING_KEYS.includes(key)) throw notFound('Unknown setting.');
  const row = await getSettingRow(key);
  if (!row) throw notFound('Setting not found.');
  validateSetting(key, row.draft);
  const now = new Date().toISOString();
  await getDb().then((db) =>
    db.query(`UPDATE settings SET published = draft, published_at = $2, updated_at = $3 WHERE key = $1`, [key, now, now])
  );
  await audit(auth.admin, { action: 'settings.publish', entity: 'settings', entityId: key, request: c.req.raw });
  return jsonRes(settingState(key, { ...row, published: row.draft, published_at: now, updated_at: now }));
});

admin.post('/site/status', async (c) => {
  const auth = authOf(c);
  const body = await readJson(c);
  const status = body.status;
  if (!['prelaunch', 'live', 'maintenance'].includes(status)) throw badRequest('Choose a valid site status.');
  if (body.confirm !== true) throw badRequest('Please confirm the status change.');
  const row = await getSettingRow('website');
  if (!row) throw notFound('Website settings not found.');
  const previous = row.published?.status || row.draft?.status || 'prelaunch';
  const now = new Date().toISOString();
  await getDb().then((db) =>
    db.query(
      `UPDATE settings SET
         draft = jsonb_set(draft, '{status}', to_jsonb($2::text), true),
         published = jsonb_set(published, '{status}', to_jsonb($2::text), true),
         published_at = CASE WHEN $2::text = 'live' THEN $3::timestamptz ELSE published_at END,
         updated_at = $3::timestamptz
       WHERE key = 'website'`,
      ['website', status, now]
    )
  );
  await audit(auth.admin, { action: 'site.status', entity: 'website', entityId: 'status', details: { from: previous, to: status }, request: c.req.raw });
  const updated = await getSettingRow('website');
  return jsonRes(settingState('website', updated));
});

/* ---------------------------------------------------------------- content */

function blockState(key, row) {
  return {
    key,
    draft: row.draft,
    published: row.published,
    updatedAt: row.updated_at,
    publishedAt: row.published_at,
    hasUnpublishedChanges: !deepEqual(row.draft, row.published),
  };
}

function normalizeBlock(key, input, existingDraft) {
  if (key === 'homepage') return normalizeHomepage(input, existingDraft);
  if (key === 'about') return normalizeAbout(input, existingDraft);
  if (key === 'contact') return normalizeContact(input, existingDraft);
  throw notFound('Unknown content section.');
}

async function readBlockRow(key) {
  const row = await one(`SELECT key, draft, published, updated_at, published_at FROM content_blocks WHERE key = $1`, [key]);
  if (!row) return null;
  return { ...row, draft: parseJson(row.draft, {}), published: parseJson(row.published, {}) };
}

admin.get('/content/:key', async (c) => {
  const key = c.req.param('key');
  if (!CONTENT_KEYS.includes(key)) throw notFound('Unknown content section.');
  const row = await readBlockRow(key);
  if (!row) throw notFound('Content section not found.');
  return jsonRes(blockState(key, row));
});

admin.put('/content/:key', async (c) => {
  const auth = authOf(c);
  const key = c.req.param('key');
  if (!CONTENT_KEYS.includes(key)) throw notFound('Unknown content section.');
  const row = await readBlockRow(key);
  if (!row) throw notFound('Content section not found.');
  const body = await readJson(c);
  const draft = normalizeBlock(key, body, row.draft);
  const now = new Date().toISOString();
  await getDb().then((db) => db.query(`UPDATE content_blocks SET draft = $2::jsonb, updated_at = $3 WHERE key = $1`, [key, JSON.stringify(draft), now]));
  await audit(auth.admin, { action: 'content.save_draft', entity: 'content', entityId: key, request: c.req.raw });
  return jsonRes(blockState(key, { ...row, draft, updated_at: now }));
});

admin.post('/content/:key/publish', async (c) => {
  const auth = authOf(c);
  const key = c.req.param('key');
  if (!CONTENT_KEYS.includes(key)) throw notFound('Unknown content section.');
  const row = await readBlockRow(key);
  if (!row) throw notFound('Content section not found.');
  const now = new Date().toISOString();
  await getDb().then((db) =>
    db.query(`UPDATE content_blocks SET published = draft, published_at = $2, updated_at = $2 WHERE key = $1`, [key, now])
  );
  await audit(auth.admin, { action: 'content.publish', entity: 'content', entityId: key, request: c.req.raw });
  return jsonRes(blockState(key, { ...row, published: row.draft, published_at: now, updated_at: now }));
});

/* ------------------------------------------------------------- categories */

admin.get('/categories', async (c) => {
  const rows = await all(
    `SELECT c.*, (SELECT count(*)::int FROM products p WHERE p.category_id = c.id) AS product_count
     FROM categories c ORDER BY c.sort ASC, c.created_at ASC`
  );
  return jsonRes({
    categories: rows.map((r) => ({
      id: r.id,
      name: r.name,
      slug: r.slug,
      description: r.description || '',
      sort: Number(r.sort) || 0,
      productCount: Number(r.product_count) || 0,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
  });
});

function readCategoryInput(body) {
  const name = cleanSingleLine(body.name, 80);
  if (name.length < 1) throw badRequest('Category name is required.', { fields: { name: 'Category name is required.' } });
  const description = cleanText(body.description, 400);
  const sortRaw = Number(body.sort);
  const sort = Number.isFinite(sortRaw) ? Math.min(100000, Math.max(0, Math.trunc(sortRaw))) : null;
  return { name, description, sort };
}

admin.post('/categories', async (c) => {
  const auth = authOf(c);
  const input = readCategoryInput(await readJson(c));
  const now = new Date().toISOString();
  const id = randomUUID();
  const maxRow = await one(`SELECT COALESCE(MAX(sort), 0)::int AS m FROM categories`);
  const sort = input.sort === null ? Number(maxRow?.m || 0) + 1 : input.sort;
  const slug = await tx(async (q) => {
    const root = slugify(input.name, 'category');
    let candidate = root;
    for (let i = 2; i < 200; i += 1) {
      const { rows } = await q(`SELECT id FROM categories WHERE slug = $1`, [candidate]);
      if (!rows.length) break;
      candidate = `${root}-${i}`;
    }
    await q(`INSERT INTO categories (id, name, slug, description, sort, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$6)`, [
      id,
      input.name,
      candidate,
      input.description,
      sort,
      now,
    ]);
    return candidate;
  });
  await audit(auth.admin, { action: 'category.create', entity: 'category', entityId: id, details: { name: input.name }, request: c.req.raw });
  return jsonRes({ category: { id, name: input.name, slug, description: input.description, sort, productCount: 0, createdAt: now, updatedAt: now } }, 201);
});

admin.put('/categories/:id', async (c) => {
  const auth = authOf(c);
  const id = c.req.param('id');
  const existing = await one(`SELECT * FROM categories WHERE id = $1`, [id]);
  if (!existing) throw notFound('Category not found.');
  const input = readCategoryInput(await readJson(c));
  const sort = input.sort === null ? Number(existing.sort) || 0 : input.sort;
  const now = new Date().toISOString();
  await getDb().then((db) =>
    db.query(`UPDATE categories SET name = $2, description = $3, sort = $4, updated_at = $5 WHERE id = $1`, [id, input.name, input.description, sort, now])
  );
  await audit(auth.admin, { action: 'category.update', entity: 'category', entityId: id, details: { name: input.name }, request: c.req.raw });
  const count = await one(`SELECT count(*)::int AS c FROM products WHERE category_id = $1`, [id]);
  return jsonRes({
    category: { id, name: input.name, slug: existing.slug, description: input.description, sort, productCount: Number(count?.c || 0), createdAt: existing.created_at, updatedAt: now },
  });
});

admin.delete('/categories/:id', async (c) => {
  const auth = authOf(c);
  const id = c.req.param('id');
  const existing = await one(`SELECT * FROM categories WHERE id = $1`, [id]);
  if (!existing) throw notFound('Category not found.');
  const count = await one(`SELECT count(*)::int AS c FROM products WHERE category_id = $1`, [id]);
  const used = Number(count?.c || 0);
  if (used > 0) {
    throw conflict(`“${existing.name}” still has ${used} product${used === 1 ? '' : 's'}. Move ${used === 1 ? 'it' : 'them'} to another category before deleting.`, { productCount: used });
  }
  await getDb().then((db) => db.query(`DELETE FROM categories WHERE id = $1`, [id]));
  await audit(auth.admin, { action: 'category.delete', entity: 'category', entityId: id, details: { name: existing.name }, request: c.req.raw });
  return jsonRes({ ok: true });
});

/* ---------------------------------------------------------------- products */

function adminProduct(p) {
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    description: p.description,
    notes: p.notes,
    priceCents: p.priceCents,
    salePriceCents: p.salePriceCents,
    categoryId: p.categoryId,
    categoryName: p.categoryName,
    imageId: p.imageId,
    imageIds: p.images.map((img) => img.id),
    images: p.images,
    image: p.image,
    featured: p.featured,
    bestseller: p.bestseller,
    status: p.status,
    availability: p.availability,
    variations: p.variations,
    sort: p.sort,
    pricing: p.pricing,
    prior: p.prior,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

async function productFormContext() {
  const [cats, media] = await Promise.all([all(`SELECT id, name, slug FROM categories ORDER BY sort ASC`), all(`SELECT id FROM media`)]);
  return { categoryIds: cats.map((c) => c.id), mediaIds: new Set(media.map((m) => m.id)) };
}

async function shapeAdminProductById(id) {
  const data = await getSiteData({ draft: true, recordDaily: false });
  const product = data.products.find((p) => p.id === id);
  return product ? adminProduct(product) : null;
}

admin.get('/products', async (c) => {
  const data = await getSiteData({ draft: true, recordDaily: true });
  const media = await listMedia();
  return jsonRes({
    products: data.products.map(adminProduct),
    categories: data.categories,
    media,
    promotions: data.promotions.map((p) => ({ id: p.id, name: p.name, type: p.type, value: Number(p.value), enabled: Boolean(p.enabled), endsAt: p.ends_at })),
  });
});

admin.get('/products/:id', async (c) => {
  const product = await shapeAdminProductById(c.req.param('id'));
  if (!product) throw notFound('Product not found.');
  return jsonRes({ product });
});

admin.post('/products', async (c) => {
  const auth = authOf(c);
  const body = await readJson(c);
  const ctx = await productFormContext();
  const data = normalizeProduct(body, { existing: null, ...ctx });
  const now = new Date().toISOString();
  const id = randomUUID();
  await tx(async (q) => {
    const slug = await uniqueSlug(q, data.name, null);
    await q(
      `INSERT INTO products (id, name, slug, description, notes, price_cents, sale_price_cents, category_id, image_id, featured, bestseller, status, availability, variations, sort, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15,$16,$16)`,
      [
        id,
        data.name,
        slug,
        data.description,
        data.notes,
        data.priceCents,
        data.salePriceCents,
        data.categoryId,
        data.imageId,
        data.featured,
        data.bestseller,
        data.status,
        data.availability,
        JSON.stringify(data.variations),
        data.sort,
        now,
      ]
    );
    for (let i = 0; i < data.imageIds.length; i += 1) {
      await q(`INSERT INTO product_images (product_id, media_id, position) VALUES ($1,$2,$3)`, [id, data.imageIds[i], i]);
    }
    await q(
      `INSERT INTO price_history (id, product_id, effective_cents, regular_cents, source, created_at) VALUES ($1,$2,$3,$4,'create',$5)`,
      [randomUUID(), id, data.salePriceCents ?? data.priceCents, data.priceCents, now]
    );
    await snapshotPrices([id], q, Date.now());
  });
  await audit(auth.admin, { action: 'product.create', entity: 'product', entityId: id, details: { name: data.name, status: data.status }, request: c.req.raw });
  return jsonRes({ product: await shapeAdminProductById(id) }, 201);
});

admin.put('/products/:id', async (c) => {
  const auth = authOf(c);
  const id = c.req.param('id');
  const existing = await one(`SELECT * FROM products WHERE id = $1`, [id]);
  if (!existing) throw notFound('Product not found.');
  const body = await readJson(c);
  const ctx = await productFormContext();
  const data = normalizeProduct(body, { existing, ...ctx });
  const now = new Date().toISOString();
  await tx(async (q) => {
    await snapshotPrices([id], q, Date.now() - 1);
    await q(
      `UPDATE products SET name = $2, description = $3, notes = $4, price_cents = $5, sale_price_cents = $6, category_id = $7,
         image_id = $8, featured = $9, bestseller = $10, status = $11, availability = $12, variations = $13::jsonb, updated_at = $14
       WHERE id = $1`,
      [
        id,
        data.name,
        data.description,
        data.notes,
        data.priceCents,
        data.salePriceCents,
        data.categoryId,
        data.imageId,
        data.featured,
        data.bestseller,
        data.status,
        data.availability,
        JSON.stringify(data.variations),
        now,
      ]
    );
    await q(`DELETE FROM product_images WHERE product_id = $1`, [id]);
    for (let i = 0; i < data.imageIds.length; i += 1) {
      await q(`INSERT INTO product_images (product_id, media_id, position) VALUES ($1,$2,$3)`, [id, data.imageIds[i], i]);
    }
    await snapshotPrices([id], q, Date.now());
  });
  await audit(auth.admin, {
    action: 'product.update',
    entity: 'product',
    entityId: id,
    details: { name: data.name, status: data.status, priceCents: data.priceCents, salePriceCents: data.salePriceCents },
    request: c.req.raw,
  });
  return jsonRes({ product: await shapeAdminProductById(id) });
});

admin.delete('/products/:id', async (c) => {
  const auth = authOf(c);
  const id = c.req.param('id');
  const existing = await one(`SELECT id, name FROM products WHERE id = $1`, [id]);
  if (!existing) throw notFound('Product not found.');
  await getDb().then((db) => db.query(`DELETE FROM products WHERE id = $1`, [id]));
  await audit(auth.admin, { action: 'product.delete', entity: 'product', entityId: id, details: { name: existing.name }, request: c.req.raw });
  return jsonRes({ ok: true });
});

/* ------------------------------------------------------------------- media */

admin.get('/media', async (c) => {
  const media = await listMedia();
  return jsonRes({ media });
});

admin.post('/media', async (c) => {
  const auth = authOf(c);
  const form = await readForm(c);
  const file = await formFile(form, 'file');
  if (!file) throw badRequest('Choose an image file to upload.');
  if (file.buffer.length > MAX_IMAGE_BYTES) throw new HttpError(413, 'Image is larger than 8 MB.');
  const media = await createMedia({
    buffer: file.buffer,
    originalName: file.name,
    title: formText(form, 'title', 160),
    alt: formText(form, 'alt', 300),
    section: formText(form, 'section', 40),
  });
  await audit(auth.admin, { action: 'media.upload', entity: 'media', entityId: media.id, details: { filename: media.filename, size: media.size }, request: c.req.raw });
  return jsonRes({ media }, 201);
});

admin.put('/media/:id', async (c) => {
  const auth = authOf(c);
  const id = c.req.param('id');
  const existing = await getMediaRow(id);
  if (!existing) throw notFound('Image not found.');
  const body = await readJson(c);
  const title = cleanSingleLine(body.title, 160);
  const alt = cleanSingleLine(body.alt, 300);
  const section = cleanSingleLine(body.section, 40);
  let filename = existing.filename;
  if (typeof body.filename === 'string' && body.filename.trim()) {
    const base = slugify(body.filename.replace(/\.[a-z0-9]+$/i, ''), 'image');
    filename = `${base}.webp`;
  }
  const now = new Date().toISOString();
  await getDb().then((db) =>
    db.query(`UPDATE media SET filename = $2, title = $3, alt = $4, section = $5, updated_at = $6 WHERE id = $1`, [id, filename, title, alt, section, now])
  );
  await audit(auth.admin, { action: 'media.update', entity: 'media', entityId: id, details: { filename }, request: c.req.raw });
  const row = await getMediaRow(id);
  return jsonRes({ media: shapeMedia(row) });
});

admin.post('/media/:id/replace', async (c) => {
  const auth = authOf(c);
  const id = c.req.param('id');
  const existing = await getMediaRow(id);
  if (!existing) throw notFound('Image not found.');
  const form = await readForm(c);
  const file = await formFile(form, 'file');
  if (!file) throw badRequest('Choose a replacement image file.');
  if (file.buffer.length > MAX_IMAGE_BYTES) throw new HttpError(413, 'Image is larger than 8 MB.');
  const media = await replaceMediaFile(id, file.buffer);
  await audit(auth.admin, { action: 'media.replace', entity: 'media', entityId: id, details: { filename: media.filename }, request: c.req.raw });
  return jsonRes({ media });
});

admin.delete('/media/:id', async (c) => {
  const auth = authOf(c);
  const id = c.req.param('id');
  const existing = await getMediaRow(id);
  if (!existing) throw notFound('Image not found.');
  const force = c.req.query('force') === '1';
  const result = await deleteMediaSafely(existing, { force, admin: auth.admin, request: c.req.raw, auditFn: audit });
  if (!result.deleted) {
    return jsonRes(
      {
        error: 'This image is still in use. Review where it appears, then confirm if you really want to remove it and clear those references.',
        inUse: true,
        usages: result.usages,
      },
      409
    );
  }
  return jsonRes({ ok: true, clearedUsages: result.usages.length });
});

/* -------------------------------------------------------------- promotions */

function promotionSnapshot(promo, productIds, allProducts) {
  return {
    id: promo.id,
    name: promo.name,
    label: promo.label || '',
    type: promo.type,
    value: Number(promo.value),
    startsAt: promo.startsAt ?? promo.starts_at ?? null,
    endsAt: promo.endsAt ?? promo.ends_at ?? null,
    enabled: Boolean(promo.enabled),
    stackable: Boolean(promo.stackable),
    badgeColor: promo.badgeColor || promo.badge_color || '#7a2b40',
    allProducts: Boolean(allProducts),
    productIds: [...(productIds || [])],
  };
}

function pricedProductsFor(promos, products, now = Date.now()) {
  return products.map((p) => {
    const row = {
      id: p.id,
      price_cents: p.priceCents,
      sale_price_cents: p.salePriceCents,
      created_at: p.createdAt,
    };
    const pricing = effectivePricing(row, promos, now);
    return { product: p, pricing };
  });
}

admin.get('/promotions', async (c) => {
  const [promos, data, history] = await Promise.all([
    getPromotionsWithProducts(),
    getSiteData({ draft: true, recordDaily: false }),
    all(`SELECT id, promotion_id, action, snapshot, created_at FROM promotion_history ORDER BY created_at DESC, id DESC LIMIT 60`),
  ]);
  return jsonRes({
    promotions: promos,
    products: data.products.map((p) => ({
      id: p.id,
      name: p.name,
      status: p.status,
      priceCents: p.priceCents,
      salePriceCents: p.salePriceCents,
      pricing: p.pricing,
      prior: p.prior,
    })),
    history: history.map((h) => ({ id: h.id, promotionId: h.promotion_id, action: h.action, snapshot: parseJson(h.snapshot, {}), createdAt: h.created_at })),
  });
});

function buildPreview(promos, products, candidate, now) {
  const candidateId = candidate.id || '__preview__';
  const enabledNow = candidate.enabled !== false && promoStatusForPreview(candidate, now) === 'active';
  const cleanPromo = {
    id: candidateId,
    name: candidate.name,
    label: candidate.label,
    type: candidate.type,
    value: Number(candidate.value),
    starts_at: candidate.startsAt || null,
    ends_at: candidate.endsAt || null,
    enabled: candidate.enabled !== false,
    stackable: Boolean(candidate.stackable),
    badge_color: candidate.badgeColor || '#7a2b40',
    created_at: new Date(now + 1).toISOString(),
    all_products: Boolean(candidate.allProducts),
    product_ids: candidate.productIds || [],
  };
  const others = promos
    .filter((p) => p.id !== candidateId)
    .map((p) => {
      const product_ids = p.productIds || [];
      return { ...p, all_products: product_ids.length === 0, product_ids };
    });
  const scope = products.filter((p) => candidate.allProducts || (candidate.productIds || []).includes(p.id));
  const items = [];
  for (const product of products) {
    const row = { id: product.id, price_cents: product.priceCents, sale_price_cents: product.salePriceCents, created_at: product.createdAt };
    const baseline = effectivePricing(row, others, now);
    const withCandidate = enabledNow ? effectivePricing(row, [...others, cleanPromo], now) : baseline;
    const inScope = scope.some((s) => s.id === product.id);
    if (!inScope && withCandidate.effectiveCents === baseline.effectiveCents) continue;
    const promoAlone = enabledNow ? effectivePricing(row, [cleanPromo], now) : baseline;
    items.push({
      productId: product.id,
      name: product.name,
      regularCents: baseline.regularCents,
      baselineCents: baseline.effectiveCents,
      baselineLabel: baseline.label,
      promoOnlyCents: promoAlone.effectiveCents,
      newCents: withCandidate.effectiveCents,
      newLabel: withCandidate.isDiscounted ? withCandidate.label : null,
      applied: withCandidate.effectiveCents < baseline.effectiveCents,
      wonByPromotion: withCandidate.effectiveCents < baseline.effectiveCents && (withCandidate.promotionId === candidateId || (withCandidate.stackedIds || []).includes(candidateId)),
      inScope,
    });
  }
  return items;
}

function promoStatusForPreview(promo, now) {
  if (promo.enabled === false) return 'disabled';
  const start = promo.startsAt ? new Date(promo.startsAt).getTime() : null;
  const end = promo.endsAt ? new Date(promo.endsAt).getTime() : null;
  if (start && now < start) return 'scheduled';
  if (end && now > end) return 'expired';
  return 'active';
}

async function validatePromoProductIds(productIds, allProducts) {
  if (allProducts) return [];
  const ids = [...new Set(productIds)];
  if (!ids.length) throw badRequest('Choose at least one product, or apply the promotion to all products.', { fields: { productIds: 'Choose at least one product.' } });
  const rows = await all(`SELECT id FROM products WHERE id = ANY($1::text[])`, [ids]);
  if (rows.length !== ids.length) throw badRequest('One of the selected products no longer exists.');
  return ids;
}

async function promotionById(id) {
  const list = await getPromotionsWithProducts();
  return list.find((p) => p.id === id) || null;
}

async function promotionAffectedIds(promo, q) {
  const run = async (sql, params = []) => (await q(sql, params)).rows;
  if (!promo) return [];
  if (promo.allProducts) return (await run(`SELECT id FROM products`)).map((r) => r.id);
  return promo.productIds || [];
}

function promoDbParams(data) {
  return [data.name, data.label, data.type, data.value, data.startsAt, data.endsAt, data.enabled, data.stackable, data.badgeColor];
}

admin.get('/promotions/history', async (c) => {
  const rows = await all(`SELECT id, promotion_id, action, snapshot, created_at FROM promotion_history ORDER BY created_at DESC, id DESC LIMIT 200`);
  return jsonRes({ history: rows.map((h) => ({ id: h.id, promotionId: h.promotion_id, action: h.action, snapshot: parseJson(h.snapshot, {}), createdAt: h.created_at })) });
});

admin.post('/promotions/preview', async (c) => {
  const body = await readJson(c);
  const data = normalizePromotion({ ...body, enabled: body.enabled !== false, name: body.name || 'Preview' });
  const [promos, site] = await Promise.all([getPromotionsWithProducts(), getSiteData({ draft: true, recordDaily: false })]);
  const now = Date.now();
  const items = buildPreview(promos, site.products, { ...body, ...data, allProducts: data.allProducts }, now);
  return jsonRes({
    items,
    affectedCount: items.filter((i) => i.applied).length,
    status: promoStatusForPreview(data, now),
  });
});

admin.get('/promotions/:id/history', async (c) => {
  const id = c.req.param('id');
  const rows = await all(`SELECT id, promotion_id, action, snapshot, created_at FROM promotion_history WHERE promotion_id = $1 ORDER BY created_at DESC, id DESC LIMIT 100`, [id]);
  return jsonRes({ history: rows.map((h) => ({ id: h.id, promotionId: h.promotion_id, action: h.action, snapshot: parseJson(h.snapshot, {}), createdAt: h.created_at })) });
});

admin.post('/promotions', async (c) => {
  const auth = authOf(c);
  const raw = await readJson(c);
  const data = normalizePromotion(raw);
  const productIds = await validatePromoProductIds(data.productIds, data.allProducts);
  const now = new Date().toISOString();
  const id = randomUUID();
  await tx(async (q) => {
    const affected = data.allProducts ? (await q(`SELECT id FROM products`)).rows.map((r) => r.id) : productIds;
    await snapshotPrices(affected, q, Date.now() - 1);
    await q(
      `INSERT INTO promotions (id, name, label, type, value, starts_at, ends_at, enabled, stackable, badge_color, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11)`,
      [id, data.name, data.label, data.type, data.value, data.startsAt, data.endsAt, data.enabled, data.stackable, data.badgeColor, now]
    );
    for (const productId of productIds) {
      await q(`INSERT INTO promotion_products (promotion_id, product_id) VALUES ($1,$2)`, [id, productId]);
    }
    await q(`INSERT INTO promotion_history (id, promotion_id, action, snapshot, created_at) VALUES ($1,$2,'created',$3::jsonb,$4)`, [
      randomUUID(),
      id,
      JSON.stringify(promotionSnapshot({ id, ...data }, productIds, data.allProducts)),
      now,
    ]);
    await snapshotPrices(affected, q, Date.now());
  });
  await audit(auth.admin, { action: 'promotion.create', entity: 'promotion', entityId: id, details: { name: data.name, type: data.type, value: data.value }, request: c.req.raw });
  return jsonRes({ promotion: await promotionById(id) }, 201);
});

admin.put('/promotions/:id', async (c) => {
  const auth = authOf(c);
  const id = c.req.param('id');
  const existing = await one(`SELECT * FROM promotions WHERE id = $1`, [id]);
  if (!existing) throw notFound('Promotion not found.');
  const priorList = await getPromotionsWithProducts();
  const prior = priorList.find((p) => p.id === id);
  const raw = await readJson(c);
  const data = normalizePromotion(raw);
  const productIds = await validatePromoProductIds(data.productIds, data.allProducts);
  const now = new Date().toISOString();
  await tx(async (q) => {
    const before = await promotionAffectedIds(prior, q);
    const after = data.allProducts ? (await q(`SELECT id FROM products`)).rows.map((r) => r.id) : productIds;
    const affected = [...new Set([...before, ...after])];
    await snapshotPrices(affected, q, Date.now() - 1);
    await q(
      `UPDATE promotions SET name=$2, label=$3, type=$4, value=$5, starts_at=$6, ends_at=$7, enabled=$8, stackable=$9, badge_color=$10, updated_at=$11 WHERE id=$1`,
      [id, ...promoDbParams(data), now]
    );
    await q(`DELETE FROM promotion_products WHERE promotion_id = $1`, [id]);
    for (const productId of productIds) {
      await q(`INSERT INTO promotion_products (promotion_id, product_id) VALUES ($1,$2)`, [id, productId]);
    }
    await q(`INSERT INTO promotion_history (id, promotion_id, action, snapshot, created_at) VALUES ($1,$2,'updated',$3::jsonb,$4)`, [
      randomUUID(),
      id,
      JSON.stringify(promotionSnapshot({ id, ...data }, productIds, data.allProducts)),
      now,
    ]);
    await snapshotPrices(affected, q, Date.now());
  });
  await audit(auth.admin, { action: 'promotion.update', entity: 'promotion', entityId: id, details: { name: data.name }, request: c.req.raw });
  return jsonRes({ promotion: await promotionById(id) });
});

admin.post('/promotions/:id/toggle', async (c) => {
  const auth = authOf(c);
  const id = c.req.param('id');
  const existing = await promotionById(id);
  if (!existing) throw notFound('Promotion not found.');
  const body = await readJson(c);
  const enabled = body.enabled === true || body.enabled === 'true';
  const now = new Date().toISOString();
  await tx(async (q) => {
    const affected = await promotionAffectedIds(existing, q);
    await snapshotPrices(affected, q, Date.now() - 1);
    await q(`UPDATE promotions SET enabled = $2, updated_at = $3 WHERE id = $1`, [id, enabled, now]);
    await q(`INSERT INTO promotion_history (id, promotion_id, action, snapshot, created_at) VALUES ($1,$2,$3,$4::jsonb,$5)`, [
      randomUUID(),
      id,
      enabled ? 'enabled' : 'disabled',
      JSON.stringify(promotionSnapshot({ ...existing, enabled }, existing.productIds, existing.allProducts)),
      now,
    ]);
    await snapshotPrices(affected, q, Date.now());
  });
  await audit(auth.admin, { action: enabled ? 'promotion.enable' : 'promotion.disable', entity: 'promotion', entityId: id, request: c.req.raw });
  return jsonRes({ promotion: await promotionById(id) });
});

admin.delete('/promotions/:id', async (c) => {
  const auth = authOf(c);
  const id = c.req.param('id');
  const existing = await promotionById(id);
  if (!existing) throw notFound('Promotion not found.');
  const now = new Date().toISOString();
  await tx(async (q) => {
    const affected = await promotionAffectedIds(existing, q);
    await snapshotPrices(affected, q, Date.now() - 1);
    await q(`UPDATE promotions SET enabled = false, updated_at = $2 WHERE id = $1`, [id, now]);
    await snapshotPrices(affected, q, Date.now());
    await q(`INSERT INTO promotion_history (id, promotion_id, action, snapshot, created_at) VALUES ($1,$2,'deleted',$3::jsonb,$4)`, [
      randomUUID(),
      id,
      JSON.stringify(promotionSnapshot(existing, existing.productIds, existing.allProducts)),
      now,
    ]);
    await q(`DELETE FROM promotions WHERE id = $1`, [id]);
  });
  await audit(auth.admin, { action: 'promotion.delete', entity: 'promotion', entityId: id, details: { name: existing.name }, request: c.req.raw });
  return jsonRes({ ok: true });
});

/* ------------------------------------------------------- pricing calculator */

admin.get('/pricing/history', async (c) => {
  const rows = await all(
    `SELECT h.id, h.product_id, p.name AS product_name, h.effective_cents, h.regular_cents, h.source, h.created_at
     FROM price_history h LEFT JOIN products p ON p.id = h.product_id
     ORDER BY h.created_at DESC, h.id DESC LIMIT 200`
  );
  return jsonRes({
    history: rows.map((r) => ({
      id: r.id,
      productId: r.product_id,
      productName: r.product_name || '',
      effectiveCents: Number(r.effective_cents) || 0,
      regularCents: Number(r.regular_cents) || 0,
      source: r.source || '',
      createdAt: r.created_at,
    })),
  });
});

admin.post('/pricing/calculate', async (c) => {
  const body = await readJson(c);
  const assumption = (await getSettingRow('calculator'))?.draft || {};
  const costs = {};
  for (const field of ['wax', 'fragrance', 'container', 'wick', 'packaging', 'flowers', 'materials', 'other']) {
    const n = Number(body.costs?.[field] ?? body[field] ?? 0);
    if (!Number.isFinite(n) || n < 0) throw badRequest('Costs must be positive numbers.');
    costs[field] = Math.round(n * 100);
  }
  const input = {
    ...costs,
    taxEnabled: body.taxEnabled === undefined ? assumption.taxEnabled !== false : Boolean(body.taxEnabled),
    taxRatePercent: body.taxRatePercent === undefined || body.taxRatePercent === '' ? Number(assumption.taxRatePercent ?? 20) : Number(body.taxRatePercent),
    profitMode: body.profitMode === 'fixed' ? 'fixed' : 'percent',
    profitPercent: body.profitPercent === undefined || body.profitPercent === '' ? Number(assumption.defaultProfitPercent ?? 60) : Number(body.profitPercent),
    profitFixedCents: Math.round((Number(body.profitFixed ?? 0) || 0) * 100),
  };
  if (!Number.isFinite(input.taxRatePercent) || input.taxRatePercent < 0 || input.taxRatePercent > 99) {
    throw badRequest('Tax rate must be between 0 and 99 percent.');
  }
  const result = calculatePrice(input, {
    taxEnabled: assumption.taxEnabled !== false,
    taxName: assumption.taxName || 'Ettevõtluskonto',
    taxRatePercent: Number(assumption.taxRatePercent ?? 20),
    taxNote: assumption.taxNote || '',
    defaultProfitPercent: Number(assumption.defaultProfitPercent ?? 60),
  });
  return jsonRes({
    result,
    assumption: {
      taxEnabled: assumption.taxEnabled !== false,
      taxName: assumption.taxName || 'Ettevõtluskonto',
      taxRatePercent: Number(assumption.taxRatePercent ?? 20),
      taxNote: assumption.taxNote || '',
      defaultProfitPercent: Number(assumption.defaultProfitPercent ?? 60),
    },
  });
});

/* -------------------------------------------------------------------- legal */

admin.get('/legal', async (c) => {
  const rows = await all(`SELECT slug, title, is_template, draft_updated_at, published_at, (draft_content = published_content) AS in_sync FROM legal_docs ORDER BY slug`);
  return jsonRes({
    docs: rows.map((r) => ({
      slug: r.slug,
      title: r.title,
      isTemplate: Boolean(r.is_template),
      draftUpdatedAt: r.draft_updated_at,
      publishedAt: r.published_at,
      hasUnpublishedChanges: !r.in_sync,
    })),
  });
});

function legalState(row) {
  return {
    slug: row.slug,
    title: row.title,
    draftContent: row.draft_content,
    publishedContent: row.published_content,
    isTemplate: Boolean(row.is_template),
    draftUpdatedAt: row.draft_updated_at,
    publishedAt: row.published_at,
    hasUnpublishedChanges: row.draft_content !== row.published_content,
  };
}

admin.get('/legal/:slug', async (c) => {
  const row = await one(`SELECT * FROM legal_docs WHERE slug = $1`, [c.req.param('slug')]);
  if (!row) throw notFound('Document not found.');
  return jsonRes({ doc: legalState(row) });
});

admin.put('/legal/:slug', async (c) => {
  const auth = authOf(c);
  const slug = c.req.param('slug');
  const row = await one(`SELECT * FROM legal_docs WHERE slug = $1`, [slug]);
  if (!row) throw notFound('Document not found.');
  const body = await readJson(c);
  const title = cleanSingleLine(body.title, 120);
  if (title.length < 2) throw badRequest('Document title is required.', { fields: { title: 'Document title is required.' } });
  const content = sanitizeRich(body.content);
  const now = new Date().toISOString();
  await getDb().then((db) =>
    db.query(`UPDATE legal_docs SET title = $2, draft_content = $3, draft_updated_at = $4 WHERE slug = $1`, [slug, title, content, now])
  );
  await audit(auth.admin, { action: 'legal.save_draft', entity: 'legal', entityId: slug, request: c.req.raw });
  const updated = await one(`SELECT * FROM legal_docs WHERE slug = $1`, [slug]);
  return jsonRes({ doc: legalState(updated) });
});

admin.post('/legal/:slug/publish', async (c) => {
  const auth = authOf(c);
  const slug = c.req.param('slug');
  const row = await one(`SELECT * FROM legal_docs WHERE slug = $1`, [slug]);
  if (!row) throw notFound('Document not found.');
  const body = await readJson(c).catch(() => ({}));
  const reviewed = body.reviewed === true;
  const now = new Date().toISOString();
  await getDb().then((db) =>
    db.query(
      `UPDATE legal_docs SET published_content = draft_content, published_at = $2,
         is_template = CASE WHEN $3::boolean THEN false ELSE is_template END WHERE slug = $1`,
      [slug, now, reviewed]
    )
  );
  await audit(auth.admin, { action: 'legal.publish', entity: 'legal', entityId: slug, details: { reviewed }, request: c.req.raw });
  const updated = await one(`SELECT * FROM legal_docs WHERE slug = $1`, [slug]);
  return jsonRes({ doc: legalState(updated) });
});

/* --------------------------------------------------------------------- FAQs */

function shapeFaq(r) {
  return {
    id: r.id,
    question: r.question,
    answer: r.answer || '',
    sort: Number(r.sort) || 0,
    published: Boolean(r.published),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

async function faqList() {
  const rows = await all(`SELECT * FROM faqs ORDER BY sort ASC, created_at ASC`);
  return rows.map(shapeFaq);
}

admin.get('/faqs', async (c) => {
  return jsonRes({ faqs: await faqList() });
});

function faqInput(body, existing = {}) {
  const question = cleanSingleLine(body.question ?? existing.question, 300);
  const answer = cleanText(body.answer ?? existing.answer ?? '', 5000);
  const published = (body.published ?? existing.published) === true;
  const fields = {};
  if (question.length < 3) fields.question = 'Enter a question (at least 3 characters).';
  if (published && answer.trim().length < 2) fields.answer = 'Write an answer before publishing this question.';
  if (Object.keys(fields).length) throw badRequest('Please check the highlighted fields.', { fields });
  return { question, answer, published: published && answer.trim().length >= 2 };
}

admin.post('/faqs', async (c) => {
  const auth = authOf(c);
  const input = faqInput(await readJson(c));
  const id = randomUUID();
  const now = new Date().toISOString();
  const maxRow = await one(`SELECT COALESCE(MAX(sort), 0)::int AS m FROM faqs`);
  await getDb().then((db) =>
    db.query(`INSERT INTO faqs (id, question, answer, sort, published, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$6)`, [
      id,
      input.question,
      input.answer,
      Number(maxRow?.m || 0) + 1,
      input.published,
      now,
    ])
  );
  await audit(auth.admin, { action: 'faq.create', entity: 'faq', entityId: id, request: c.req.raw });
  const row = await one(`SELECT * FROM faqs WHERE id = $1`, [id]);
  return jsonRes({ faq: shapeFaq(row) }, 201);
});

admin.post('/faqs/reorder', async (c) => {
  const auth = authOf(c);
  const body = await readJson(c);
  if (!Array.isArray(body.ids) || !body.ids.every((id) => typeof id === 'string')) throw badRequest('Expected an ordered list of FAQ ids.');
  const ids = [...new Set(body.ids)];
  await tx(async (q) => {
    for (let i = 0; i < ids.length; i += 1) {
      await q(`UPDATE faqs SET sort = $2, updated_at = $3 WHERE id = $1`, [ids[i], i + 1, new Date().toISOString()]);
    }
  });
  await audit(auth.admin, { action: 'faq.reorder', entity: 'faq', request: c.req.raw });
  return jsonRes({ faqs: await faqList() });
});

admin.put('/faqs/:id', async (c) => {
  const auth = authOf(c);
  const id = c.req.param('id');
  const existing = await one(`SELECT * FROM faqs WHERE id = $1`, [id]);
  if (!existing) throw notFound('Question not found.');
  const input = faqInput(await readJson(c), {
    question: existing.question,
    answer: existing.answer,
    published: Boolean(existing.published),
  });
  const now = new Date().toISOString();
  await getDb().then((db) =>
    db.query(`UPDATE faqs SET question = $2, answer = $3, published = $4, updated_at = $5 WHERE id = $1`, [id, input.question, input.answer, input.published, now])
  );
  await audit(auth.admin, { action: 'faq.update', entity: 'faq', entityId: id, request: c.req.raw });
  const row = await one(`SELECT * FROM faqs WHERE id = $1`, [id]);
  return jsonRes({ faq: shapeFaq(row) });
});

admin.delete('/faqs/:id', async (c) => {
  const auth = authOf(c);
  const id = c.req.param('id');
  const existing = await one(`SELECT id, question FROM faqs WHERE id = $1`, [id]);
  if (!existing) throw notFound('Question not found.');
  await getDb().then((db) => db.query(`DELETE FROM faqs WHERE id = $1`, [id]));
  await audit(auth.admin, { action: 'faq.delete', entity: 'faq', entityId: id, request: c.req.raw });
  return jsonRes({ ok: true });
});

/* ------------------------------------------------------------------ safety */

admin.get('/safety', async (c) => {
  return jsonRes(await getSafetyState());
});

function parseDocDate(value) {
  const date = cleanSingleLine(value, 10);
  if (!date) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(`${date}T00:00:00Z`).getTime())) {
    throw badRequest('Document date must look like YYYY-MM-DD, or be left empty.');
  }
  return date;
}

async function validateProductId(value) {
  if (!value) return null;
  const id = cleanSingleLine(value, 80);
  if (!id) return null;
  const row = await one(`SELECT id FROM products WHERE id = $1`, [id]);
  if (!row) throw badRequest('The selected product no longer exists.');
  return id;
}

admin.post('/safety/docs', async (c) => {
  const auth = authOf(c);
  const form = await readForm(c);
  const title = cleanSingleLine(formText(form, 'title', 160), 160);
  if (title.length < 2) throw badRequest('Document title is required.', { fields: { title: 'Document title is required.' } });
  const scopeRaw = formText(form, 'scope', 30);
  const scope = SAFETY_SCOPES.some((s) => s.value === scopeRaw) ? scopeRaw : 'other';
  const productId = await validateProductId(formText(form, 'productId', 80));
  const supplier = cleanSingleLine(formText(form, 'supplier', 160), 160);
  const docDate = parseDocDate(formText(form, 'docDate', 10));
  const notes = cleanText(formText(form, 'notes', 1000), 1000);
  const file = await formFile(form, 'file');
  let saved = null;
  const id = randomUUID();
  const now = new Date().toISOString();
  if (file) saved = await saveSafetyFile({ buffer: file.buffer, originalName: file.name, mime: '' });
  try {
    await getDb().then((db) =>
      db.query(
        `INSERT INTO safety_docs (id, title, scope, product_id, supplier, doc_date, notes, media_id, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9)`,
        [id, title, scope, productId, supplier, docDate, notes, saved?.id || null, now]
      )
    );
  } catch (error) {
    if (saved) await getDb().then((db) => db.query(`DELETE FROM safety_files WHERE id = $1`, [saved.id])).catch(() => null);
    throw error;
  }
  await audit(auth.admin, { action: 'safety.doc.create', entity: 'safety_doc', entityId: id, details: { title, scope }, request: c.req.raw });
  const state = await getSafetyState();
  return jsonRes({ doc: state.docs.find((d) => d.id === id), safety: state }, 201);
});

admin.put('/safety/docs/:id', async (c) => {
  const auth = authOf(c);
  const id = c.req.param('id');
  const existing = await one(`SELECT * FROM safety_docs WHERE id = $1`, [id]);
  if (!existing) throw notFound('Safety document not found.');
  const form = await readForm(c);
  const title = cleanSingleLine(formText(form, 'title', 160), 160);
  if (title.length < 2) throw badRequest('Document title is required.', { fields: { title: 'Document title is required.' } });
  const scopeRaw = formText(form, 'scope', 30);
  const scope = SAFETY_SCOPES.some((s) => s.value === scopeRaw) ? scopeRaw : 'other';
  const productId = await validateProductId(formText(form, 'productId', 80));
  const supplier = cleanSingleLine(formText(form, 'supplier', 160), 160);
  const docDate = parseDocDate(formText(form, 'docDate', 10));
  const notes = cleanText(formText(form, 'notes', 1000), 1000);
  const file = await formFile(form, 'file');
  const removeFile = formText(form, 'removeFile', 5) === '1';
  let newFile = null;
  if (file) newFile = await saveSafetyFile({ buffer: file.buffer, originalName: file.name, mime: '' });
  const oldFileId = existing.media_id || null;
  const nextFileId = newFile ? newFile.id : removeFile ? null : oldFileId;
  try {
    await getDb().then((db) =>
      db.query(
        `UPDATE safety_docs SET title=$2, scope=$3, product_id=$4, supplier=$5, doc_date=$6, notes=$7, media_id=$8, updated_at=$9 WHERE id=$1`,
        [id, title, scope, productId, supplier, docDate, notes, nextFileId, new Date().toISOString()]
      )
    );
  } catch (error) {
    if (newFile) await getDb().then((db) => db.query(`DELETE FROM safety_files WHERE id = $1`, [newFile.id])).catch(() => null);
    throw error;
  }
  if ((newFile || removeFile) && oldFileId) {
    await getDb().then((db) => db.query(`DELETE FROM safety_files WHERE id = $1`, [oldFileId])).catch(() => null);
  }
  await audit(auth.admin, { action: 'safety.doc.update', entity: 'safety_doc', entityId: id, details: { title }, request: c.req.raw });
  const state = await getSafetyState();
  return jsonRes({ doc: state.docs.find((d) => d.id === id), safety: state });
});

admin.delete('/safety/docs/:id', async (c) => {
  const auth = authOf(c);
  const id = c.req.param('id');
  const existing = await one(`SELECT * FROM safety_docs WHERE id = $1`, [id]);
  if (!existing) throw notFound('Safety document not found.');
  await tx(async (q) => {
    await q(`DELETE FROM safety_docs WHERE id = $1`, [id]);
    if (existing.media_id) await q(`DELETE FROM safety_files WHERE id = $1`, [existing.media_id]);
  });
  await audit(auth.admin, { action: 'safety.doc.delete', entity: 'safety_doc', entityId: id, request: c.req.raw });
  return jsonRes({ ok: true, safety: await getSafetyState() });
});

function safetyLabelInput(form) {
  const input = {
    productId: formText(form, 'productId', 80),
    candleName: cleanSingleLine(formText(form, 'candleName', 160), 160),
    fragrance: cleanSingleLine(formText(form, 'fragrance', 160), 160),
    supplierInfo: cleanText(formText(form, 'supplierInfo', 400), 400),
    hazardClassification: cleanText(formText(form, 'hazardClassification', 600), 600),
    hazardStatements: cleanText(formText(form, 'hazardStatements', 1000), 1000),
    precautionaryStatements: cleanText(formText(form, 'precautionaryStatements', 1200), 1200),
    allergens: cleanText(formText(form, 'allergens', 600), 600),
    fireInstructions: cleanText(formText(form, 'fireInstructions', 800), 800),
    reviewed: ['1', 'true', 'on', 'yes'].includes(formText(form, 'reviewed', 8).toLowerCase()),
    reviewNotes: cleanText(formText(form, 'reviewNotes', 1000), 1000),
  };
  let pictograms = [];
  const rawPictograms = formText(form, 'pictograms', 4000);
  if (rawPictograms) {
    try {
      const parsed = JSON.parse(rawPictograms);
      if (Array.isArray(parsed)) pictograms = [...new Set(parsed.filter((p) => PICTOGRAM_CODES.has(p)))];
    } catch {
      throw badRequest('Pictograms could not be read.');
    }
  }
  input.pictograms = pictograms;
  return input;
}

admin.post('/safety/labels', async (c) => {
  const auth = authOf(c);
  const form = await readForm(c);
  const input = safetyLabelInput(form);
  if (!input.candleName && !input.productId) throw badRequest('Add the candle / product name or link a product.', { fields: { candleName: 'Add the candle name or link a product.' } });
  const productId = await validateProductId(input.productId);
  const file = await formFile(form, 'label');
  const saved = file ? await saveSafetyFile({ buffer: file.buffer, originalName: file.name, mime: '' }) : null;
  const id = randomUUID();
  const now = new Date().toISOString();
  try {
    await getDb().then((db) =>
      db.query(
        `INSERT INTO safety_labels (id, product_id, candle_name, fragrance, supplier_info, hazard_classification, hazard_statements,
           precautionary_statements, allergens, pictograms, fire_instructions, label_media_id, reviewed, review_notes, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,$15,$15)`,
        [
          id,
          productId,
          input.candleName,
          input.fragrance,
          input.supplierInfo,
          input.hazardClassification,
          input.hazardStatements,
          input.precautionaryStatements,
          input.allergens,
          JSON.stringify(input.pictograms),
          input.fireInstructions,
          saved?.id || null,
          input.reviewed,
          input.reviewNotes,
          now,
        ]
      )
    );
  } catch (error) {
    if (saved) await getDb().then((db) => db.query(`DELETE FROM safety_files WHERE id = $1`, [saved.id])).catch(() => null);
    throw error;
  }
  await audit(auth.admin, { action: 'safety.label.create', entity: 'safety_label', entityId: id, request: c.req.raw });
  const state = await getSafetyState();
  return jsonRes({ label: state.labels.find((l) => l.id === id), safety: state }, 201);
});

admin.put('/safety/labels/:id', async (c) => {
  const auth = authOf(c);
  const id = c.req.param('id');
  const existing = await one(`SELECT * FROM safety_labels WHERE id = $1`, [id]);
  if (!existing) throw notFound('Safety label not found.');
  const form = await readForm(c);
  const input = safetyLabelInput(form);
  if (!input.candleName && !input.productId) throw badRequest('Add the candle / product name or link a product.', { fields: { candleName: 'Add the candle name or link a product.' } });
  const productId = await validateProductId(input.productId);
  const file = await formFile(form, 'label');
  const removeFile = formText(form, 'removeFile', 5) === '1';
  const saved = file ? await saveSafetyFile({ buffer: file.buffer, originalName: file.name, mime: '' }) : null;
  const oldFileId = existing.label_media_id || null;
  const nextFileId = saved ? saved.id : removeFile ? null : oldFileId;
  try {
    await getDb().then((db) =>
      db.query(
        `UPDATE safety_labels SET product_id=$2, candle_name=$3, fragrance=$4, supplier_info=$5, hazard_classification=$6, hazard_statements=$7,
           precautionary_statements=$8, allergens=$9, pictograms=$10::jsonb, fire_instructions=$11, label_media_id=$12, reviewed=$13, review_notes=$14, updated_at=$15
         WHERE id=$1`,
        [
          id,
          productId,
          input.candleName,
          input.fragrance,
          input.supplierInfo,
          input.hazardClassification,
          input.hazardStatements,
          input.precautionaryStatements,
          input.allergens,
          JSON.stringify(input.pictograms),
          input.fireInstructions,
          nextFileId,
          input.reviewed,
          input.reviewNotes,
          new Date().toISOString(),
        ]
      )
    );
  } catch (error) {
    if (saved) await getDb().then((db) => db.query(`DELETE FROM safety_files WHERE id = $1`, [saved.id])).catch(() => null);
    throw error;
  }
  if ((saved || removeFile) && oldFileId) {
    await getDb().then((db) => db.query(`DELETE FROM safety_files WHERE id = $1`, [oldFileId])).catch(() => null);
  }
  await audit(auth.admin, { action: 'safety.label.update', entity: 'safety_label', entityId: id, request: c.req.raw });
  const state = await getSafetyState();
  return jsonRes({ label: state.labels.find((l) => l.id === id), safety: state });
});

admin.delete('/safety/labels/:id', async (c) => {
  const auth = authOf(c);
  const id = c.req.param('id');
  const existing = await one(`SELECT * FROM safety_labels WHERE id = $1`, [id]);
  if (!existing) throw notFound('Safety label not found.');
  await tx(async (q) => {
    await q(`DELETE FROM safety_labels WHERE id = $1`, [id]);
    if (existing.label_media_id) await q(`DELETE FROM safety_files WHERE id = $1`, [existing.label_media_id]);
  });
  await audit(auth.admin, { action: 'safety.label.delete', entity: 'safety_label', entityId: id, request: c.req.raw });
  return jsonRes({ ok: true, safety: await getSafetyState() });
});

function fileResponse(c, row, fallbackMime) {
  const bytes = Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data);
  const name = String(row.filename || 'document').replace(/["\\\r\n]/g, '');
  return new Response(bytes, {
    status: 200,
    headers: {
      'Content-Type': row.mime || fallbackMime,
      'Content-Length': String(bytes.length),
      'Content-Disposition': `inline; filename="${name}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
}

admin.get('/safety/docs/:id/file', async (c) => {
  const doc = await one(`SELECT media_id FROM safety_docs WHERE id = $1`, [c.req.param('id')]);
  if (!doc?.media_id) throw notFound('File not found.');
  const file = await getSafetyFile(doc.media_id);
  if (!file) throw notFound('File not found.');
  return fileResponse(c, file, 'application/pdf');
});

admin.get('/safety/labels/:id/file', async (c) => {
  const label = await one(`SELECT label_media_id FROM safety_labels WHERE id = $1`, [c.req.param('id')]);
  if (!label?.label_media_id) throw notFound('File not found.');
  const file = await getSafetyFile(label.label_media_id);
  if (!file) throw notFound('File not found.');
  return fileResponse(c, file, 'image/png');
});

app.route('/api/admin', admin);

/* ====================================================================== */
/*  Public server-rendered pages                                           */
/* ====================================================================== */

const PUBLIC_CACHE = 'public, max-age=0, must-revalidate';

function previewStatusResponse() {
  return htmlRes(
    `<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><meta name="robots" content="noindex, nofollow" /><title>Preview requires sign-in — MercyAmoure</title><link rel="stylesheet" href="/theme.css" /><link rel="stylesheet" href="${(config._assets?.css || [])[0] || ''}" /></head><body class="page-404"><main class="status-page"><div class="container"><div class="status-page__inner"><p class="eyebrow">Admin preview</p><h1>Please <em>sign in</em> first.</h1><p class="lede">Website previews show unpublished drafts, so they are only available to signed-in administrators.</p><div class="status-page__actions"><a class="btn btn--primary" href="/admin#/login">Go to admin sign-in</a><a class="btn btn--outline" href="/">Back to the website</a></div></div></div></main></body></html>`,
    401
  );
}

async function renderPageResponse(c, { target, slug = '', draft = false }) {
  const request = c.req.raw;
  const data = await getSiteData({ draft, recordDaily: !draft });
  const website = data.website;
  const cache = draft ? 'no-store' : PUBLIC_CACHE;

  if (!draft && website.status === 'maintenance' && website.homepageVisible !== 'hidden-maintenance') {
    return htmlRes(renderMaintenance(data, request), 503, cache);
  }

  let html = '';
  let status = 200;
  switch (target) {
    case 'home':
      html = renderHome(data, request);
      break;
    case 'shop':
      html = renderShop(data, request);
      break;
    case 'about':
      html = renderAbout(data, request);
      break;
    case 'contact':
      html = renderContact(data, request);
      break;
    case 'faq':
      html = renderFaq(data, request);
      break;
    case 'delivery':
      html = renderDelivery(data, request);
      break;
    case 'legal': {
      const doc = data.legal?.[slug];
      if (!doc) {
        status = 404;
        html = renderNotFound(data, request);
      } else {
        html = renderLegal(data, request, slug);
      }
      break;
    }
    default:
      status = 404;
      html = renderNotFound(data, request);
  }
  if (draft) {
    // Draft previews are rendered inside the admin dashboard's same-origin iframe.
    const secure = isSecureRequest(request) || config.production;
    return htmlRes(html, status, cache, {
      'Content-Security-Policy': pageCsp(secure, { frameAncestors: "'self'" }),
      'X-Frame-Options': 'SAMEORIGIN',
    });
  }
  return htmlRes(html, status, cache);
}

app.get('/', (c) => renderPageResponse(c, { target: 'home' }));
app.get('/index.html', (c) => renderPageResponse(c, { target: 'home' }));
app.get('/shop.html', (c) => renderPageResponse(c, { target: 'shop' }));
app.get('/about.html', (c) => renderPageResponse(c, { target: 'about' }));
app.get('/contact.html', (c) => renderPageResponse(c, { target: 'contact' }));
app.get('/faq.html', (c) => renderPageResponse(c, { target: 'faq' }));
app.get('/delivery.html', (c) => renderPageResponse(c, { target: 'delivery' }));

const LEGAL_SLUGS = ['privacy', 'terms', 'cookies', 'delivery-policy', 'returns'];

app.get('/:file', async (c, next) => {
  const file = c.req.param('file');
  if (/^[a-z0-9-]+\.html$/.test(file)) {
    const slug = file.replace(/\.html$/, '');
    // Custom legal documents (if any were added) are also served.
    const rows = await all(`SELECT slug FROM legal_docs`);
    if (rows.some((r) => r.slug === slug)) return renderPageResponse(c, { target: 'legal', slug });
    return renderPageResponse(c, { target: 'notfound' });
  }
  return next();
});

app.get('/preview/:target', async (c) => {
  const request = c.req.raw;
  const auth = await getAuth(request);
  if (!auth) return previewStatusResponse();
  const target = String(c.req.param('target') || '').toLowerCase();
  if (['home', 'shop', 'about', 'contact', 'faq', 'delivery'].includes(target)) {
    return renderPageResponse(c, { target, draft: true });
  }
  if (/^[a-z0-9-]{1,40}$/.test(target)) {
    const row = await one(`SELECT slug FROM legal_docs WHERE slug = $1`, [target]);
    if (row) return renderPageResponse(c, { target: 'legal', slug: target, draft: true });
  }
  return renderPageResponse(c, { target: 'notfound', draft: true });
});

app.get('/theme.css', async (c) => {
  const data = await getSiteData({ draft: false, recordDaily: false });
  return new Response(renderThemeCss(data), {
    status: 200,
    headers: { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': PUBLIC_CACHE },
  });
});

app.get('/sitemap.xml', async (c) => {
  const data = await getSiteData({ draft: false, recordDaily: false });
  return new Response(renderSitemap(data, c.req.raw), {
    status: 200,
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': PUBLIC_CACHE },
  });
});

app.get('/robots.txt', async (c) => {
  const data = await getSiteData({ draft: false, recordDaily: false });
  return new Response(renderRobots(data, c.req.raw), {
    status: 200,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': PUBLIC_CACHE },
  });
});

app.get('/__notfound__', async (c) => renderPageResponse(c, { target: 'notfound' }));

app.notFound(async (c) => {
  const pathname = new URL(c.req.raw.url).pathname;
  if (pathname.startsWith('/api/')) return jsonRes({ error: 'Not found.' }, 404);
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
  return renderPageResponse(c, { target: 'notfound' });
});

app.onError((error, c) => {
  const pathname = new URL(c.req.raw.url).pathname;
  const isApi = pathname.startsWith('/api/');
  if (error instanceof HttpError || typeof error?.status === 'number') {
    const status = Number(error.status) || 400;
    const extra = error.extra || {};
    const headers = {};
    if (extra.retryAfter) headers['Retry-After'] = String(extra.retryAfter);
    const payload = { error: error.message || 'Request could not be completed.' };
    if (extra.fields) payload.fields = extra.fields;
    if (extra.usages) payload.usages = extra.usages;
    if (extra.inUse) payload.inUse = true;
    if (extra.productCount !== undefined) payload.productCount = extra.productCount;
    if (isApi) return jsonRes(payload, status, headers);
    return htmlRes(`<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="robots" content="noindex" /><title>${status}</title></head><body><h1>${status}</h1><p>${String(payload.error).replace(/[<>&]/g, '')}</p></body></html>`, status);
  }
  console.error(`[error] ${c.req.method} ${pathname}:`, error?.message || error);
  if (isDbNotConfigured(error)) {
    if (isApi) return jsonRes({ error: 'The content database is not configured yet.', code: 'DB_NOT_CONFIGURED' }, 503);
    return htmlRes(
      `<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><meta name="robots" content="noindex" /><title>MercyAmoure — setup required</title><style>body{font-family:Georgia,serif;background:#fbf6f1;color:#2b1f22;margin:0;display:grid;min-height:100vh;place-items:center;padding:24px}main{max-width:560px}h1{font-size:2.2rem;font-weight:400;margin:0 0 12px}p{line-height:1.7;color:#4d3b40}</style></head><body><main><h1>MercyAmoure is getting ready.</h1><p>The website is being prepared and will be back shortly.</p></main></body></html>`,
      503,
      'no-store'
    );
  }
  if (isApi) return jsonRes({ error: 'Something went wrong on our side. Please try again.' }, 500);
  return htmlRes(
    `<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><meta name="robots" content="noindex" /><title>MercyAmoure — something went wrong</title><style>body{font-family:Georgia,serif;background:#fbf6f1;color:#2b1f22;margin:0;display:grid;min-height:100vh;place-items:center;padding:24px}main{max-width:560px}h1{font-size:2.2rem;font-weight:400;margin:0 0 12px}p{line-height:1.7;color:#4d3b40}</style></head><body><main><h1>Something went wrong.</h1><p>Please try again in a moment. If it keeps happening, come back a little later.</p></main></body></html>`,
    500,
    'no-store'
  );
});

export { app };
export default app;
