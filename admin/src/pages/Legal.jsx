import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileCheck2,
  FileText,
  RefreshCw,
  Scale,
  ShieldAlert,
} from 'lucide-react';
import { apiGet, apiPost, apiPut } from '../api.js';
import {
  Badge,
  Button,
  Card,
  DraftBar,
  EmptyState,
  Field,
  Modal,
  Notice,
  PageHeader,
  RichTextEditor,
  Spinner,
  StatusPill,
  TextArea,
  TextInput,
  Toggle,
  useConfirm,
  useToast,
  useUnsavedGuard,
} from '../ui.jsx';
import { clone, cx, formatDateTime } from '../utils.js';

function docStatus(doc) {
  if (!doc) return null;
  if (doc.isTemplate) return { tone: 'warning', label: 'Draft template' };
  if (doc.draftContent !== doc.publishedContent) return { tone: 'draft', label: 'Unpublished changes' };
  if (!doc.publishedAt) return { tone: 'draft', label: 'Draft only' };
  return { tone: 'synced', label: 'Published' };
}

export default function Legal() {
  const [docs, setDocs] = useState([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [slug, setSlug] = useState('');
  const [doc, setDoc] = useState(null);
  const [docLoading, setDocLoading] = useState(false);
  const [docError, setDocError] = useState('');
  const [form, setForm] = useState({ title: '', content: '' });
  const [initial, setInitial] = useState('{}');
  const [errors, setErrors] = useState({});
  const [actionError, setActionError] = useState('');
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [showSource, setShowSource] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();

  const dirty = Boolean(doc && JSON.stringify(form) !== initial);
  useUnsavedGuard(dirty, 'You have unsaved legal document changes.');

  const refreshList = useCallback(async () => {
    setListError('');
    try {
      const data = await apiGet('/api/admin/legal');
      const list = data.docs || [];
      setDocs(list);
      return list;
    } catch (err) {
      setListError(err.message || 'Legal documents could not be loaded.');
      return null;
    } finally {
      setListLoading(false);
    }
  }, []);

  const applyDoc = useCallback((next) => {
    setDoc(next);
    const nextForm = { title: next.title || '', content: next.draftContent || '' };
    setForm(nextForm);
    setInitial(JSON.stringify(nextForm));
    setErrors({});
  }, []);

  const loadDoc = useCallback(
    async (target) => {
      if (!target) return;
      setDocLoading(true);
      setDocError('');
      setActionError('');
      try {
        const data = await apiGet(`/api/admin/legal/${encodeURIComponent(target)}`);
        applyDoc(data.doc);
      } catch (err) {
        setDocError(err.message || 'The legal document could not be loaded.');
        setDoc(null);
      } finally {
        setDocLoading(false);
      }
    },
    [applyDoc]
  );

  useEffect(() => {
    let alive = true;
    (async () => {
      const list = await refreshList();
      if (!alive || !list || !list.length) return;
      const preferred = list.find((d) => d.slug === 'privacy') || list[0];
      setSlug(preferred.slug);
      loadDoc(preferred.slug);
    })();
    return () => {
      alive = false;
    };
  }, [refreshList, loadDoc]);

  const selectDoc = async (nextSlug) => {
    if (nextSlug === slug) return;
    if (dirty) {
      const ok = await confirm({
        title: 'Discard unsaved changes?',
        message: `You have unsaved edits to “${doc?.title || slug}”. Switching documents will lose them unless you save the draft first.`,
        confirmLabel: 'Discard and switch',
        cancelLabel: 'Stay on this document',
        tone: 'danger',
      });
      if (!ok.confirmed) return;
    }
    setSlug(nextSlug);
    setShowSource(false);
    loadDoc(nextSlug);
  };

  const validate = () => {
    const next = {};
    if (form.title.trim().length < 2) next.title = 'Document title is required.';
    if (!form.content || !form.content.replace(/<[^>]*>/g, '').trim()) next.content = 'The document content cannot be empty.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const saveDraft = async ({ quiet = false } = {}) => {
    if (!validate()) {
      setActionError('Please fix the highlighted fields before saving.');
      return false;
    }
    setSaving(true);
    setActionError('');
    try {
      const data = await apiPut(`/api/admin/legal/${encodeURIComponent(slug)}`, {
        title: form.title.trim(),
        content: form.content,
      });
      applyDoc(data.doc);
      await refreshList();
      if (!quiet) toast.success('Draft saved. Preview it, then publish when it is ready.');
      return true;
    } catch (err) {
      setActionError(err.message || 'The document could not be saved.');
      if (err.fields) setErrors(err.fields);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const openPublish = () => {
    if (!validate()) {
      setActionError('Please fix the highlighted fields before publishing.');
      return;
    }
    setReviewed(false);
    setPublishOpen(true);
  };

  const publish = async () => {
    setPublishing(true);
    setActionError('');
    try {
      let ready = true;
      if (dirty) ready = await saveDraft({ quiet: true });
      if (!ready) {
        setPublishOpen(false);
        return;
      }
      const data = await apiPost(`/api/admin/legal/${encodeURIComponent(slug)}/publish`, { reviewed });
      applyDoc(data.doc);
      await refreshList();
      setPublishOpen(false);
      if (reviewed) {
        toast.success(`“${data.doc.title}” published and its template marker cleared.`);
      } else {
        toast.info(`“${data.doc.title}” published, still marked as a draft template.`);
      }
    } catch (err) {
      setPublishOpen(false);
      setActionError(err.message || 'The document could not be published.');
    } finally {
      setPublishing(false);
    }
  };

  const status = useMemo(() => docStatus(doc), [doc]);

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Trust"
        title="Legal & Policies"
        description="Privacy Policy, Terms of Sale, Cookie Policy, Delivery Policy and Returns & Complaints. The starter texts are clearly marked draft templates for Estonian / EU / GDPR review — edit them to match your real business before relying on them."
        actions={
          <Button variant="outline" onClick={() => { refreshList(); if (slug) loadDoc(slug); }} loading={listLoading || docLoading}>
            <RefreshCw size={15} aria-hidden="true" /> Refresh
          </Button>
        }
      />

      <Notice tone="warning" title="Draft templates — not legal advice">
        These are starting points written for a small Estonian handmade business selling to consumers in Estonia and the EU. They contain placeholders such as [LEGAL ENTITY NAME] and [EMAIL]. Replace them with your real details and have the final texts reviewed by a qualified adviser. Documents still marked as a draft template are kept out of search engines (<span className="mono">noindex</span>).
      </Notice>

      {listError ? (
        <Notice tone="danger" title="Legal documents could not be loaded.">
          {listError} <Button variant="outline" size="sm" onClick={refreshList}>Try again</Button>
        </Notice>
      ) : null}

      {listLoading && docs.length === 0 ? (
        <div className="card">
          <Spinner label="Loading legal documents…" />
        </div>
      ) : docs.length === 0 ? (
        <Card>
          <EmptyState icon={Scale} title="No legal documents found">
            The legal documents are seeded by the server on first start.
          </EmptyState>
        </Card>
      ) : (
        <div className="legal-layout">
          <aside className="legal-nav" aria-label="Legal documents">
            <div className="legal-nav__head">
              <Scale size={16} aria-hidden="true" />
              <span>Documents</span>
              <Badge tone="neutral">{docs.length}</Badge>
            </div>
            <div className="legal-nav__list">
              {docs.map((d) => {
                const st = docStatus(d);
                const active = d.slug === slug;
                const liveDirty = active && dirty;
                return (
                  <button
                    key={d.slug}
                    type="button"
                    className={cx('legal-nav__item', active && 'is-active')}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => selectDoc(d.slug)}
                  >
                    <span className="legal-nav__icon" aria-hidden="true">
                      {st.tone === 'synced' ? <FileCheck2 size={17} /> : <FileText size={17} />}
                    </span>
                    <span className="legal-nav__text">
                      <strong>{d.title}</strong>
                      <span className="legal-nav__meta">
                        {liveDirty ? (
                          <StatusPill tone="dirty">Unsaved changes</StatusPill>
                        ) : (
                          <StatusPill tone={st.tone}>{st.label}</StatusPill>
                        )}
                      </span>
                      <span className="legal-nav__path mono">/{d.slug}.html</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="legal-nav__hint muted small">
              Each document is published to its own page and linked from the footer. The Delivery Policy is separate from the Delivery information page.
            </p>
          </aside>

          <div className="stack-lg legal-editor">
            {docLoading && !doc ? (
              <div className="card">
                <Spinner label="Loading document…" />
              </div>
            ) : docError ? (
              <Notice tone="danger" title="The document could not be loaded.">
                {docError} <Button variant="outline" size="sm" onClick={() => loadDoc(slug)}>Try again</Button>
              </Notice>
            ) : doc ? (
              <>
                <DraftBar
                  dirty={dirty}
                  hasUnpublishedChanges={Boolean(doc.hasUnpublishedChanges)}
                  saving={saving}
                  publishing={publishing}
                  onSave={() => saveDraft()}
                  onPublish={openPublish}
                  previewHref={`/preview/${doc.slug}`}
                  previewTarget={doc.slug}
                  saveLabel="Save draft"
                  publishLabel="Publish…"
                  hint={
                    doc.publishedAt
                      ? `Last published ${formatDateTime(doc.publishedAt)} · draft edited ${formatDateTime(doc.draftUpdatedAt)}`
                      : `Never published · draft edited ${formatDateTime(doc.draftUpdatedAt)}`
                  }
                />

                {doc.isTemplate && !dirty ? (
                  <Notice tone="warning" title="This document is still marked as a draft template">
                    Replace the placeholders with your real details, then publish it in the publish dialog with “I have reviewed this document” ticked to clear the template marker and allow search engines to index it.
                  </Notice>
                ) : null}
                {doc.hasUnpublishedChanges && !dirty ? (
                  <Notice tone="info" title="There are saved changes visitors cannot see yet.">
                    Preview the draft, then press <strong>Publish…</strong> to make it live.
                  </Notice>
                ) : null}
                {actionError ? <Notice tone="danger">{actionError}</Notice> : null}

                <Card
                  title={doc.title || 'Untitled document'}
                  subtitle={`Public address: /${doc.slug}.html · ${doc.isTemplate ? 'Draft template' : 'Reviewed content'}`}
                  actions={status ? <StatusPill tone={status.tone}>{status.label}</StatusPill> : null}
                >
                  <div className="form-stack">
                    <Field label="Document title" error={errors.title} required hint="Shown as the page heading and in the footer link.">
                      <TextInput
                        value={form.title}
                        maxLength={120}
                        onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                      />
                    </Field>

                    <div>
                      <div className="editor-toolbar">
                        <span className="field__label">Document content</span>
                        <label className="checkline checkline--inline">
                          <input type="checkbox" checked={showSource} onChange={(e) => setShowSource(e.target.checked)} />
                          <span>Edit HTML source</span>
                        </label>
                      </div>
                      {errors.content ? (
                        <p className="field__error" role="alert">
                          {errors.content}
                        </p>
                      ) : null}
                      {showSource ? (
                        <>
                          <TextArea
                            rows={22}
                            className="mono"
                            value={form.content}
                            onChange={(e) => setForm((f) => ({ ...f, content: e.target.value }))}
                            aria-label="Document HTML source"
                            spellCheck={false}
                          />
                          <p className="field__hint">
                            Allowed tags: headings, paragraphs, lists, links, bold, italic, blockquote and the draft notice box. Scripts, styles and event handlers are removed on save.
                          </p>
                        </>
                      ) : (
                        <>
                          <RichTextEditor
                            value={form.content}
                            onChange={(html) => setForm((f) => ({ ...f, content: html }))}
                            label={`${doc.title} content`}
                            minHeight={420}
                            placeholder="Write the policy or terms here…"
                          />
                          <p className="field__hint">
                            Use the toolbar for headings, bold, lists, quotes and links. To edit the raw HTML, tick “Edit HTML source” above.
                          </p>
                        </>
                      )}
                    </div>
                  </div>
                </Card>

                <DraftBar
                  dirty={dirty}
                  hasUnpublishedChanges={Boolean(doc.hasUnpublishedChanges)}
                  saving={saving}
                  publishing={publishing}
                  onSave={() => saveDraft()}
                  onPublish={openPublish}
                  previewHref={`/preview/${doc.slug}`}
                  previewTarget={doc.slug}
                  saveLabel="Save draft"
                  publishLabel="Publish…"
                />
              </>
            ) : (
              <Card>
                <EmptyState icon={FileText} title="Select a document">
                  Choose a legal document from the list to view and edit it.
                </EmptyState>
              </Card>
            )}
          </div>
        </div>
      )}

      {publishOpen && doc ? (
        <Modal
          title={`Publish “${doc.title}”?`}
          subtitle="Publishing replaces the live version with your saved draft immediately."
          size="md"
          onClose={() => !publishing && setPublishOpen(false)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setPublishOpen(false)} disabled={publishing}>
                Cancel
              </Button>
              <Button variant="primary" onClick={publish} loading={publishing}>
                {reviewed ? 'Publish reviewed document' : 'Publish as template'}
              </Button>
            </>
          }
        >
          <div className="stack-md">
            {dirty ? (
              <Notice tone="info">Your unsaved edits will be saved as a draft first, then published.</Notice>
            ) : null}
            {doc.isTemplate ? (
              <Notice tone="warning" title="This document is still a draft template">
                It contains placeholders and has not been confirmed as compliant with Estonian / EU / GDPR requirements. Publishing it as a template keeps the draft notice on the page and keeps search engines from indexing it.
              </Notice>
            ) : (
              <Notice tone="info">
                This document is no longer marked as a template. Publishing makes your saved draft the live version. Please re-read it after editing placeholders or legal details.
              </Notice>
            )}
            <div className="panel-soft">
              <Toggle
                checked={reviewed}
                onChange={setReviewed}
                label="I have reviewed this document for my business"
                hint={
                  doc.isTemplate
                    ? 'Tick only when you have replaced the placeholders with real business details and checked that the text matches your actual practices. This removes the template marker and lets search engines index the page.'
                    : 'Confirms you have re-read the document before publishing. The template marker is already cleared.'
                }
              />
            </div>
            <div className="panel-soft">
              <p className="small">
                <strong>Before you publish, check:</strong>
              </p>
              <ul className="small muted publish-checks">
                <li>All [PLACEHOLDERS] are replaced with real details (legal name, registry code, address, email).</li>
                <li>Retention periods, providers and payment methods match what you actually use.</li>
                <li>The text has been reviewed by a qualified adviser where needed — it is not legal advice from the CMS.</li>
              </ul>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
