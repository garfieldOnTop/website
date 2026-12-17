import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  Image as ImageIcon,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  X,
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
  ImagePicker,
  Notice,
  PageHeader,
  Select,
  Spinner,
  StatusPill,
  TextArea,
  TextInput,
  useConfirm,
  useToast,
  useUnsavedGuard,
} from '../ui.jsx';
import {
  centsToInput,
  clone,
  cx,
  formatDateTime,
  formatMoney,
  fromDatetimeLocal,
  parseMoney,
} from '../utils.js';

const EDITOR_KEY = (id, nonce) => `${id || 'new'}-${nonce}`;

function formFromProduct(p) {
  return {
    name: p?.name || '',
    description: p?.description || '',
    notes: p?.notes || '',
    price: centsToInput(p?.priceCents),
    salePrice: centsToInput(p?.salePriceCents),
    categoryId: p?.categoryId || '',
    availability: p?.availability || '',
    status: p?.status === 'published' ? 'published' : 'draft',
    featured: Boolean(p?.featured),
    bestseller: Boolean(p?.bestseller),
    sort: p?.sort !== undefined && p?.sort !== null ? String(p?.sort) : '',
    variations: (p?.variations || []).map((v) => ({ name: v.name || '', options: (v.options || []).join(', ') })),
    imageIds: Array.isArray(p?.imageIds) ? [...p.imageIds] : p?.imageId ? [p.imageId] : [],
    imageId: p?.imageId || (p?.imageIds?.[0] ?? null),
  };
}

function validateProduct(form) {
  const errors = {};
  if (!form.name.trim()) errors.name = 'Product name is required.';
  const price = parseMoney(form.price);
  if (!price.ok || price.cents === null) errors.price = 'Enter a regular price in euros, for example 38.00.';
  else if (price.cents < 1) errors.price = 'Regular price must be greater than zero.';
  const sale = parseMoney(form.salePrice);
  if (!sale.ok) errors.salePrice = 'Enter a valid amount in euros or leave it empty.';
  else if (sale.cents !== null && price.ok && price.cents !== null && sale.cents >= price.cents) {
    errors.salePrice = 'Special price must be lower than the regular price. Leave it empty for no special price.';
  }
  form.variations.forEach((v, i) => {
    const hasName = v.name.trim().length > 0;
    const opts = v.options.split(',').map((s) => s.trim()).filter(Boolean);
    if (hasName || opts.length) {
      if (!hasName) errors[`variation-${i}`] = 'Give this option group a name (for example “Size”), or remove the row.';
      else if (!opts.length) errors[`variation-${i}`] = 'Add at least one choice, separated by commas.';
    }
  });
  if (form.sort !== '' && (!/^\d+$/.test(String(form.sort).trim()) || Number(form.sort) > 100000)) {
    errors.sort = 'Sort order must be a whole number between 0 and 100000.';
  }
  return errors;
}

function bodyFromForm(form) {
  const price = parseMoney(form.price);
  const sale = parseMoney(form.salePrice);
  return {
    name: form.name.trim(),
    description: form.description.trim(),
    notes: form.notes.trim(),
    priceCents: price.ok && price.cents !== null ? price.cents : NaN,
    salePriceCents: sale.ok ? sale.cents : null,
    categoryId: form.categoryId || null,
    availability: form.availability.trim(),
    status: form.status === 'published' ? 'published' : 'draft',
    featured: Boolean(form.featured),
    bestseller: Boolean(form.bestseller),
    sort: form.sort === '' ? undefined : Number(form.sort),
    variations: form.variations
      .map((v) => ({ name: v.name.trim(), options: v.options.split(',').map((s) => s.trim()).filter(Boolean) }))
      .filter((v) => v.name && v.options.length),
    imageIds: form.imageIds,
    imageId: form.imageId || null,
  };
}

/* ====================================================================== */
/*  Product editor                                                         */
/* ====================================================================== */

function ProductEditor({ product, categories, media, onBack, onSaved, onDeleted }) {
  const isNew = !product;
  const [form, setForm] = useState(() => formFromProduct(product));
  const [initial, setInitial] = useState(() => JSON.stringify(formFromProduct(product)));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();

  const dirty = JSON.stringify(form) !== initial;
  useUnsavedGuard(dirty, 'You have unsaved product changes.');

  const mediaById = useMemo(() => new Map(media.map((m) => [m.id, m])), [media]);

  const set = (field, value) => setForm((f) => ({ ...f, [field]: value }));

  const errorCount = Object.values(errors).filter(Boolean).length;

  const save = async (event) => {
    event?.preventDefault?.();
    const next = validateProduct(form);
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) {
      setFormError('Please fix the highlighted fields before saving.');
      return;
    }
    if (form.imageId && !form.imageIds.includes(form.imageId)) {
      setForm((f) => ({ ...f, imageIds: [form.imageId, ...f.imageIds] }));
    }
    setSaving(true);
    try {
      const body = bodyFromForm(form);
      const data = isNew ? await apiPost('/api/admin/products', body) : await apiPut(`/api/admin/products/${product.id}`, body);
      toast.success(isNew ? `Product “${data.product.name}” created${body.status === 'draft' ? ' as a draft' : ' and published'}.` : `Product “${data.product.name}” saved.`);
      onSaved(data.product, isNew);
    } catch (err) {
      setFormError(err.message || 'The product could not be saved.');
      if (err.fields) setErrors(err.fields);
      else if (/price/i.test(err.message || '')) setErrors({ price: err.message });
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (isNew) return;
    const ok = await confirm({
      title: `Delete “${product.name}”?`,
      message:
        product.pricing?.isDiscounted || product.status === 'published'
          ? 'This product is visible or referenced on the website (promotions, gifting picks and price history keep their records). Deleting removes it from the shop and cannot be undone.'
          : 'The product will be removed from the catalogue. This cannot be undone.',
      confirmLabel: 'Delete product',
      tone: 'danger',
    });
    if (!ok.confirmed) return;
    setDeleting(true);
    try {
      await apiDelete(`/api/admin/products/${product.id}`);
      toast.success(`Product “${product.name}” deleted.`);
      onDeleted();
    } catch (err) {
      toast.error(err.message || 'The product could not be deleted.');
    } finally {
      setDeleting(false);
    }
  };

  /* gallery helpers */
  const addGalleryImage = (id) => {
    if (!id) return;
    setForm((f) => {
      if (f.imageIds.includes(id)) return f;
      const imageIds = [...f.imageIds, id];
      return { ...f, imageIds, imageId: f.imageId || id };
    });
  };
  const removeGalleryImage = (id) => {
    setForm((f) => {
      const imageIds = f.imageIds.filter((x) => x !== id);
      const imageId = f.imageId === id ? imageIds[0] || null : f.imageId;
      return { ...f, imageIds, imageId };
    });
  };
  const makeMain = (id) => setForm((f) => ({ ...f, imageId: id }));
  const moveImage = (index, dir) => {
    const target = index + dir;
    if (target < 0 || target >= form.imageIds.length) return;
    setForm((f) => {
      const imageIds = [...f.imageIds];
      [imageIds[index], imageIds[target]] = [imageIds[target], imageIds[index]];
      return { ...f, imageIds };
    });
  };

  const addVariation = () => setForm((f) => ({ ...f, variations: [...f.variations, { name: '', options: '' }] }));
  const setVariation = (index, field, value) =>
    setForm((f) => ({ ...f, variations: f.variations.map((v, i) => (i === index ? { ...v, [field]: value } : v)) }));
  const removeVariation = (index) => setForm((f) => ({ ...f, variations: f.variations.filter((_, i) => i !== index) }));

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow={isNew ? 'Products / New' : 'Products / Edit'}
        title={isNew ? 'New product' : form.name || 'Edit product'}
        description={
          isNew
            ? 'Create a candle, bouquet or gift set. Save it as a draft first, check the preview, then publish when it is ready.'
            : `Last updated ${formatDateTime(product.updatedAt)}${product.pricing?.isDiscounted ? ` · currently selling at ${formatMoney(product.pricing.effectiveCents)} (${product.pricing.label})` : ''}.`
        }
        actions={
          <>
            <Button variant="ghost" onClick={onBack} disabled={saving || deleting}>
              <ArrowLeft size={16} aria-hidden="true" /> Back to products
            </Button>
            {!isNew ? (
              <Button variant="outline" className="btn--danger-outline" onClick={remove} loading={deleting} disabled={saving}>
                <Trash2 size={15} aria-hidden="true" /> Delete
              </Button>
            ) : null}
            <Button variant="primary" onClick={save} loading={saving} disabled={deleting || (!isNew && !dirty)}>
              {isNew ? 'Create product' : dirty ? 'Save changes' : 'Saved'}
            </Button>
          </>
        }
      />

      <div className="draft-bar draft-bar--plain">
        <div className="draft-bar__status">
          <StatusPill tone={form.status === 'published' ? 'synced' : 'draft'}>
            {form.status === 'published' ? 'Published' : 'Draft'}
          </StatusPill>
          {dirty ? <StatusPill tone="dirty">Unsaved changes</StatusPill> : <span className="draft-bar__hint">No unsaved changes</span>}
          {!isNew && product.slug ? <span className="draft-bar__hint mono">/shop.html#product-{product.slug}</span> : null}
        </div>
        <div className="draft-bar__actions">
          {!isNew && product.status === 'published' ? (
            <a className="btn btn--ghost btn--sm" href={`/shop.html?product=${encodeURIComponent(product.id)}`} target="_blank" rel="noreferrer">
              <Eye size={15} aria-hidden="true" /> View on shop
            </a>
          ) : null}
        </div>
      </div>

      {formError ? (
        <Notice tone="danger" title="The product was not saved">
          {formError}
          {errorCount ? (
            <ul className="error-list">
              {Object.entries(errors)
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <li key={k}>{v}</li>
                ))}
            </ul>
          ) : null}
        </Notice>
      ) : null}

      <form className="editor-layout" onSubmit={save} noValidate>
        <div className="stack-lg">
          <Card title="Product details">
            <div className="form-stack">
              <Field label="Product name" error={errors.name} required>
                <TextInput
                  value={form.name}
                  maxLength={140}
                  onChange={(e) => set('name', e.target.value)}
                  placeholder="e.g. Vanilla Bourbon Candle"
                  autoFocus={isNew}
                />
              </Field>
              <Field label="Description" error={errors.description} hint="Shown on the shop card and product view. Describe what it is, its scent or flowers, and its size.">
                <TextArea rows={4} maxLength={5000} value={form.description} onChange={(e) => set('description', e.target.value)} />
              </Field>
              <Field label="Notes line" error={errors.notes} hint="Optional short line shown under the product name, e.g. “Bourbon vanilla · tonka bean · warm amber”.">
                <TextInput value={form.notes} maxLength={400} onChange={(e) => set('notes', e.target.value)} />
              </Field>
            </div>
          </Card>

          <Card title="Pricing" subtitle="Prices are stored in euros and always displayed with two decimals.">
            <div className="form-grid form-grid--2">
              <Field label="Regular price (€)" error={errors.price} required hint="The everyday price before any special price or promotion.">
                <div className="money-input">
                  <span aria-hidden="true">€</span>
                  <input
                    className="input"
                    inputMode="decimal"
                    value={form.price}
                    onChange={(e) => set('price', e.target.value)}
                    placeholder="38.00"
                    aria-invalid={errors.price ? 'true' : undefined}
                  />
                </div>
              </Field>
              <Field
                label="Special price (€)"
                error={errors.salePrice}
                hint="Optional. Must be lower than the regular price. A special price is standalone and never combines with promotions."
              >
                <div className="money-input">
                  <span aria-hidden="true">€</span>
                  <input
                    className="input"
                    inputMode="decimal"
                    value={form.salePrice}
                    onChange={(e) => set('salePrice', e.target.value)}
                    placeholder="Leave empty for none"
                    aria-invalid={errors.salePrice ? 'true' : undefined}
                  />
                </div>
              </Field>
            </div>
            {!isNew && product.pricing ? (
              <div className="price-summary">
                <div>
                  <span className="price-summary__label">Current selling price</span>
                  <strong className="price-summary__value">{formatMoney(product.pricing.effectiveCents)}</strong>
                </div>
                <div>
                  <span className="price-summary__label">Regular price</span>
                  <span>{formatMoney(product.pricing.regularCents)}</span>
                </div>
                {product.pricing.isDiscounted ? (
                  <div>
                    <span className="price-summary__label">Active offer</span>
                    <Badge tone="rose">{product.pricing.label}</Badge>
                  </div>
                ) : null}
                <div>
                  <span className="price-summary__label">Prior reference price (30 days)</span>
                  <span>
                    {formatMoney(product.prior?.priorCents ?? product.pricing.regularCents)}
                    {product.prior?.hasHistory ? (
                      <span className="muted small"> · {product.prior.coveredDays} day{product.prior.coveredDays === 1 ? '' : 's'} of history</span>
                    ) : (
                      <span className="muted small"> · not enough history yet</span>
                    )}
                  </span>
                </div>
              </div>
            ) : null}
          </Card>

          <Card title="Images" subtitle="The first/main image is used on shop cards. Drag order with the arrows; choose which image is the main one.">
            {form.imageIds.length ? (
              <div className="gallery-editor">
                {form.imageIds.map((id, index) => {
                  const m = mediaById.get(id);
                  const isMain = form.imageId === id;
                  return (
                    <div key={id} className={cx('gallery-item', isMain && 'is-main')}>
                      <div className="gallery-item__img">
                        <img src={m?.url || `/api/media/${encodeURIComponent(id)}/file`} alt={m?.alt || m?.title || ''} loading="lazy" />
                        {isMain ? (
                          <span className="gallery-item__main">
                            <Star size={13} aria-hidden="true" /> Main image
                          </span>
                        ) : null}
                      </div>
                      <div className="gallery-item__body">
                        <strong>{m?.title || id}</strong>
                        <span className="muted small">{m ? `${m.width} × ${m.height} px` : 'Image'}</span>
                        <div className="gallery-item__actions">
                          {!isMain ? (
                            <Button size="sm" variant="outline" onClick={() => makeMain(id)}>
                              <Check size={14} aria-hidden="true" /> Make main
                            </Button>
                          ) : null}
                          <IconButton label={`Move ${m?.title || 'image'} up`} onClick={() => moveImage(index, -1)} disabled={index === 0}>
                            <ChevronUp size={16} />
                          </IconButton>
                          <IconButton label={`Move ${m?.title || 'image'} down`} onClick={() => moveImage(index, 1)} disabled={index === form.imageIds.length - 1}>
                            <ChevronDown size={16} />
                          </IconButton>
                          <IconButton
                            label={`Remove ${m?.title || 'image'} from product`}
                            className="icon-btn--danger"
                            onClick={() => removeGalleryImage(id)}
                          >
                            <X size={16} />
                          </IconButton>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="gallery-empty">
                <ImageIcon size={22} aria-hidden="true" />
                <p>No images yet. Add one below from the Media Library — you can also upload a new photo there.</p>
              </div>
            )}
            <div className="gallery-add">
              <ImagePicker
                label={form.imageIds.length ? 'Add another image' : 'Add an image'}
                value=""
                onChange={addGalleryImage}
                allowEmpty={false}
                hint="Pick from the Media Library or upload a new photo. Uploads are optimised to WebP automatically."
              />
            </div>
          </Card>

          <Card
            title="Options & variations"
            subtitle="Optional. Use this for sizes, colours, set contents or other choices customers should know about."
            actions={
              form.variations.length < 20 ? (
                <Button variant="outline" size="sm" onClick={addVariation}>
                  <Plus size={15} aria-hidden="true" /> Add option
                </Button>
              ) : null
            }
          >
            {form.variations.length ? (
              <div className="variation-list">
                {form.variations.map((v, index) => (
                  <div key={index} className="variation-row">
                    <Field label="Option name" error={errors[`variation-${index}`]}>
                      <TextInput
                        value={v.name}
                        maxLength={60}
                        placeholder="e.g. Size"
                        onChange={(e) => setVariation(index, 'name', e.target.value)}
                      />
                    </Field>
                    <Field label="Choices (comma separated)" error={errors[`variation-${index}`] ? '' : undefined}>
                      <TextInput
                        value={v.options}
                        maxLength={400}
                        placeholder="e.g. Small, Medium, Large"
                        onChange={(e) => setVariation(index, 'options', e.target.value)}
                      />
                    </Field>
                    <IconButton label={`Remove option group ${index + 1}`} className="icon-btn--danger" onClick={() => removeVariation(index)}>
                      <Trash2 size={16} />
                    </IconButton>
                  </div>
                ))}
              </div>
            ) : (
              <p className="empty-inline">No options added. Most candles and bouquets do not need any.</p>
            )}
          </Card>
        </div>

        <aside className="stack-lg">
          <Card title="Publishing">
            <div className="form-stack">
              <Field label="Status" hint="Visitors only see published products. Drafts stay private to the admin.">
                <Select value={form.status} onChange={(e) => set('status', e.target.value)}>
                  <option value="draft">Draft — hidden from the shop</option>
                  <option value="published">Published — visible in the shop</option>
                </Select>
              </Field>
              <Checkbox
                label="Featured product"
                checked={form.featured}
                onChange={(v) => set('featured', v)}
                hint="May appear in the homepage “house edit” section."
              />
              <Checkbox
                label="Bestseller"
                checked={form.bestseller}
                onChange={(v) => set('bestseller', v)}
                hint="May appear in the homepage “Most loved” section."
              />
            </div>
          </Card>

          <Card title="Organisation">
            <div className="form-stack">
              <Field label="Category" error={errors.categoryId} hint="Controls how customers filter the shop.">
                <Select value={form.categoryId} onChange={(e) => set('categoryId', e.target.value)}>
                  <option value="">No category</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label="Availability note"
                error={errors.availability}
                hint="Optional. Leave empty unless you want to say something specific, e.g. “Made to order — 3 days”. Nothing is invented for you."
              >
                <TextInput
                  value={form.availability}
                  maxLength={200}
                  onChange={(e) => set('availability', e.target.value)}
                  placeholder="Empty = no note shown"
                />
              </Field>
              <Field
                label="Sort order"
                error={errors.sort}
                hint={isNew ? 'Lower numbers appear first in the shop. Leave empty to place it at the end.' : 'Set when the product was created.'}
              >
                <TextInput
                  type="number"
                  min="0"
                  max="100000"
                  step="1"
                  value={form.sort}
                  onChange={(e) => set('sort', e.target.value)}
                  disabled={!isNew}
                />
              </Field>
            </div>
          </Card>

          <Card title="Save">
            <p className="muted">Product changes go live for published products as soon as you save. Drafts remain private.</p>
            <div className="form-actions form-actions--stack">
              <Button variant="primary" type="submit" loading={saving} disabled={deleting || (!isNew && !dirty)}>
                {isNew ? 'Create product' : dirty ? 'Save changes' : 'Saved'}
              </Button>
              <Button variant="ghost" onClick={onBack} disabled={saving || deleting}>
                Cancel
              </Button>
            </div>
            {isNew ? (
              <p className="field__hint">Tip: start with status “Draft” to prepare everything before customers can see it.</p>
            ) : null}
          </Card>
        </aside>
      </form>
    </div>
  );
}

/* ====================================================================== */
/*  Product list                                                           */
/* ====================================================================== */

export default function Products() {
  const [data, setData] = useState({ products: [], categories: [], media: [], promotions: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editor, setEditor] = useState(null); // { id, nonce }
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [categoryId, setCategoryId] = useState('all');
  const [sort, setSort] = useState('sort');
  const toast = useToast();
  const confirm = useConfirm();

  const load = useCallback(async () => {
    setError('');
    try {
      const result = await apiGet('/api/admin/products');
      setData({
        products: result.products || [],
        categories: result.categories || [],
        media: result.media || [],
        promotions: result.promotions || [],
      });
    } catch (err) {
      setError(err.message || 'Products could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const categoryName = useCallback(
    (id) => data.categories.find((c) => c.id === id)?.name || '',
    [data.categories]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = data.products.filter((p) => {
      if (status !== 'all' && p.status !== status) return false;
      if (categoryId === 'all') {
        /* all */
      } else if (categoryId === 'none' && p.categoryId) return false;
      else if (categoryId !== 'none' && p.categoryId !== categoryId) return false;
      if (!q) return true;
      return `${p.name} ${p.description} ${p.notes} ${p.availability} ${p.slug}`.toLowerCase().includes(q);
    });
    list = [...list].sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'price-asc') return (a.pricing?.effectiveCents || 0) - (b.pricing?.effectiveCents || 0);
      if (sort === 'price-desc') return (b.pricing?.effectiveCents || 0) - (a.pricing?.effectiveCents || 0);
      if (sort === 'updated') return new Date(b.updatedAt) - new Date(a.updatedAt);
      if (sort === 'created') return new Date(a.createdAt) - new Date(b.createdAt);
      return (a.sort || 0) - (b.sort || 0) || new Date(a.createdAt) - new Date(b.createdAt);
    });
    return list;
  }, [data.products, search, status, categoryId, sort]);

  const activePromotions = data.promotions.filter((p) => p.enabled).length;
  const published = data.products.filter((p) => p.status === 'published').length;
  const drafts = data.products.length - published;
  const discounted = data.products.filter((p) => p.pricing?.isDiscounted).length;

  if (editor) {
    const product = editor.id ? data.products.find((p) => p.id === editor.id) || null : null;
    if (editor.id && !product && !loading) {
      return (
        <div className="stack-lg">
          <Notice tone="warning" title="That product no longer exists.">
            It may have been deleted in another tab.
            <div className="form-actions" style={{ marginTop: 12 }}>
              <Button variant="outline" onClick={() => setEditor(null)}>
                Back to products
              </Button>
            </div>
          </Notice>
        </div>
      );
    }
    return (
      <ProductEditor
        key={EDITOR_KEY(editor.id, editor.nonce)}
        product={product}
        categories={data.categories}
        media={data.media}
        onBack={() => setEditor(null)}
        onSaved={async (saved, wasNew) => {
          const result = await apiGet('/api/admin/products').catch(() => null);
          if (result) {
            setData({
              products: result.products || [],
              categories: result.categories || [],
              media: result.media || [],
              promotions: result.promotions || [],
            });
          } else {
            await load();
          }
          setEditor({ id: saved.id, nonce: (editor.nonce || 0) + 1 });
        }}
        onDeleted={async () => {
          await load();
          setEditor(null);
        }}
      />
    );
  }

  const remove = async (product) => {
    const ok = await confirm({
      title: `Delete “${product.name}”?`,
      message: `This removes the product from the shop${product.status === 'published' ? ' immediately' : ''} and cannot be undone. Existing price history rows are kept for reference.`,
      confirmLabel: 'Delete product',
      tone: 'danger',
    });
    if (!ok.confirmed) return;
    try {
      await apiDelete(`/api/admin/products/${product.id}`);
      setData((d) => ({ ...d, products: d.products.filter((p) => p.id !== product.id) }));
      toast.success(`Product “${product.name}” deleted.`);
    } catch (err) {
      toast.error(err.message || 'The product could not be deleted.');
    }
  };

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Catalogue"
        title="Products"
        description="Candles, bouquets and gift sets in the shop. Edit prices, photos, categories and availability; publish or keep as drafts."
        actions={
          <>
            <Button variant="outline" onClick={load} loading={loading}>
              <RefreshCw size={15} aria-hidden="true" /> Refresh
            </Button>
            <Button variant="primary" onClick={() => setEditor({ id: null, nonce: Date.now() })}>
              <Plus size={16} aria-hidden="true" /> New product
            </Button>
          </>
        }
      />

      {error ? (
        <Notice tone="danger" title="Products could not be loaded.">
          {error} <Button variant="outline" size="sm" onClick={load}>Try again</Button>
        </Notice>
      ) : null}

      {!loading && !error ? (
        <div className="stat-grid stat-grid--compact stat-grid--four">
          <div className="stat-card stat-card--static stat-card--mini">
            <p className="stat-card__label">Total products</p>
            <p className="stat-card__value">{data.products.length}</p>
            <p className="stat-card__meta">Across {data.categories.length} categories</p>
          </div>
          <div className="stat-card stat-card--static stat-card--mini">
            <p className="stat-card__label">Published</p>
            <p className="stat-card__value">{published}</p>
            <p className="stat-card__meta">Visible in the public shop</p>
          </div>
          <div className="stat-card stat-card--static stat-card--mini">
            <p className="stat-card__label">Drafts</p>
            <p className="stat-card__value">{drafts}</p>
            <p className="stat-card__meta">Only visible to signed-in admins</p>
          </div>
          <div className="stat-card stat-card--static stat-card--mini">
            <p className="stat-card__label">On offer now</p>
            <p className="stat-card__value">{discounted}</p>
            <p className="stat-card__meta">
              {activePromotions} enabled promotion{activePromotions === 1 ? '' : 's'} in Pricing &amp; Discounts
            </p>
          </div>
        </div>
      ) : null}

      <Card
        title={loading ? 'Products' : `${filtered.length} of ${data.products.length} product${data.products.length === 1 ? '' : 's'}`}
        subtitle="Search, filter by status or category, and sort."
        padded={false}
        actions={
          <div className="toolbar toolbar--wrap">
            <div className="search-box">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                className="input"
                placeholder="Search products…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search products"
              />
            </div>
            <Select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">All statuses</option>
              <option value="published">Published</option>
              <option value="draft">Drafts</option>
            </Select>
            <Select aria-label="Filter by category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="all">All categories</option>
              {data.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              <option value="none">No category</option>
            </Select>
            <Select aria-label="Sort products" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="sort">Shop order</option>
              <option value="name">Name A–Z</option>
              <option value="price-asc">Price: low to high</option>
              <option value="price-desc">Price: high to low</option>
              <option value="updated">Recently updated</option>
              <option value="created">Oldest first</option>
            </Select>
          </div>
        }
      >
        {loading ? (
          <Spinner label="Loading products…" />
        ) : data.products.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No products yet"
            action={
              <Button variant="primary" onClick={() => setEditor({ id: null, nonce: Date.now() })}>
                <Plus size={16} aria-hidden="true" /> Add your first product
              </Button>
            }
          >
            Products you add here appear in the public shop once their status is “Published”.
          </EmptyState>
        ) : filtered.length === 0 ? (
          <EmptyState icon={Search} title="No products match these filters">
            <p>Try a different search or clear the filters.</p>
            <div className="empty-state__reset">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearch('');
                  setStatus('all');
                  setCategoryId('all');
                }}
              >
                Clear filters
              </Button>
            </div>
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table product-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Category</th>
                  <th>Status</th>
                  <th>Price</th>
                  <th>Flags</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div className="product-cell">
                        <div className="product-cell__thumb">
                          {p.image?.url ? <img src={p.image.url} alt="" loading="lazy" /> : <ImageIcon size={20} aria-hidden="true" />}
                        </div>
                        <div>
                          <button type="button" className="link-btn link-btn--strong" onClick={() => setEditor({ id: p.id, nonce: Date.now() })}>
                            {p.name}
                          </button>
                          {p.notes ? <div className="muted small product-cell__notes">{p.notes}</div> : null}
                          {p.availability ? <div className="muted small">Availability: {p.availability}</div> : null}
                        </div>
                      </div>
                    </td>
                    <td>{p.categoryId ? categoryName(p.categoryId) || <span className="muted">—</span> : <span className="muted">None</span>}</td>
                    <td>
                      <StatusPill tone={p.status === 'published' ? 'synced' : 'draft'}>{p.status === 'published' ? 'Published' : 'Draft'}</StatusPill>
                    </td>
                    <td className="nowrap">
                      <div className="price-cell">
                        {p.pricing?.isDiscounted ? (
                          <>
                            <strong>{formatMoney(p.pricing.effectiveCents)}</strong>
                            <s className="muted">{formatMoney(p.pricing.regularCents)}</s>
                            <Badge tone="rose">{p.pricing.label}</Badge>
                          </>
                        ) : (
                          <strong>{formatMoney(p.pricing?.regularCents ?? p.priceCents)}</strong>
                        )}
                      </div>
                    </td>
                    <td>
                      <div className="flag-row">
                        {p.featured ? <Badge tone="info">Featured</Badge> : null}
                        {p.bestseller ? <Badge tone="gold">Bestseller</Badge> : null}
                        {!p.featured && !p.bestseller ? <span className="muted">—</span> : null}
                      </div>
                    </td>
                    <td className="table__actions">
                      <IconButton label={`Edit ${p.name}`} onClick={() => setEditor({ id: p.id, nonce: Date.now() })}>
                        <Pencil size={16} />
                      </IconButton>
                      <IconButton label={`Delete ${p.name}`} className="icon-btn--danger" onClick={() => remove(p)}>
                        <Trash2 size={16} />
                      </IconButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
