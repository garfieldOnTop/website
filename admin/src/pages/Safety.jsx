import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  ExternalLink,
  FileText,
  Flame,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { apiDelete, apiForm, apiGet, apiPost } from '../api.js';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  EmptyState,
  Field,
  IconButton,
  Modal,
  Notice,
  PageHeader,
  Select,
  Spinner,
  TextArea,
  TextInput,
  Toggle,
  useConfirm,
  useToast,
} from '../ui.jsx';
import { cx, formatBytes, formatDate, formatDateTime } from '../utils.js';

const ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp';

const scopeLabel = (scopes, value) => scopes.find((s) => s.value === value)?.label || value || 'Other material';

/* ====================================================================== */
/*  SDS document editor                                                    */
/* ====================================================================== */

function DocEditor({ doc, scopes, products, onClose, onSaved }) {
  const isNew = !doc;
  const [form, setForm] = useState(() => ({
    title: doc?.title || '',
    scope: doc?.scope || (isNew ? 'other' : 'other'),
    productId: doc?.productId || '',
    supplier: doc?.supplier || '',
    docDate: doc?.docDate || '',
    notes: doc?.notes || '',
  }));
  const [file, setFile] = useState(null);
  const [removeFile, setRemoveFile] = useState(false);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const set = (field, value) => setForm((f) => ({ ...f, [field]: value }));

  const submit = async (event) => {
    event.preventDefault();
    const next = {};
    if (form.title.trim().length < 2) next.title = 'Document title is required.';
    if (form.docDate && !/^\d{4}-\d{2}-\d{2}$/.test(form.docDate)) next.docDate = 'Use a valid date (YYYY-MM-DD) or leave it empty.';
    if (file && file.size > 3.5 * 1024 * 1024) next.file = 'The file is larger than 3.5 MB. Compress the PDF or upload a smaller scan.';
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) return;
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('title', form.title.trim());
      fd.append('scope', form.scope);
      fd.append('productId', form.productId || '');
      fd.append('supplier', form.supplier.trim());
      fd.append('docDate', form.docDate || '');
      fd.append('notes', form.notes.trim());
      if (file) fd.append('file', file, file.name);
      if (!isNew && removeFile && !file) fd.append('removeFile', '1');
      const data = await apiForm(isNew ? '/api/admin/safety/docs' : `/api/admin/safety/docs/${doc.id}`, fd, isNew ? 'POST' : 'PUT');
      toast.success(isNew ? `Safety data sheet “${data.doc.title}” added.` : `Safety data sheet “${data.doc.title}” updated.`);
      onSaved(data.safety);
    } catch (err) {
      setFormError(err.message || 'The safety data sheet could not be saved.');
      if (err.fields) setErrors(err.fields);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={isNew ? 'Add safety data sheet (SDS)' : `Edit “${doc.title}”`}
      subtitle="Keep the supplier’s actual SDS on file for each wax, fragrance oil or finished product. Files are stored privately and only open for signed-in admins."
      size="lg"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="sds-form" loading={saving}>
            {isNew ? 'Add document' : 'Save document'}
          </Button>
        </>
      }
    >
      <form id="sds-form" className="form-stack" onSubmit={submit} noValidate>
        {formError ? <Notice tone="danger">{formError}</Notice> : null}
        <div className="form-grid form-grid--2">
          <Field label="Document title" error={errors.title} required hint="e.g. “Supplier SDS — Soy wax blend”.">
            <TextInput value={form.title} maxLength={160} onChange={(e) => set('title', e.target.value)} placeholder="Document title" autoFocus />
          </Field>
          <Field label="Applies to" error={errors.scope} hint="What this document covers.">
            <Select value={form.scope} onChange={(e) => set('scope', e.target.value)}>
              {scopes.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Linked product" error={errors.productId} hint="Optional. Link it to a product so the checklist counts it.">
            <Select value={form.productId} onChange={(e) => set('productId', e.target.value)}>
              <option value="">Not linked to a product</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Supplier" error={errors.supplier} hint="Who supplied the material or document.">
            <TextInput value={form.supplier} maxLength={160} onChange={(e) => set('supplier', e.target.value)} />
          </Field>
          <Field label="Document date" error={errors.docDate} hint="Issue or revision date printed on the document.">
            <TextInput type="date" value={form.docDate} onChange={(e) => set('docDate', e.target.value)} />
          </Field>
        </div>
        <Field label="Notes" error={errors.notes} hint="Optional. Batch numbers, revision, storage notes or anything you need to remember.">
          <TextArea rows={3} maxLength={1000} value={form.notes} onChange={(e) => set('notes', e.target.value)} />
        </Field>
        <Field
          label={isNew ? 'SDS file (PDF or image)' : 'Replace SDS file (PDF or image)'}
          error={errors.file}
          hint="PDF, PNG, JPEG or WebP up to 3.5 MB. You can save the record now and add the file later — it will show as missing until you do."
        >
          {doc?.file ? (
            <div className="file-current">
              <a href={doc.file.url} target="_blank" rel="noreferrer" className="file-current__link">
                <FileText size={16} aria-hidden="true" />
                {doc.file.originalName || doc.file.filename}
                <span className="muted small"> · {formatBytes(doc.file.size)}</span>
                <ExternalLink size={13} aria-hidden="true" />
              </a>
              {!file ? (
                <label className="checkline checkline--inline">
                  <input
                    type="checkbox"
                    checked={removeFile}
                    onChange={(e) => setRemoveFile(e.target.checked)}
                  />
                  <span>Remove current file</span>
                </label>
              ) : null}
            </div>
          ) : null}
          <label className={cx('file-drop', file && 'has-file')}>
            <Upload size={18} aria-hidden="true" />
            <span>{file ? file.name : doc?.file ? 'Choose a new file to replace the current one' : 'Choose a PDF or image file'}</span>
            <input
              type="file"
              accept={ACCEPT}
              className="visually-hidden"
              onChange={(e) => {
                const selected = e.target.files?.[0] || null;
                setFile(selected);
                if (selected) setRemoveFile(false);
                e.target.value = '';
              }}
            />
          </label>
        </Field>
      </form>
    </Modal>
  );
}

/* ====================================================================== */
/*  CLP label editor                                                       */
/* ====================================================================== */

function LabelEditor({ label, products, pictograms, onClose, onSaved }) {
  const isNew = !label;
  const [form, setForm] = useState(() => ({
    productId: label?.productId || '',
    candleName: label?.candleName || '',
    fragrance: label?.fragrance || '',
    supplierInfo: label?.supplierInfo || '',
    hazardClassification: label?.hazardClassification || '',
    hazardStatements: label?.hazardStatements || '',
    precautionaryStatements: label?.precautionaryStatements || '',
    allergens: label?.allergens || '',
    fireInstructions: label?.fireInstructions || '',
    reviewed: Boolean(label?.reviewed),
    reviewNotes: label?.reviewNotes || '',
  }));
  const [selectedPictograms, setSelectedPictograms] = useState(() => new Set(label?.pictograms || []));
  const [file, setFile] = useState(null);
  const [removeFile, setRemoveFile] = useState(false);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const set = (field, value) => setForm((f) => ({ ...f, [field]: value }));

  const togglePictogram = (code) =>
    setSelectedPictograms((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });

  const pickProduct = (id) => {
    setForm((f) => {
      const chosen = products.find((p) => p.id === id);
      return { ...f, productId: id, candleName: !f.candleName && chosen ? chosen.name : f.candleName };
    });
  };

  const submit = async (event) => {
    event.preventDefault();
    const next = {};
    if (!form.candleName.trim() && !form.productId) next.candleName = 'Add the candle / product name or link a product.';
    if (file && file.size > 3.5 * 1024 * 1024) next.label = 'The file is larger than 3.5 MB. Upload a smaller image or PDF.';
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) return;
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('productId', form.productId || '');
      fd.append('candleName', form.candleName.trim());
      fd.append('fragrance', form.fragrance.trim());
      fd.append('supplierInfo', form.supplierInfo.trim());
      fd.append('hazardClassification', form.hazardClassification.trim());
      fd.append('hazardStatements', form.hazardStatements.trim());
      fd.append('precautionaryStatements', form.precautionaryStatements.trim());
      fd.append('allergens', form.allergens.trim());
      fd.append('pictograms', JSON.stringify([...selectedPictograms]));
      fd.append('fireInstructions', form.fireInstructions.trim());
      fd.append('reviewed', form.reviewed ? '1' : '0');
      fd.append('reviewNotes', form.reviewNotes.trim());
      if (file) fd.append('label', file, file.name);
      if (!isNew && removeFile && !file) fd.append('removeFile', '1');
      const data = await apiForm(isNew ? '/api/admin/safety/labels' : `/api/admin/safety/labels/${label.id}`, fd, isNew ? 'POST' : 'PUT');
      toast.success(isNew ? 'CLP safety label record created.' : 'CLP safety label record updated.');
      onSaved(data.safety);
    } catch (err) {
      setFormError(err.message || 'The safety label could not be saved.');
      if (err.fields) setErrors(err.fields);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={isNew ? 'New CLP safety label record' : `Edit label — ${label.candleName || label.productName || 'candle'}`}
      subtitle="Copy the classification, hazard and precautionary statements from your supplier’s documentation. The CMS never generates or guesses classifications."
      size="xl"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="label-form" loading={saving}>
            {isNew ? 'Create label record' : 'Save label record'}
          </Button>
        </>
      }
    >
      <form id="label-form" className="label-editor" onSubmit={submit} noValidate>
        {formError ? <Notice tone="danger">{formError}</Notice> : null}
        <div className="stack-md">
          <div className="form-grid form-grid--2">
            <Field label="Linked product" hint="Optional. Links this label to a product in the compliance checklist.">
              <Select value={form.productId} onChange={(e) => pickProduct(e.target.value)}>
                <option value="">Not linked to a product</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Candle / product name" error={errors.candleName} required hint="Name as it appears on the label.">
              <TextInput value={form.candleName} maxLength={160} onChange={(e) => set('candleName', e.target.value)} placeholder="e.g. Vanilla Bourbon Candle" />
            </Field>
            <Field label="Fragrance / scent" hint="Fragrance name or composition as given by the supplier.">
              <TextInput value={form.fragrance} maxLength={160} onChange={(e) => set('fragrance', e.target.value)} />
            </Field>
            <Field label="Supplier details" hint="Supplier name and address / contact as required on the label.">
              <TextInput value={form.supplierInfo} maxLength={400} onChange={(e) => set('supplierInfo', e.target.value)} />
            </Field>
          </div>

          <Field
            label="Hazard classification"
            hint="From the supplier’s SDS / CLP information, e.g. “Contains: … May produce an allergic reaction” or the classification class and category. Never guess — copy from the documentation."
          >
            <TextArea rows={2} maxLength={600} value={form.hazardClassification} onChange={(e) => set('hazardClassification', e.target.value)} />
          </Field>
          <div className="form-grid form-grid--2">
            <Field label="Hazard statements (H phrases)" hint="One per line or comma separated, exactly as classified.">
              <TextArea rows={3} maxLength={1000} value={form.hazardStatements} onChange={(e) => set('hazardStatements', e.target.value)} placeholder="e.g. H317 May cause an allergic skin reaction" />
            </Field>
            <Field label="Precautionary statements (P phrases)" hint="Safe-use and response phrases from the supplier documentation.">
              <TextArea rows={3} maxLength={1200} value={form.precautionaryStatements} onChange={(e) => set('precautionaryStatements', e.target.value)} placeholder="e.g. P102 Keep out of reach of children" />
            </Field>
          </div>

          <Field label="Allergens declared" hint="Fragrance allergens that must be declared, as listed by the supplier. If none are declared, write “None declared” rather than leaving it blank.">
            <TextArea rows={2} maxLength={600} value={form.allergens} onChange={(e) => set('allergens', e.target.value)} />
          </Field>

          <div>
            <span className="field__label">CLP hazard pictograms</span>
            <p className="field__hint">Select only the pictograms required by the actual classification. Leave empty if the classification requires none.</p>
            <div className="pictogram-grid">
              {pictograms.map((p) => {
                const on = selectedPictograms.has(p.code);
                return (
                  <label key={p.code} className={cx('pictogram', on && 'is-checked')}>
                    <input type="checkbox" checked={on} onChange={() => togglePictogram(p.code)} />
                    <span className="pictogram__code">{p.code}</span>
                    <span className="pictogram__label">{p.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <Field label="Fire / safe-use instructions" hint="Burning and safety directions that go on the candle label, e.g. burn within sight, keep away from children and pets.">
            <TextArea rows={3} maxLength={800} value={form.fireInstructions} onChange={(e) => set('fireInstructions', e.target.value)} />
          </Field>

          <div className="form-grid form-grid--2">
            <div className="panel-soft">
              <Toggle
                checked={form.reviewed}
                onChange={(v) => set('reviewed', v)}
                label="Reviewed against supplier documentation"
                hint="Tick only after comparing every field above with the supplier’s SDS / label information. Unreviewed records are flagged in the checklist."
              />
            </div>
            <Field label="Review notes" hint="Optional. Who checked it, against which document version and when.">
              <TextArea rows={2} maxLength={1000} value={form.reviewNotes} onChange={(e) => set('reviewNotes', e.target.value)} />
            </Field>
          </div>

          <Field
            label={isNew ? 'Label artwork (PDF or image)' : 'Replace label artwork (PDF or image)'}
            error={errors.label}
            hint="The finished label file or a clear photo of it. PDF, PNG, JPEG or WebP up to 3.5 MB. Missing artwork is flagged in the checklist."
          >
            {label?.file ? (
              <div className="file-current">
                <a href={label.file.url} target="_blank" rel="noreferrer" className="file-current__link">
                  <FileText size={16} aria-hidden="true" />
                  {label.file.originalName || label.file.filename}
                  <span className="muted small"> · {formatBytes(label.file.size)}</span>
                  <ExternalLink size={13} aria-hidden="true" />
                </a>
                {!file ? (
                  <label className="checkline checkline--inline">
                    <input type="checkbox" checked={removeFile} onChange={(e) => setRemoveFile(e.target.checked)} />
                    <span>Remove current file</span>
                  </label>
                ) : null}
              </div>
            ) : null}
            <label className={cx('file-drop', file && 'has-file')}>
              <Upload size={18} aria-hidden="true" />
              <span>{file ? file.name : label?.file ? 'Choose a new file to replace the current one' : 'Choose a PDF or image file'}</span>
              <input
                type="file"
                accept={ACCEPT}
                className="visually-hidden"
                onChange={(e) => {
                  const selected = e.target.files?.[0] || null;
                  setFile(selected);
                  if (selected) setRemoveFile(false);
                  e.target.value = '';
                }}
              />
            </label>
          </Field>
        </div>
      </form>
    </Modal>
  );
}

/* ====================================================================== */
/*  Page                                                                   */
/* ====================================================================== */

export default function Safety() {
  const [data, setData] = useState({
    docs: [],
    labels: [],
    checklist: [],
    pictograms: [],
    scopes: [],
    products: [],
    summary: { docs: 0, labels: 0, complete: 0, incomplete: 0, candlesIncomplete: 0 },
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('checklist');
  const [docEditor, setDocEditor] = useState(null); // { doc }
  const [labelEditor, setLabelEditor] = useState(null); // { label }
  const toast = useToast();
  const confirm = useConfirm();

  const load = useCallback(async () => {
    setError('');
    try {
      const state = await apiGet('/api/admin/safety');
      setData(state);
    } catch (err) {
      setError(err.message || 'Safety & compliance data could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const summary = data.summary || {};
  const docs = data.docs || [];
  const labels = data.labels || [];
  const checklist = data.checklist || [];
  const products = data.products || [];

  const setSafety = useCallback((safety) => {
    if (safety) setData(safety);
  }, []);

  const removeDoc = async (doc) => {
    const ok = await confirm({
      title: `Delete “${doc.title}”?`,
      message: 'The record and its stored file will be removed. Products linked to it will show a missing SDS again. This cannot be undone.',
      confirmLabel: 'Delete document',
      tone: 'danger',
    });
    if (!ok.confirmed) return;
    try {
      const res = await apiDelete(`/api/admin/safety/docs/${doc.id}`);
      setSafety(res.safety);
      toast.success('Safety data sheet deleted.');
    } catch (err) {
      toast.error(err.message || 'The document could not be deleted.');
    }
  };

  const removeLabel = async (label) => {
    const ok = await confirm({
      title: 'Delete this safety label record?',
      message: `The label record for “${label.candleName || label.productName || 'candle'}” and its artwork will be removed. This cannot be undone.`,
      confirmLabel: 'Delete label record',
      tone: 'danger',
    });
    if (!ok.confirmed) return;
    try {
      const res = await apiDelete(`/api/admin/safety/labels/${label.id}`);
      setSafety(res.safety);
      toast.success('Safety label record deleted.');
    } catch (err) {
      toast.error(err.message || 'The label record could not be deleted.');
    }
  };

  const scrollTo = (next) => setTab(next);

  const summaryCards = useMemo(
    () => [
      { key: 'docs', label: 'SDS documents on file', value: summary.docs ?? docs.length, meta: 'Wax, fragrance oils and products' },
      { key: 'labels', label: 'CLP label records', value: summary.labels ?? labels.length, meta: 'Classification and artwork per candle' },
      { key: 'incomplete', label: 'Products with missing documents', value: summary.incomplete ?? 0, meta: `${summary.complete ?? 0} of ${checklist.length} products ready` },
      { key: 'candles', label: 'Candles with gaps', value: summary.candlesIncomplete ?? 0, meta: 'Candles needing SDS or CLP label' },
    ],
    [summary, docs.length, labels.length, checklist.length]
  );

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Compliance"
        title="Safety & Compliance"
        description="Track supplier safety data sheets (SDS) and CLP candle safety labels. This is a record-keeping tool: it never generates hazard classifications or makes compliance claims for you."
        actions={
          <>
            <Button variant="outline" onClick={load} loading={loading}>
              <RefreshCw size={15} aria-hidden="true" /> Refresh
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setTab('docs');
                setDocEditor({ doc: null });
              }}
            >
              <Plus size={16} aria-hidden="true" /> Add SDS
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setTab('labels');
                setLabelEditor({ label: null });
              }}
            >
              <Plus size={16} aria-hidden="true" /> New CLP label
            </Button>
          </>
        }
      />

      {error ? (
        <Notice tone="danger" title="Safety data could not be loaded.">
          {error} <Button variant="outline" size="sm" onClick={load}>Try again</Button>
        </Notice>
      ) : null}

      <Notice tone="warning" title="Never invent classifications — verify with your supplier">
        Under EU / Estonian chemicals and product-safety rules, candle fragrance mixtures and some waxes may need classification, labelling and a safety data sheet. Always request the current SDS and CLP information from your supplier, follow it exactly, and ask the Estonian Consumer Protection and Technical Regulatory Authority (TTJA) or a qualified adviser when unsure. Absence of a flag here does not prove compliance. These files are stored privately for signed-in admins only.
      </Notice>

      {!loading ? (
        <div className="stat-grid stat-grid--compact stat-grid--four">
          {summaryCards.map((c) => (
            <div key={c.key} className="stat-card stat-card--static stat-card--mini">
              <p className="stat-card__label">{c.label}</p>
              <p className="stat-card__value">{c.value}</p>
              <p className="stat-card__meta">{c.meta}</p>
            </div>
          ))}
        </div>
      ) : null}

      <div className="tabs" role="tablist" aria-label="Safety and compliance sections">
        {[
          { key: 'checklist', label: 'Product checklist', icon: ClipboardCheck, badge: summary.incomplete },
          { key: 'docs', label: 'SDS documents', icon: FileText, badge: docs.length },
          { key: 'labels', label: 'CLP safety labels', icon: ShieldCheck, badge: labels.length },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              className={cx('tab', tab === t.key && 'is-active')}
              onClick={() => scrollTo(t.key)}
            >
              <Icon size={15} aria-hidden="true" /> {t.label}
              {t.badge !== undefined && t.badge !== null ? <span className="tab__badge">{t.badge}</span> : null}
            </button>
          );
        })}
      </div>

      {loading && docs.length === 0 && labels.length === 0 && checklist.length === 0 ? (
        <div className="card">
          <Spinner label="Loading safety records…" />
        </div>
      ) : null}

      {tab === 'checklist' ? (
        <Card
          title="Product documentation checklist"
          subtitle="What is on file for each product. A missing item means no complete record exists yet — check it against your supplier paperwork before selling."
          padded={false}
        >
          {checklist.length === 0 ? (
            <EmptyState icon={ClipboardCheck} title="No products yet">
              Add products first. Then upload supplier SDS documents and create CLP label records for each candle.
            </EmptyState>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Type</th>
                    <th>Safety data sheet</th>
                    <th>CLP safety label</th>
                    <th>Missing</th>
                  </tr>
                </thead>
                <tbody>
                  {checklist.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <strong>{row.name}</strong>
                        <div className="muted small">{row.status === 'published' ? 'Published' : 'Draft'}</div>
                      </td>
                      <td>
                        {row.isCandle ? (
                          <Badge tone="gold">
                            <Flame size={12} aria-hidden="true" /> Candle
                          </Badge>
                        ) : (
                          <Badge tone="neutral">Other</Badge>
                        )}
                      </td>
                      <td>
                        {row.hasSds ? (
                          <Badge tone="success">
                            <CheckCircle2 size={12} aria-hidden="true" /> On file ({row.sdsCount})
                          </Badge>
                        ) : row.sdsCount > 0 ? (
                          <Badge tone="warning">
                            <AlertTriangle size={12} aria-hidden="true" /> Record without file
                          </Badge>
                        ) : (
                          <Badge tone="danger">
                            <XCircle size={12} aria-hidden="true" /> Missing
                          </Badge>
                        )}
                      </td>
                      <td>
                        {row.hasLabel && row.labelComplete && row.hasLabelFile ? (
                          <Badge tone="success">
                            <CheckCircle2 size={12} aria-hidden="true" /> Complete + artwork
                          </Badge>
                        ) : row.hasLabel ? (
                          <Badge tone="warning">
                            <AlertTriangle size={12} aria-hidden="true" /> {row.labelComplete ? 'Artwork missing' : 'Incomplete record'}
                          </Badge>
                        ) : (
                          <Badge tone="danger">
                            <XCircle size={12} aria-hidden="true" /> Missing
                          </Badge>
                        )}
                      </td>
                      <td className="cell-wrap">
                        {row.missing.length === 0 ? (
                          <span className="muted small">Nothing flagged</span>
                        ) : (
                          <div className="missing-list">
                            {row.missing.map((item) => (
                              <Badge key={item} tone="danger">
                                {item}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="card__note">
            <p className="field__hint">
              A product is flagged complete only when an SDS file is on file and at least one CLP label record is marked reviewed, complete and has artwork attached. This checklist is a reminder, not a legal certification.
            </p>
          </div>
        </Card>
      ) : null}

      {tab === 'docs' ? (
        <Card
          title={`Safety data sheets (${docs.length})`}
          subtitle="Supplier SDS documents for waxes, fragrance oils, finished products or other materials."
          actions={
            <Button variant="primary" size="sm" onClick={() => setDocEditor({ doc: null })}>
              <Plus size={15} aria-hidden="true" /> Add SDS document
            </Button>
          }
          padded={false}
        >
          {docs.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No safety data sheets yet"
              action={
                <Button variant="primary" onClick={() => setDocEditor({ doc: null })}>
                  <Plus size={16} aria-hidden="true" /> Add the first SDS
                </Button>
              }
            >
              Request the current SDS from each wax and fragrance supplier, then upload it here and link it to the relevant product.
            </EmptyState>
          ) : (
            <div className="safety-list">
              {docs.map((doc) => (
                <article key={doc.id} className="safety-card">
                  <div className="safety-card__icon" aria-hidden="true">
                    <FileText size={20} />
                  </div>
                  <div className="safety-card__body">
                    <div className="safety-card__title-row">
                      <h3>{doc.title}</h3>
                      <Badge tone="neutral">{scopeLabel(data.scopes, doc.scope)}</Badge>
                      {doc.file ? (
                        <Badge tone="success">File on record</Badge>
                      ) : (
                        <Badge tone="danger">No file attached</Badge>
                      )}
                    </div>
                    <dl className="safety-card__meta">
                      <div>
                        <dt>Product</dt>
                        <dd>{doc.productName || <span className="muted">Not linked</span>}</dd>
                      </div>
                      <div>
                        <dt>Supplier</dt>
                        <dd>{doc.supplier || <span className="muted">Not recorded</span>}</dd>
                      </div>
                      <div>
                        <dt>Document date</dt>
                        <dd>{doc.docDate ? formatDate(doc.docDate) : <span className="muted">Not recorded</span>}</dd>
                      </div>
                      <div>
                        <dt>Updated</dt>
                        <dd>{formatDateTime(doc.updatedAt)}</dd>
                      </div>
                    </dl>
                    {doc.notes ? <p className="safety-card__notes">{doc.notes}</p> : null}
                    {doc.file ? (
                      <a className="file-pill" href={doc.file.url} target="_blank" rel="noreferrer">
                        <FileText size={15} aria-hidden="true" />
                        <span>{doc.file.originalName || doc.file.filename}</span>
                        <span className="muted small">{formatBytes(doc.file.size)}</span>
                        <ExternalLink size={13} aria-hidden="true" />
                      </a>
                    ) : (
                      <p className="small warning-text">
                        <AlertTriangle size={14} aria-hidden="true" /> No SDS file attached yet — download the PDF from your supplier and add it to this record.
                      </p>
                    )}
                  </div>
                  <div className="safety-card__actions">
                    <Button variant="outline" size="sm" onClick={() => setDocEditor({ doc })}>
                      <Edit3 size={14} aria-hidden="true" /> Edit
                    </Button>
                    <IconButton label={`Delete ${doc.title}`} className="icon-btn--danger" onClick={() => removeDoc(doc)}>
                      <Trash2 size={16} />
                    </IconButton>
                  </div>
                </article>
              ))}
            </div>
          )}
        </Card>
      ) : null}

      {tab === 'labels' ? (
        <Card
          title={`CLP safety labels (${labels.length})`}
          subtitle="Classification, hazard and precautionary statements, allergens, pictograms and artwork for each candle — copied from supplier documentation."
          actions={
            <Button variant="primary" size="sm" onClick={() => setLabelEditor({ label: null })}>
              <Plus size={15} aria-hidden="true" /> New CLP label
            </Button>
          }
          padded={false}
        >
          {labels.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              title="No CLP label records yet"
              action={
                <Button variant="primary" onClick={() => setLabelEditor({ label: null })}>
                  <Plus size={16} aria-hidden="true" /> Create the first label record
                </Button>
              }
            >
              Create one record per candle or fragrance blend using the classification and statements from your supplier’s documentation. Incomplete records are flagged below and in the checklist.
            </EmptyState>
          ) : (
            <div className="safety-list">
              {labels.map((label) => {
                const completion = label.completion || { complete: false, missing: [], advisory: [] };
                return (
                  <article key={label.id} className={cx('safety-card', completion.complete ? 'is-complete' : 'is-incomplete')}>
                    <div className="safety-card__icon" aria-hidden="true">
                      <ShieldCheck size={20} />
                    </div>
                    <div className="safety-card__body">
                      <div className="safety-card__title-row">
                        <h3>{label.candleName || label.productName || 'Unnamed candle'}</h3>
                        {completion.complete ? (
                          <Badge tone="success">
                            <CheckCircle2 size={12} aria-hidden="true" /> Complete
                          </Badge>
                        ) : (
                          <Badge tone="warning">
                            <AlertTriangle size={12} aria-hidden="true" /> Incomplete
                          </Badge>
                        )}
                        {label.reviewed ? <Badge tone="info">Reviewed</Badge> : <Badge tone="neutral">Not reviewed</Badge>}
                        {label.file ? <Badge tone="success">Artwork attached</Badge> : <Badge tone="danger">No artwork</Badge>}
                      </div>
                      <dl className="safety-card__meta">
                        <div>
                          <dt>Product</dt>
                          <dd>{label.productName || <span className="muted">Not linked</span>}</dd>
                        </div>
                        <div>
                          <dt>Fragrance</dt>
                          <dd>{label.fragrance || <span className="muted">Not recorded</span>}</dd>
                        </div>
                        <div>
                          <dt>Supplier</dt>
                          <dd>{label.supplierInfo || <span className="muted">Not recorded</span>}</dd>
                        </div>
                        <div>
                          <dt>Pictograms</dt>
                          <dd>
                            {label.pictograms?.length ? (
                              <span className="pictogram-codes">
                                {label.pictograms.map((p) => (
                                  <span key={p} className="pictogram-code">
                                    {p}
                                  </span>
                                ))}
                              </span>
                            ) : (
                              <span className="muted">None selected</span>
                            )}
                          </dd>
                        </div>
                      </dl>

                      {label.hazardClassification ? (
                        <p className="safety-card__statement">
                          <strong>Classification:</strong> {label.hazardClassification}
                        </p>
                      ) : null}
                      {label.hazardStatements ? (
                        <p className="safety-card__statement">
                          <strong>Hazard (H):</strong> {label.hazardStatements}
                        </p>
                      ) : null}
                      {label.precautionaryStatements ? (
                        <p className="safety-card__statement">
                          <strong>Precautionary (P):</strong> {label.precautionaryStatements}
                        </p>
                      ) : null}
                      {label.allergens ? (
                        <p className="safety-card__statement">
                          <strong>Allergens:</strong> {label.allergens}
                        </p>
                      ) : null}
                      {label.fireInstructions ? (
                        <p className="safety-card__statement">
                          <strong>Safe use:</strong> {label.fireInstructions}
                        </p>
                      ) : null}
                      {label.reviewNotes ? (
                        <p className="safety-card__statement">
                          <strong>Review notes:</strong> {label.reviewNotes}
                        </p>
                      ) : null}

                      {completion.missing?.length ? (
                        <div className="completion-box completion-box--missing">
                          <strong>
                            <AlertTriangle size={14} aria-hidden="true" /> Missing before this label is complete
                          </strong>
                          <ul>
                            {completion.missing.map((item) => (
                              <li key={item}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                      {completion.advisory?.length ? (
                        <div className="completion-box completion-box--advisory">
                          <strong>Check (if applicable)</strong>
                          <ul>
                            {completion.advisory.map((item) => (
                              <li key={item}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      {label.file ? (
                        <a className="file-pill" href={label.file.url} target="_blank" rel="noreferrer">
                          <FileText size={15} aria-hidden="true" />
                          <span>{label.file.originalName || label.file.filename}</span>
                          <span className="muted small">{formatBytes(label.file.size)}</span>
                          <ExternalLink size={13} aria-hidden="true" />
                        </a>
                      ) : null}
                    </div>
                    <div className="safety-card__actions">
                      <Button variant="outline" size="sm" onClick={() => setLabelEditor({ label })}>
                        <Edit3 size={14} aria-hidden="true" /> Edit
                      </Button>
                      <IconButton
                        label={`Delete label record for ${label.candleName || label.productName || 'candle'}`}
                        className="icon-btn--danger"
                        onClick={() => removeLabel(label)}
                      >
                        <Trash2 size={16} />
                      </IconButton>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </Card>
      ) : null}

      {docEditor ? (
        <DocEditor
          doc={docEditor.doc}
          scopes={data.scopes || []}
          products={products}
          onClose={() => setDocEditor(null)}
          onSaved={(safety) => {
            setDocEditor(null);
            setSafety(safety);
          }}
        />
      ) : null}
      {labelEditor ? (
        <LabelEditor
          label={labelEditor.label}
          products={products}
          pictograms={data.pictograms || []}
          onClose={() => setLabelEditor(null)}
          onSaved={(safety) => {
            setLabelEditor(null);
            setSafety(safety);
          }}
        />
      ) : null}
    </div>
  );
}
