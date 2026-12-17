import { randomUUID } from 'node:crypto';
import { all, getDb, one, tx } from './db.js';
import { effectivePricing, priorPrice, promoStatus } from './pricing.js';
import { DEFAULT_WEBSITE, DEFAULT_BUSINESS, DEFAULT_DELIVERY, DEFAULT_CHECKOUT, DEFAULT_CALCULATOR, DEFAULT_HOMEPAGE, DEFAULT_ABOUT, DEFAULT_CONTACT } from './defaults.js';

export function parseJson(value, fallback) {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

export function mediaUrl(media) {
  if (!media) return '';
  if (media.storage === 'static') return media.url || `/assets/img/${media.filename}`;
  const v = new Date(media.updated_at || Date.now()).getTime();
  return `/api/media/${encodeURIComponent(media.id)}/file?v=${v}`;
}

export function publicMedia(media) {
  if (!media) return null;
  return {
    id: media.id,
    filename: media.filename,
    title: media.title || '',
    alt: media.alt || '',
    width: Number(media.width) || 0,
    height: Number(media.height) || 0,
    mime: media.mime || 'image/webp',
    url: mediaUrl(media),
    storage: media.storage,
  };
}

export async function getSettingRow(key) {
  const row = await one(`SELECT key, draft, published, updated_at, published_at FROM settings WHERE key = $1`, [key]);
  if (!row) return null;
  return { ...row, draft: parseJson(row.draft, {}), published: parseJson(row.published, {}) };
}

export async function getSettingPublished(key, fallback = {}) {
  const row = await getSettingRow(key);
  return row ? { ...fallback, ...row.published } : fallback;
}

export async function getSettingDraft(key, fallback = {}) {
  const row = await getSettingRow(key);
  if (!row) return fallback;
  return { ...fallback, ...row.draft };
}

export async function getBlockRow(key) {
  const row = await one(`SELECT key, draft, published, updated_at, published_at FROM content_blocks WHERE key = $1`, [key]);
  if (!row) return null;
  return { ...row, draft: parseJson(row.draft, {}), published: parseJson(row.published, {}) };
}

export async function getBlockDraft(key, fallback = {}) {
  const row = await getBlockRow(key);
  return row ? row.draft : fallback;
}

export async function getBlockPublished(key, fallback = {}) {
  const row = await getBlockRow(key);
  return row ? row.published : fallback;
}

export async function getMediaMap() {
  const rows = await all(`SELECT id, filename, title, alt, section, mime, width, height, size, storage, url, created_at, updated_at FROM media`);
  return new Map(rows.map((row) => [row.id, row]));
}

export async function getPromotionsWithProducts() {
  const promos = await all(`SELECT * FROM promotions ORDER BY created_at DESC`);
  const links = await all(`SELECT promotion_id, product_id FROM promotion_products`);
  const map = new Map();
  for (const link of links) {
    if (!map.has(link.promotion_id)) map.set(link.promotion_id, []);
    map.get(link.promotion_id).push(link.product_id);
  }
  return promos.map((promo) => {
    const productIds = map.get(promo.id) || [];
    const status = promoStatus(promo);
    return {
      id: promo.id,
      name: promo.name,
      label: promo.label || '',
      type: promo.type,
      value: Number(promo.value),
      startsAt: promo.starts_at,
      endsAt: promo.ends_at,
      enabled: Boolean(promo.enabled),
      stackable: Boolean(promo.stackable),
      badgeColor: promo.badge_color || '#7a2b40',
      createdAt: promo.created_at,
      updatedAt: promo.updated_at,
      allProducts: productIds.length === 0,
      productIds,
      status,
    };
  });
}

/**
 * Loads the catalogue with effective prices and genuine prior-price references.
 * When recordDaily is true, writes at most one price snapshot per product per day.
 */
export async function loadCatalog({ draft = false, recordDaily = false } = {}) {
  const rows = draft
    ? await all(`SELECT * FROM products ORDER BY sort ASC, created_at ASC`)
    : await all(`SELECT * FROM products WHERE status = 'published' ORDER BY sort ASC, created_at ASC`);
  const categories = await all(`SELECT * FROM categories ORDER BY sort ASC, created_at ASC`);
  const media = await getMediaMap();
  const links = await all(`SELECT product_id, media_id, position FROM product_images ORDER BY position ASC`);
  const promosRaw = await all(`SELECT * FROM promotions ORDER BY created_at ASC`);
  const promoLinks = await all(`SELECT promotion_id, product_id FROM promotion_products`);
  const promos = promosRaw.map((promo) => {
    const product_ids = promoLinks.filter((link) => link.promotion_id === promo.id).map((link) => link.product_id);
    return { ...promo, all_products: product_ids.length === 0, product_ids };
  });

  const now = Date.now();
  const historyRows = await all(`SELECT product_id, effective_cents, regular_cents, source, created_at FROM price_history ORDER BY created_at ASC`);
  const historyByProduct = new Map();
  for (const row of historyRows) {
    if (!historyByProduct.has(row.product_id)) historyByProduct.set(row.product_id, []);
    historyByProduct.get(row.product_id).push(row);
  }

  const catById = new Map(categories.map((c) => [c.id, c]));
  const linkByProduct = new Map();
  for (const link of links) {
    if (!linkByProduct.has(link.product_id)) linkByProduct.set(link.product_id, []);
    linkByProduct.get(link.product_id).push(link.media_id);
  }

  const products = rows.map((row) => {
    const pricing = effectivePricing(row, promos, now);
    const prior = priorPrice(row, historyByProduct.get(row.id) || [], now, pricing.effectiveCents);
    const imageIds = [];
    if (row.image_id) imageIds.push(row.image_id);
    for (const mediaId of linkByProduct.get(row.id) || []) {
      if (!imageIds.includes(mediaId) && media.has(mediaId)) imageIds.push(mediaId);
    }
    const images = imageIds.map((id) => publicMedia(media.get(id))).filter(Boolean);
    const category = row.category_id ? catById.get(row.category_id) : null;
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description || '',
      notes: row.notes || '',
      priceCents: Number(row.price_cents),
      salePriceCents: row.sale_price_cents === null || row.sale_price_cents === undefined ? null : Number(row.sale_price_cents),
      categoryId: row.category_id || null,
      categoryName: category?.name || '',
      categorySlug: category?.slug || '',
      imageId: row.image_id || null,
      image: images[0] || null,
      images,
      featured: Boolean(row.featured),
      bestseller: Boolean(row.bestseller),
      status: row.status,
      availability: row.availability || '',
      variations: parseJson(row.variations, []),
      sort: Number(row.sort) || 0,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      pricing,
      prior,
    };
  });

  if (recordDaily && products.length) {
    try {
      await recordDailySnapshots(products, historyByProduct, now);
    } catch (error) {
      console.error('[pricing] could not record daily snapshots:', error.message);
    }
  }

  return {
    products,
    categories: categories.map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      description: c.description || '',
      sort: Number(c.sort) || 0,
    })),
    promotions: promosRaw.map((promo) => ({
      ...promo,
      productIds: promoLinks.filter((link) => link.promotion_id === promo.id).map((link) => link.product_id),
    })),
    media,
    now,
  };
}

async function recordDailySnapshots(products, historyByProduct, now) {
  const dayStart = new Date(now);
  dayStart.setUTCHours(0, 0, 0, 0);
  const dayStartMs = dayStart.getTime();
  const pending = [];
  for (const product of products) {
    const rows = historyByProduct.get(product.id) || [];
    const hasToday = rows.some((row) => new Date(row.created_at).getTime() >= dayStartMs);
    if (hasToday) continue;
    // Only write a daily snapshot when the stored history is stale (older than
    // the same UTC day) and prices are actually discounted; this keeps the
    // public catalogue read-mostly and avoids noisy snapshots for stable prices.
    if (product.pricing.isDiscounted) pending.push(product);
  }
  if (!pending.length) return;
  await tx(async (q) => {
    for (const product of pending) {
      await q(
        `INSERT INTO price_history (id, product_id, effective_cents, regular_cents, source, created_at) VALUES ($1,$2,$3,$4,'daily',$5)`,
        [randomUUID(), product.id, product.pricing.effectiveCents, product.pricing.regularCents, new Date(now).toISOString()]
      );
    }
  });
}

/**
 * Appends a price snapshot for each product whose effective price differs from
 * the last recorded snapshot. Called before and after any change that can move
 * a price. Accepts an optional transaction query function `q`.
 */
export async function snapshotPrices(productIds, q) {
  const ids = [...new Set(productIds)].filter(Boolean);
  if (!ids.length) return;
  const run = q
    ? async (sql, params = []) => (await q(sql, params)).rows
    : async (sql, params = []) => all(sql, params);
  const placeholders = ids.map((_, i) => `$${i + 1}`).join(',');
  const productRows = await run(`SELECT * FROM products WHERE id IN (${placeholders})`, ids);
  if (!productRows.length) return;
  const promosRaw = await run(`SELECT * FROM promotions ORDER BY created_at ASC`);
  const promoLinks = await run(`SELECT promotion_id, product_id FROM promotion_products`);
  const promos = promosRaw.map((promo) => {
    const product_ids = promoLinks.filter((link) => link.promotion_id === promo.id).map((link) => link.product_id);
    return { ...promo, all_products: product_ids.length === 0, product_ids };
  });
  const now = Date.now();
  for (const row of productRows) {
    const pricing = effectivePricing(row, promos, now);
    const last = await run(
      `SELECT effective_cents FROM price_history WHERE product_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1`,
      [row.id]
    );
    if (last[0] && Number(last[0].effective_cents) === pricing.effectiveCents) continue;
    await run(
      `INSERT INTO price_history (id, product_id, effective_cents, regular_cents, source, created_at) VALUES ($1,$2,$3,$4,'change',$5)`,
      [randomUUID(), row.id, pricing.effectiveCents, pricing.regularCents, new Date(now).toISOString()]
    );
  }
}

export async function getPublishedLegalList() {
  const rows = await all(`SELECT slug, title, is_template, published_at, draft_updated_at, (draft_content = published_content) AS in_sync FROM legal_docs`);
  return rows.map((r) => ({ slug: r.slug, title: r.title, isTemplate: Boolean(r.is_template), publishedAt: r.published_at, updatedAt: r.draft_updated_at, inSync: Boolean(r.in_sync) }));
}

export async function getLegalDoc(slug, { draft = false } = {}) {
  const row = await one(`SELECT * FROM legal_docs WHERE slug = $1`, [slug]);
  if (!row) return null;
  return {
    slug: row.slug,
    title: row.title,
    content: draft ? row.draft_content : row.published_content,
    draftContent: row.draft_content,
    publishedContent: row.published_content,
    isTemplate: Boolean(row.is_template),
    draftUpdatedAt: row.draft_updated_at,
    publishedAt: row.published_at,
  };
}

export async function getFaqs({ includeDrafts = false } = {}) {
  const rows = includeDrafts
    ? await all(`SELECT * FROM faqs ORDER BY sort ASC, created_at ASC`)
    : await all(`SELECT * FROM faqs WHERE published = true AND answer <> '' ORDER BY sort ASC, created_at ASC`);
  return rows.map((r) => ({
    id: r.id,
    question: r.question,
    answer: r.answer || '',
    sort: Number(r.sort) || 0,
    published: Boolean(r.published),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

/**
 * Everything the public renderer needs. Draft mode is only used by an
 * authenticated admin preview and never cached.
 */
export async function getSiteData({ draft = false, recordDaily = true } = {}) {
  const readSetting = async (key, fallback) => {
    const row = await getSettingRow(key);
    if (!row) return fallback;
    return { ...fallback, ...(draft ? row.draft : row.published) };
  };
  const readBlock = (key, fallback) => (draft ? getBlockDraft(key, fallback) : getBlockPublished(key, fallback));

  const [website, business, delivery, checkout, calculator, categoriesMedia] = await Promise.all([
    readSetting('website', DEFAULT_WEBSITE),
    readSetting('business', DEFAULT_BUSINESS),
    readSetting('delivery', DEFAULT_DELIVERY),
    readSetting('checkout', DEFAULT_CHECKOUT),
    readSetting('calculator', DEFAULT_CALCULATOR),
    loadCatalog({ draft, recordDaily }),
  ]);

  const homepage = { ...DEFAULT_HOMEPAGE, ...(await readBlock('homepage', DEFAULT_HOMEPAGE)) };
  homepage.hero = { ...DEFAULT_HOMEPAGE.hero, ...(homepage.hero || {}) };
  homepage.sections = { ...DEFAULT_HOMEPAGE.sections, ...(homepage.sections || {}) };
  for (const key of ['featured', 'bestsellers', 'story', 'gifting', 'banner', 'newsletter']) {
    homepage[key] = { ...DEFAULT_HOMEPAGE[key], ...(homepage[key] || {}) };
  }
  const about = { ...DEFAULT_ABOUT, ...(await readBlock('about', DEFAULT_ABOUT)) };
  const contact = { ...DEFAULT_CONTACT, ...(await readBlock('contact', DEFAULT_CONTACT)) };

  website.announcement = { ...DEFAULT_WEBSITE.announcement, ...(website.announcement || {}) };
  website.colors = { ...DEFAULT_WEBSITE.colors, ...(website.colors || {}) };
  website.socials = { ...DEFAULT_WEBSITE.socials, ...(website.socials || {}) };
  website.seo = { ...DEFAULT_WEBSITE.seo, ...(website.seo || {}) };
  checkout.footerLegalLinks = Array.isArray(checkout.footerLegalLinks) ? checkout.footerLegalLinks : DEFAULT_CHECKOUT.footerLegalLinks;
  checkout.paymentMethods = Array.isArray(checkout.paymentMethods) ? checkout.paymentMethods : [];
  delivery.methods = Array.isArray(delivery.methods) ? delivery.methods : [];
  delivery.pickup = { ...DEFAULT_DELIVERY.pickup, ...(delivery.pickup || {}) };

  const legalList = await getPublishedLegalList();
  const legal = {};
  for (const item of legalList) {
    legal[item.slug] = await getLegalDoc(item.slug, { draft });
  }
  const faqs = await getFaqs({ includeDrafts: draft });

  return {
    draft: Boolean(draft),
    website,
    business,
    delivery,
    checkout,
    calculator,
    homepage,
    about,
    contact,
    ...categoriesMedia,
    mediaMap: categoriesMedia.media,
    legal,
    legalList,
    faqs,
  };
}

/** True when customers are allowed to place an order request right now. */
export function orderingState(website, checkout) {
  if (website.status !== 'live') {
    return { open: false, mode: 'disabled', reason: website.status === 'prelaunch' ? 'prelaunch' : 'maintenance' };
  }
  if (!checkout.enabled || checkout.mode === 'disabled') {
    return { open: false, mode: 'disabled', reason: 'checkout-disabled' };
  }
  if (checkout.mode === 'link' && !/^https:\/\//i.test(checkout.paymentLink || '')) {
    return { open: false, mode: 'disabled', reason: 'no-link' };
  }
  return { open: true, mode: checkout.mode, reason: null };
}

/** Describes how a media item is used so deletion can be safe and transparent. */
export async function findMediaUsages(mediaId) {
  const usages = [];
  const prodMain = await all(`SELECT id, name FROM products WHERE image_id = $1`, [mediaId]);
  for (const p of prodMain) usages.push({ type: 'product', id: p.id, label: `Main image of product “${p.name}”` });
  const prodGallery = await all(
    `SELECT p.id, p.name FROM product_images pi JOIN products p ON p.id = pi.product_id WHERE pi.media_id = $1`,
    [mediaId]
  );
  for (const p of prodGallery) {
    if (!prodMain.some((m) => m.id === p.id)) usages.push({ type: 'product', id: p.id, label: `Gallery image of product “${p.name}”` });
  }
  const scan = (value, keyPath, source) => {
    if (value === mediaId) usages.push({ type: 'content', id: source, label: `Used in ${source} (${keyPath || 'image'})` });
    else if (Array.isArray(value)) value.forEach((v, i) => scan(v, `${keyPath}[${i}]`, source));
    else if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) scan(v, keyPath ? `${keyPath}.${k}` : k, source);
    }
  };
  const settingsRows = await all(`SELECT key, draft, published FROM settings WHERE key IN ('website')`);
  for (const row of settingsRows) {
    scan(parseJson(row.published, {}), '', `Website Settings (published)`);
    scan(parseJson(row.draft, {}), '', `Website Settings (draft)`);
  }
  const blockRows = await all(`SELECT key, draft, published FROM content_blocks`);
  for (const row of blockRows) {
    for (const [state, raw] of [['published', row.published], ['draft', row.draft]]) {
      const hits = [];
      const walk = (value, path = '') => {
        if (value === mediaId) hits.push(path);
        else if (Array.isArray(value)) value.forEach((v, i) => walk(v, `${path}[${i}]`));
        else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) walk(v, path ? `${path}.${k}` : k);
      };
      walk(parseJson(raw, {}));
      if (hits.length) usages.push({ type: 'content', id: row.key, label: `Used in "${row.key}" content (${state}) — ${hits.join(', ')}` });
    }
  }
  const legalRows = await all(`SELECT slug, draft_content, published_content FROM legal_docs WHERE draft_content LIKE $1 OR published_content LIKE $1`, [`%${mediaId}%`]);
  for (const row of legalRows) usages.push({ type: 'legal', id: row.slug, label: `Referenced in legal document “${row.slug}”` });
  const safetyDoc = await all(`SELECT id, title FROM safety_docs WHERE media_id = $1`, [mediaId]);
  for (const d of safetyDoc) usages.push({ type: 'safety-doc', id: d.id, label: `Attached to SDS record “${d.title}”` });
  const safetyLabel = await all(`SELECT id, candle_name FROM safety_labels WHERE label_media_id = $1`, [mediaId]);
  for (const l of safetyLabel) usages.push({ type: 'safety-label', id: l.id, label: `Attached to safety label “${l.candle_name || l.id}”` });
  return usages;
}

/** Removes references to a media item from JSON content (used only after confirmed force delete). */
function scrubJson(value, mediaId) {
  if (Array.isArray(value)) {
    return value.filter((item) => item !== mediaId).map((item) => scrubJson(item, mediaId));
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = scrubJson(v, mediaId);
    return out;
  }
  return value === mediaId ? null : value;
}

export async function deleteMediaSafely(media, { force = false, admin = null, request = null, auditFn = null } = {}) {
  const usages = await findMediaUsages(media.id);
  if (usages.length && !force) {
    return { deleted: false, usages };
  }
  await tx(async (q) => {
    const now = new Date().toISOString();
    // Scrub all references so foreign keys and content stay consistent.
    await q(`UPDATE products SET image_id = NULL, updated_at = $2 WHERE image_id = $1`, [media.id, now]);
    await q(`DELETE FROM product_images WHERE media_id = $1`, [media.id]);
    await q(`UPDATE safety_docs SET media_id = NULL, updated_at = $2 WHERE media_id = $1`, [media.id, now]);
    await q(`UPDATE safety_labels SET label_media_id = NULL, updated_at = $2 WHERE label_media_id = $1`, [media.id, now]);
    for (const table of ['settings', 'content_blocks']) {
      const { rows } = await q(`SELECT key, draft, published FROM ${table}`);
      for (const row of rows) {
        const draft = scrubJson(parseJson(row.draft, {}), media.id);
        const published = scrubJson(parseJson(row.published, {}), media.id);
        await q(`UPDATE ${table} SET draft = $2::jsonb, published = $3::jsonb WHERE key = $1`, [row.key, JSON.stringify(draft), JSON.stringify(published)]);
      }
    }
    await q(`DELETE FROM media WHERE id = $1`, [media.id]);
  });
  if (auditFn) {
    await auditFn(admin, { action: 'media.delete', entity: 'media', entityId: media.id, details: { filename: media.filename, force: Boolean(force), usages: usages.length }, request });
  }
  return { deleted: true, usages };
}
