import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgePercent,
  Calculator,
  Check,
  Clock,
  Euro,
  Info,
  Percent,
  Pencil,
  Plus,
  RefreshCw,
  Tag,
  Trash2,
} from 'lucide-react';
import { apiDelete, apiGet, apiPost, apiPut } from '../api.js';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  DraftBar,
  EmptyState,
  Field,
  IconButton,
  Modal,
  Notice,
  PageHeader,
  Select,
  Spinner,
  StatusPill,
  TextArea,
  TextInput,
  Toggle,
  useConfirm,
  useToast,
  useUnsavedGuard,
} from '../ui.jsx';
import {
  centsToInput,
  clone,
  cx,
  formatDate,
  formatDateTime,
  formatMoney,
  formatPercent,
  fromDatetimeLocal,
  parseMoney,
  priceSourceLabel,
  toDatetimeLocal,
} from '../utils.js';

const TYPE_LABELS = { percentage: 'Percentage off', fixed: 'Fixed amount off', fixed_price: 'Fixed sale price' };
const STATUS_TONE = { active: 'synced', scheduled: 'info', disabled: 'neutral', expired: 'warning' };
const STATUS_LABEL = { active: 'Active', scheduled: 'Scheduled', disabled: 'Disabled', expired: 'Expired' };

function describePromotion(p) {
  if (p.type === 'percentage') return `${p.value}% off`;
  if (p.type === 'fixed') return `${formatMoney(p.value)} off`;
  return `Price set to ${formatMoney(p.value)}`;
}

function emptyPromoForm(products) {
  const now = new Date();
  const later = new Date(now.getTime() + 7 * 24 * 3600 * 1000);
  return {
    name: '',
    label: '',
    type: 'percentage',
    value: '10',
    startsAt: '',
    endsAt: '',
    enabled: true,
    stackable: false,
    badgeColor: '#7a2b40',
    allProducts: true,
    productIds: [],
    productSearch: '',
  };
}

function promoFormFrom(p) {
  return {
    name: p.name || '',
    label: p.label || '',
    type: p.type || 'percentage',
    value: p.type === 'percentage' ? String(p.value ?? '') : centsToInput(p.value),
    startsAt: toDatetimeLocal(p.startsAt),
    endsAt: toDatetimeLocal(p.endsAt),
    enabled: Boolean(p.enabled),
    stackable: Boolean(p.stackable),
    badgeColor: p.badgeColor || '#7a2b40',
    allProducts: Boolean(p.allProducts),
    productIds: [...(p.productIds || [])],
    productSearch: '',
  };
}

function validatePromo(form) {
  const errors = {};
  if (form.name.trim().length < 2) errors.name = 'Promotion name is required (at least 2 characters).';
  if (!['percentage', 'fixed', 'fixed_price'].includes(form.type)) errors.type = 'Choose a discount type.';
  if (form.type === 'percentage') {
    const n = Number(form.value);
    if (!Number.isInteger(n) || n < 1 || n > 95) errors.value = 'Enter a whole percentage between 1 and 95.';
  } else {
    const m = parseMoney(form.value);
    if (!m.ok || m.cents === null || m.cents < 1) errors.value = 'Enter an amount in euros greater than zero.';
  }
  const start = form.startsAt ? new Date(form.startsAt) : null;
  const end = form.endsAt ? new Date(form.endsAt) : null;
  if (start && Number.isNaN(start.getTime())) errors.startsAt = 'Start date is not valid.';
  if (end && Number.isNaN(end.getTime())) errors.endsAt = 'End date is not valid.';
  if (start && !Number.isNaN(start.getTime()) && end && !Number.isNaN(end.getTime()) && end <= start) {
    errors.endsAt = 'The end date must be after the start date.';
  } else if (end && !Number.isNaN(end.getTime()) && end.getTime() <= Date.now() && !form.startsAt) {
    errors.endsAt = 'The end date must be in the future, or clear it for no end date.';
  }
  if (!form.allProducts && form.productIds.length === 0) errors.productIds = 'Choose at least one product, or apply to all products.';
  return errors;
}

function promoBody(form) {
  const money = parseMoney(form.value);
  return {
    name: form.name.trim(),
    label: form.label.trim(),
    type: form.type,
    value: form.type === 'percentage' ? Number(form.value) : money.ok && money.cents !== null ? money.cents : NaN,
    startsAt: form.startsAt ? fromDatetimeLocal(form.startsAt) : null,
    endsAt: form.endsAt ? fromDatetimeLocal(form.endsAt) : null,
    enabled: Boolean(form.enabled),
    stackable: Boolean(form.stackable),
    badgeColor: form.badgeColor,
    allProducts: Boolean(form.allProducts),
    productIds: form.allProducts ? [] : form.productIds,
  };
}

/* ====================================================================== */
/*  Promotion editor modal                                                 */
/* ====================================================================== */

function PromotionEditor({ promo, products, onClose, onSaved }) {
  const [form, setForm] = useState(() => (promo ? promoFormFrom(promo) : emptyPromoForm(products)));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  const [previewError, setPreviewError] = useState('');
  const toast = useToast();
  const set = (field, value) => {
    setForm((f) => ({ ...f, [field]: value }));
    if (field === 'type') setPreview(null);
  };

  const productName = useCallback((id) => products.find((p) => p.id === id)?.name || id, [products]);

  const filteredProducts = useMemo(() => {
    const q = form.productSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) => `${p.name} ${p.status}`.toLowerCase().includes(q));
  }, [products, form.productSearch]);

  const toggleProduct = (id) => {
    setForm((f) => ({
      ...f,
      productIds: f.productIds.includes(id) ? f.productIds.filter((x) => x !== id) : [...f.productIds, id],
    }));
  };

  const runPreview = async () => {
    const next = validatePromo(form);
    setErrors(next);
    setPreviewError('');
    setPreview(null);
    if (Object.keys(next).length) {
      setPreviewError('Fix the highlighted fields first.');
      return;
    }
    setPreviewBusy(true);
    try {
      const data = await apiPost('/api/admin/promotions/preview', { ...promoBody(form), enabled: form.enabled });
      setPreview(data);
    } catch (err) {
      setPreviewError(err.message || 'The preview could not be calculated.');
      if (err.fields) setErrors(err.fields);
    } finally {
      setPreviewBusy(false);
    }
  };

  const save = async (event) => {
    event.preventDefault();
    const next = validatePromo(form);
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) {
      setFormError('Please fix the highlighted fields before saving.');
      return;
    }
    setSaving(true);
    try {
      const body = promoBody(form);
      const data = promo ? await apiPut(`/api/admin/promotions/${promo.id}`, body) : await apiPost('/api/admin/promotions', body);
      toast.success(promo ? `Promotion “${data.promotion.name}” updated.` : `Promotion “${data.promotion.name}” created.`);
      onSaved();
    } catch (err) {
      setFormError(err.message || 'The promotion could not be saved.');
      if (err.fields) setErrors(err.fields);
    } finally {
      setSaving(false);
    }
  };

  const numericLabel =
    form.type === 'percentage' ? 'Discount percentage' : form.type === 'fixed' ? 'Amount off (€)' : 'Sale price (€)';

  return (
    <Modal
      title={promo ? `Edit “${promo.name}”` : 'New promotion'}
      subtitle="Promotions recalculate selling prices automatically from the regular price. Stored product prices are never overwritten."
      size="xl"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="outline" onClick={runPreview} loading={previewBusy} disabled={saving}>
            <Calculator size={15} aria-hidden="true" /> Preview prices
          </Button>
          <Button variant="primary" type="submit" form="promo-form" loading={saving}>
            {promo ? 'Save promotion' : 'Create promotion'}
          </Button>
        </>
      }
    >
      <form id="promo-form" className="promo-editor" onSubmit={save} noValidate>
        {formError ? <Notice tone="danger">{formError}</Notice> : null}
        <div className="form-stack">
          <div className="form-grid form-grid--2">
            <Field label="Promotion name" error={errors.name} hint="Internal name — helps you recognise it in history." required>
              <TextInput
                value={form.name}
                maxLength={120}
                onChange={(e) => set('name', e.target.value)}
                placeholder="e.g. Summer launch — candles 10%"
                autoFocus
              />
            </Field>
            <Field
              label="Badge label"
              error={errors.label}
              hint="Optional custom text on the product badge. Leave empty to generate “-10%” or “Save €X” automatically."
            >
              <TextInput value={form.label} maxLength={100} onChange={(e) => set('label', e.target.value)} placeholder="e.g. Launch offer" />
            </Field>
          </div>

          <div className="form-grid form-grid--3">
            <Field label="Discount type" error={errors.type} required>
              <Select value={form.type} onChange={(e) => set('type', e.target.value)}>
                <option value="percentage">Percentage off</option>
                <option value="fixed">Fixed amount off (€)</option>
                <option value="fixed_price">Fixed sale price (€)</option>
              </Select>
            </Field>
            <Field
              label={numericLabel}
              error={errors.value}
              required
              hint={form.type === 'percentage' ? 'Whole number from 1 to 95.' : form.type === 'fixed' ? 'Subtracted from the regular price (never below €0).' : 'Sets the selling price to this amount.'}
            >
              {form.type === 'percentage' ? (
                <div className="money-input money-input--suffix">
                  <input
                    className="input"
                    type="number"
                    min="1"
                    max="95"
                    step="1"
                    value={form.value}
                    onChange={(e) => set('value', e.target.value)}
                    aria-invalid={errors.value ? 'true' : undefined}
                  />
                  <span aria-hidden="true">%</span>
                </div>
              ) : (
                <div className="money-input">
                  <span aria-hidden="true">€</span>
                  <input
                    className="input"
                    inputMode="decimal"
                    value={form.value}
                    onChange={(e) => set('value', e.target.value)}
                    placeholder="0.00"
                    aria-invalid={errors.value ? 'true' : undefined}
                  />
                </div>
              )}
            </Field>
            <Field label="Badge colour" error={errors.badgeColor} hint="Background colour of the badge on product cards.">
              <div className="color-field">
                <input
                  type="color"
                  value={/^#[0-9a-fA-F]{6}$/.test(form.badgeColor) ? form.badgeColor : '#7a2b40'}
                  onChange={(e) => set('badgeColor', e.target.value)}
                  aria-label="Badge colour picker"
                />
                <TextInput value={form.badgeColor} maxLength={7} onChange={(e) => set('badgeColor', e.target.value)} className="mono" />
              </div>
            </Field>
          </div>

          <div className="form-grid form-grid--2">
            <Field label="Starts at" error={errors.startsAt} hint="Optional. Leave empty to start immediately once enabled.">
              <TextInput type="datetime-local" value={form.startsAt} onChange={(e) => set('startsAt', e.target.value)} />
            </Field>
            <Field label="Ends at" error={errors.endsAt} hint="Optional. Leave empty to run until you disable it.">
              <TextInput type="datetime-local" value={form.endsAt} onChange={(e) => set('endsAt', e.target.value)} />
            </Field>
          </div>

          <div className="form-grid form-grid--2">
            <div className="panel-soft">
              <Toggle
                checked={form.enabled}
                onChange={(v) => set('enabled', v)}
                label="Promotion enabled"
                hint="A disabled promotion never affects prices. Scheduled promotions activate automatically inside their date window."
              />
            </div>
            <div className="panel-soft">
              <Toggle
                checked={form.stackable}
                onChange={(v) => set('stackable', v)}
                label="Stackable with other stackable promotions"
                hint="Off by default (recommended). Non-stackable promotions apply on their own. Stackable ones combine in creation order. The lowest resulting price always wins."
              />
            </div>
          </div>

          <div className="panel-soft">
            <Toggle
              checked={form.allProducts}
              onChange={(v) => set('allProducts', v)}
              label="Apply to all products"
              hint="Turn off to choose specific products below."
            />
            {!form.allProducts ? (
              <div className="product-picker">
                {errors.productIds ? (
                  <p className="field__error" role="alert">
                    {errors.productIds}
                  </p>
                ) : null}
                <div className="product-picker__head">
                  <strong>
                    {form.productIds.length} product{form.productIds.length === 1 ? '' : 's'} selected
                  </strong>
                  <div className="search-box search-box--sm">
                    <Tag size={14} aria-hidden="true" />
                    <input
                      type="search"
                      className="input"
                      placeholder="Filter products…"
                      value={form.productSearch}
                      onChange={(e) => set('productSearch', e.target.value)}
                      aria-label="Filter products for promotion"
                    />
                  </div>
                </div>
                <div className="product-picker__list">
                  {filteredProducts.length === 0 ? (
                    <p className="empty-inline">No products match “{form.productSearch}”.</p>
                  ) : (
                    filteredProducts.map((p) => (
                      <label key={p.id} className={cx('checkrow', form.productIds.includes(p.id) && 'is-checked')}>
                        <input type="checkbox" checked={form.productIds.includes(p.id)} onChange={() => toggleProduct(p.id)} />
                        <span className="checkrow__name">{p.name}</span>
                        <span className="checkrow__meta">
                          {formatMoney(p.pricing?.regularCents ?? p.priceCents)}
                          {p.status !== 'published' ? ' · draft' : ''}
                        </span>
                      </label>
                    ))
                  )}
                </div>
                {form.productIds.length ? (
                  <div className="selected-chips">
                    {form.productIds.map((id) => (
                      <button key={id} type="button" className="chip chip--removable" onClick={() => toggleProduct(id)} aria-label={`Remove ${productName(id)}`}>
                        {productName(id)} <span aria-hidden="true">×</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="badge-preview-row">
            <span className="field__label">Badge preview</span>
            <span className="promo-badge-demo" style={{ background: /^#[0-9a-fA-F]{6}$/.test(form.badgeColor) ? form.badgeColor : '#7a2b40' }}>
              {form.label.trim() ||
                (form.type === 'percentage'
                  ? `-${Number(form.value) || 0}%`
                  : form.type === 'fixed'
                    ? `Save ${formatMoney(parseMoney(form.value).cents || 0)}`
                    : `Now ${formatMoney(parseMoney(form.value).cents || 0)}`)}
            </span>
            <span className="muted small">Final auto-label for fixed discounts depends on each product’s regular price.</span>
          </div>
        </div>

        <div className="preview-panel">
          <div className="preview-panel__head">
            <h3>
              <Calculator size={16} aria-hidden="true" /> Price preview
            </h3>
            <Button variant="outline" size="sm" onClick={runPreview} loading={previewBusy} disabled={saving}>
              Recalculate
            </Button>
          </div>
          {previewError ? <Notice tone="danger">{previewError}</Notice> : null}
          {!preview && !previewError ? (
            <p className="muted">
              Click “Preview prices” to see the resulting selling price for every affected product, alongside any other active or scheduled promotions.
            </p>
          ) : null}
          {preview ? (
            <>
              <div className="preview-summary">
                <StatusPill tone={STATUS_TONE[preview.status] || 'neutral'}>{STATUS_LABEL[preview.status] || preview.status}</StatusPill>
                <span className="muted">
                  {preview.affectedCount} product{preview.affectedCount === 1 ? '' : 's'} would change price
                </span>
              </div>
              {preview.items.length === 0 ? (
                <p className="empty-inline">No products are in scope for this promotion.</p>
              ) : (
                <div className="table-wrap">
                  <table className="table table--compact">
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th>Regular</th>
                        <th>Current selling price</th>
                        <th>With this promotion</th>
                        <th>Result</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.items.map((item) => (
                        <tr key={item.productId}>
                          <td>
                            <strong>{item.name}</strong>
                          </td>
                          <td>{formatMoney(item.regularCents)}</td>
                          <td>
                            {formatMoney(item.baselineCents)}
                            {item.baselineLabel ? <span className="muted small"> · {item.baselineLabel}</span> : null}
                          </td>
                          <td>
                            <strong>{formatMoney(item.newCents)}</strong>
                            {item.newLabel ? (
                              <>
                                {' '}
                                <span className="promo-badge-demo promo-badge-demo--xs" style={{ background: /^#[0-9a-fA-F]{6}$/.test(form.badgeColor) ? form.badgeColor : '#7a2b40' }}>
                                  {item.newLabel}
                                </span>
                              </>
                            ) : null}
                          </td>
                          <td>
                            {item.applied ? (
                              item.wonByPromotion ? (
                                <Badge tone="success">This promotion wins</Badge>
                              ) : (
                                <Badge tone="info">Combines with a stackable offer</Badge>
                              )
                            ) : (
                              <Badge tone="neutral">No change — another price is lower</Badge>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="field__hint">
                Preview only — nothing is saved until you press “{promo ? 'Save promotion' : 'Create promotion'}”. Scheduled or disabled promotions show “No change” until they are enabled and inside their dates.
              </p>
            </>
          ) : null}
        </div>
      </form>
    </Modal>
  );
}

/* ====================================================================== */
/*  Calculator tab                                                         */
/* ====================================================================== */

const COST_FIELDS = [
  { key: 'wax', label: 'Wax' },
  { key: 'fragrance', label: 'Fragrance oil' },
  { key: 'container', label: 'Container / vessel' },
  { key: 'wick', label: 'Wick' },
  { key: 'packaging', label: 'Packaging & label' },
  { key: 'flowers', label: 'Flowers / foliage' },
  { key: 'materials', label: 'Other materials' },
  { key: 'other', label: 'Extra costs (delivery in, etc.)' },
];

const emptyCalcCosts = { wax: '', fragrance: '', container: '', wick: '', packaging: '', flowers: '', materials: '', other: '' };

function CalculatorTab({ setting, onSettingChange }) {
  const toast = useToast();
  const [assumption, setAssumption] = useState(() => clone(setting?.draft || {}));
  const [assumptionInitial, setAssumptionInitial] = useState(() => JSON.stringify(setting?.draft || {}));
  const [assumptionDirtyFields, setAssumptionDirtyFields] = useState({});
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [assumptionError, setAssumptionError] = useState('');

  const [costs, setCosts] = useState(emptyCalcCosts);
  const [profitMode, setProfitMode] = useState('percent');
  const [profitPercent, setProfitPercent] = useState(String(setting?.draft?.defaultProfitPercent ?? 60));
  const [profitFixed, setProfitFixed] = useState('');
  const [taxEnabled, setTaxEnabled] = useState(setting?.draft?.taxEnabled !== false);
  const [taxRatePercent, setTaxRatePercent] = useState(String(setting?.draft?.taxRatePercent ?? 20));
  const [result, setResult] = useState(null);
  const [calcError, setCalcError] = useState('');
  const [calculating, setCalculating] = useState(false);

  const assumptionDirty = JSON.stringify(assumption) !== assumptionInitial;
  useUnsavedGuard(assumptionDirty, 'You have unsaved calculator assumption changes.');

  useEffect(() => {
    if (!setting?.draft) return;
    setAssumption(clone(setting.draft));
    setAssumptionInitial(JSON.stringify(setting.draft));
  }, [setting?.draft]);

  const calcLocally = useCallback(async (over = {}) => {
    const values = {
      costs,
      profitMode,
      profitPercent,
      profitFixed,
      taxEnabled,
      taxRatePercent,
      ...over,
    };
    const parsedCosts = {};
    for (const field of COST_FIELDS) {
      const raw = values.costs[field.key];
      const m = parseMoney(raw);
      if (!m.ok) {
        setCalcError(`Enter a valid amount for ${field.label.toLowerCase()}, or leave it empty for 0.`);
        return;
      }
      parsedCosts[field.key] = (m.cents ?? 0) / 100;
    }
    const rate = Number(values.taxRatePercent);
    if (!Number.isFinite(rate) || rate < 0 || rate > 99) {
      setCalcError('Tax rate must be a number between 0 and 99.');
      return;
    }
    const pct = Number(values.profitPercent);
    if (values.profitMode === 'percent' && (!Number.isFinite(pct) || pct < 0)) {
      setCalcError('Profit percentage must be zero or more.');
      return;
    }
    const fixed = parseMoney(values.profitFixed);
    if (values.profitMode === 'fixed' && (!fixed.ok || fixed.cents === null)) {
      setCalcError('Enter a fixed profit amount in euros.');
      return;
    }
    setCalcError('');
    setCalculating(true);
    try {
      const data = await apiPost('/api/admin/pricing/calculate', {
        costs: parsedCosts,
        taxEnabled: Boolean(values.taxEnabled),
        taxRatePercent: rate,
        profitMode: values.profitMode,
        profitPercent: Number.isFinite(pct) ? pct : 0,
        profitFixed: fixed.ok && fixed.cents !== null ? fixed.cents / 100 : 0,
      });
      setResult(data.result);
    } catch (err) {
      setCalcError(err.message || 'The calculation could not be completed.');
    } finally {
      setCalculating(false);
    }
  }, [costs, profitMode, profitPercent, profitFixed, taxEnabled, taxRatePercent]);

  // Initial calculation once defaults are available.
  useEffect(() => {
    if (setting?.draft) {
      calcLocally({
        costs: emptyCalcCosts,
        profitMode: 'percent',
        profitPercent: String(setting.draft.defaultProfitPercent ?? 60),
        profitFixed: '',
        taxEnabled: setting.draft.taxEnabled !== false,
        taxRatePercent: String(setting.draft.taxRatePercent ?? 20),
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setting?.draft ? 'ready' : 'waiting']);

  const setAssumptionField = (field, value) => setAssumption((a) => ({ ...a, [field]: value }));

  const validateAssumption = () => {
    const errors = {};
    if (!String(assumption.taxName || '').trim()) errors.taxName = 'Give the tax / account name.';
    const rate = Number(assumption.taxRatePercent);
    if (!Number.isFinite(rate) || rate < 0 || rate > 99.99) errors.taxRatePercent = 'Rate must be between 0 and 99.99.';
    const pct = Number(assumption.defaultProfitPercent);
    if (!Number.isFinite(pct) || pct < 0 || pct > 10000) errors.defaultProfitPercent = 'Default profit must be between 0 and 10000.';
    setAssumptionDirtyFields(errors);
    return Object.keys(errors).length === 0;
  };

  const payloadFrom = (a) => ({
    taxEnabled: Boolean(a.taxEnabled),
    taxName: String(a.taxName || '').trim(),
    taxRatePercent: Number(a.taxRatePercent),
    taxNote: String(a.taxNote || '').trim(),
    defaultProfitPercent: Number(a.defaultProfitPercent),
  });

  const saveAssumption = async () => {
    setAssumptionError('');
    if (!validateAssumption()) {
      setAssumptionError('Please check the highlighted assumption fields.');
      return null;
    }
    setSaving(true);
    try {
      const data = await apiPut('/api/admin/settings/calculator', payloadFrom(assumption));
      onSettingChange(data);
      toast.success('Calculator assumptions saved as draft.');
      return data;
    } catch (err) {
      setAssumptionError(err.message || 'The assumptions could not be saved.');
      if (err.fields) setAssumptionDirtyFields(err.fields);
      return null;
    } finally {
      setSaving(false);
    }
  };

  const publishAssumption = async () => {
    setPublishing(true);
    setAssumptionError('');
    try {
      if (assumptionDirty) {
        if (!validateAssumption()) {
          setAssumptionError('Please check the highlighted assumption fields before publishing.');
          return;
        }
        const saved = await apiPut('/api/admin/settings/calculator', payloadFrom(assumption));
        onSettingChange(saved);
      }
      const data = await apiPost('/api/admin/settings/calculator/publish', {});
      onSettingChange(data);
      toast.success('Calculator assumptions published.');
    } catch (err) {
      setAssumptionError(err.message || 'The assumptions could not be published.');
      if (err.fields) setAssumptionDirtyFields(err.fields);
    } finally {
      setPublishing(false);
    }
  };

  const applyAssumptionToCalculator = () => {
    setTaxEnabled(assumption.taxEnabled !== false && purposeIsTrue(assumption.taxEnabled));
    setTaxRatePercent(String(assumption.taxRatePercent ?? 20));
    setProfitPercent(String(assumption.defaultProfitPercent ?? 60));
  };

  return (
    <div className="stack-lg">
      <Notice tone="warning" title="Estimates only — not tax or accounting advice">
        The default 20% assumption for the Estonian simplified business account (<em>ettevõtluskonto</em>) is an editable working estimate. Tax rules and rates change and depend on your situation — verify the current rules with the Estonian Tax and Customs Board (EMTA) or a qualified advisor before relying on these figures. The calculator never changes product prices.
      </Notice>

      <div className="grid-2 grid-2--calculator">
        <Card
          title="Cost calculator"
          subtitle="Enter your own material costs. Empty fields count as €0. Nothing here is saved to a product or published."
        >
          <div className="form-stack">
            <div className="form-grid form-grid--2">
              {COST_FIELDS.map((f) => (
                <Field key={f.key} label={`${f.label} (€)`} htmlFor={`calc-${f.key}`}>
                  <div className="money-input">
                    <span aria-hidden="true">€</span>
                    <input
                      id={`calc-${f.key}`}
                      className="input"
                      inputMode="decimal"
                      placeholder="0.00"
                      value={costs[f.key]}
                      onChange={(e) => setCosts((c) => ({ ...c, [f.key]: e.target.value }))}
                    />
                  </div>
                </Field>
              ))}
            </div>

            <div className="divider" />

            <div className="form-grid form-grid--2">
              <Field label="Profit target" htmlFor="calc-profit-mode" hint="Percentage is a markup on total material cost; fixed is a euro amount per item.">
                <Select id="calc-profit-mode" value={profitMode} onChange={(e) => setProfitMode(e.target.value)}>
                  <option value="percent">Percentage markup on cost</option>
                  <option value="fixed">Fixed profit per item (€)</option>
                </Select>
              </Field>
              {profitMode === 'percent' ? (
                <Field label="Markup on cost (%)" htmlFor="calc-profit-percent">
                  <div className="money-input money-input--suffix">
                    <input
                      id="calc-profit-percent"
                      className="input"
                      type="number"
                      min="0"
                      step="1"
                      value={profitPercent}
                      onChange={(e) => setProfitPercent(e.target.value)}
                    />
                    <span aria-hidden="true">%</span>
                  </div>
                </Field>
              ) : (
                <Field label="Fixed profit per item (€)" htmlFor="calc-profit-fixed">
                  <div className="money-input">
                    <span aria-hidden="true">€</span>
                    <input
                      id="calc-profit-fixed"
                      className="input"
                      inputMode="decimal"
                      placeholder="0.00"
                      value={profitFixed}
                      onChange={(e) => setProfitFixed(e.target.value)}
                    />
                  </div>
                </Field>
              )}
            </div>

            <div className="form-grid form-grid--2">
              <div className="panel-soft">
                <Toggle
                  checked={taxEnabled}
                  onChange={setTaxEnabled}
                  label="Include tax / account estimate"
                  hint="Uses the rate you enter here; it does not change the saved assumptions."
                />
              </div>
              <Field label="Tax / account rate (%)" htmlFor="calc-tax-rate" error={calcError && /tax rate/i.test(calcError) ? calcError : undefined}>
                <div className="money-input money-input--suffix">
                  <input
                    id="calc-tax-rate"
                    className="input"
                    type="number"
                    min="0"
                    max="99"
                    step="0.01"
                    value={taxRatePercent}
                    onChange={(e) => setTaxRatePercent(e.target.value)}
                    disabled={!taxEnabled}
                  />
                  <span aria-hidden="true">%</span>
                </div>
              </Field>
            </div>

            {calcError ? <Notice tone="danger">{calcError}</Notice> : null}

            <div className="form-actions">
              <Button variant="primary" onClick={() => calcLocally()} loading={calculating}>
                <Calculator size={16} aria-hidden="true" /> Calculate suggested price
              </Button>
              <Button variant="ghost" onClick={applyAssumptionToCalculator}>
                Use saved assumptions
              </Button>
            </div>
          </div>
        </Card>

        <Card
          title="Suggested price"
          subtitle="Rounded up to the nearest €0.10. Copy the figure into a product yourself if you decide to use it."
          actions={
            result ? (
              <Badge tone={result.taxEnabled ? 'info' : 'neutral'}>
                {result.taxEnabled ? `${result.taxRatePercent}% ${result.taxName}` : 'No tax estimate'}
              </Badge>
            ) : null
          }
        >
          {result ? (
            <div className="calc-result">
              <div className="calc-result__hero">
                <span className="calc-result__label">Suggested selling price</span>
                <strong className="calc-result__price">{formatMoney(result.suggestedPriceCents)}</strong>
                <span className="muted small">Before rounding: {formatMoney(result.rawPriceCents)}</span>
              </div>
              <div className="calc-result__grid">
                <div className="calc-metric">
                  <span className="calc-metric__label">Total material cost</span>
                  <strong>{formatMoney(result.totalMaterialCostCents)}</strong>
                </div>
                <div className="calc-metric">
                  <span className="calc-metric__label">Target profit</span>
                  <strong>{formatMoney(result.targetProfitCents)}</strong>
                  <span className="muted small">
                    {result.profitMode === 'percent' ? `${result.profitPercent}% markup on cost` : 'Fixed profit per item'}
                  </span>
                </div>
                <div className="calc-metric">
                  <span className="calc-metric__label">
                    {result.taxEnabled ? `${result.taxName} estimate` : 'Tax estimate'} ({result.taxRatePercent}%)
                  </span>
                  <strong>{formatMoney(result.estimatedTaxCents)}</strong>
                  <span className="muted small">Share of price set aside for the tax estimate</span>
                </div>
                <div className="calc-metric">
                  <span className="calc-metric__label">Remaining after tax</span>
                  <strong>{formatMoney(result.remainingCents)}</strong>
                  <span className="muted small">Price minus the tax estimate</span>
                </div>
                <div className="calc-metric calc-metric--accent">
                  <span className="calc-metric__label">Estimated profit after tax</span>
                  <strong>{formatMoney(result.estimatedProfitCents)}</strong>
                  <span className="muted small">If materials cost what you entered</span>
                </div>
                <div className="calc-metric">
                  <span className="calc-metric__label">Margin on price</span>
                  <strong>{formatPercent(result.marginPercent)}</strong>
                  <span className="muted small">Markup on cost: {formatPercent(result.markupOnCostPercent)}</span>
                </div>
              </div>
              <details className="calc-breakdown">
                <summary>Cost breakdown</summary>
                <dl className="kv">
                  {COST_FIELDS.map((f) => (
                    <div key={f.key}>
                      <dt>{f.label}</dt>
                      <dd>{formatMoney(result.costs?.[f.key] || 0)}</dd>
                    </div>
                  ))}
                  <div className="kv__total">
                    <dt>Total material cost</dt>
                    <dd>{formatMoney(result.totalMaterialCostCents)}</dd>
                  </div>
                </dl>
              </details>
              {result.taxNote ? (
                <p className="field__hint">
                  <Info size={13} aria-hidden="true" /> {result.taxNote}
                </p>
              ) : null}
            </div>
          ) : (
            <EmptyState icon={Calculator} title="No calculation yet">
              Fill in your material costs and press “Calculate suggested price”.
            </EmptyState>
          )}
        </Card>
      </div>

      <Card
        title="Saved calculator assumptions"
        subtitle="These defaults are stored in Website Settings → calculator. Draft assumptions are used by the calculator; publish them to make them the saved baseline."
      >
        <div className="stack-md">
          {assumptionError ? <Notice tone="danger">{assumptionError}</Notice> : null}
          <DraftBar
            dirty={assumptionDirty}
            hasUnpublishedChanges={Boolean(setting?.hasUnpublishedChanges)}
            saving={saving}
            publishing={publishing}
            onSave={saveAssumption}
            onPublish={publishAssumption}
            saveLabel="Save assumptions draft"
            publishLabel="Publish assumptions"
            hint="Assumptions are only internal defaults — they are never shown on the public website."
          />
          <div className="form-grid form-grid--2">
            <div className="panel-soft">
              <Toggle
                checked={Boolean(assumption.taxEnabled)}
                onChange={(v) => setAssumptionField('taxEnabled', v)}
                label="Apply tax / account estimate by default"
                hint="Turn off if you prefer to calculate without a tax estimate."
              />
            </div>
            <div className="form-grid form-grid--2">
              <Field label="Tax / account name" error={assumptionDirtyFields.taxName}>
                <TextInput value={assumption.taxName || ''} maxLength={60} onChange={(e) => setAssumptionField('taxName', e.target.value)} />
              </Field>
              <Field label="Rate (%)" error={assumptionDirtyFields.taxRatePercent}>
                <div className="money-input money-input--suffix">
                  <input
                    className="input"
                    type="number"
                    min="0"
                    max="99.99"
                    step="0.01"
                    value={assumption.taxRatePercent ?? ''}
                    onChange={(e) => setAssumptionField('taxRatePercent', e.target.value)}
                  />
                  <span aria-hidden="true">%</span>
                </div>
              </Field>
            </div>
            <Field label="Default profit markup on cost (%)" error={assumptionDirtyFields.defaultProfitPercent}>
              <div className="money-input money-input--suffix">
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="1"
                  value={assumption.defaultProfitPercent ?? ''}
                  onChange={(e) => setAssumptionField('defaultProfitPercent', e.target.value)}
                />
                <span aria-hidden="true">%</span>
              </div>
            </Field>
            <Field
              label="Note shown with calculations"
              error={assumptionDirtyFields.taxNote}
              hint="Remind yourself and future admins that the rate is only an estimate."
            >
              <TextArea rows={4} maxLength={800} value={assumption.taxNote || ''} onChange={(e) => setAssumptionField('taxNote', e.target.value)} />
            </Field>
          </div>
        </div>
      </Card>
    </div>
  );
}

function purposeIsTrue(value) {
  return value === true || value === 'true' || value === 1 || value === '1';
}

/* ====================================================================== */
/*  Promotions tab + main page                                             */
/* ====================================================================== */

export default function Pricing() {
  const [data, setData] = useState({ promotions: [], products: [], history: [] });
  const [priceHistory, setPriceHistory] = useState([]);
  const [promoHistory, setPromoHistory] = useState([]);
  const [calcSetting, setCalcSetting] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('promotions');
  const [editor, setEditor] = useState(null); // { promo: object|null }
  const [togglingId, setTogglingId] = useState('');
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const toast = useToast();
  const confirm = useConfirm();

  const loadPromotions = useCallback(async () => {
    setError('');
    try {
      const [promos, calc] = await Promise.all([apiGet('/api/admin/promotions'), apiGet('/api/admin/settings/calculator')]);
      setData({ promotions: promos.promotions || [], products: promos.products || [], history: promos.history || [] });
      setCalcSetting((prev) => calc || prev);
    } catch (err) {
      setError(err.message || 'Pricing data could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    setHistoryError('');
    try {
      const [ph, prh] = await Promise.all([apiGet('/api/admin/pricing/history'), apiGet('/api/admin/promotions/history')]);
      setPriceHistory(ph.history || []);
      setPromoHistory(prh.history || []);
      setHistoryLoaded(true);
    } catch (err) {
      setHistoryError(err.message || 'History could not be loaded.');
    }
  }, []);

  useEffect(() => {
    loadPromotions();
  }, [loadPromotions]);

  useEffect(() => {
    if (tab === 'history') loadHistory();
  }, [tab, loadHistory]);

  const promos = data.promotions;
  const counts = useMemo(() => {
    const c = { active: 0, scheduled: 0, disabled: 0, expired: 0 };
    for (const p of promos) c[p.status] = (c[p.status] || 0) + 1;
    return c;
  }, [promos]);

  const togglePromotion = async (promo) => {
    const nextEnabled = !promo.enabled;
    setTogglingId(promo.id);
    try {
      await apiPost(`/api/admin/promotions/${promo.id}/toggle`, { enabled: nextEnabled });
      await loadPromotions();
      toast.success(`“${promo.name}” ${nextEnabled ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      toast.error(err.message || 'The promotion could not be updated.');
    } finally {
      setTogglingId('');
    }
  };

  const removePromotion = async (promo) => {
    const ok = await confirm({
      title: `Delete “${promo.name}”?`,
      message:
        'Affected products return to their regular or special price. A “deleted” entry stays in promotion history for reference. This cannot be undone.',
      confirmLabel: 'Delete promotion',
      tone: 'danger',
    });
    if (!ok.confirmed) return;
    try {
      await apiDelete(`/api/admin/promotions/${promo.id}`);
      await loadPromotions();
      toast.success(`Promotion “${promo.name}” deleted.`);
    } catch (err) {
      toast.error(err.message || 'The promotion could not be deleted.');
    }
  };

  const historyActionTone = (action) =>
    action === 'created' ? 'success' : action === 'deleted' ? 'danger' : action === 'enabled' ? 'success' : 'neutral';

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Commerce"
        title="Pricing & Discounts"
        description="Promotions, genuine prior-price references and a private pricing calculator. Prices are always calculated from your stored regular price — never edited automatically."
        actions={
          <>
            <Button variant="outline" onClick={loadPromotions} loading={loading}>
              <RefreshCw size={15} aria-hidden="true" /> Refresh
            </Button>
            <Button variant="primary" onClick={() => setEditor({ promo: null })}>
              <Plus size={16} aria-hidden="true" /> New promotion
            </Button>
          </>
        }
      />

      {error ? (
        <Notice tone="danger" title="Pricing data could not be loaded.">
          {error} <Button variant="outline" size="sm" onClick={loadPromotions}>Try again</Button>
        </Notice>
      ) : null}

      <div className="tabs" role="tablist" aria-label="Pricing sections">
        {[
          { key: 'promotions', label: 'Promotions', badge: promos.length },
          { key: 'prices', label: 'Products & prior prices' },
          { key: 'history', label: 'Price & promotion history' },
          { key: 'calculator', label: 'Calculator' },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            className={cx('tab', tab === t.key && 'is-active')}
            onClick={() => setTab(t.key)}
          >
            {t.label}
            {t.badge !== undefined ? <span className="tab__badge">{t.badge}</span> : null}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="card">
          <Spinner label="Loading pricing data…" />
        </div>
      ) : tab === 'promotions' ? (
        <div className="stack-lg">
          <div className="stat-grid stat-grid--compact stat-grid--four">
            <div className="stat-card stat-card--static stat-card--mini">
              <p className="stat-card__label">Active now</p>
              <p className="stat-card__value">{counts.active}</p>
              <p className="stat-card__meta">Currently lowering selling prices</p>
            </div>
            <div className="stat-card stat-card--static stat-card--mini">
              <p className="stat-card__label">Scheduled</p>
              <p className="stat-card__value">{counts.scheduled}</p>
              <p className="stat-card__meta">Start automatically inside their date window</p>
            </div>
            <div className="stat-card stat-card--static stat-card--mini">
              <p className="stat-card__label">Disabled</p>
              <p className="stat-card__value">{counts.disabled}</p>
              <p className="stat-card__meta">Saved but switched off</p>
            </div>
            <div className="stat-card stat-card--static stat-card--mini">
              <p className="stat-card__label">Expired</p>
              <p className="stat-card__value">{counts.expired}</p>
              <p className="stat-card__meta">Past their end date</p>
            </div>
          </div>

          <Notice tone="info" title="How discounts combine">
            A product’s direct <strong>special price</strong> stands alone. A <strong>non-stackable</strong> promotion (the default) also stands alone. Only promotions you explicitly mark <strong>stackable</strong> combine with each other, in creation order. The lowest resulting price always wins.
          </Notice>

          <Card
            title={`${promos.length} promotion${promos.length === 1 ? '' : 's'}`}
            subtitle="Enable, schedule and target promotions. Changes take effect on the public website immediately."
            padded={false}
          >
            {promos.length === 0 ? (
              <EmptyState
                icon={BadgePercent}
                title="No promotions yet"
                action={
                  <Button variant="primary" onClick={() => setEditor({ promo: null })}>
                    <Plus size={16} aria-hidden="true" /> Create a promotion
                  </Button>
                }
              >
                Create a percentage discount, a fixed amount off, or set a fixed promotional price — with optional start and end dates.
              </EmptyState>
            ) : (
              <div className="promo-list">
                {promos.map((p) => {
                  const scope = p.allProducts ? 'All products' : `${p.productIds.length} product${p.productIds.length === 1 ? '' : 's'}`;
                  return (
                    <article key={p.id} className={cx('promo-card', !p.enabled && 'is-disabled')}>
                      <div className="promo-card__main">
                        <div className="promo-card__title-row">
                          <h3 className="promo-card__title">{p.name}</h3>
                          <StatusPill tone={STATUS_TONE[p.status] || 'neutral'}>{STATUS_LABEL[p.status] || p.status}</StatusPill>
                          {p.stackable ? <Badge tone="info">Stackable</Badge> : <Badge tone="neutral">Not stackable</Badge>}
                        </div>
                        <p className="promo-card__desc">
                          <strong>{describePromotion(p)}</strong> · {TYPE_LABELS[p.type] || p.type} · {scope}
                        </p>
                        <div className="promo-card__meta">
                          <span className="promo-badge-demo promo-badge-demo--xs" style={{ background: /^#[0-9a-fA-F]{6}$/.test(p.badgeColor || '') ? p.badgeColor : '#7a2b40' }}>
                            {p.label || (p.type === 'percentage' ? `-${p.value}%` : 'Offer')}
                          </span>
                          {p.label ? <span className="muted small">Custom badge text</span> : <span className="muted small">Automatic badge text</span>}
                          <span className="promo-card__dates">
                            <Clock size={14} aria-hidden="true" />
                            {p.startsAt ? formatDateTime(p.startsAt) : 'Starts immediately'}
                            {' → '}
                            {p.endsAt ? formatDateTime(p.endsAt) : 'No end date'}
                          </span>
                        </div>
                        {!p.allProducts && p.productIds.length ? (
                          <p className="muted small promo-card__targets">
                            Applies to:{' '}
                            {p.productIds
                              .slice(0, 5)
                              .map((id) => data.products.find((x) => x.id === id)?.name || id)
                              .join(', ')}
                            {p.productIds.length > 5 ? ` +${p.productIds.length - 5} more` : ''}
                          </p>
                        ) : null}
                      </div>
                      <div className="promo-card__actions">
                        <Button
                          variant={p.enabled ? 'outline' : 'primary'}
                          size="sm"
                          onClick={() => togglePromotion(p)}
                          loading={togglingId === p.id}
                        >
                          {p.enabled ? 'Disable' : 'Enable'}
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => setEditor({ promo: p })}>
                          <Pencil size={14} aria-hidden="true" /> Edit
                        </Button>
                        <IconButton label={`Delete ${p.name}`} className="icon-btn--danger" onClick={() => removePromotion(p)}>
                          <Trash2 size={16} />
                        </IconButton>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      ) : tab === 'prices' ? (
        <div className="stack-lg">
          <Notice tone="info" title="Genuine prior-price guidance (EU / Estonia)">
            When a product is on sale, the “was” price shown to customers should be the lowest price actually applied in the 30 days before the reduction. The prior reference below is calculated only from real recorded price history. If there is not enough history yet, it falls back to the regular price and says so — it is never invented.
          </Notice>
          <Card
            title="Product selling prices & prior references"
            subtitle="Read-only overview. Change regular and special prices on a product in Products; change promotional discounts in the Promotions tab."
            padded={false}
          >
            {data.products.length === 0 ? (
              <EmptyState icon={Tag} title="No products yet">
                Add products first, then return here to see how promotions affect them.
              </EmptyState>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Regular price</th>
                      <th>Special price</th>
                      <th>Current selling price</th>
                      <th>Active offer</th>
                      <th>Prior reference (30 days)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.products.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <strong>{p.name}</strong>
                          <div className="muted small">{p.status === 'published' ? 'Published' : 'Draft'}</div>
                        </td>
                        <td>{formatMoney(p.priceCents)}</td>
                        <td>{p.salePriceCents !== null && p.salePriceCents !== undefined ? formatMoney(p.salePriceCents) : <span className="muted">—</span>}</td>
                        <td>
                          {p.pricing?.isDiscounted ? (
                            <span className="price-cell">
                              <strong>{formatMoney(p.pricing.effectiveCents)}</strong>
                              <s className="muted">{formatMoney(p.pricing.regularCents)}</s>
                            </span>
                          ) : (
                            <strong>{formatMoney(p.pricing?.regularCents ?? p.priceCents)}</strong>
                          )}
                        </td>
                        <td>
                          {p.pricing?.isDiscounted ? (
                            <div className="stack-xs">
                              <Badge tone="rose">{p.pricing.label}</Badge>
                              <span className="muted small">
                                {p.pricing.source === 'sale'
                                  ? 'Special price (standalone)'
                                  : p.pricing.promotionName
                                    ? `Promotion: ${p.pricing.promotionName}`
                                    : 'Promotion'}
                              </span>
                            </div>
                          ) : (
                            <span className="muted">No discount</span>
                          )}
                        </td>
                        <td>
                          <strong>{formatMoney(p.prior?.priorCents ?? p.pricing?.regularCents ?? p.priceCents)}</strong>
                          <div className="muted small">
                            {p.prior?.hasHistory
                              ? `${p.prior.coveredDays} day${p.prior.coveredDays === 1 ? '' : 's'} of recorded price history`
                              : 'Not enough price history yet — regular price used as fallback'}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      ) : tab === 'history' ? (
        <div className="stack-lg">
          {historyError ? (
            <Notice tone="danger" title="History could not be loaded.">
              {historyError} <Button variant="outline" size="sm" onClick={loadHistory}>Try again</Button>
            </Notice>
          ) : null}
          <Card
            title="Promotion history"
            subtitle="Every promotion created, updated, enabled, disabled or deleted. Snapshots show the settings at that moment."
            actions={
              <Button variant="outline" size="sm" onClick={loadHistory}>
                <RefreshCw size={15} aria-hidden="true" /> Refresh
              </Button>
            }
            padded={false}
          >
            {!historyLoaded ? (
              <Spinner label="Loading history…" />
            ) : promoHistory.length === 0 ? (
              <EmptyState icon={Info} title="No promotion activity yet">
                History appears here after you create or change a promotion.
              </EmptyState>
            ) : (
              <div className="table-wrap">
                <table className="table table--compact">
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>Action</th>
                      <th>Promotion</th>
                      <th>Settings at the time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {promoHistory.slice(0, 80).map((h) => {
                      const s = h.snapshot || {};
                      return (
                        <tr key={h.id}>
                          <td className="nowrap">{formatDateTime(h.createdAt)}</td>
                          <td>
                            <Badge tone={historyActionTone(h.action)}>{h.action}</Badge>
                          </td>
                          <td>
                            <strong>{s.name || '—'}</strong>
                            <div className="muted small">{s.type ? describePromotion(s) : ''}</div>
                          </td>
                          <td className="cell-wrap small">
                            {s.type === 'percentage'
                              ? `${s.value}% off`
                              : s.type === 'fixed'
                                ? `${formatMoney(s.value)} off`
                                : s.type === 'fixed_price'
                                  ? `Price set to ${formatMoney(s.value)}`
                                  : '—'}
                            {' · '}
                            {s.allProducts ? 'All products' : `${(s.productIds || []).length} product(s)`}
                            {' · '}
                            {s.enabled ? 'enabled' : 'disabled'}
                            {s.stackable ? ' · stackable' : ' · not stackable'}
                            {s.startsAt ? ` · starts ${formatDateTime(s.startsAt)}` : ''}
                            {s.endsAt ? ` · ends ${formatDateTime(s.endsAt)}` : ''}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card
            title="Recorded price changes"
            subtitle="Snapshots of each product’s effective selling price whenever a price or promotion changes. Used for genuine prior-price references."
            padded={false}
          >
            {!historyLoaded ? (
              <Spinner label="Loading price history…" />
            ) : priceHistory.length === 0 ? (
              <EmptyState icon={Info} title="No price snapshots yet" />
            ) : (
              <div className="table-wrap">
                <table className="table table--compact">
                  <thead>
                    <tr>
                      <th>Recorded</th>
                      <th>Product</th>
                      <th>Regular price</th>
                      <th>Selling price then</th>
                      <th>Why</th>
                    </tr>
                  </thead>
                  <tbody>
                    {priceHistory.map((h) => (
                      <tr key={h.id}>
                        <td className="nowrap">{formatDateTime(h.createdAt)}</td>
                        <td>{h.productName || <span className="muted">Deleted product</span>}</td>
                        <td>{formatMoney(h.regularCents)}</td>
                        <td>
                          <strong>{formatMoney(h.effectiveCents)}</strong>
                        </td>
                        <td>
                          <Badge tone="neutral">{priceSourceLabel(h.source)}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      ) : (
        <CalculatorTab setting={calcSetting} onSettingChange={setCalcSetting} />
      )}

      {editor ? (
        <PromotionEditor
          promo={editor.promo}
          products={data.products}
          onClose={() => setEditor(null)}
          onSaved={async () => {
            setEditor(null);
            await loadPromotions();
            if (tab === 'history') loadHistory();
          }}
        />
      ) : null}
    </div>
  );
}
