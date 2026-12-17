import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, FileText, Plus, Trash2 } from 'lucide-react';
import { apiGet, apiPost, apiPut } from '../api.js';
import {
  Badge,
  Button,
  Card,
  DraftBar,
  ErrorSummary,
  Field,
  IconButton,
  ImagePicker,
  Notice,
  PageHeader,
  SectionLabel,
  Spinner,
  StringListEditor,
  Tabs,
  TextArea,
  TextInput,
  Toggle,
  RichTextEditor,
  useConfirm,
  useHasGuard,
  useToast,
  useUnsavedGuard,
} from '../ui.jsx';
import { clone, cx, formatDateTime } from '../utils.js';

const TABS = [
  { key: 'homepage', label: 'Homepage', target: 'home' },
  { key: 'about', label: 'About page', target: 'about' },
  { key: 'contact', label: 'Contact page', target: 'contact' },
];

const SECTION_TOGGLES = [
  { key: 'featured', label: 'Featured products — “The house edit”' },
  { key: 'bestsellers', label: 'Bestsellers — “Most loved”' },
  { key: 'collections', label: 'Category collections' },
  { key: 'story', label: 'Our craft story' },
  { key: 'gifting', label: 'Gifting edit' },
  { key: 'banner', label: 'Wide banner' },
  { key: 'newsletter', label: 'Newsletter sign-up' },
];

/* ---------------------------------------------------------- story points */

function StoryPoints({ points, onChange }) {
  const list = Array.isArray(points) ? points : [];
  const update = (i, field, value) => onChange(list.map((p, idx) => (idx === i ? { ...p, [field]: value } : p)));
  const reorder = (i, dir) => {
    const target = i + dir;
    if (target < 0 || target >= list.length) return;
    const next = [...list];
    [next[i], next[target]] = [next[target], next[i]];
    onChange(next);
  };
  return (
    <div className="list-editor">
      {list.map((p, i) => (
        <div className="list-editor__row list-editor__row--story" key={i}>
          <input
            className="input input--num"
            value={p.num || ''}
            maxLength={8}
            placeholder="01"
            aria-label={`Point ${i + 1} number`}
            onChange={(e) => update(i, 'num', e.target.value)}
          />
          <input
            className="input"
            value={p.label || ''}
            maxLength={120}
            placeholder="e.g. Handmade in small batches"
            aria-label={`Point ${i + 1} label`}
            onChange={(e) => update(i, 'label', e.target.value)}
          />
          <div className="list-editor__actions">
            <IconButton label={`Move point ${i + 1} up`} onClick={() => reorder(i, -1)} disabled={i === 0}>
              <ChevronUp size={16} />
            </IconButton>
            <IconButton label={`Move point ${i + 1} down`} onClick={() => reorder(i, 1)} disabled={i === list.length - 1}>
              <ChevronDown size={16} />
            </IconButton>
            <IconButton
              label={`Remove point ${i + 1}`}
              className="icon-btn--danger"
              onClick={() => onChange(list.filter((_, idx) => idx !== i))}
            >
              <Trash2 size={15} />
            </IconButton>
          </div>
        </div>
      ))}
      {list.length < 6 ? (
        <Button variant="outline" size="sm" onClick={() => onChange([...list, { num: String(list.length + 1).padStart(2, '0'), label: '' }])}>
          <Plus size={15} aria-hidden="true" /> Add point
        </Button>
      ) : null}
    </div>
  );
}

/* --------------------------------------------------------------- editors */

function HomepageEditor({ form, setForm, products, errors }) {
  const patch = (section, field, value) => setForm((f) => ({ ...f, [section]: { ...f[section], [field]: value } }));
  const hero = form.hero || {};
  const sections = form.sections || {};

  const toggleProduct = (id) => {
    const current = form.gifting?.productIds || [];
    const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
    if (next.length > 8) return;
    patch('gifting', 'productIds', next);
  };

  return (
    <div className="stack-lg">
      <Card title="Hero section" subtitle="The first thing visitors see. Keep the title split into two lines for the handwritten-style emphasis.">
        <div className="form-stack">
          <div className="form-grid form-grid--2">
            <Field label="Eyebrow label" htmlFor="hp-hero-eyebrow" error={errors.heroEyebrow}>
              <TextInput id="hp-hero-eyebrow" value={hero.eyebrow || ''} maxLength={120} onChange={(e) => patch('hero', 'eyebrow', e.target.value)} />
            </Field>
            <Field label="Image" hint="Shown beside the hero text.">
              <ImagePicker value={hero.imageId || ''} onChange={(id) => patch('hero', 'imageId', id)} label="Hero image" />
            </Field>
            <Field label="Title — first line" htmlFor="hp-hero-title">
              <TextInput id="hp-hero-title" value={hero.title || ''} maxLength={150} onChange={(e) => patch('hero', 'title', e.target.value)} />
            </Field>
            <Field label="Title — italic line" htmlFor="hp-hero-italic">
              <TextInput id="hp-hero-italic" value={hero.titleItalic || ''} maxLength={150} onChange={(e) => patch('hero', 'titleItalic', e.target.value)} />
            </Field>
          </div>
          <Field label="Description" htmlFor="hp-hero-desc">
            <TextArea id="hp-hero-desc" rows={3} maxLength={700} value={hero.description || ''} onChange={(e) => patch('hero', 'description', e.target.value)} />
          </Field>
          <div className="form-grid form-grid--2">
            <Field label="Primary button label" htmlFor="hp-hero-pl">
              <TextInput id="hp-hero-pl" value={hero.primaryLabel || ''} maxLength={60} onChange={(e) => patch('hero', 'primaryLabel', e.target.value)} />
            </Field>
            <Field label="Primary button link" htmlFor="hp-hero-pu" hint="A page such as shop.html, or a full https:// address.">
              <TextInput id="hp-hero-pu" value={hero.primaryUrl || ''} maxLength={300} onChange={(e) => patch('hero', 'primaryUrl', e.target.value)} />
            </Field>
            <Field label="Secondary button label" htmlFor="hp-hero-sl">
              <TextInput id="hp-hero-sl" value={hero.secondaryLabel || ''} maxLength={60} onChange={(e) => patch('hero', 'secondaryLabel', e.target.value)} />
            </Field>
            <Field label="Secondary button link" htmlFor="hp-hero-su">
              <TextInput id="hp-hero-su" value={hero.secondaryUrl || ''} maxLength={300} onChange={(e) => patch('hero', 'secondaryUrl', e.target.value)} />
            </Field>
          </div>
          <div>
            <SectionLabel hint="Short reassurances shown under the buttons. Leave empty to hide them.">Hero points</SectionLabel>
            <StringListEditor
              values={hero.points || []}
              onChange={(v) => patch('hero', 'points', v)}
              placeholder="e.g. Handmade in small batches"
              addLabel="Add point"
              max={6}
              itemLabel={(i) => `Hero point ${i + 1}`}
            />
          </div>
        </div>
      </Card>

      <Card title="Visible sections" subtitle="Switch homepage sections on or off. Hidden sections are removed from the public homepage.">
        <div className="toggle-grid">
          {SECTION_TOGGLES.map((s) => (
            <div key={s.key} className="panel-soft">
              <Toggle
                checked={sections[s.key] !== false}
                onChange={(v) => setForm((f) => ({ ...f, sections: { ...f.sections, [s.key]: v } }))}
                label={s.label}
              />
            </div>
          ))}
        </div>
      </Card>

      <Card title="Featured products section" subtitle="Headings for the “house edit” grid. Which products are featured is set on each product.">
        <div className="form-grid form-grid--2">
          <Field label="Eyebrow label" htmlFor="hp-f-e"><TextInput id="hp-f-e" value={form.featured?.eyebrow || ''} onChange={(e) => patch('featured', 'eyebrow', e.target.value)} /></Field>
          <Field label="Subtitle" htmlFor="hp-f-s"><TextInput id="hp-f-s" value={form.featured?.subtitle || ''} onChange={(e) => patch('featured', 'subtitle', e.target.value)} /></Field>
          <Field label="Title — first line" htmlFor="hp-f-t"><TextInput id="hp-f-t" value={form.featured?.title || ''} onChange={(e) => patch('featured', 'title', e.target.value)} /></Field>
          <Field label="Title — italic line" htmlFor="hp-f-i"><TextInput id="hp-f-i" value={form.featured?.titleItalic || ''} onChange={(e) => patch('featured', 'titleItalic', e.target.value)} /></Field>
        </div>
      </Card>

      <Card title="Bestsellers section" subtitle="Headings for the bestsellers grid. Which products are bestsellers is set on each product.">
        <div className="form-grid form-grid--2">
          <Field label="Eyebrow label" htmlFor="hp-b-e"><TextInput id="hp-b-e" value={form.bestsellers?.eyebrow || ''} onChange={(e) => patch('bestsellers', 'eyebrow', e.target.value)} /></Field>
          <Field label="Subtitle" htmlFor="hp-b-s"><TextInput id="hp-b-s" value={form.bestsellers?.subtitle || ''} onChange={(e) => patch('bestsellers', 'subtitle', e.target.value)} /></Field>
          <Field label="Title — first line" htmlFor="hp-b-t"><TextInput id="hp-b-t" value={form.bestsellers?.title || ''} onChange={(e) => patch('bestsellers', 'title', e.target.value)} /></Field>
          <Field label="Title — italic line" htmlFor="hp-b-i"><TextInput id="hp-b-i" value={form.bestsellers?.titleItalic || ''} onChange={(e) => patch('bestsellers', 'titleItalic', e.target.value)} /></Field>
        </div>
      </Card>

      <Card title="Story section" subtitle="“Small batches, made slowly.” The image, text and three quick facts.">
        <div className="form-stack">
          <div className="form-grid form-grid--2">
            <Field label="Eyebrow label" htmlFor="hp-st-e"><TextInput id="hp-st-e" value={form.story?.eyebrow || ''} maxLength={80} onChange={(e) => patch('story', 'eyebrow', e.target.value)} /></Field>
            <Field label="Image"><ImagePicker value={form.story?.imageId || ''} onChange={(id) => patch('story', 'imageId', id)} label="Story image" /></Field>
            <Field label="Title — first line" htmlFor="hp-st-t"><TextInput id="hp-st-t" value={form.story?.title || ''} maxLength={120} onChange={(e) => patch('story', 'title', e.target.value)} /></Field>
            <Field label="Title — italic line" htmlFor="hp-st-i"><TextInput id="hp-st-i" value={form.story?.titleItalic || ''} maxLength={120} onChange={(e) => patch('story', 'titleItalic', e.target.value)} /></Field>
          </div>
          <Field label="Body text" htmlFor="hp-st-b">
            <TextArea id="hp-st-b" rows={4} maxLength={1200} value={form.story?.body || ''} onChange={(e) => patch('story', 'body', e.target.value)} />
          </Field>
          <div>
            <SectionLabel hint="Numbered facts beside the story image.">Story points</SectionLabel>
            <StoryPoints points={form.story?.points || []} onChange={(v) => patch('story', 'points', v)} />
          </div>
          <div className="form-grid form-grid--2">
            <Field label="Link label" htmlFor="hp-st-ll"><TextInput id="hp-st-ll" value={form.story?.linkLabel || ''} maxLength={60} onChange={(e) => patch('story', 'linkLabel', e.target.value)} /></Field>
            <Field label="Link URL" htmlFor="hp-st-lu"><TextInput id="hp-st-lu" value={form.story?.linkUrl || ''} maxLength={300} onChange={(e) => patch('story', 'linkUrl', e.target.value)} /></Field>
          </div>
        </div>
      </Card>

      <Card title="Gifting edit" subtitle="“When a card isn’t enough.” Choose the image, text and (optionally) up to eight products to feature.">
        <div className="form-stack">
          <div className="form-grid form-grid--2">
            <Field label="Eyebrow label" htmlFor="hp-g-e"><TextInput id="hp-g-e" value={form.gifting?.eyebrow || ''} maxLength={80} onChange={(e) => patch('gifting', 'eyebrow', e.target.value)} /></Field>
            <Field label="Image"><ImagePicker value={form.gifting?.imageId || ''} onChange={(id) => patch('gifting', 'imageId', id)} label="Gifting image" /></Field>
            <Field label="Title — first line" htmlFor="hp-g-t"><TextInput id="hp-g-t" value={form.gifting?.title || ''} maxLength={120} onChange={(e) => patch('gifting', 'title', e.target.value)} /></Field>
            <Field label="Title — italic line" htmlFor="hp-g-i"><TextInput id="hp-g-i" value={form.gifting?.titleItalic || ''} maxLength={120} onChange={(e) => patch('gifting', 'titleItalic', e.target.value)} /></Field>
          </div>
          <Field label="Body text" htmlFor="hp-g-b">
            <TextArea id="hp-g-b" rows={3} maxLength={1200} value={form.gifting?.body || ''} onChange={(e) => patch('gifting', 'body', e.target.value)} />
          </Field>
          <div className="form-grid form-grid--2">
            <Field label="Button label" htmlFor="hp-g-bl"><TextInput id="hp-g-bl" value={form.gifting?.buttonLabel || ''} maxLength={60} onChange={(e) => patch('gifting', 'buttonLabel', e.target.value)} /></Field>
            <Field label="Button URL" htmlFor="hp-g-bu"><TextInput id="hp-g-bu" value={form.gifting?.buttonUrl || ''} maxLength={300} onChange={(e) => patch('gifting', 'buttonUrl', e.target.value)} /></Field>
          </div>
          <div>
            <SectionLabel hint="Picked products are shown as suggestions in this section. Select none to rely on the button instead.">Gifting picks</SectionLabel>
            {products.length === 0 ? (
              <p className="empty-inline">No products available. Add products first to pick them here.</p>
            ) : (
              <>
                <div className="product-picker">
                  <div className="product-picker__list">
                    {products.map((p) => {
                      const checked = (form.gifting?.productIds || []).includes(p.id);
                      return (
                        <label key={p.id} className={cx('checkrow', checked && 'is-checked')}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleProduct(p.id)}
                            disabled={!checked && (form.gifting?.productIds || []).length >= 8}
                          />
                          <span className="checkrow__name">{p.name}</span>
                          <span className="checkrow__meta">{p.status === 'published' ? p.categoryName || 'Published' : 'Draft'}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
                <p className="field__hint">{(form.gifting?.productIds || []).length} of 8 picks selected.</p>
              </>
            )}
          </div>
        </div>
      </Card>

      <Card title="Wide banner" subtitle="The full-width quote banner between sections.">
        <div className="form-stack">
          <div className="form-grid form-grid--2">
            <Field label="Eyebrow label" htmlFor="hp-bn-e"><TextInput id="hp-bn-e" value={form.banner?.eyebrow || ''} maxLength={80} onChange={(e) => patch('banner', 'eyebrow', e.target.value)} /></Field>
            <Field label="Background image"><ImagePicker value={form.banner?.imageId || ''} onChange={(id) => patch('banner', 'imageId', id)} label="Banner image" /></Field>
            <Field label="Quote" htmlFor="hp-bn-q"><TextInput id="hp-bn-q" value={form.banner?.quote || ''} maxLength={200} onChange={(e) => patch('banner', 'quote', e.target.value)} /></Field>
            <Field label="Follow-up line" htmlFor="hp-bn-a"><TextInput id="hp-bn-a" value={form.banner?.after || ''} maxLength={200} onChange={(e) => patch('banner', 'after', e.target.value)} /></Field>
            <Field label="Button label" htmlFor="hp-bn-bl"><TextInput id="hp-bn-bl" value={form.banner?.buttonLabel || ''} maxLength={60} onChange={(e) => patch('banner', 'buttonLabel', e.target.value)} /></Field>
            <Field label="Button URL" htmlFor="hp-bn-bu"><TextInput id="hp-bn-bu" value={form.banner?.buttonUrl || ''} maxLength={300} onChange={(e) => patch('banner', 'buttonUrl', e.target.value)} /></Field>
          </div>
        </div>
      </Card>

      <Card title="Newsletter section" subtitle="The newsletter invitation at the bottom of the homepage. Sign-ups are stored in the inbox on the Overview page.">
        <div className="form-stack">
          <div className="form-grid form-grid--2">
            <Field label="Eyebrow label" htmlFor="hp-n-e"><TextInput id="hp-n-e" value={form.newsletter?.eyebrow || ''} maxLength={80} onChange={(e) => patch('newsletter', 'eyebrow', e.target.value)} /></Field>
            <Field label="Button label" htmlFor="hp-n-b"><TextInput id="hp-n-b" value={form.newsletter?.buttonLabel || ''} maxLength={60} onChange={(e) => patch('newsletter', 'buttonLabel', e.target.value)} /></Field>
            <Field label="Title — first line" htmlFor="hp-n-t"><TextInput id="hp-n-t" value={form.newsletter?.title || ''} maxLength={120} onChange={(e) => patch('newsletter', 'title', e.target.value)} /></Field>
            <Field label="Title — italic line" htmlFor="hp-n-i"><TextInput id="hp-n-i" value={form.newsletter?.titleItalic || ''} maxLength={120} onChange={(e) => patch('newsletter', 'titleItalic', e.target.value)} /></Field>
          </div>
          <Field label="Body text" htmlFor="hp-n-bd">
            <TextArea id="hp-n-bd" rows={3} maxLength={700} value={form.newsletter?.body || ''} onChange={(e) => patch('newsletter', 'body', e.target.value)} />
          </Field>
        </div>
      </Card>
    </div>
  );
}

function AboutEditor({ form, setForm }) {
  const set = (field, value) => setForm((f) => ({ ...f, [field]: value }));
  return (
    <div className="stack-lg">
      <Card title="Page header" subtitle="The intro block at the top of the About page.">
        <div className="form-stack">
          <div className="form-grid form-grid--2">
            <Field label="Eyebrow label" htmlFor="ab-eyebrow">
              <TextInput id="ab-eyebrow" value={form.eyebrow || ''} maxLength={100} onChange={(e) => set('eyebrow', e.target.value)} />
            </Field>
            <Field label="Header image">
              <ImagePicker value={form.imageId || ''} onChange={(id) => set('imageId', id)} label="About image" />
            </Field>
            <Field label="Title — first line" htmlFor="ab-title">
              <TextInput id="ab-title" value={form.title || ''} maxLength={120} onChange={(e) => set('title', e.target.value)} />
            </Field>
            <Field label="Title — italic line" htmlFor="ab-italic">
              <TextInput id="ab-italic" value={form.titleItalic || ''} maxLength={120} onChange={(e) => set('titleItalic', e.target.value)} />
            </Field>
          </div>
          <Field label="Lede paragraph" htmlFor="ab-lede">
            <TextArea id="ab-lede" rows={3} maxLength={600} value={form.lede || ''} onChange={(e) => set('lede', e.target.value)} />
          </Field>
        </div>
      </Card>

      <Card title="Story" subtitle="Use headings, paragraphs, lists and links. Scripts and unsafe HTML are removed on save.">
        <RichTextEditor value={form.bodyHtml || ''} onChange={(html) => set('bodyHtml', html)} label="About page rich text" minHeight={340} />
        <div className="form-actions form-actions--end">
          <details className="source-details">
            <summary>View HTML source</summary>
            <TextArea rows={6} value={form.bodyHtml || ''} onChange={(e) => set('bodyHtml', e.target.value)} className="mono" aria-label="About page HTML source" />
          </details>
        </div>
      </Card>

      <Card title="Quick facts" subtitle="Optional short facts shown beside the story, e.g. “Made in Estonia” or “Small-batch only”. Leave empty to hide.">
        <StringListEditor
          values={form.facts || []}
          onChange={(v) => set('facts', v)}
          placeholder="e.g. Hand-poured in small batches"
          addLabel="Add fact"
          max={8}
          itemLabel={(i) => `Fact ${i + 1}`}
        />
      </Card>
    </div>
  );
}

function ContactEditor({ form, setForm }) {
  const set = (field, value) => setForm((f) => ({ ...f, [field]: value }));
  return (
    <div className="stack-lg">
      <Card title="Contact page header" subtitle="The intro copy above the contact form. Contact details come from Website Settings → Business details and the website contact settings.">
        <div className="form-stack">
          <div className="form-grid form-grid--2">
            <Field label="Eyebrow label" htmlFor="ct-eyebrow">
              <TextInput id="ct-eyebrow" value={form.eyebrow || ''} maxLength={80} onChange={(e) => set('eyebrow', e.target.value)} />
            </Field>
            <Field label="Form title" htmlFor="ct-formtitle" hint="Heading above the enquiry form.">
              <TextInput id="ct-formtitle" value={form.formTitle || ''} maxLength={100} onChange={(e) => set('formTitle', e.target.value)} />
            </Field>
            <Field label="Title — first line" htmlFor="ct-title">
              <TextInput id="ct-title" value={form.title || ''} maxLength={100} onChange={(e) => set('title', e.target.value)} />
            </Field>
            <Field label="Title — italic line" htmlFor="ct-italic">
              <TextInput id="ct-italic" value={form.titleItalic || ''} maxLength={100} onChange={(e) => set('titleItalic', e.target.value)} />
            </Field>
          </div>
          <Field label="Lede paragraph" htmlFor="ct-lede">
            <TextArea id="ct-lede" rows={3} maxLength={600} value={form.lede || ''} onChange={(e) => set('lede', e.target.value)} />
          </Field>
          <Field label="FAQ section title" htmlFor="ct-faqtitle" hint="Questions and answers are managed in Shipping & Delivery → FAQs.">
            <TextInput id="ct-faqtitle" value={form.faqTitle || ''} maxLength={120} onChange={(e) => set('faqTitle', e.target.value)} />
          </Field>
        </div>
      </Card>
    </div>
  );
}

/* ----------------------------------------------------------- block editor */

function BlockEditor({ tabKey, target, products, onDirtyChange }) {
  const [doc, setDoc] = useState(null);
  const [form, setForm] = useState(null);
  const [initial, setInitial] = useState('{}');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [actionError, setActionError] = useState('');
  const [errors, setErrors] = useState({});
  const toast = useToast();
  const confirm = useConfirm();

  const applyDoc = useCallback((next) => {
    setDoc(next);
    setForm(clone(next.draft));
    setInitial(JSON.stringify(next.draft));
  }, []);

  const load = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      const data = await apiGet(`/api/admin/content/${tabKey}`);
      applyDoc(data);
    } catch (err) {
      setError(err.message || 'This content section could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [tabKey, applyDoc]);

  useEffect(() => {
    load();
  }, [load]);

  const dirty = form !== null && JSON.stringify(form) !== initial;
  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);
  useUnsavedGuard(dirty, 'You have unsaved website content changes.');

  const save = async (opts = {}) => {
    setActionError('');
    setErrors({});
    setSaving(true);
    try {
      const data = await apiPut(`/api/admin/content/${tabKey}`, form);
      applyDoc(data);
      if (opts.publishThen) {
        const published = await apiPost(`/api/admin/content/${tabKey}/publish`, {});
        applyDoc(published);
        setSaving(false);
        return published;
      }
      setSaving(false);
      toast.success(opts.quiet ? 'Draft saved.' : 'Draft saved. Publish when you are ready for visitors to see it.');
      return data;
    } catch (err) {
      setSaving(false);
      throw err;
    }
  };

  const handleSave = async () => {
    try {
      await save();
    } catch (err) {
      setActionError(err.message || 'The draft could not be saved.');
      if (err.fields) setErrors(err.fields);
    }
  };

  const handlePublish = async () => {
    const label = TABS.find((t) => t.key === tabKey)?.label || tabKey;
    const ok = await confirm({
      title: `Publish ${label.toLowerCase()}?`,
      message: dirty
        ? 'Your current edits will be saved as the draft and published to the public website immediately.'
        : 'The saved draft will be published to the public website immediately.',
      confirmLabel: dirty ? 'Save and publish' : 'Publish now',
    });
    if (!ok.confirmed) return;
    setActionError('');
    setPublishing(true);
    try {
      if (dirty) {
        await save({ publishThen: true });
      } else {
        const published = await apiPost(`/api/admin/content/${tabKey}/publish`, {});
        applyDoc(published);
      }
      toast.success(`${label} published to the live website.`);
    } catch (err) {
      setActionError(err.message || 'The content could not be published.');
      if (err.fields) setErrors(err.fields);
    } finally {
      setPublishing(false);
    }
  };

  if (loading) {
    return (
      <div className="card">
        <Spinner label="Loading content…" />
      </div>
    );
  }
  if (error || !form) {
    return (
      <Notice tone="danger" title="This content section could not be loaded.">
        {error} <Button variant="outline" size="sm" onClick={load}>Try again</Button>
      </Notice>
    );
  }

  return (
    <div className="stack-lg">
      <DraftBar
        dirty={dirty}
        hasUnpublishedChanges={Boolean(doc?.hasUnpublishedChanges)}
        saving={saving}
        publishing={publishing}
        onSave={handleSave}
        onPublish={handlePublish}
        previewHref={`/preview/${target}`}
        previewTarget={target}
        saveLabel="Save draft"
        publishLabel="Publish"
        hint={
          doc?.publishedAt
            ? `Last published ${formatDateTime(doc.publishedAt)}`
            : 'Never published — visitors still see the original page.'
        }
      />

      {actionError ? (
        <Notice tone="danger" title="Something went wrong">
          {actionError}
          <ErrorSummary errors={errors} />
        </Notice>
      ) : null}
      {doc?.hasUnpublishedChanges && !dirty ? (
        <Notice tone="info" title="There are saved changes visitors cannot see yet.">
          Preview them with the Preview button, then press Publish to make them live.
        </Notice>
      ) : null}

      {tabKey === 'homepage' ? <HomepageEditor form={form} setForm={setForm} products={products} errors={errors} /> : null}
      {tabKey === 'about' ? <AboutEditor form={form} setForm={setForm} /> : null}
      {tabKey === 'contact' ? <ContactEditor form={form} setForm={setForm} /> : null}

      <DraftBar
        dirty={dirty}
        hasUnpublishedChanges={Boolean(doc?.hasUnpublishedChanges)}
        saving={saving}
        publishing={publishing}
        onSave={handleSave}
        onPublish={handlePublish}
        previewHref={`/preview/${target}`}
        previewTarget={target}
        saveLabel="Save draft"
        publishLabel="Publish"
        publishDisabled={false}
      />
    </div>
  );
}

/* ====================================================================== */
/*  Page                                                                   */
/* ====================================================================== */

export default function Content() {
  const [tab, setTab] = useState('homepage');
  const [products, setProducts] = useState([]);
  const [productsLoaded, setProductsLoaded] = useState(false);
  const dirtyRef = useRef(false);
  const guardRef = useHasGuard();
  const confirm = useConfirm();

  useEffect(() => {
    let alive = true;
    apiGet('/api/admin/products')
      .then((data) => {
        if (alive) setProducts(data.products || []);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setProductsLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const onDirtyChange = useCallback((value) => {
    dirtyRef.current = value;
  }, []);

  const changeTab = async (next) => {
    if (next === tab) return;
    const guarded = typeof guardRef?.current === 'function' ? guardRef.current() : dirtyRef.current;
    if (guarded) {
      const result = await confirm({
        title: 'Discard unsaved content changes?',
        message: 'You have unsaved edits on this tab. Switching tabs will lose them unless you stay and save the draft first.',
        confirmLabel: 'Discard and switch',
        cancelLabel: 'Stay on this tab',
        tone: 'danger',
      });
      if (!result.confirmed) return;
    }
    setTab(next);
  };

  const active = TABS.find((t) => t.key === tab) || TABS[0];

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Website"
        title="Website Content"
        description="Edit the words and images on the homepage, About page and Contact page. Save a private draft, preview it, then publish when you are happy."
      />

      <div className="tabs" role="tablist" aria-label="Website content sections">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            className={cx('tab', tab === t.key && 'is-active')}
            onClick={() => changeTab(t.key)}
          >
            {t.label}
          </button>
        ))}
        <span className="tabs__aside">
          <Badge tone="neutral">Draft → Preview → Publish</Badge>
        </span>
      </div>

      <BlockEditor
        key={tab}
        tabKey={tab}
        target={active.target}
        products={productsLoaded ? products : []}
        onDirtyChange={onDirtyChange}
      />
    </div>
  );
}
