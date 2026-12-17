import { cleanSingleLine, cleanText, safeUrl, sanitizeRich, slugify, isEmail, clampInt, cleanText as clean } from './sanitize.js';
import { badRequest } from './errors.js';
import {
  DEFAULT_WEBSITE,
  DEFAULT_BUSINESS,
  DEFAULT_DELIVERY,
  DEFAULT_CHECKOUT,
  DEFAULT_CALCULATOR,
  DEFAULT_HOMEPAGE,
  DEFAULT_ABOUT,
  DEFAULT_CONTACT,
} from './defaults.js';

const bool = (v) => v === true || v === 'true' || v === 1 || v === '1';
const hex = (value, fallback) => (/^#[0-9a-fA-F]{6}$/.test(String(value || '')) ? String(value).toLowerCase() : fallback);
const list = (value) => (Array.isArray(value) ? value : []);
const strList = (value, maxItems, maxLen) =>
  list(value).map((item) => cleanSingleLine(item, maxLen)).filter(Boolean).slice(0, maxItems);
const nullableInt = (value, min, max, label) => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < min || n > max) {
    throw badRequest(`${label} must be a whole number between ${min} and ${max}.`);
  }
  return n;
};
const requiredInt = (value, min, max, label) => {
  const n = Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < min || n > max) {
    throw badRequest(`${label} must be a whole number between ${min} and ${max}.`);
  }
  return n;
};
const toIsoOrNull = (value, label) => {
  if (value === null || value === undefined || value === '') return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw badRequest(`${label} is not a valid date.`);
  return d.toISOString();
};
const mediaId = (value) => {
  const v = cleanSingleLine(value, 80);
  return v || null;
};

/* -------------------------------------------------------------- settings */
export function normalizeWebsite(input, existing = {}) {
  const base = { ...DEFAULT_WEBSITE, ...existing, ...(input || {}) };
  const ann = { ...DEFAULT_WEBSITE.announcement, ...(existing?.announcement || {}), ...(input?.announcement || {}) };
  let countdownTarget = '';
  if (ann.countdownTarget) {
    const d = new Date(ann.countdownTarget);
    if (!Number.isNaN(d.getTime())) countdownTarget = d.toISOString();
  }
  const incomingSeo = { ...DEFAULT_WEBSITE.seo, ...(existing?.seo || {}), ...(input?.seo || {}) };
  const incomingColors = { ...DEFAULT_WEBSITE.colors, ...(existing?.colors || {}), ...(input?.colors || {}) };
  const incomingSocials = { ...DEFAULT_WEBSITE.socials, ...(existing?.socials || {}), ...(input?.socials || {}) };
  const email = cleanSingleLine(base.contactEmail, 254).toLowerCase();
  return {
    title: cleanSingleLine(base.title, 160) || DEFAULT_WEBSITE.title,
    description: cleanText(base.description, 600),
    logoMediaId: mediaId(base.logoMediaId),
    faviconMediaId: mediaId(base.faviconMediaId),
    colors: {
      paper: hex(incomingColors.paper, DEFAULT_WEBSITE.colors.paper),
      blush: hex(incomingColors.blush, DEFAULT_WEBSITE.colors.blush),
      ink: hex(incomingColors.ink, DEFAULT_WEBSITE.colors.ink),
      rose: hex(incomingColors.rose, DEFAULT_WEBSITE.colors.rose),
      roseDeep: hex(incomingColors.roseDeep, DEFAULT_WEBSITE.colors.roseDeep),
      gold: hex(incomingColors.gold, DEFAULT_WEBSITE.colors.gold),
    },
    socials: {
      instagram: safeUrl(incomingSocials.instagram, { allowRelative: false, allowMail: false, allowPhone: false }),
      pinterest: safeUrl(incomingSocials.pinterest, { allowRelative: false, allowMail: false, allowPhone: false }),
      facebook: safeUrl(incomingSocials.facebook, { allowRelative: false, allowMail: false, allowPhone: false }),
      tiktok: safeUrl(incomingSocials.tiktok, { allowRelative: false, allowMail: false, allowPhone: false }),
    },
    contactEmail: isEmail(email) ? email : '',
    contactPhone: cleanSingleLine(base.contactPhone, 40),
    seo: {
      title: cleanSingleLine(incomingSeo.title, 180),
      description: cleanText(incomingSeo.description, 400),
      ogMediaId: mediaId(incomingSeo.ogMediaId),
    },
    announcement: {
      enabled: bool(ann.enabled),
      text: cleanSingleLine(ann.text, 120),
      linkLabel: cleanSingleLine(ann.linkLabel, 60),
      linkUrl: safeUrl(ann.linkUrl),
      dismissible: bool(ann.dismissible),
      countdownEnabled: bool(ann.countdownEnabled),
      countdownTarget,
      countdownLabel: cleanSingleLine(ann.countdownLabel, 60),
      showOnHomepage: bool(ann.showOnHomepage),
    },
    // Status is changed only through the confirmed status endpoint.
    status: existing?.status || DEFAULT_WEBSITE.status,
    maintenanceMessage: cleanText(base.maintenanceMessage, 600),
    homepageVisible: bool(base.homepageVisible),
    announcementBarEnabled: bool(base.announcementBarEnabled),
  };
}

export function normalizeBusiness(input = {}) {
  const email = cleanSingleLine(input.email, 254).toLowerCase();
  return {
    businessName: cleanSingleLine(input.businessName, 120),
    country: cleanSingleLine(input.country, 80),
    city: cleanSingleLine(input.city, 80),
    street: cleanSingleLine(input.street, 160),
    postalCode: cleanSingleLine(input.postalCode, 24),
    email: isEmail(email) ? email : '',
    phone: cleanSingleLine(input.phone, 40),
    contactPerson: cleanSingleLine(input.contactPerson, 120),
    contactInfo: cleanText(input.contactInfo, 500),
    registrationCode: cleanSingleLine(input.registrationCode, 40),
    vatNumber: cleanSingleLine(input.vatNumber, 40),
    showRegistrationCode: bool(input.showRegistrationCode),
    showVatNumber: bool(input.showVatNumber),
    shippingInfo: cleanText(input.shippingInfo, 800),
    notes: cleanText(input.notes, 1000),
  };
}

export function normalizeDelivery(input = {}) {
  const pickup = { ...DEFAULT_DELIVERY.pickup, ...(input.pickup || {}) };
  const methods = list(input.methods)
    .slice(0, 20)
    .map((m, index) => {
      if (!m || typeof m !== 'object') throw badRequest('Invalid delivery method.');
      const name = cleanSingleLine(m.name, 80);
      if (!name) throw badRequest(`Delivery method ${index + 1} needs a name.`);
      return {
        id: cleanSingleLine(m.id, 60) || `m-${index + 1}-${Math.random().toString(36).slice(2, 8)}`,
        name,
        area: cleanSingleLine(m.area, 160),
        priceCents: nullableInt(m.priceCents, 0, 10_000_000, `Delivery price for “${name}”`),
        freeThresholdCents: nullableInt(m.freeThresholdCents, 1, 10_000_000, `Free threshold for “${name}”`),
        eta: cleanSingleLine(m.eta, 100),
        notes: cleanText(m.notes, 400),
        enabled: m.enabled !== false,
      };
    });
  return {
    intro: cleanText(input.intro, 500),
    areas: cleanText(input.areas, 600),
    preparation: cleanText(input.preparation, 800),
    leadTime: cleanSingleLine(input.leadTime, 200),
    freeThresholdCents: nullableInt(input.freeThresholdCents, 1, 10_000_000, 'Free delivery threshold'),
    methods,
    pickup: {
      enabled: bool(pickup.enabled),
      location: cleanText(pickup.location, 300),
      instructions: cleanText(pickup.instructions, 500),
      hours: cleanSingleLine(pickup.hours, 200),
    },
    notes: cleanText(input.notes, 800),
  };
}

export function normalizeCheckout(input = {}) {
  const mode = ['disabled', 'link', 'request'].includes(input.mode) ? input.mode : 'disabled';
  const enabled = bool(input.enabled);
  let paymentLink = '';
  if (input.paymentLink) {
    const candidate = safeUrl(input.paymentLink, { allowRelative: false, allowMail: false, allowPhone: false });
    if (!/^https:\/\//i.test(candidate)) throw badRequest('Payment link must be a valid https:// address.');
    paymentLink = candidate;
  }
  if (enabled && mode === 'link' && !paymentLink) throw badRequest('Add a valid https:// payment link before enabling link checkout.');
  const paymentMethods = [...new Set(strList(input.paymentMethods, 10, 40))];
  const legalLinks = list(input.footerLegalLinks)
    .slice(0, 14)
    .map((link) => {
      const label = cleanSingleLine(link?.label, 60);
      const url = safeUrl(link?.url);
      if (!label && !url) return null;
      if (!label || !url) throw badRequest('Each footer legal link needs both a label and a safe URL.');
      return { label, url };
    })
    .filter(Boolean);
  return {
    enabled,
    mode,
    paymentLink,
    paymentMethods,
    priceNote: cleanText(input.priceNote, 300),
    taxText: cleanText(input.taxText, 400),
    showTaxText: bool(input.showTaxText),
    footerDescription: cleanText(input.footerDescription, 600),
    footerCopyright: cleanSingleLine(input.footerCopyright, 200),
    footerCredit: cleanSingleLine(input.footerCredit, 160),
    footerLegalLinks: legalLinks,
    cartNote: cleanText(input.cartNote, 400),
  };
}

export function normalizeCalculator(input = {}) {
  const rate = Number(input.taxRatePercent);
  return {
    taxEnabled: bool(input.taxEnabled),
    taxName: cleanSingleLine(input.taxName, 60) || DEFAULT_CALCULATOR.taxName,
    taxRatePercent: Number.isFinite(rate) ? Math.round(Math.min(99.99, Math.max(0, rate)) * 100) / 100 : DEFAULT_CALCULATOR.taxRatePercent,
    taxNote: cleanText(input.taxNote, 800),
    defaultProfitPercent: Number.isFinite(Number(input.defaultProfitPercent))
      ? Math.min(10_000, Math.max(0, Math.round(Number(input.defaultProfitPercent) * 100) / 100))
      : DEFAULT_CALCULATOR.defaultProfitPercent,
  };
}

/* ---------------------------------------------------------------- content */
export function normalizeHomepage(input = {}, existing = {}) {
  const d = DEFAULT_HOMEPAGE;
  const hero = { ...d.hero, ...(existing.hero || {}), ...(input.hero || {}) };
  const sectionsIn = { ...d.sections, ...(existing.sections || {}), ...(input.sections || {}) };
  const sections = {};
  for (const key of Object.keys(d.sections)) sections[key] = bool(sectionsIn[key]);
  const section = (key, fields) => {
    const merged = { ...d[key], ...(existing[key] || {}), ...(input[key] || {}) };
    const out = {};
    for (const [field, max] of Object.entries(fields)) {
      if (field === 'imageId') out.imageId = mediaId(merged.imageId);
      else if (field === 'productIds') out.productIds = list(merged.productIds).map((v) => cleanSingleLine(v, 80)).filter(Boolean).slice(0, 8);
      else if (/Url$/.test(field)) out[field] = safeUrl(merged[field]);
      else out[field] = cleanText(merged[field], max);
    }
    return out;
  };
  const story = section('story', { eyebrow: 80, title: 120, titleItalic: 120, body: 1200, imageId: 0, linkLabel: 60, linkUrl: 0 });
  story.points = list(input.story?.points ?? existing.story?.points ?? d.story.points)
    .slice(0, 6)
    .map((p, i) => ({ num: cleanSingleLine(p?.num, 8) || String(i + 1).padStart(2, '0'), label: cleanSingleLine(p?.label, 120) }))
    .filter((p) => p.label);
  return {
    hero: {
      eyebrow: cleanSingleLine(hero.eyebrow, 120),
      title: cleanSingleLine(hero.title, 150),
      titleItalic: cleanSingleLine(hero.titleItalic, 150),
      description: cleanText(hero.description, 700),
      imageId: mediaId(hero.imageId),
      primaryLabel: cleanSingleLine(hero.primaryLabel, 60),
      primaryUrl: safeUrl(hero.primaryUrl),
      secondaryLabel: cleanSingleLine(hero.secondaryLabel, 60),
      secondaryUrl: safeUrl(hero.secondaryUrl),
      points: strList(hero.points, 6, 100),
    },
    sections,
    featured: section('featured', { eyebrow: 80, title: 120, titleItalic: 120, subtitle: 300 }),
    bestsellers: section('bestsellers', { eyebrow: 80, title: 120, titleItalic: 120, subtitle: 300 }),
    story,
    gifting: section('gifting', { eyebrow: 80, title: 120, titleItalic: 120, body: 1200, imageId: 0, productIds: 0, buttonLabel: 60, buttonUrl: 0 }),
    banner: section('banner', { eyebrow: 80, quote: 200, after: 200, buttonLabel: 60, buttonUrl: 0, imageId: 0 }),
    newsletter: section('newsletter', { eyebrow: 80, title: 120, titleItalic: 120, body: 700, buttonLabel: 60 }),
  };
}

export function normalizeAbout(input = {}, existing = {}) {
  const merged = { ...DEFAULT_ABOUT, ...existing, ...input };
  return {
    eyebrow: cleanSingleLine(merged.eyebrow, 100),
    title: cleanSingleLine(merged.title, 120),
    titleItalic: cleanSingleLine(merged.titleItalic, 120),
    lede: cleanText(merged.lede, 600),
    imageId: mediaId(merged.imageId),
    bodyHtml: sanitizeRich(merged.bodyHtml),
    facts: strList(merged.facts, 8, 120),
  };
}

export function normalizeContact(input = {}, existing = {}) {
  const merged = { ...DEFAULT_CONTACT, ...existing, ...input };
  return {
    eyebrow: cleanSingleLine(merged.eyebrow, 80),
    title: cleanSingleLine(merged.title, 100),
    titleItalic: cleanSingleLine(merged.titleItalic, 100),
    lede: cleanText(merged.lede, 600),
    formTitle: cleanSingleLine(merged.formTitle, 100),
    faqTitle: cleanSingleLine(merged.faqTitle, 120),
  };
}

/* --------------------------------------------------------------- products */
export function normalizeProduct(input = {}, { existing = null, categoryIds = [], mediaIds = new Set() } = {}) {
  const name = cleanSingleLine(input.name, 140);
  if (name.length < 1) throw badRequest('Product name is required.');
  const priceCents = requiredInt(input.priceCents, 1, 100_000_000, 'Regular price (cents)');
  let salePriceCents = null;
  if (input.salePriceCents !== null && input.salePriceCents !== undefined && input.salePriceCents !== '') {
    salePriceCents = requiredInt(input.salePriceCents, 0, 100_000_000, 'Special price (cents)');
    if (salePriceCents >= priceCents) throw badRequest('Special price must be lower than the regular price. Leave it empty for no special price.');
  }
  const categoryId = input.categoryId ? cleanSingleLine(input.categoryId, 80) : null;
  if (categoryId && !categoryIds.includes(categoryId)) throw badRequest('Choose a valid category.');
  let imageId = input.imageId ? cleanSingleLine(input.imageId, 80) : null;
  if (imageId && !mediaIds.has(imageId)) throw badRequest('The main image does not exist in the Media Library.');
  const galleryIds = [...new Set(list(input.imageIds).map((id) => cleanSingleLine(id, 80)).filter(Boolean))];
  for (const id of galleryIds) {
    if (!mediaIds.has(id)) throw badRequest('One of the selected gallery images does not exist.');
  }
  if (!imageId && galleryIds.length) imageId = galleryIds[0];
  if (imageId && !galleryIds.includes(imageId)) galleryIds.unshift(imageId);
  const status = input.status === 'published' ? 'published' : 'draft';
  const variations = list(input.variations)
    .slice(0, 20)
    .map((v) => {
      const vName = cleanSingleLine(v?.name, 60);
      const options = strList(v?.options, 12, 80);
      return vName && options.length ? { name: vName, options } : null;
    })
    .filter(Boolean);
  return {
    name,
    description: cleanText(input.description, 5000),
    notes: cleanText(input.notes, 400),
    priceCents,
    salePriceCents,
    categoryId,
    imageId,
    imageIds: galleryIds.slice(0, 12),
    featured: bool(input.featured),
    bestseller: bool(input.bestseller),
    status,
    availability: cleanText(input.availability, 200),
    variations,
    sort: existing ? Number(existing.sort) || 0 : clampInt(input.sort, 0, 100000, 100),
  };
}

export async function uniqueSlug(q, base, excludeId = null) {
  const root = slugify(base, 'product') || 'product';
  let candidate = root;
  for (let i = 2; i < 200; i += 1) {
    const { rows } = await q(`SELECT id FROM products WHERE slug = $1 AND ($2::text IS NULL OR id <> $2)`, [candidate, excludeId]);
    if (!rows.length) return candidate;
    candidate = `${root}-${i}`;
  }
  return `${root}-${Date.now().toString(36)}`;
}

/* ------------------------------------------------------------- promotions */
export function normalizePromotion(input = {}) {
  const name = cleanSingleLine(input.name, 120);
  if (name.length < 2) throw badRequest('Promotion name is required.');
  const type = ['percentage', 'fixed', 'fixed_price'].includes(input.type) ? input.type : null;
  if (!type) throw badRequest('Choose a discount type.');
  const value = requiredInt(input.value, type === 'percentage' ? 1 : 1, type === 'percentage' ? 95 : 100_000_000, type === 'percentage' ? 'Percentage (1–95)' : 'Amount (cents)');
  const startsAt = toIsoOrNull(input.startsAt, 'Start date');
  const endsAt = toIsoOrNull(input.endsAt, 'End date');
  if (endsAt && new Date(endsAt).getTime() <= (startsAt ? new Date(startsAt).getTime() : Date.now())) {
    throw badRequest('The end date must be after the start date.');
  }
  return {
    name,
    label: cleanSingleLine(input.label, 100),
    type,
    value,
    startsAt,
    endsAt,
    enabled: bool(input.enabled),
    stackable: bool(input.stackable),
    badgeColor: hex(input.badgeColor, '#7a2b40'),
    allProducts: bool(input.allProducts),
    productIds: strList(input.productIds, 500, 80),
  };
}
