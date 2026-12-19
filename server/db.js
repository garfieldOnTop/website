import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { config } from './config.js';
import { SCHEMA_SQL } from './schema.js';
import {
  DEFAULT_WEBSITE,
  DEFAULT_BUSINESS,
  DEFAULT_DELIVERY,
  DEFAULT_CHECKOUT,
  DEFAULT_CALCULATOR,
  DEFAULT_HOMEPAGE,
  DEFAULT_ABOUT,
  DEFAULT_CONTACT,
  DEFAULT_LEGAL,
  SEED_FAQS,
  SEED_CATEGORIES,
  SEED_MEDIA,
  SEED_PRODUCTS,
} from './defaults.js';

const qident = (s) => `"${String(s).replaceAll('"', '""')}"`;

/** Very small migration helper used only for additive column changes on old databases. */
async function ensureColumns(tx) {
  const add = async (table, column, ddl) => {
    await tx(`ALTER TABLE ${qident(table)} ADD COLUMN IF NOT EXISTS ${qident(column)} ${ddl}`);
  };
  await add('media', 'section', "text NOT NULL DEFAULT ''");
  await add('products', 'sale_price_cents', 'integer');
  await add('messages', 'read_at', 'timestamptz');
  await add('newsletter_subscribers', 'unsubscribe_token', 'text');
  await add('newsletter_subscribers', 'unsubscribed_at', 'timestamptz');
  // Every subscriber needs an unguessable token so each newsletter email can
  // carry its own one-click unsubscribe link. Backfill rows from older installs.
  const { rows: missing } = await tx(`SELECT id FROM newsletter_subscribers WHERE unsubscribe_token IS NULL OR unsubscribe_token = ''`);
  for (const row of missing) {
    await tx(`UPDATE newsletter_subscribers SET unsubscribe_token = $2 WHERE id = $1`, [
      row.id,
      randomBytes(24).toString('base64url'),
    ]);
  }
  await tx(`CREATE UNIQUE INDEX IF NOT EXISTS newsletter_unsubscribe_token_idx ON newsletter_subscribers(unsubscribe_token)`);
}

async function seed(tx) {
  const now = new Date().toISOString();
  const putSetting = (key, value) =>
    tx(
      `INSERT INTO settings (key, draft, published, updated_at, published_at) VALUES ($1, $2::jsonb, $2::jsonb, $3, $3)`,
      [key, JSON.stringify(value), now]
    );
  await putSetting('website', DEFAULT_WEBSITE);
  await putSetting('business', DEFAULT_BUSINESS);
  await putSetting('delivery', DEFAULT_DELIVERY);
  await putSetting('checkout', DEFAULT_CHECKOUT);
  await putSetting('calculator', DEFAULT_CALCULATOR);

  const putBlock = (key, value) =>
    tx(
      `INSERT INTO content_blocks (key, draft, published, updated_at, published_at) VALUES ($1, $2::jsonb, $2::jsonb, $3, $3)`,
      [key, JSON.stringify(value), now]
    );
  await putBlock('homepage', DEFAULT_HOMEPAGE);
  await putBlock('about', DEFAULT_ABOUT);
  await putBlock('contact', DEFAULT_CONTACT);

  for (const category of SEED_CATEGORIES) {
    await tx(
      `INSERT INTO categories (id, name, slug, description, sort, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$6)`,
      [category.id, category.name, category.slug, category.description, category.sort, now]
    );
  }

  for (const item of SEED_MEDIA) {
    await tx(
      `INSERT INTO media (id, filename, original_name, title, alt, section, mime, width, height, size, storage, url, data, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,'image/webp',$7,$8,$9,'static',$10,NULL,$11,$11)`,
      [item.id, item.file, item.file, item.title, item.alt, item.section, item.width, item.height, item.size, `/assets/img/${item.file}`, now]
    );
  }

  for (const product of SEED_PRODUCTS) {
    await tx(
      `INSERT INTO products (id, name, slug, description, notes, price_cents, sale_price_cents, category_id, image_id, featured, bestseller, status, availability, variations, sort, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,NULL,$7,$8,$9,$10,'published','',$11::jsonb,$12,$13,$13)`,
      [
        product.id,
        product.name,
        product.id,
        product.description,
        product.notes,
        product.price_cents,
        product.category_id,
        product.image_id,
        product.featured,
        product.bestseller,
        JSON.stringify([]),
        product.sort,
        now,
      ]
    );
    await tx(`INSERT INTO product_images (product_id, media_id, position) VALUES ($1,$2,0)`, [
      product.id,
      product.image_id,
    ]);
    await tx(
      `INSERT INTO price_history (id, product_id, effective_cents, regular_cents, source, created_at) VALUES ($1,$2,$3,$4,'seed',$5)`,
      [crypto.randomUUID(), product.id, product.price_cents, product.price_cents, now]
    );
  }

  for (let i = 0; i < SEED_FAQS.length; i += 1) {
    await tx(
      `INSERT INTO faqs (id, question, answer, sort, published, created_at, updated_at) VALUES ($1,$2,'',$3,false,$4,$4)`,
      [crypto.randomUUID(), SEED_FAQS[i], i + 1, now]
    );
  }

  for (const doc of DEFAULT_LEGAL) {
    await tx(
      `INSERT INTO legal_docs (slug, title, draft_content, published_content, is_template, draft_updated_at, published_at)
       VALUES ($1,$2,$3,$3,true,$4,$4)`,
      [doc.slug, doc.title, doc.content, now]
    );
  }
}

async function createDriver() {
  if (config.databaseUrl) {
    const { default: pg } = await import('pg');
    const url = config.databaseUrl;
    const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
    const pgConfig = { connectionString: url, max: 5, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 15_000 };
    if (config.databaseSsl === 'disable' || local) pgConfig.ssl = false;
    else if (config.databaseSsl === 'strict') pgConfig.ssl = { rejectUnauthorized: true };
    else if (!/sslmode=/i.test(url)) pgConfig.ssl = { rejectUnauthorized: false };
    const pool = new pg.Pool(pgConfig);
    pool.on('error', (error) => {
      console.error('[db] idle client error:', error.message);
    });
    return {
      kind: 'postgres',
      async query(sql, params = []) {
        return pool.query(sql, params);
      },
      async tx(fn) {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const result = await fn((sql, params = []) => (params && params.length ? client.query(sql, params) : client.query(sql)));
          await client.query('COMMIT');
          return result;
        } catch (error) {
          try {
            await client.query('ROLLBACK');
          } catch {
            /* ignore rollback failure */
          }
          throw error;
        } finally {
          client.release();
        }
      },
    };
  }

  if (config.isVercel) {
    const error = new Error(
      'DATABASE_URL is not configured. Add a Postgres connection string to the Vercel project environment variables.'
    );
    error.code = 'DB_NOT_CONFIGURED';
    throw error;
  }

  const { PGlite } = await import('@electric-sql/pglite');
  fs.mkdirSync(config.dataDir, { recursive: true });
  const pglite = new PGlite(config.pgliteDir, { relaxedDurability: false });
  await pglite.waitReady;
  return {
    kind: 'pglite',
    async query(sql, params = []) {
      return pglite.query(sql, params);
    },
    async tx(fn) {
      return pglite.transaction(async (trx) => fn((sql, params = []) => trx.query(sql, params)));
    },
    async exec(sql) {
      return pglite.exec(sql);
    },
    async close() {
      await pglite.close();
    },
  };
}

async function seedIfEmpty(tx) {
  const { rows } = await tx(`SELECT count(*)::int AS c FROM settings`);
  if (Number(rows[0]?.c || 0) === 0) await seed(tx);
}

async function migrate(driver) {
  const nowIso = new Date().toISOString();
  if (driver.kind === 'pglite') {
    await driver.exec(SCHEMA_SQL);
    await driver.tx(async (tx) => {
      await ensureColumns(tx);
      await seedIfEmpty(tx);
      await tx(`DELETE FROM sessions WHERE expires_at < $1`, [nowIso]);
    });
    return;
  }
  await driver.tx(async (tx) => {
    await tx(`SELECT pg_advisory_xact_lock(782341901)`);
    await tx(SCHEMA_SQL);
    await ensureColumns(tx);
    await seedIfEmpty(tx);
    await tx(`DELETE FROM sessions WHERE expires_at < $1`, [nowIso]);
  });
}

let driverPromise = null;

export function getDb() {
  if (!driverPromise) {
    driverPromise = (async () => {
      const driver = await createDriver();
      await migrate(driver);
      return driver;
    })().catch((error) => {
      driverPromise = null;
      throw error;
    });
  }
  return driverPromise;
}

export async function all(sql, params = []) {
  const db = await getDb();
  const result = await db.query(sql, params);
  return result.rows;
}

export async function one(sql, params = []) {
  const rows = await all(sql, params);
  return rows[0] || null;
}

export async function tx(fn) {
  const db = await getDb();
  return db.tx(fn);
}

export function hashIp(ip) {
  return createHash('sha256').update(`ma-ip:${ip || 'unknown'}`).digest('hex').slice(0, 32);
}
