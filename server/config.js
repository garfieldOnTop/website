import fs from 'node:fs';
import path from 'node:path';

/** Minimal .env loader for local development (never overrides real env vars). */
function loadDotEnv(root) {
  // .env.local wins over .env, matching the Neon CLI's env file convention.
  for (const name of ['.env.local', '.env']) {
    const file = path.join(root, name);
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq < 1) continue;
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = value;
    }
  }
}

export const ROOT = process.cwd();
loadDotEnv(ROOT);

const num = (value, fallback) => {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const config = {
  get isVercel() {
    return process.env.VERCEL === '1' || process.env.VERCEL === 'true';
  },
  get production() {
    return process.env.NODE_ENV === 'production' || this.isVercel;
  },
  get port() {
    return num(process.env.PORT, 3000);
  },
  get databaseUrl() {
    return (process.env.DATABASE_URL || '').trim();
  },
  get databaseSsl() {
    return (process.env.DATABASE_SSL || '').trim().toLowerCase();
  },
  get dataDir() {
    return path.resolve(ROOT, process.env.DATA_DIR || '.data');
  },
  get pgliteDir() {
    return path.join(this.dataDir, 'pglite');
  },
  get setupToken() {
    return (process.env.SETUP_TOKEN || '').trim();
  },
  get siteUrl() {
    return (process.env.SITE_URL || '').trim().replace(/\/+$/, '');
  },
  get sessionHours() {
    return Math.min(24, Math.max(1, num(process.env.SESSION_HOURS, 12)));
  },
  get distDir() {
    return path.resolve(ROOT, 'dist');
  },
  get publicDir() {
    return path.resolve(ROOT, 'public');
  },
  // Newsletter delivery via Resend. All optional: without both values the
  // admin composer stays readable but sending is disabled.
  get resendApiKey() {
    return (process.env.RESEND_API_KEY || '').trim();
  },
  get mailFrom() {
    return (process.env.MAIL_FROM || '').trim();
  },
  get mailReplyTo() {
    return (process.env.MAIL_REPLY_TO || '').trim();
  },
};
