/**
 * Pricing rules. Pure functions shared by the public renderer and admin preview.
 * All money is handled in integer euro cents.
 */

export function promoStatus(promo, now = Date.now()) {
  if (!promo.enabled) return 'disabled';
  const start = promo.starts_at ? new Date(promo.starts_at).getTime() : null;
  const end = promo.ends_at ? new Date(promo.ends_at).getTime() : null;
  if (start && now < start) return 'scheduled';
  if (end && now > end) return 'expired';
  return 'active';
}

export function promotionAppliesTo(promo, productId, allProducts = promo.all_products) {
  if (allProducts) return true;
  return Array.isArray(promo.product_ids) && promo.product_ids.includes(productId);
}

export function applyPromotion(baseCents, promo) {
  const value = Math.max(0, Number(promo.value) || 0);
  let result = baseCents;
  if (promo.type === 'percentage') {
    const pct = Math.min(95, value);
    result = Math.round(baseCents * (1 - pct / 100));
  } else if (promo.type === 'fixed') {
    result = baseCents - value;
  } else if (promo.type === 'fixed_price') {
    result = value;
  }
  return Math.max(0, result);
}

export function autoLabel(promo, regularCents, resultCents) {
  const custom = String(promo.label || '').trim();
  if (custom) return custom;
  if (promo.type === 'percentage') return `-${Math.min(95, Math.max(0, Number(promo.value) || 0))}%`;
  const saved = Math.max(0, regularCents - resultCents);
  return saved > 0 ? `Save €${(saved / 100).toFixed(2)}` : 'Offer';
}

/**
 * Computes the price a product should show right now.
 *
 * Stacking rules (deliberately conservative):
 *  - A direct "special price" on the product is a standalone price and never
 *    combines with promotions.
 *  - A promotion with stackable=false is a standalone price and never combines.
 *  - stackable=true promotions may combine with each other, applied in creation
 *    order on top of the running price.
 *  - The lowest resulting price wins. Nothing is ever applied automatically to
 *    a product's stored price fields.
 */
export function effectivePricing(product, promotions = [], now = Date.now()) {
  const regularCents = Math.max(0, Number(product.price_cents) || 0);
  const candidates = [];

  const direct = product.sale_price_cents;
  if (direct !== null && direct !== undefined && Number(direct) > 0 && Number(direct) < regularCents) {
    candidates.push({
      cents: Math.max(0, Number(direct)),
      source: 'sale',
      promotionId: null,
      promotionName: '',
      labels: ['Special offer'],
      badgeColor: '#7a2b40',
    });
  }

  const applicable = promotions
    .filter((promo) => promoStatus(promo, now) === 'active' && promotionAppliesTo(promo, product.id))
    .sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0) || String(a.id).localeCompare(String(b.id)));

  for (const promo of applicable) {
    if (promo.stackable) continue;
    const cents = applyPromotion(regularCents, promo);
    candidates.push({
      cents,
      source: 'promotion',
      promotionId: promo.id,
      promotionName: promo.name,
      labels: [autoLabel(promo, regularCents, cents)],
      badgeColor: promo.badge_color || '#7a2b40',
    });
  }

  const stackable = applicable.filter((promo) => promo.stackable);
  if (stackable.length) {
    let running = regularCents;
    let onlyFixedPrice = false;
    for (const promo of stackable) {
      running = applyPromotion(running, promo);
      if (promo.type === 'fixed_price') onlyFixedPrice = true;
    }
    const first = stackable[0];
    const label = stackable.length === 1 ? autoLabel(first, regularCents, running) : onlyFixedPrice ? autoLabel(stackable[stackable.length - 1], regularCents, running) : `Bundle offer`;
    candidates.push({
      cents: running,
      source: 'promotion',
      promotionId: first.id,
      promotionName: stackable.map((p) => p.name).join(' + '),
      labels: [label],
      badgeColor: first.badge_color || '#7a2b40',
      stackedIds: stackable.map((p) => p.id),
    });
  }

  const valid = candidates.filter((c) => c.cents < regularCents);
  if (!valid.length) {
    return {
      regularCents,
      effectiveCents: regularCents,
      isDiscounted: false,
      discountCents: 0,
      discountPercent: 0,
      label: null,
      badgeColor: null,
      source: null,
      promotionId: null,
      promotionName: '',
      labels: [],
    };
  }
  valid.sort((a, b) => a.cents - b.cents);
  const best = valid[0];
  const discountCents = regularCents - best.cents;
  return {
    regularCents,
    effectiveCents: best.cents,
    isDiscounted: true,
    discountCents,
    discountPercent: Math.round((discountCents / regularCents) * 100),
    label: best.labels[0],
    badgeColor: best.badgeColor,
    source: best.source,
    promotionId: best.promotionId,
    promotionName: best.promotionName,
    labels: best.labels,
    stackedIds: best.stackedIds || [],
  };
}

/**
 * Genuine prior price for EU price-reduction transparency: the lowest price
 * actually recorded for the product in the 30 days before now. When there is
 * not enough history yet we fall back to the product's regular price and say so.
 */
export function priorPrice(product, historyRows = [], now = Date.now(), currentEffectiveCents = null) {
  const day = 24 * 3600 * 1000;
  const windowMs = 30 * day;
  const regularCents = Math.max(0, Number(product.price_cents) || 0);
  const current =
    currentEffectiveCents === null || currentEffectiveCents === undefined ? regularCents : Number(currentEffectiveCents);
  const rows = historyRows
    .map((row) => ({ cents: Number(row.effective_cents), at: new Date(row.created_at).getTime() }))
    .filter((row) => Number.isFinite(row.cents) && Number.isFinite(row.at) && row.at <= now)
    .sort((a, b) => a.at - b.at);

  // The current price era begins at the most recent snapshot recorded at the
  // current effective price. Earlier snapshots belong to previous prices.
  let eraStart = rows.length ? rows[0].at : now;
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    if (rows[i].cents !== current) break;
    eraStart = rows[i].at;
  }

  // Genuine prior price: lowest effective price recorded in the 30 days before
  // the current price took effect (snapshots taken at or after that moment are
  // the current offer itself and are not a reference).
  const priorStart = Math.max(now - windowMs * 2, eraStart - windowMs);
  const priorRows = rows.filter((row) => row.at >= priorStart && row.at < eraStart);
  const fallbackRows = rows.filter((row) => row.at >= now - windowMs && row.at < eraStart);
  const source = priorRows.length ? priorRows : fallbackRows;
  const priorCents = source.length ? Math.min(...source.map((row) => row.cents)) : regularCents;
  const earliest = source.length ? Math.min(...source.map((row) => row.at)) : eraStart;
  const coveredDays = Math.min(30, Math.max(0, Math.floor((eraStart - earliest) / day)));
  return {
    priorCents: Math.min(priorCents, regularCents),
    hasHistory: source.length > 0,
    coveredDays,
  };
}

const money = (cents) => Math.round(cents);

/**
 * Transparent internal pricing calculator.
 * Cost fields are in cents; profitMode is 'percent' (markup on total cost) or
 * 'fixed' (fixed euro profit, passed in cents as profitFixedCents).
 */
export function calculatePrice(input, assumption = {}) {
  const fields = ['wax', 'fragrance', 'container', 'wick', 'packaging', 'flowers', 'materials', 'other'];
  const costs = {};
  let totalCost = 0;
  for (const field of fields) {
    const value = Math.max(0, Math.round(Number(input[field]) || 0));
    costs[field] = value;
    totalCost += value;
  }
  const taxEnabled = input.taxEnabled !== undefined ? Boolean(input.taxEnabled) : assumption.taxEnabled !== false;
  const rawRate = input.taxRatePercent !== undefined ? Number(input.taxRatePercent) : Number(assumption.taxRatePercent ?? 20);
  const taxRatePercent = taxEnabled ? Math.min(99, Math.max(0, Number.isFinite(rawRate) ? rawRate : 0)) : 0;
  const profitMode = input.profitMode === 'fixed' ? 'fixed' : 'percent';
  const profitPercent = Math.max(0, Number(input.profitPercent ?? assumption.defaultProfitPercent ?? 60) || 0);
  const profitFixedCents = Math.max(0, Math.round(Number(input.profitFixedCents) || 0));
  const targetProfitCents = profitMode === 'percent' ? money((totalCost * profitPercent) / 100) : profitFixedCents;
  const divisor = 1 - taxRatePercent / 100;
  const rawPrice = divisor > 0 ? (totalCost + targetProfitCents) / divisor : 0;
  const suggestedCents = Math.ceil(rawPrice / 10) * 10; // round up to nearest €0.10
  const estimatedTaxCents = money((suggestedCents * taxRatePercent) / 100);
  const remainingCents = suggestedCents - estimatedTaxCents;
  const estimatedProfitCents = remainingCents - totalCost;
  return {
    costs,
    totalMaterialCostCents: totalCost,
    profitMode,
    profitPercent,
    profitFixedCents,
    targetProfitCents,
    taxEnabled,
    taxName: assumption.taxName || 'Tax',
    taxRatePercent,
    taxNote: assumption.taxNote || '',
    rawPriceCents: Math.round(rawPrice),
    suggestedPriceCents: suggestedCents,
    estimatedTaxCents,
    remainingCents,
    estimatedProfitCents,
    marginPercent: suggestedCents > 0 ? Math.round((estimatedProfitCents / suggestedCents) * 1000) / 10 : 0,
    markupOnCostPercent: totalCost > 0 ? Math.round((estimatedProfitCents / totalCost) * 1000) / 10 : 0,
  };
}
