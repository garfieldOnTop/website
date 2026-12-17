import { createHash, randomBytes, randomUUID, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { config } from './config.js';
import { all, getDb, hashIp, one, tx } from './db.js';

const scrypt = promisify(scryptCb);
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 64;

export const SESSION_COOKIE = 'ma_admin_session';

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const derived = await scrypt(password, salt, KEY_LEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64')}$${derived.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
  try {
    const parts = String(stored || '').split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const N = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    if (N !== SCRYPT_N || r !== SCRYPT_R || p !== SCRYPT_P) return false;
    const salt = Buffer.from(parts[4], 'base64');
    const expected = Buffer.from(parts[5], 'base64');
    const derived = await scrypt(password, salt, expected.length, { N, r, p, maxmem: 64 * 1024 * 1024 });
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function validatePassword(password, email = '') {
  const value = String(password || '');
  if (value.length < 12) return 'Password must be at least 12 characters long.';
  if (value.length > 200) return 'Password is too long.';
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) return 'Password must contain at least one letter and one number.';
  if (email && value.toLowerCase().includes(String(email).toLowerCase().split('@')[0])) {
    return 'Password must not contain your email name.';
  }
  const weak = new Set(['password1234', 'qwertyuiop12', '123456789012', 'mercyamoure123', 'admin12345678']);
  if (weak.has(value.toLowerCase())) return 'Choose a less common password.';
  return '';
}

export function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase().slice(0, 254);
}

export function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function isSecureRequest(request) {
  const forwarded = request.headers.get('x-forwarded-proto');
  if (forwarded && forwarded.split(',')[0].trim() === 'https') return true;
  if (config.siteUrl.startsWith('https://')) return true;
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return config.production;
  }
}

export function sessionCookie(request, token, maxAgeSeconds) {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (isSecureRequest(request)) parts.push('Secure');
  return parts.join('; ');
}

export function clearSessionCookie(request) {
  return sessionCookie(request, '', 0);
}

export function requestOrigin(request) {
  const forwardedHost = request.headers.get('x-forwarded-host');
  const host = (forwardedHost ? forwardedHost.split(',')[0].trim() : request.headers.get('host') || '') || 'localhost';
  const forwardedProto = request.headers.get('x-forwarded-proto');
  let proto = forwardedProto ? forwardedProto.split(',')[0].trim() : '';
  if (!proto) {
    try {
      proto = new URL(request.url).protocol.replace(':', '');
    } catch {
      proto = 'http';
    }
  }
  return `${proto}://${host}`;
}

export function sameOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin) return true; // non-browser clients / same-origin navigations may omit Origin
  try {
    return new URL(origin).origin === new URL(requestOrigin(request)).origin;
  } catch {
    return false;
  }
}

export function clientIp(request) {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim().slice(0, 80);
  return request.headers.get('x-real-ip') || request.headers.get('cf-connecting-ip') || 'unknown';
}

export async function createSession(adminId, request) {
  const token = randomBytes(32).toString('base64url');
  const csrf = randomBytes(24).toString('base64url');
  const now = Date.now();
  const expiresAt = new Date(now + config.sessionHours * 3600 * 1000).toISOString();
  const ip = hashIp(clientIp(request));
  const ua = String(request.headers.get('user-agent') || '').slice(0, 300);
  await tx(async (q) => {
    await q(`DELETE FROM sessions WHERE expires_at < $1`, [new Date(now).toISOString()]);
    await q(
      `INSERT INTO sessions (id, admin_id, token_hash, csrf_token, created_at, expires_at, last_seen_at, ip_hash, user_agent)
       VALUES ($1,$2,$3,$4,$5,$6,$5,$7,$8)`,
      [randomUUID(), adminId, sha256(token), csrf, new Date(now).toISOString(), expiresAt, ip, ua]
    );
    // Keep at most 20 active sessions per administrator.
    await q(
      `DELETE FROM sessions WHERE admin_id = $1 AND id NOT IN (
         SELECT id FROM sessions WHERE admin_id = $1 ORDER BY created_at DESC LIMIT 20
       )`,
      [adminId]
    );
  });
  return { token, csrf, expiresAt, maxAge: config.sessionHours * 3600 };
}

export async function getAuth(request) {
  const cookies = parseCookies(request.headers.get('cookie'));
  const token = cookies[SESSION_COOKIE];
  if (!token || token.length < 20) return null;
  const row = await one(
    `SELECT s.id AS session_id, s.csrf_token, s.expires_at, s.created_at, s.ip_hash, s.user_agent,
            a.id AS admin_id, a.email, a.password_hash
     FROM sessions s JOIN admins a ON a.id = s.admin_id
     WHERE s.token_hash = $1`,
    [sha256(token)]
  );
  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await getDb().then((db) => db.query(`DELETE FROM sessions WHERE id = $1`, [row.session_id]));
    return null;
  }
  return {
    sessionId: row.session_id,
    csrf: row.csrf_token,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    admin: { id: row.admin_id, email: row.email },
    token,
  };
}

/** True when the state-changing request carries the session's CSRF token and a same-origin Origin. */
export function csrfValid(request, auth) {
  if (!sameOrigin(request)) return false;
  const header = request.headers.get('x-csrf-token') || '';
  const a = Buffer.from(header);
  const b = Buffer.from(auth.csrf || '');
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
}

/** Removes expired sessions and returns the number of admins (used for first-run setup). */
export async function adminCount() {
  const row = await one(`SELECT count(*)::int AS c FROM admins`);
  return Number(row?.c || 0);
}

export async function listSessions(adminId, currentSessionId) {
  const rows = await all(
    `SELECT id, created_at, expires_at, last_seen_at, ip_hash, user_agent FROM sessions WHERE admin_id = $1 ORDER BY created_at DESC`,
    [adminId]
  );
  return rows.map((row) => ({
    id: row.id,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    lastSeen: row.last_seen_at,
    current: row.id === currentSessionId,
    userAgent: row.user_agent || '',
  }));
}

/** DB-backed fixed-window rate limiter. Works across serverless instances. */
export async function consumeRate(key, max, windowMs, blockMs = windowMs) {
  return tx(async (q) => {
    const now = Date.now();
    const { rows } = await q(`SELECT count, window_start, blocked_until FROM rate_limits WHERE key = $1`, [key]);
    const row = rows[0];
    if (row && Number(row.blocked_until) > now) {
      return { allowed: false, retryAfter: Math.ceil((Number(row.blocked_until) - now) / 1000) };
    }
    let count = 1;
    let windowStart = now;
    if (row && now - Number(row.window_start) < windowMs) {
      count = Number(row.count) + 1;
      windowStart = Number(row.window_start);
    }
    let blockedUntil = 0;
    if (count > max) blockedUntil = now + blockMs;
    await q(
      `INSERT INTO rate_limits (key, count, window_start, blocked_until) VALUES ($1,$2,$3,$4)
       ON CONFLICT (key) DO UPDATE SET count = EXCLUDED.count, window_start = EXCLUDED.window_start, blocked_until = EXCLUDED.blocked_until`,
      [key, count, windowStart, blockedUntil]
    );
    if (blockedUntil) return { allowed: false, retryAfter: Math.ceil(blockMs / 1000) };
    return { allowed: true, remaining: Math.max(0, max - count) };
  });
}

export async function resetRate(key) {
  await getDb().then((db) => db.query(`DELETE FROM rate_limits WHERE key = $1`, [key]));
}

export async function audit(admin, { action, entity = '', entityId = '', details = {}, request }) {
  try {
    const ip = request ? hashIp(clientIp(request)) : '';
    await getDb().then((db) =>
      db.query(
        `INSERT INTO audit_logs (id, admin_id, admin_email, action, entity, entity_id, details, ip_hash, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9)`,
        [randomUUID(), admin?.id || null, admin?.email || 'system', action, entity, entityId, JSON.stringify(details || {}), ip, new Date().toISOString()]
      )
    );
  } catch (error) {
    console.error('[audit] failed to record entry:', error.message);
  }
}
