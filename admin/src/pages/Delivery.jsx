import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  CircleHelp,
  Edit3,
  Info,
  MapPin,
  Plus,
  RefreshCw,
  Trash2,
  Truck,
} from 'lucide-react';
import { apiDelete, apiGet, apiPost, apiPut } from '../api.js';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  DraftBar,
  EmptyState,
  ErrorSummary,
  Field,
  IconButton,
  Modal,
  Notice,
  PageHeader,
  Spinner,
  StatusPill,
  TextArea,
  TextInput,
  Toggle,
  useConfirm,
  useHasGuard,
  useToast,
  useUnsavedGuard,
} from '../ui.jsx';
import { centsToInput, clone, cx, formatDateTime, formatMoney, parseMoney } from '../utils.js';

/* ====================================================================== */
/*  Delivery information tab                                               */
/* ====================================================================== */

function formFromDelivery(draft = {}) {
  return {
    intro: draft.intro || '',
    areas: draft.areas || '',
    preparation: draft.preparation || '',
    leadTime: draft.leadTime || '',
    freeThreshold: centsToInput(draft.freeThresholdCents),
    notes: draft.notes || '',
    pickup: {
      enabled: Boolean(draft.pickup?.enabled),
      location: draft.pickup?.location || '',
      hours: draft.pickup?.hours || '',
      instructions: draft.pickup?.instructions || '',
    },
    methods: (draft.methods || []).map((m) => ({
      id: m.id || '',
      name: m.name || '',
      area: m.area || '',
      price: centsToInput(m.priceCents),
      freeThreshold: centsToInput(m.freeThresholdCents),
      eta: m.eta || '',
      notes: m.notes || '',
      enabled: m.enabled !== false,
    })),
  };
}

function validateDelivery(form) {
  const errors = {};
  const free = parseMoney(form.freeThreshold);
  if (!free.ok) errors.freeThreshold = 'Enter a valid amount in euros, or leave it empty.';
  form.methods.forEach((m, i) => {
    if (!m.name.trim()) errors[`method-${i}-name`] = 'Give this delivery method a name.';
    const price = parseMoney(m.price);
    if (!price.ok) errors[`method-${i}-price`] = 'Enter a valid price in euros, or leave empty for “on request”.';
    const threshold = parseMoney(m.freeThreshold);
    if (!threshold.ok) errors[`method-${i}-freeThreshold`] = 'Enter a valid amount in euros, or leave empty.';
  });
  return errors;
}

function deliveryPayload(form) {
  const money = (raw) => {
    const m = parseMoney(raw);
    return m.ok ? m.cents : null;
  };
  return {
    intro: form.intro.trim(),
    areas: form.areas.trim(),
    preparation: form.preparation.trim(),
    leadTime: form.leadTime.trim(),
    freeThresholdCents: money(form.freeThreshold),
    notes: form.notes.trim(),
    pickup: {
      enabled: Boolean(form.pickup.enabled),
      location: form.pickup.location.trim(),
      hours: form.pickup.hours.trim(),
      instructions: form.pickup.instructions.trim(),
    },
    methods: form.methods.map((m) => ({
      id: m.id || undefined,
      name: m.name.trim(),
      area: m.area.trim(),
      priceCents: money(m.price),
      freeThresholdCents: money(m.freeThreshold),
      eta: m.eta.trim(),
      notes: m.notes.trim(),
      enabled: Boolean(m.enabled),
    })),
  };
}

function DeliveryTab({ dirtyRef }) {
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null);
  const [initial, setInitial] = useState('{}');
  const [hasUnpublished, setHasUnpublished] = useState(false);
  const [publishedAt, setPublishedAt] = useState('');
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [actionError, setActionError] = useState('');
  const [errors, setErrors] = useState({});
  const toast = useToast();
  const confirm = useConfirm();

  const applySetting = useCallback((data) => {
    setLoaded(true);
    setHasUnpublished(Boolean(data.hasUnpublishedChanges));
    setPublishedAt(data.publishedAt || '');
    const next = formFromDelivery(data.draft);
    setForm(next);
    setInitial(JSON.stringify(next));
  }, []);

  const load = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      const data = await apiGet('/api/admin/settings/delivery');
      applySetting(data);
    } catch (err) {
      setError(err.message || 'Delivery settings could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [applySetting]);

  useEffect(() => {
    load();
  }, [load]);

  const dirty = Boolean(loaded && form && JSON.stringify(form) !== initial);
  useEffect(() => {
    if (dirtyRef) dirtyRef.current = dirty;
    return () => {
      if (dirtyRef) dirtyRef.current = false;
    };
  }, [dirty, dirtyRef]);
  useUnsavedGuard(dirty, 'You have unsaved delivery information changes.');

  const set = (field, value) => setForm((f) => ({ ...f, [field]: value }));
  const setPickup = (field, value) => setForm((f) => ({ ...f, pickup: { ...f.pickup, [field]: value } }));
  const setMethod = (index, field, value) =>
    setForm((f) => ({ ...f, methods: f.methods.map((m, i) => (i === index ? { ...m, [field]: value } : m)) }));
  const addMethod = () =>
    setForm((f) => ({
      ...f,
      methods: [
        ...f.methods,
        { id: '', name: '', area: '', price: '', freeThreshold: '', eta: '', notes: '', enabled: true },
      ],
    }));
  const removeMethod = (index) => setForm((f) => ({ ...f, methods: f.methods.filter((_, i) => i !== index) }));
  const moveMethod = (index, dir) => {
    const target = index + dir;
    setForm((f) => {
      if (target < 0 || target >= f.methods.length) return f;
      const methods = [...f.methods];
      [methods[index], methods[target]] = [methods[target], methods[index]];
      return { ...f, methods };
    });
  };

  const save = async () => {
    const next = validateDelivery(form);
    setErrors(next);
    setActionError('');
    if (Object.keys(next).length) {
      setActionError('Please fix the highlighted fields before saving.');
      return false;
    }
    setSaving(true);
    try {
      const data = await apiPut('/api/admin/settings/delivery', deliveryPayload(form));
      applySetting(data);
      toast.success('Delivery information saved as draft.');
      return true;
    } catch (err) {
      setActionError(err.message || 'The delivery information could not be saved.');
      if (err.fields) setErrors(err.fields);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const publish = async () => {
    const ok = await confirm({
      title: 'Publish delivery information?',
      message: dirty
        ? 'Your current edits will be saved as the draft and published to the public delivery page immediately.'
        : 'The saved draft will be published to the public delivery page immediately.',
      confirmLabel: dirty ? 'Save and publish' : 'Publish now',
    });
    if (!ok.confirmed) return;
    setPublishing(true);
    setActionError('');
    try {
      let ready = true;
      if (dirty) ready = await save();
      if (!ready) return;
      const data = await apiPost('/api/admin/settings/delivery/publish', {});
      applySetting(data);
      toast.success('Delivery information published to the website.');
    } catch (err) {
      setActionError(err.message || 'The delivery information could not be published.');
    } finally {
      setPublishing(false);
    }
  };

  if (loading && !loaded) {
    return (
      <div className="card">
        <Spinner label="Loading delivery settings…" />
      </div>
    );
  }
  if (error || !form) {
    return (
      <Notice tone="danger" title="Delivery settings could not be loaded.">
        {error} <Button variant="outline" size="sm" onClick={load}>Try again</Button>
      </Notice>
    );
  }

  return (
    <div className="stack-lg">
      <DraftBar
        dirty={dirty}
        hasUnpublishedChanges={hasUnpublished}
        saving={saving}
        publishing={publishing}
        onSave={save}
        onPublish={publish}
        previewHref="/preview/delivery"
        previewTarget="delivery"
        saveLabel="Save draft"
        publishLabel="Publish"
        hint={publishedAt ? `Last published ${formatDateTime(publishedAt)}` : 'Never published — the site shows neutral defaults until you publish.'}
      />

      <Notice tone="warning" title="Only publish what you can honour">
        Add delivery areas, prices and times only when they are confirmed for your business. Anything left empty is not shown as a promise on the website — customers are asked to enquire instead. Nothing is invented for you.
      </Notice>

      {actionError ? (
        <Notice tone="danger" title="The delivery information was not saved">
          {actionError}
          <ErrorSummary errors={errors} />
        </Notice>
      ) : null}

      <Card title="Introduction & general information" subtitle="Shown at the top of the public delivery page and in the delivery policy section.">
        <div className="form-stack">
          <Field label="Intro paragraph" htmlFor="dl-intro" hint="One or two sentences about how delivery works at MercyAmoure.">
            <TextArea id="dl-intro" rows={3} maxLength={500} value={form.intro} onChange={(e) => set('intro', e.target.value)} />
          </Field>
          <div className="form-grid form-grid--2">
            <Field label="Delivery areas" htmlFor="dl-areas" hint="e.g. “Tartu city and nearby parishes”. Leave empty if not confirmed.">
              <TextArea id="dl-areas" rows={3} maxLength={600} value={form.areas} onChange={(e) => set('areas', e.target.value)} />
            </Field>
            <Field label="Preparation time" htmlFor="dl-prep" hint="How long handmade items take to prepare before dispatch.">
              <TextArea id="dl-prep" rows={3} maxLength={800} value={form.preparation} onChange={(e) => set('preparation', e.target.value)} />
            </Field>
          </div>
          <div className="form-grid form-grid--2">
            <Field label="Lead time" htmlFor="dl-lead" hint="Optional short line, e.g. “3–5 working days after confirmation”.">
              <TextInput id="dl-lead" value={form.leadTime} maxLength={200} onChange={(e) => set('leadTime', e.target.value)} />
            </Field>
            <Field label="Free delivery threshold (€)" error={errors.freeThreshold} hint="Optional. Leave empty if you do not offer free delivery.">
              <div className="money-input">
                <span aria-hidden="true">€</span>
                <input
                  className="input"
                  inputMode="decimal"
                  placeholder="Leave empty"
                  value={form.freeThreshold}
                  onChange={(e) => set('freeThreshold', e.target.value)}
                  aria-invalid={errors.freeThreshold ? 'true' : undefined}
                />
              </div>
            </Field>
          </div>
          <Field label="Good to know / notes" htmlFor="dl-notes" hint="Optional extra notes about packaging, timing or seasonal availability.">
            <TextArea id="dl-notes" rows={3} maxLength={800} value={form.notes} onChange={(e) => set('notes', e.target.value)} />
          </Field>
        </div>
      </Card>

      <Card
        title="Delivery methods"
        subtitle="Each method you add is listed on the delivery page. Leave price empty to show “on request” rather than a number."
        actions={
          form.methods.length < 20 ? (
            <Button variant="outline" size="sm" onClick={addMethod}>
              <Plus size={15} aria-hidden="true" /> Add method
            </Button>
          ) : null
        }
      >
        {form.methods.length === 0 ? (
          <EmptyState icon={Truck} title="No delivery methods yet">
            Nothing is promised on the website until you add a method and publish. Customers see a neutral message asking them to get in touch.
            <div className="empty-state__reset">
              <Button variant="outline" size="sm" onClick={addMethod}>
                <Plus size={15} aria-hidden="true" /> Add the first method
              </Button>
            </div>
          </EmptyState>
        ) : (
          <div className="variation-list">
            {form.methods.map((m, index) => (
              <div key={index} className={cx('method-card', !m.enabled && 'is-disabled')}>
                <div className="method-card__head">
                  <span className="method-card__num">{index + 1}</span>
                  <strong>{m.name.trim() || 'Untitled method'}</strong>
                  <div className="method-card__actions">
                    <IconButton label={`Move method ${index + 1} up`} onClick={() => moveMethod(index, -1)} disabled={index === 0}>
                      <ChevronUp size={16} />
                    </IconButton>
                    <IconButton label={`Move method ${index + 1} down`} onClick={() => moveMethod(index, 1)} disabled={index === form.methods.length - 1}>
                      <ChevronDown size={16} />
                    </IconButton>
                    <IconButton label={`Remove method ${index + 1}`} className="icon-btn--danger" onClick={() => removeMethod(index)}>
                      <Trash2 size={16} />
                    </IconButton>
                  </div>
                </div>
                <div className="form-grid form-grid--2">
                  <Field label="Method name" error={errors[`method-${index}-name`]} required>
                    <TextInput
                      value={m.name}
                      maxLength={80}
                      placeholder="e.g. Courier in Tartu"
                      onChange={(e) => setMethod(index, 'name', e.target.value)}
                    />
                  </Field>
                  <Field label="Area covered">
                    <TextInput
                      value={m.area}
                      maxLength={160}
                      placeholder="e.g. Tartu city"
                      onChange={(e) => setMethod(index, 'area', e.target.value)}
                    />
                  </Field>
                  <Field label="Price (€)" error={errors[`method-${index}-price`]} hint="Leave empty to display “price on request”.">
                    <div className="money-input">
                      <span aria-hidden="true">€</span>
                      <input
                        className="input"
                        inputMode="decimal"
                        placeholder="On request"
                        value={m.price}
                        onChange={(e) => setMethod(index, 'price', e.target.value)}
                        aria-invalid={errors[`method-${index}-price`] ? 'true' : undefined}
                      />
                    </div>
                  </Field>
                  <Field label="Free over (€)" error={errors[`method-${index}-freeThreshold`]} hint="Optional free-delivery threshold for this method.">
                    <div className="money-input">
                      <span aria-hidden="true">€</span>
                      <input
                        className="input"
                        inputMode="decimal"
                        placeholder="No threshold"
                        value={m.freeThreshold}
                        onChange={(e) => setMethod(index, 'freeThreshold', e.target.value)}
                        aria-invalid={errors[`method-${index}-freeThreshold`] ? 'true' : undefined}
                      />
                    </div>
                  </Field>
                  <Field label="Estimated time">
                    <TextInput
                      value={m.eta}
                      maxLength={100}
                      placeholder="e.g. 1–2 working days"
                      onChange={(e) => setMethod(index, 'eta', e.target.value)}
                    />
                  </Field>
                  <Field label="Notes">
                    <TextInput
                      value={m.notes}
                      maxLength={400}
                      placeholder="Optional details customers should know"
                      onChange={(e) => setMethod(index, 'notes', e.target.value)}
                    />
                  </Field>
                </div>
                <div className="method-card__foot">
                  <Toggle
                    checked={m.enabled}
                    onChange={(v) => setMethod(index, 'enabled', v)}
                    label="Show this method on the website"
                    hint="Disabled methods stay saved here but are hidden publicly."
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card title="Local pickup" subtitle="Only shown publicly when turned on and given details.">
        <div className="stack-md">
          <div className="panel-soft">
            <Toggle
              checked={form.pickup.enabled}
              onChange={(v) => setPickup('enabled', v)}
              label="Offer pickup by arrangement"
              hint="Turn on only if customers can actually collect from you."
            />
          </div>
          <div className="form-grid form-grid--2">
            <Field label="Pickup location" htmlFor="dl-pickup-loc" hint="Address or area — only publish what you are happy to share publicly.">
              <TextArea id="dl-pickup-loc" rows={2} maxLength={300} value={form.pickup.location} onChange={(e) => setPickup('location', e.target.value)} disabled={!form.pickup.enabled} />
            </Field>
            <Field label="Pickup hours" htmlFor="dl-pickup-hours">
              <TextInput id="dl-pickup-hours" value={form.pickup.hours} maxLength={200} placeholder="e.g. By arrangement, Mon–Fri" onChange={(e) => setPickup('hours', e.target.value)} disabled={!form.pickup.enabled} />
            </Field>
          </div>
          <Field label="Pickup instructions" htmlFor="dl-pickup-inst">
            <TextArea id="dl-pickup-inst" rows={2} maxLength={500} value={form.pickup.instructions} onChange={(e) => setPickup('instructions', e.target.value)} disabled={!form.pickup.enabled} />
          </Field>
        </div>
      </Card>

      <DraftBar
        dirty={dirty}
        hasUnpublishedChanges={hasUnpublished}
        saving={saving}
        publishing={publishing}
        onSave={save}
        onPublish={publish}
        previewHref="/preview/delivery"
        previewTarget="delivery"
        saveLabel="Save draft"
        publishLabel="Publish"
      />
    </div>
  );
}

/* ====================================================================== */
/*  FAQs tab                                                               */
/* ====================================================================== */

const emptyFaq = { question: '', answer: '', published: false };

function FaqEditor({ faq, onClose, onSaved }) {
  const isNew = !faq;
  const [form, setForm] = useState(() =>
    faq ? { question: faq.question || '', answer: faq.answer || '', published: Boolean(faq.published) } : clone(emptyFaq)
  );
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  const submit = async (event) => {
    event.preventDefault();
    const next = {};
    if (form.question.trim().length < 3) next.question = 'Enter a question (at least 3 characters).';
    if (form.published && form.answer.trim().length < 2) next.answer = 'Write an answer before publishing this question.';
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) {
      setFormError('Please check the highlighted fields.');
      return;
    }
    setSaving(true);
    try {
      const body = { question: form.question.trim(), answer: form.answer.trim(), published: Boolean(form.published) };
      const data = isNew ? await apiPost('/api/admin/faqs', body) : await apiPut(`/api/admin/faqs/${faq.id}`, body);
      toast.success(isNew ? (data.faq.published ? 'Question added and published.' : 'Question saved as a draft.') : data.faq.published ? 'Question updated and published.' : 'Question saved as a draft.');
      onSaved();
    } catch (err) {
      setFormError(err.message || 'The question could not be saved.');
      if (err.fields) setErrors(err.fields);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={isNew ? 'New question' : 'Edit question'}
      subtitle="Published questions with an answer appear on the public FAQ page immediately. Drafts stay private to the admin."
      size="lg"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="faq-form" loading={saving}>
            {isNew ? 'Add question' : 'Save question'}
          </Button>
        </>
      }
    >
      <form id="faq-form" className="form-stack" onSubmit={submit} noValidate>
        {formError ? <Notice tone="danger">{formError}</Notice> : null}
        <Field label="Question" error={errors.question} required>
          <TextInput
            value={form.question}
            maxLength={300}
            onChange={(e) => setForm((f) => ({ ...f, question: e.target.value }))}
            placeholder="e.g. How do I care for my candle?"
            autoFocus
          />
        </Field>
        <Field label="Answer" error={errors.answer} hint="Write in plain language. Required before the question can be published.">
          <TextArea
            rows={6}
            maxLength={5000}
            value={form.answer}
            onChange={(e) => setForm((f) => ({ ...f, answer: e.target.value }))}
            placeholder="Answer the question honestly with your own details…"
          />
        </Field>
        <div className="panel-soft">
          <Toggle
            checked={form.published}
            onChange={(v) => setForm((f) => ({ ...f, published: v }))}
            label="Published on the public FAQ page"
            hint="Turn off to keep this as an internal draft. A published question needs an answer."
          />
        </div>
      </form>
    </Modal>
  );
}

function FaqsTab({ onCounts }) {
  const [faqs, setFaqs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [busyId, setBusyId] = useState('');
  const toast = useToast();
  const confirm = useConfirm();

  const load = useCallback(async () => {
    setError('');
    try {
      const data = await apiGet('/api/admin/faqs');
      setFaqs(data.faqs || []);
    } catch (err) {
      setError(err.message || 'FAQs could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    onCounts?.({ total: faqs.length, published: faqs.filter((f) => f.published).length });
  }, [faqs, onCounts]);

  const move = async (index, dir) => {
    const target = index + dir;
    if (target < 0 || target >= faqs.length) return;
    const next = [...faqs];
    [next[index], next[target]] = [next[target], next[index]];
    setBusyId(faqs[index].id);
    try {
      const data = await apiPost('/api/admin/faqs/reorder', { ids: next.map((f) => f.id) });
      setFaqs(data.faqs || next);
      toast.success('Question order updated.');
    } catch (err) {
      toast.error(err.message || 'The order could not be updated.');
    } finally {
      setBusyId('');
    }
  };

  const togglePublished = async (faq) => {
    const nextPublished = !faq.published;
    if (nextPublished && (!faq.answer || faq.answer.trim().length < 2)) {
      setEditing({ ...faq, _needsAnswer: true });
      toast.info('Write an answer before publishing this question.');
      return;
    }
    setBusyId(faq.id);
    try {
      await apiPut(`/api/admin/faqs/${faq.id}`, { question: faq.question, answer: faq.answer, published: nextPublished });
      await load();
      toast.success(nextPublished ? 'Question published to the FAQ page.' : 'Question unpublished.');
    } catch (err) {
      toast.error(err.message || 'The question could not be updated.');
    } finally {
      setBusyId('');
    }
  };

  const remove = async (faq) => {
    const ok = await confirm({
      title: 'Delete this question?',
      message: `“${faq.question}” will be removed from the FAQ list${faq.published ? ' and from the public FAQ page' : ''}. This cannot be undone.`,
      confirmLabel: 'Delete question',
      tone: 'danger',
    });
    if (!ok.confirmed) return;
    try {
      await apiDelete(`/api/admin/faqs/${faq.id}`);
      setFaqs((list) => list.filter((f) => f.id !== faq.id));
      toast.success('Question deleted.');
    } catch (err) {
      toast.error(err.message || 'The question could not be deleted.');
    }
  };

  const publishedCount = useMemo(() => faqs.filter((f) => f.published).length, [faqs]);
  const draftCount = faqs.length - publishedCount;

  return (
    <div className="stack-lg">
      <Notice tone="info" title="Placeholder questions are drafts on purpose">
        We started you with six common questions (candle making, care, flower delivery, delivery areas, delivery times, contact). Their answers are empty and they are <strong>not published</strong>. Write your own honest answers — nothing is invented for you — then publish each one. Unpublished drafts never appear on the website.
      </Notice>

      <div className="stat-grid stat-grid--compact stat-grid--three">
        <div className="stat-card stat-card--static stat-card--mini">
          <p className="stat-card__label">Questions</p>
          <p className="stat-card__value">{faqs.length}</p>
          <p className="stat-card__meta">In the FAQ list</p>
        </div>
        <div className="stat-card stat-card--static stat-card--mini">
          <p className="stat-card__label">Published</p>
          <p className="stat-card__value">{publishedCount}</p>
          <p className="stat-card__meta">Visible on the public FAQ page</p>
        </div>
        <div className="stat-card stat-card--static stat-card--mini">
          <p className="stat-card__label">Drafts</p>
          <p className="stat-card__value">{draftCount}</p>
          <p className="stat-card__meta">Waiting for your answer</p>
        </div>
      </div>

      {error ? (
        <Notice tone="danger" title="FAQs could not be loaded.">
          {error} <Button variant="outline" size="sm" onClick={load}>Try again</Button>
        </Notice>
      ) : null}

      <Card
        title="Frequently asked questions"
        subtitle="Questions are shown on the public FAQ page in this order. Reorder with the arrows."
        padded={false}
        actions={
          <div className="toolbar">
            <a className="btn btn--ghost btn--sm" href="/preview/faq" target="_blank" rel="noreferrer">
              Preview FAQ page
            </a>
            <Button variant="outline" size="sm" onClick={load} loading={loading}>
              <RefreshCw size={15} aria-hidden="true" /> Refresh
            </Button>
            <Button variant="primary" size="sm" onClick={() => setEditing({ new: true })}>
              <Plus size={15} aria-hidden="true" /> New question
            </Button>
          </div>
        }
      >
        {loading && faqs.length === 0 ? (
          <Spinner label="Loading FAQs…" />
        ) : faqs.length === 0 ? (
          <EmptyState
            icon={CircleHelp}
            title="No questions yet"
            action={
              <Button variant="primary" onClick={() => setEditing({ new: true })}>
                <Plus size={16} aria-hidden="true" /> Add a question
              </Button>
            }
          >
            Add answers to common questions about your candles, flowers, delivery and contact details.
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table faq-table">
              <thead>
                <tr>
                  <th style={{ width: 96 }}>Order</th>
                  <th>Question & answer</th>
                  <th style={{ width: 130 }}>Status</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {faqs.map((faq, index) => (
                  <tr key={faq.id} className={cx(!faq.published && 'is-muted-row')}>
                    <td>
                      <div className="faq-order">
                        <IconButton label={`Move “${faq.question}” up`} onClick={() => move(index, -1)} disabled={index === 0 || busyId === faq.id}>
                          <ArrowUp size={15} />
                        </IconButton>
                        <IconButton label={`Move “${faq.question}” down`} onClick={() => move(index, 1)} disabled={index === faqs.length - 1 || busyId === faq.id}>
                          <ArrowDown size={15} />
                        </IconButton>
                      </div>
                    </td>
                    <td className="cell-wrap">
                      <strong>{faq.question}</strong>
                      {faq.answer && faq.answer.trim() ? (
                        <p className="faq-answer muted small">{faq.answer}</p>
                      ) : (
                        <p className="faq-answer faq-answer--empty small">
                          <Info size={13} aria-hidden="true" /> No answer yet — write one and publish to show it on the FAQ page.
                        </p>
                      )}
                      <div className="muted small">Updated {formatDateTime(faq.updatedAt)}</div>
                    </td>
                    <td>
                      <div className="stack-xs">
                        <StatusPill tone={faq.published ? 'synced' : 'draft'}>{faq.published ? 'Published' : 'Draft'}</StatusPill>
                        {faq.published ? (
                          <button type="button" className="link-btn small" onClick={() => togglePublished(faq)} disabled={busyId === faq.id}>
                            Unpublish
                          </button>
                        ) : (
                          <button type="button" className="link-btn small" onClick={() => togglePublished(faq)} disabled={busyId === faq.id}>
                            Publish
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="table__actions">
                      <IconButton label={`Edit “${faq.question}”`} onClick={() => setEditing(faq)}>
                        <Edit3 size={16} />
                      </IconButton>
                      <IconButton label={`Delete “${faq.question}”`} className="icon-btn--danger" onClick={() => remove(faq)}>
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

      <p className="muted small">
        The public FAQ page lives at <a href="/faq.html" target="_blank" rel="noreferrer">/faq.html</a> and questions also feed the FAQ block on the Contact page. Only published questions with an answer are shown.
      </p>

      {editing ? (
        <FaqEditor
          faq={editing.new ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await load();
          }}
        />
      ) : null}
    </div>
  );
}

/* ====================================================================== */
/*  Page                                                                   */
/* ====================================================================== */

export default function Delivery() {
  const [tab, setTab] = useState('delivery');
  const dirtyRef = useRef(false);
  const guardRef = useHasGuard();
  const confirm = useConfirm();
  const [counts, setCounts] = useState({ total: 0, published: 0 });

  const changeTab = async (next) => {
    if (next === tab) return;
    const guarded = typeof guardRef?.current === 'function' ? guardRef.current() : dirtyRef.current;
    if (guarded) {
      const ok = await confirm({
        title: 'Discard unsaved delivery changes?',
        message: 'You have unsaved edits on this tab. Switching tabs will lose them unless you stay and save the draft first.',
        confirmLabel: 'Discard and switch',
        cancelLabel: 'Stay on this tab',
        tone: 'danger',
      });
      if (!ok.confirmed) return;
    }
    setTab(next);
  };

  const onCounts = useCallback((c) => setCounts(c), []);

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Customer care"
        title="Shipping & Delivery"
        description="Delivery options, pickup, preparation times and the answers to common questions. Write only what you can honour — empty fields are hidden rather than filled with guesses."
      />

      <div className="tabs" role="tablist" aria-label="Shipping and delivery sections">
        <button type="button" role="tab" aria-selected={tab === 'delivery'} className={cx('tab', tab === 'delivery' && 'is-active')} onClick={() => changeTab('delivery')}>
          <Truck size={15} aria-hidden="true" /> Delivery information
        </button>
        <button type="button" role="tab" aria-selected={tab === 'faqs'} className={cx('tab', tab === 'faqs' && 'is-active')} onClick={() => changeTab('faqs')}>
          <CircleHelp size={15} aria-hidden="true" /> FAQs
          {counts.total ? (
            <span className="tab__badge">
              {counts.published}/{counts.total}
            </span>
          ) : null}
        </button>
        <span className="tabs__aside">
          <Badge tone="neutral">Draft → Preview → Publish</Badge>
        </span>
      </div>

      {tab === 'delivery' ? <DeliveryTab dirtyRef={dirtyRef} /> : <FaqsTab onCounts={onCounts} />}
    </div>
  );
}
