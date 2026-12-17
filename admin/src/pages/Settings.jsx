import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Eye,
  Globe2,
  Info,
  Landmark,
  Link2,
  Megaphone,
  Palette,
  Plus,
  RefreshCw,
  Rocket,
  Search,
  Settings2,
  ShieldAlert,
  ShoppingBag,
  Trash2,
  Wrench,
} from 'lucide-react';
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
  Select,
  Spinner,
  StatusPill,
  StringListEditor,
  TextArea,
  TextInput,
  Toggle,
  useConfirm,
  useHasGuard,
  useToast,
  useUnsavedGuard,
} from '../ui.jsx';
import { cx, formatDateTime, fromDatetimeLocal, toDatetimeLocal } from '../utils.js';

const EMAIL_RE = /^\S+@\S+\.\S+$/;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

const COLOR_FIELDS = [
  { key: 'paper', label: 'Paper background' },
  { key: 'blush', label: 'Blush accent' },
  { key: 'ink', label: 'Ink text' },
  { key: 'rose', label: 'Rose primary' },
  { key: 'roseDeep', label: 'Deep rose' },
  { key: 'gold', label: 'Gold detail' },
];

const SOCIAL_FIELDS = [
  { key: 'instagram', label: 'Instagram URL' },
  { key: 'pinterest', label: 'Pinterest URL' },
  { key: 'facebook', label: 'Facebook URL' },
  { key: 'tiktok', label: 'TikTok URL' },
];

/* ====================================================================== */
/*  Website tab                                                            */
/* ====================================================================== */

function websiteFormFrom(draft = {}) {
  const colors = draft.colors || {};
  const socials = draft.socials || {};
  const seo = draft.seo || {};
  const ann = draft.announcement || {};
  return {
    title: draft.title || '',
    description: draft.description || '',
    logoMediaId: draft.logoMediaId || '',
    faviconMediaId: draft.faviconMediaId || '',
    contactEmail: draft.contactEmail || '',
    contactPhone: draft.contactPhone || '',
    colors: Object.fromEntries(COLOR_FIELDS.map((c) => [c.key, colors[c.key] || ''])),
    socials: Object.fromEntries(SOCIAL_FIELDS.map((s) => [s.key, socials[s.key] || ''])),
    seo: {
      title: seo.title || '',
      description: seo.description || '',
      ogMediaId: seo.ogMediaId || '',
    },
    announcement: {
      enabled: Boolean(ann.enabled),
      text: ann.text || '',
      linkLabel: ann.linkLabel || '',
      linkUrl: ann.linkUrl || '',
      dismissible: ann.dismissible !== false,
      countdownEnabled: Boolean(ann.countdownEnabled),
      countdownTarget: toDatetimeLocal(ann.countdownTarget),
      countdownLabel: ann.countdownLabel || '',
      showOnHomepage: ann.showOnHomepage !== false,
    },
    maintenanceMessage: draft.maintenanceMessage || '',
    homepageVisible: draft.homepageVisible !== false,
    announcementBarEnabled: draft.announcementBarEnabled !== false,
  };
}

function validateWebsite(form) {
  const errors = {};
  if (!form.title.trim()) errors.title = 'Site title is required.';
  if (form.contactEmail.trim() && !EMAIL_RE.test(form.contactEmail.trim())) {
    errors.contactEmail = 'Enter a valid email address, or leave it empty.';
  }
  for (const c of COLOR_FIELDS) {
    if (!HEX_RE.test(form.colors[c.key] || '')) errors[`color-${c.key}`] = 'Use a 6-digit hex colour like #7a2b40.';
  }
  for (const s of SOCIAL_FIELDS) {
    const v = form.socials[s.key].trim();
    if (v && !/^https?:\/\//i.test(v)) errors[`social-${s.key}`] = 'Enter a full https:// address, or leave it empty.';
  }
  if (form.announcement.enabled && !form.announcement.text.trim()) {
    errors.announcementText = 'Add announcement text, or turn the announcement off.';
  }
  if (form.announcement.countdownEnabled) {
    if (!form.announcement.countdownTarget) {
      errors.countdownTarget = 'Set a countdown target date, or turn the countdown off.';
    } else if (Date.parse(form.announcement.countdownTarget) <= Date.now()) {
      errors.countdownTarget = 'The countdown target must be in the future.';
    }
  }
  if (form.announcement.linkUrl.trim() && !/^(https?:\/\/|mailto:|tel:|\/|[a-zA-Z0-9._-]+\.html)/i.test(form.announcement.linkUrl.trim())) {
    errors.announcementLinkUrl = 'Use a page name like contact.html or a full https:// address.';
  }
  return errors;
}

function websitePayload(form) {
  return {
    title: form.title.trim(),
    description: form.description.trim(),
    logoMediaId: form.logoMediaId || null,
    faviconMediaId: form.faviconMediaId || null,
    contactEmail: form.contactEmail.trim(),
    contactPhone: form.contactPhone.trim(),
    colors: Object.fromEntries(COLOR_FIELDS.map((c) => [c.key, form.colors[c.key].trim().toLowerCase()])),
    socials: Object.fromEntries(SOCIAL_FIELDS.map((s) => [s.key, form.socials[s.key].trim()])),
    seo: {
      title: form.seo.title.trim(),
      description: form.seo.description.trim(),
      ogMediaId: form.seo.ogMediaId || null,
    },
    announcement: {
      enabled: Boolean(form.announcement.enabled),
      text: form.announcement.text.trim(),
      linkLabel: form.announcement.linkLabel.trim(),
      linkUrl: form.announcement.linkUrl.trim(),
      dismissible: Boolean(form.announcement.dismissible),
      countdownEnabled: Boolean(form.announcement.countdownEnabled),
      countdownTarget: form.announcement.countdownTarget ? fromDatetimeLocal(form.announcement.countdownTarget) : '',
      countdownLabel: form.announcement.countdownLabel.trim(),
      showOnHomepage: Boolean(form.announcement.showOnHomepage),
    },
    maintenanceMessage: form.maintenanceMessage.trim(),
    homepageVisible: Boolean(form.homepageVisible),
    announcementBarEnabled: Boolean(form.announcementBarEnabled),
  };
}

function WebsiteTab({ dirtyRef }) {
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
    const next = websiteFormFrom(data.draft);
    setForm(next);
    setInitial(JSON.stringify(next));
  }, []);

  const load = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      const data = await apiGet('/api/admin/settings/website');
      applySetting(data);
    } catch (err) {
      setError(err.message || 'Website settings could not be loaded.');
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
  useUnsavedGuard(dirty, 'You have unsaved website setting changes.');

  const set = (field, value) => setForm((f) => ({ ...f, [field]: value }));
  const setColor = (key, value) => setForm((f) => ({ ...f, colors: { ...f.colors, [key]: value } }));
  const setSocial = (key, value) => setForm((f) => ({ ...f, socials: { ...f.socials, [key]: value } }));
  const setSeo = (field, value) => setForm((f) => ({ ...f, seo: { ...f.seo, [field]: value } }));
  const setAnn = (field, value) => setForm((f) => ({ ...f, announcement: { ...f.announcement, [field]: value } }));

  const save = async () => {
    const next = validateWebsite(form);
    setErrors(next);
    setActionError('');
    if (Object.keys(next).length) {
      setActionError('Please fix the highlighted fields before saving.');
      return false;
    }
    setSaving(true);
    try {
      const data = await apiPut('/api/admin/settings/website', websitePayload(form));
      applySetting(data);
      toast.success('Website settings saved as draft.');
      return true;
    } catch (err) {
      setActionError(err.message || 'The website settings could not be saved.');
      if (err.fields) setErrors(err.fields);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const publish = async () => {
    const ok = await confirm({
      title: 'Publish website settings?',
      message: dirty
        ? 'Your current edits will be saved as the draft and published to the public website immediately.'
        : 'The saved draft will be published to the public website immediately.',
      confirmLabel: dirty ? 'Save and publish' : 'Publish now',
    });
    if (!ok.confirmed) return;
    setPublishing(true);
    setActionError('');
    try {
      if (dirty) {
        const ready = await save();
        if (!ready) return;
      }
      const data = await apiPost('/api/admin/settings/website/publish', {});
      applySetting(data);
      toast.success('Website settings published.');
    } catch (err) {
      setActionError(err.message || 'The website settings could not be published.');
    } finally {
      setPublishing(false);
    }
  };

  if (loading && !loaded) {
    return (
      <div className="card">
        <Spinner label="Loading website settings…" />
      </div>
    );
  }
  if (error || !form) {
    return (
      <Notice tone="danger" title="Website settings could not be loaded.">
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
        previewHref="/preview/home"
        previewTarget="home"
        saveLabel="Save draft"
        publishLabel="Publish"
        hint={publishedAt ? `Last published ${formatDateTime(publishedAt)}` : 'Never published — defaults are shown until you publish.'}
      />

      {actionError ? (
        <Notice tone="danger" title="Website settings were not saved">
          {actionError}
          <ErrorSummary errors={errors} />
        </Notice>
      ) : null}

      <Notice tone="info" title="Status, maintenance mode and ordering live in their own tabs">
        This tab changes the site’s identity, colours, announcement bar and homepage visibility once published. To go live, enter maintenance or switch ordering on, use <strong>Launch &amp; visibility</strong> and <strong>Footer &amp; checkout</strong>.
      </Notice>

      <Card title="Site identity" subtitle="The name, description, contact details and images used across the website.">
        <div className="form-stack">
          <Field label="Site title" error={errors.title} required hint="Used in the header/footer, browser titles, search results and the footer copyright default.">
            <TextInput value={form.title} maxLength={160} onChange={(e) => set('title', e.target.value)} />
          </Field>
          <Field label="Site description" error={errors.description} hint="A short description of the business used in meta descriptions and coming-soon pages.">
            <TextArea rows={3} maxLength={600} value={form.description} onChange={(e) => set('description', e.target.value)} />
          </Field>
          <div className="form-grid form-grid--2">
            <Field label="Contact email" error={errors.contactEmail} hint="Shown to customers and used for contact links. Leave empty until you have an address you want to publish.">
              <TextInput type="email" value={form.contactEmail} maxLength={254} onChange={(e) => set('contactEmail', e.target.value)} placeholder="hello@example.com" />
            </Field>
            <Field label="Contact phone" error={errors.contactPhone} hint="Optional. Shown in the footer and contact page when filled in.">
              <TextInput value={form.contactPhone} maxLength={40} onChange={(e) => set('contactPhone', e.target.value)} placeholder="+372 …" />
            </Field>
          </div>
          <div className="form-grid form-grid--2">
            <ImagePicker
              label="Logo"
              value={form.logoMediaId}
              onChange={(id) => set('logoMediaId', id)}
              hint="Optional. Replaces the wordmark in the header and footer when set."
            />
            <ImagePicker
              label="Favicon"
              value={form.faviconMediaId}
              onChange={(id) => set('faviconMediaId', id)}
              hint="Optional. Square image works best; shown in browser tabs."
            />
          </div>
        </div>
      </Card>

      <Card title="Brand colours" subtitle="Six hex colours drive the public website’s theme stylesheet. Changes apply when published.">
        <div className="form-grid form-grid--3">
          {COLOR_FIELDS.map((c) => (
            <Field key={c.key} label={c.label} error={errors[`color-${c.key}`]}>
              <div className="color-field">
                <input
                  type="color"
                  value={HEX_RE.test(form.colors[c.key]) ? form.colors[c.key] : '#7a2b40'}
                  onChange={(e) => setColor(c.key, e.target.value)}
                  aria-label={`${c.label} colour picker`}
                />
                <TextInput
                  value={form.colors[c.key]}
                  maxLength={7}
                  className="mono"
                  onChange={(e) => setColor(c.key, e.target.value)}
                  aria-label={`${c.label} hex value`}
                />
              </div>
            </Field>
          ))}
        </div>
      </Card>

      <Card title="Social links" subtitle="Only filled-in links are shown in the footer.">
        <div className="form-grid form-grid--2">
          {SOCIAL_FIELDS.map((s) => (
            <Field key={s.key} label={s.label} error={errors[`social-${s.key}`]} hint="Full https:// address, or leave empty.">
              <TextInput
                value={form.socials[s.key]}
                maxLength={300}
                placeholder="https://…"
                onChange={(e) => setSocial(s.key, e.target.value)}
              />
            </Field>
          ))}
        </div>
      </Card>

      <Card title="Search & sharing (SEO)" subtitle="Meta title and description for search engines and social sharing. Leave empty to fall back to the site title and description.">
        <div className="form-stack">
          <Field label="Meta title" error={errors.seoTitle}>
            <TextInput value={form.seo.title} maxLength={180} onChange={(e) => setSeo('title', e.target.value)} />
          </Field>
          <Field label="Meta description" error={errors.seoDescription}>
            <TextArea rows={2} maxLength={400} value={form.seo.description} onChange={(e) => setSeo('description', e.target.value)} />
          </Field>
          <ImagePicker
            label="Sharing image (Open Graph)"
            value={form.seo.ogMediaId}
            onChange={(id) => setSeo('ogMediaId', id)}
            hint="Optional. Shown when the site is shared on social media. Falls back to the hero image."
          />
        </div>
      </Card>

      <Card title="Launch announcement" subtitle="A dismissible bar at the top of the public website. The default reads “Launching Summer 2027” — edit it to anything you like.">
        <div className="form-stack">
          <div className="toggle-grid">
            <div className="panel-soft">
              <Toggle
                checked={form.announcement.enabled}
                onChange={(v) => setAnn('enabled', v)}
                label="Announcement enabled"
                hint="Turn off to remove it from the site entirely."
              />
            </div>
            <div className="panel-soft">
              <Toggle
                checked={form.announcementBarEnabled}
                onChange={(v) => set('announcementBarEnabled', v)}
                label="Announcement bar visible site-wide"
                hint="Master switch for the announcement bar in the header."
              />
            </div>
            <div className="panel-soft">
              <Toggle
                checked={form.announcement.dismissible}
                onChange={(v) => setAnn('dismissible', v)}
                label="Dismissible by visitors"
                hint="Visitors can close it; it stays closed in their browser for this announcement."
              />
            </div>
            <div className="panel-soft">
              <Toggle
                checked={form.announcement.showOnHomepage}
                onChange={(v) => setAnn('showOnHomepage', v)}
                label="Show on homepage"
                hint="Also display the launch panel on the homepage."
              />
            </div>
          </div>
          <Field label="Announcement text" error={errors.announcementText} required={form.announcement.enabled} hint="Keep it short — one line.">
            <TextInput
              value={form.announcement.text}
              maxLength={120}
              onChange={(e) => setAnn('text', e.target.value)}
              placeholder="Launching Summer 2027"
            />
          </Field>
          <div className="form-grid form-grid--2">
            <Field label="Link label" error={errors.announcementLinkLabel} hint="Optional button text, e.g. “Get launch updates”.">
              <TextInput value={form.announcement.linkLabel} maxLength={60} onChange={(e) => setAnn('linkLabel', e.target.value)} />
            </Field>
            <Field label="Link address" error={errors.announcementLinkUrl} hint="A page like contact.html, or a full https:// address. Link is shown only when both label and address are filled.">
              <TextInput value={form.announcement.linkUrl} maxLength={300} onChange={(e) => setAnn('linkUrl', e.target.value)} placeholder="contact.html" />
            </Field>
          </div>
          <div className="panel-soft">
            <Toggle
              checked={form.announcement.countdownEnabled}
              onChange={(v) => setAnn('countdownEnabled', v)}
              label="Show a countdown in the announcement"
              hint="Optional. Displays days/hours until the target date and time."
            />
            <div className="form-grid form-grid--2" style={{ marginTop: 12 }}>
              <Field label="Countdown target" error={errors.countdownTarget} hint="Must be in the future.">
                <TextInput
                  type="datetime-local"
                  value={form.announcement.countdownTarget}
                  onChange={(e) => setAnn('countdownTarget', e.target.value)}
                  disabled={!form.announcement.countdownEnabled}
                />
              </Field>
              <Field label="Countdown label" error={errors.countdownLabel} hint="Short prefix shown before the numbers, e.g. “Launching in”.">
                <TextInput
                  value={form.announcement.countdownLabel}
                  maxLength={60}
                  onChange={(e) => setAnn('countdownLabel', e.target.value)}
                  disabled={!form.announcement.countdownEnabled}
                />
              </Field>
            </div>
          </div>
        </div>
      </Card>

      <Card title="Homepage visibility & maintenance message" subtitle="Control what visitors see before launch or during maintenance.">
        <div className="stack-md">
          <div className="panel-soft">
            <Toggle
              checked={form.homepageVisible}
              onChange={(v) => set('homepageVisible', v)}
              label="Show the full homepage"
              hint="When off, visitors see a calm coming-soon screen with your site description and a contact button instead of the homepage sections."
            />
          </div>
          <Field label="Maintenance message" htmlFor="set-maintenance" hint="Shown only while the site status is “Maintenance” (Launch & visibility tab).">
            <TextArea
              id="set-maintenance"
              rows={3}
              maxLength={600}
              value={form.maintenanceMessage}
              onChange={(e) => set('maintenanceMessage', e.target.value)}
            />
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
        previewHref="/preview/home"
        previewTarget="home"
        saveLabel="Save draft"
        publishLabel="Publish"
      />
    </div>
  );
}

/* ====================================================================== */
/*  Launch & visibility tab                                                */
/* ====================================================================== */

const STATUS_OPTIONS = [
  {
    value: 'prelaunch',
    label: 'Pre-launch',
    icon: Rocket,
    summary: 'The shop is being prepared. Checkout is always closed, and the homepage shows coming-soon messaging when the full homepage is hidden.',
    confirmTitle: 'Switch website to Pre-launch?',
    confirmMessage:
      'Visitors will see the pre-launch website and ordering closes immediately for customers, even if checkout is enabled in settings. Your settings and content stay saved.',
    confirmLabel: 'Switch to Pre-launch',
    tone: 'danger',
    requireCheckbox: false,
  },
  {
    value: 'live',
    label: 'Live',
    icon: Globe2,
    summary: 'The public website is open. Published products, pages and content are visible. Ordering opens only if checkout is enabled and configured in Footer & checkout.',
    confirmTitle: 'Switch website to Live?',
    confirmMessage:
      'Visitors will see the full published website. Before going live, make sure your homepage, products, delivery information, legal policies, safety labels and contact details are published and accurate.',
    confirmLabel: 'Go live',
    tone: 'default',
    requireCheckbox: true,
    checkboxLabel: 'I have checked the published pages, products, delivery, legal and contact details.',
  },
  {
    value: 'maintenance',
    label: 'Maintenance',
    icon: Wrench,
    summary: 'Visitors see a short “back soon” page with your maintenance message. All other pages are replaced by the maintenance screen and search engines are asked not to index it.',
    confirmTitle: 'Enter maintenance mode?',
    confirmMessage:
      'The public website will show the maintenance message instead of its pages until you switch back to Live or Pre-launch. The admin stays available to you.',
    confirmLabel: 'Enter maintenance mode',
    tone: 'danger',
    requireCheckbox: false,
  },
];

function LaunchTab({ onOpenTab }) {
  const [setting, setSetting] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const toast = useToast();
  const confirm = useConfirm();

  const load = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      const data = await apiGet('/api/admin/settings/website');
      setSetting(data);
    } catch (err) {
      setError(err.message || 'Launch settings could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const current = setting?.published?.status || setting?.draft?.status || 'prelaunch';
  const published = setting?.published || {};
  const liveCheckoutOn = Boolean(published.enabled);
  const announcement = published.announcement || {};
  const checkout = setting?.checkout;

  const changeStatus = async (option) => {
    if (option.value === current || busy) return;
    const ok = await confirm({
      title: option.confirmTitle,
      message: option.confirmMessage,
      confirmLabel: option.confirmLabel,
      cancelLabel: 'Cancel',
      tone: option.tone,
      requireCheckbox: option.requireCheckbox,
      checkboxLabel: option.checkboxLabel,
    });
    if (!ok.confirmed) return;
    setBusy(option.value);
    try {
      const data = await apiPost('/api/admin/site/status', { status: option.value, confirm: true });
      setSetting((prev) => ({ ...(prev || {}), ...data }));
      toast.success(
        option.value === 'live'
          ? 'Website switched to Live.'
          : option.value === 'maintenance'
            ? 'Website is now in maintenance mode.'
            : 'Website switched to Pre-launch.'
      );
    } catch (err) {
      toast.error(err.message || 'The site status could not be changed.');
    } finally {
      setBusy('');
    }
  };

  if (loading && !setting) {
    return (
      <div className="card">
        <Spinner label="Loading launch settings…" />
      </div>
    );
  }
  if (error || !setting) {
    return (
      <Notice tone="danger" title="Launch settings could not be loaded.">
        {error} <Button variant="outline" size="sm" onClick={load}>Try again</Button>
      </Notice>
    );
  }

  return (
    <div className="stack-lg">
      <Notice tone="warning" title="Status changes take effect immediately on the live website">
        Changing the status below is confirmed with a dialog and recorded in the audit log. Status is separate from drafts: it applies to the published site at once, without a save/publish step.
      </Notice>

      <div className="status-cards">
        {STATUS_OPTIONS.map((option) => {
          const Icon = option.icon;
          const active = current === option.value;
          return (
            <article key={option.value} className={cx('status-card', active && 'is-active', `status-card--${option.value}`)}>
              <div className="status-card__head">
                <span className="status-card__icon" aria-hidden="true">
                  <Icon size={20} />
                </span>
                <div>
                  <h3>{option.label}</h3>
                  {active ? (
                    <StatusPill tone="synced">Current status</StatusPill>
                  ) : (
                    <span className="muted small">Not active</span>
                  )}
                </div>
              </div>
              <p className="status-card__text">{option.summary}</p>
              <Button
                variant={active ? 'outline' : option.value === 'live' ? 'primary' : 'outline'}
                onClick={() => changeStatus(option)}
                loading={busy === option.value}
                disabled={active || Boolean(busy)}
              >
                {active ? 'Active now' : option.value === 'live' ? 'Switch to Live…' : option.value === 'maintenance' ? 'Enter maintenance mode…' : 'Switch to Pre-launch…'}
              </Button>
            </article>
          );
        })}
      </div>

      <Card title="What visitors currently see" subtitle="Based on the last published website settings.">
        <dl className="kv">
          <div>
            <dt>Site status</dt>
            <dd>
              <StatusPill tone={current === 'live' ? 'synced' : current === 'maintenance' ? 'warning' : 'info'}>
                {STATUS_OPTIONS.find((s) => s.value === current)?.label || current}
              </StatusPill>
            </dd>
          </div>
          <div>
            <dt>Full homepage</dt>
            <dd>{published.homepageVisible === false ? 'Hidden — showing coming-soon screen' : 'Visible'}</dd>
          </div>
          <div>
            <dt>Announcement bar</dt>
            <dd>
              {!published.announcementBarEnabled || !announcement.enabled ? (
                'Off'
              ) : (
                <>
                  On — “{announcement.text || '—'}”
                  {announcement.countdownEnabled && announcement.countdownTarget ? (
                    <span className="muted small"> · countdown to {formatDateTime(announcement.countdownTarget)}</span>
                  ) : null}
                </>
              )}
            </dd>
          </div>
          <div>
            <dt>Ordering</dt>
            <dd>
              {!liveCheckoutOn || published.mode === 'disabled' ? (
                'Checkout is switched off in Footer & checkout'
              ) : (
                <>
                  Configured ({published.mode === 'link' ? 'payment link' : 'order request'}) — opens only when status is Live
                </>
              )}
            </dd>
          </div>
        </dl>
        <div className="form-actions" style={{ marginTop: 16 }}>
          <Button variant="outline" onClick={() => onOpenTab?.('website')}>
            Edit website settings
          </Button>
          <Button variant="outline" onClick={() => onOpenTab?.('checkout')}>
            Edit footer &amp; checkout
          </Button>
          <a className="btn btn--ghost" href="/" target="_blank" rel="noreferrer">
            <Eye size={15} aria-hidden="true" /> View live website
          </a>
        </div>
      </Card>

      <Card title="Launch announcement" subtitle="The default launch note is “Launching Summer 2027”. Edit its text, link, countdown and visibility in Website settings.">
        <div className="launch-preview">
          <div className="launch-preview__bar">
            <span className="launch-preview__dot" aria-hidden="true" />
            <span>{announcement.text || 'Launching Summer 2027'}</span>
            {announcement.countdownEnabled && announcement.countdownTarget ? (
              <Badge tone="gold">Countdown · {formatDateTime(announcement.countdownTarget)}</Badge>
            ) : null}
            {announcement.linkLabel && announcement.linkUrl ? <span className="launch-preview__link">{announcement.linkLabel}</span> : null}
          </div>
          <p className="field__hint">
            {announcement.enabled && published.announcementBarEnabled
              ? 'Currently enabled on the published site.'
              : 'Currently switched off on the published site.'}
          </p>
        </div>
        <div className="form-actions" style={{ marginTop: 12 }}>
          <Button variant="outline" onClick={() => onOpenTab?.('website')}>
            Edit announcement
          </Button>
        </div>
      </Card>
    </div>
  );
}

/* ====================================================================== */
/*  Business details tab                                                   */
/* ====================================================================== */

function businessFormFrom(draft = {}) {
  return {
    businessName: draft.businessName || '',
    country: draft.country || '',
    city: draft.city || '',
    street: draft.street || '',
    postalCode: draft.postalCode || '',
    email: draft.email || '',
    phone: draft.phone || '',
    contactPerson: draft.contactPerson || '',
    contactInfo: draft.contactInfo || '',
    registrationCode: draft.registrationCode || '',
    vatNumber: draft.vatNumber || '',
    showRegistrationCode: Boolean(draft.showRegistrationCode),
    showVatNumber: Boolean(draft.showVatNumber),
    shippingInfo: draft.shippingInfo || '',
    notes: draft.notes || '',
  };
}

function BusinessTab({ dirtyRef }) {
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null);
  const [initial, setInitial] = useState('{}');
  const [hasUnpublished, setHasUnpublished] = useState(false);
  const [publishedAt, setPublishedAt] = useState('');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [actionError, setActionError] = useState('');
  const toast = useToast();
  const confirm = useConfirm();

  const applySetting = useCallback((data) => {
    setLoaded(true);
    setHasUnpublished(Boolean(data.hasUnpublishedChanges));
    setPublishedAt(data.publishedAt || '');
    const next = businessFormFrom(data.draft);
    setForm(next);
    setInitial(JSON.stringify(next));
  }, []);

  const load = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      applySetting(await apiGet('/api/admin/settings/business'));
    } catch (err) {
      setError(err.message || 'Business details could not be loaded.');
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
  useUnsavedGuard(dirty, 'You have unsaved business detail changes.');

  const set = (field, value) => setForm((f) => ({ ...f, [field]: value }));

  const validate = () => {
    const next = {};
    if (form.email.trim() && !EMAIL_RE.test(form.email.trim())) next.email = 'Enter a valid email address, or leave it empty.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const payload = () => ({
    businessName: form.businessName.trim(),
    country: form.country.trim(),
    city: form.city.trim(),
    street: form.street.trim(),
    postalCode: form.postalCode.trim(),
    email: form.email.trim(),
    phone: form.phone.trim(),
    contactPerson: form.contactPerson.trim(),
    contactInfo: form.contactInfo.trim(),
    registrationCode: form.registrationCode.trim(),
    vatNumber: form.vatNumber.trim(),
    showRegistrationCode: Boolean(form.showRegistrationCode),
    showVatNumber: Boolean(form.showVatNumber),
    shippingInfo: form.shippingInfo.trim(),
    notes: form.notes.trim(),
  });

  const save = async () => {
    if (!validate()) {
      setActionError('Please fix the highlighted fields before saving.');
      return false;
    }
    setSaving(true);
    setActionError('');
    try {
      applySetting(await apiPut('/api/admin/settings/business', payload()));
      toast.success('Business details saved as draft.');
      return true;
    } catch (err) {
      setActionError(err.message || 'Business details could not be saved.');
      if (err.fields) setErrors(err.fields);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const publish = async () => {
    const ok = await confirm({
      title: 'Publish business details?',
      message: dirty
        ? 'Your current edits will be saved as a draft and published to the public website immediately (footer, contact page and legal page footers).'
        : 'The saved business details will be published to the public website immediately.',
      confirmLabel: dirty ? 'Save and publish' : 'Publish now',
    });
    if (!ok.confirmed) return;
    setPublishing(true);
    setActionError('');
    try {
      if (dirty && !(await save())) return;
      applySetting(await apiPost('/api/admin/settings/business/publish', {}));
      toast.success('Business details published.');
    } catch (err) {
      setActionError(err.message || 'Business details could not be published.');
    } finally {
      setPublishing(false);
    }
  };

  if (loading && !loaded) {
    return (
      <div className="card">
        <Spinner label="Loading business details…" />
      </div>
    );
  }
  if (error || !form) {
    return (
      <Notice tone="danger" title="Business details could not be loaded.">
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
        previewHref="/preview/contact"
        previewTarget="contact"
        saveLabel="Save draft"
        publishLabel="Publish"
        hint={publishedAt ? `Last published ${formatDateTime(publishedAt)}` : 'Never published — only the brand name and country are filled in by default.'}
      />

      <Notice tone="warning" title="Only fill in details that are true for your business">
        We only know the brand name <strong>MercyAmoure</strong> and that this is a small Estonian handmade candle and flower business. We have not invented an address, registration code, VAT number, phone number or email — empty fields stay hidden on the website. Enter your real registered details, and only switch on the registration code or VAT number once they are correct and you want them shown publicly.
      </Notice>

      {actionError ? (
        <Notice tone="danger" title="Business details were not saved">
          {actionError}
          <ErrorSummary errors={errors} />
        </Notice>
      ) : null}

      <Card title="Business identity" subtitle="Used in the footer, contact page, delivery page and legal document introductions.">
        <div className="form-stack">
          <div className="form-grid form-grid--2">
            <Field label="Business / legal name" error={errors.businessName} hint="The name customers should see, e.g. your sole trader or company name.">
              <TextInput value={form.businessName} maxLength={120} onChange={(e) => set('businessName', e.target.value)} />
            </Field>
            <Field label="Country" error={errors.country} hint="Country of the business.">
              <TextInput value={form.country} maxLength={80} onChange={(e) => set('country', e.target.value)} />
            </Field>
            <Field label="City / town" error={errors.city}>
              <TextInput value={form.city} maxLength={80} onChange={(e) => set('city', e.target.value)} />
            </Field>
            <Field label="Street address" error={errors.street} hint="Only publish an address you are happy to show publicly.">
              <TextInput value={form.street} maxLength={160} onChange={(e) => set('street', e.target.value)} />
            </Field>
            <Field label="Postal code" error={errors.postalCode}>
              <TextInput value={form.postalCode} maxLength={24} onChange={(e) => set('postalCode', e.target.value)} />
            </Field>
            <Field label="Contact person" error={errors.contactPerson} hint="Optional. A name customers can ask for.">
              <TextInput value={form.contactPerson} maxLength={120} onChange={(e) => set('contactPerson', e.target.value)} />
            </Field>
            <Field label="Business email" error={errors.email} hint="Shown to customers when filled in. Also used as the legal contact in the footer.">
              <TextInput type="email" value={form.email} maxLength={254} onChange={(e) => set('email', e.target.value)} placeholder="hello@example.com" />
            </Field>
            <Field label="Business phone" error={errors.phone} hint="Optional. Shown only when filled in.">
              <TextInput value={form.phone} maxLength={40} onChange={(e) => set('phone', e.target.value)} placeholder="+372 …" />
            </Field>
          </div>
          <Field label="Additional contact information" error={errors.contactInfo} hint="Optional. Opening hours, preferred contact method, or a short note for customers.">
            <TextArea rows={3} maxLength={500} value={form.contactInfo} onChange={(e) => set('contactInfo', e.target.value)} />
          </Field>
        </div>
      </Card>

      <Card title="Registry & tax details" subtitle="Shown in the footer only when switched on and filled in. Never enter a number that is not registered to your business.">
        <div className="form-stack">
          <div className="form-grid form-grid--2">
            <Field label="Registry code" error={errors.registrationCode} hint="Estonian registrikood, if you have one (8 digits for a company, or your sole trader registration).">
              <TextInput value={form.registrationCode} maxLength={40} onChange={(e) => set('registrationCode', e.target.value)} placeholder="Leave empty if not applicable" />
            </Field>
            <Field label="VAT number (KMKR)" error={errors.vatNumber} hint="Only if your business is registered for VAT.">
              <TextInput value={form.vatNumber} maxLength={40} onChange={(e) => set('vatNumber', e.target.value)} placeholder="EE…" />
            </Field>
          </div>
          <div className="toggle-grid">
            <div className="panel-soft">
              <Toggle
                checked={form.showRegistrationCode}
                onChange={(v) => set('showRegistrationCode', v)}
                label="Show registry code publicly"
                hint="Displayed in the footer and in legal page contact details only when a code is entered."
              />
            </div>
            <div className="panel-soft">
              <Toggle
                checked={form.showVatNumber}
                onChange={(v) => set('showVatNumber', v)}
                label="Show VAT number publicly"
                hint="Only switch on if the VAT number is correct and you are VAT registered."
              />
            </div>
          </div>
        </div>
      </Card>

      <Card title="Shipping & notes" subtitle="Optional business-level delivery note. Detailed delivery options live in Shipping & Delivery.">
        <div className="form-stack">
          <Field label="Shipping information" error={errors.shippingInfo} hint="A short note shown on the contact page and delivery page when filled in.">
            <TextArea rows={3} maxLength={800} value={form.shippingInfo} onChange={(e) => set('shippingInfo', e.target.value)} />
          </Field>
          <Field
            label="Internal notes"
            error={errors.notes}
            hint="Private to the admin. Not shown to customers, but included in backups — do not store passwords or sensitive personal data here."
          >
            <TextArea rows={3} maxLength={1000} value={form.notes} onChange={(e) => set('notes', e.target.value)} />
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
        previewHref="/preview/contact"
        previewTarget="contact"
        saveLabel="Save draft"
        publishLabel="Publish"
      />
    </div>
  );
}

/* ====================================================================== */
/*  Footer & checkout tab                                                  */
/* ====================================================================== */

function checkoutFormFrom(draft = {}) {
  return {
    enabled: Boolean(draft.enabled),
    mode: ['disabled', 'link', 'request'].includes(draft.mode) ? draft.mode : 'disabled',
    paymentLink: draft.paymentLink || '',
    paymentMethods: Array.isArray(draft.paymentMethods) ? [...draft.paymentMethods] : [],
    priceNote: draft.priceNote || '',
    showTaxText: Boolean(draft.showTaxText),
    taxText: draft.taxText || '',
    cartNote: draft.cartNote || '',
    footerDescription: draft.footerDescription || '',
    footerCopyright: draft.footerCopyright || '',
    footerCredit: draft.footerCredit || '',
    footerLegalLinks: (Array.isArray(draft.footerLegalLinks) ? draft.footerLegalLinks : []).map((l) => ({
      label: l?.label || '',
      url: l?.url || '',
    })),
  };
}

function validateCheckout(form) {
  const errors = {};
  if (form.paymentLink.trim() && !/^https:\/\/\S+$/i.test(form.paymentLink.trim())) {
    errors.paymentLink = 'Enter a valid https:// address, or leave it empty.';
  }
  if (form.enabled && form.mode === 'link' && !form.paymentLink.trim()) {
    errors.paymentLink = 'Add a valid https:// payment link before enabling link checkout.';
  }
  form.footerLegalLinks.forEach((link, i) => {
    const label = link.label.trim();
    const url = link.url.trim();
    if (!label && !url) return;
    if (!label || !url) {
      errors[`legal-${i}`] = 'Add both a label and a link, or remove this closed row.';
    } else if (/\s/.test(url)) {
      errors[`legal-${i}`] = 'The link address cannot contain spaces.';
    }
  });
  return errors;
}

function checkoutPayload(form) {
  return {
    enabled: Boolean(form.enabled),
    mode: form.mode,
    paymentLink: form.paymentLink.trim(),
    paymentMethods: form.paymentMethods.map((m) => String(m).trim()).filter(Boolean),
    priceNote: form.priceNote.trim(),
    showTaxText: Boolean(form.showTaxText),
    taxText: form.taxText.trim(),
    cartNote: form.cartNote.trim(),
    footerDescription: form.footerDescription.trim(),
    footerCopyright: form.footerCopyright.trim(),
    footerCredit: form.footerCredit.trim(),
    footerLegalLinks: form.footerLegalLinks
      .map((l) => ({ label: l.label.trim(), url: l.url.trim() }))
      .filter((l) => l.label && l.url),
  };
}

function CheckoutTab({ dirtyRef, onOpenTab }) {
  const [setting, setSetting] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null);
  const [initial, setInitial] = useState('{}');
  const [hasUnpublished, setHasUnpublished] = useState(false);
  const [publishedAt, setPublishedAt] = useState('');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [actionError, setActionError] = useState('');
  const toast = useToast();
  const confirm = useConfirm();

  const applySetting = useCallback((data) => {
    setLoaded(true);
    setSetting(data);
    setHasUnpublished(Boolean(data.hasUnpublishedChanges));
    setPublishedAt(data.publishedAt || '');
    const next = checkoutFormFrom(data.draft);
    setForm(next);
    setInitial(JSON.stringify(next));
  }, []);

  const load = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      applySetting(await apiGet('/api/admin/settings/checkout'));
    } catch (err) {
      setError(err.message || 'Footer and checkout settings could not be loaded.');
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
  useUnsavedGuard(dirty, 'You have unsaved footer or checkout changes.');

  const set = (field, value) => setForm((f) => ({ ...f, [field]: value }));
  const setLegal = (index, field, value) =>
    setForm((f) => ({ ...f, footerLegalLinks: f.footerLegalLinks.map((l, i) => (i === index ? { ...l, [field]: value } : l)) }));
  const addLegal = () => setForm((f) => ({ ...f, footerLegalLinks: [...f.footerLegalLinks, { label: '', url: '' }] }));
  const removeLegal = (index) => setForm((f) => ({ ...f, footerLegalLinks: f.footerLegalLinks.filter((_, i) => i !== index) }));
  const moveLegal = (index, dir) => {
    const target = index + dir;
    setForm((f) => {
      if (target < 0 || target >= f.footerLegalLinks.length) return f;
      const links = [...f.footerLegalLinks];
      [links[index], links[target]] = [links[target], links[index]];
      return { ...f, footerLegalLinks: links };
    });
  };

  const save = async () => {
    const next = validateCheckout(form);
    setErrors(next);
    setActionError('');
    if (Object.keys(next).length) {
      setActionError('Please fix the highlighted fields before saving.');
      return false;
    }
    setSaving(true);
    try {
      applySetting(await apiPut('/api/admin/settings/checkout', checkoutPayload(form)));
      toast.success('Footer & checkout settings saved as draft.');
      return true;
    } catch (err) {
      setActionError(err.message || 'Footer & checkout settings could not be saved.');
      if (err.fields) setErrors(err.fields);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const publishingEnablesOrdering = Boolean(
    form?.enabled &&
      form?.mode !== 'disabled' &&
      !(setting?.published?.enabled && setting.published?.mode !== 'disabled')
  );

  const publish = async () => {
    if (publishingEnablesOrdering) {
      const ok = await confirm({
        title: 'Enable ordering on the live website?',
        message:
          'You are about to switch on ordering for customers. The bag will offer a checkout action whenever the site status is Live. Make sure your legal policies, delivery prices, returns terms and business details are complete and accurate first.',
        checkboxLabel: 'I have checked my delivery, legal, safety and business details and want to enable ordering.',
        requireCheckbox: true,
        confirmLabel: dirty ? 'Save, publish and enable ordering' : 'Publish and enable ordering',
        cancelLabel: 'Not yet',
        tone: 'danger',
      });
      if (!ok.confirmed) return;
    } else {
      const ok = await confirm({
        title: 'Publish footer & checkout settings?',
        message: dirty
          ? 'Your current edits will be saved as a draft and published to the public website immediately.'
          : 'The saved footer & checkout settings will be published to the public website immediately.',
        confirmLabel: dirty ? 'Save and publish' : 'Publish now',
      });
      if (!ok.confirmed) return;
    }
    setPublishing(true);
    setActionError('');
    try {
      if (dirty && !(await save())) return;
      applySetting(await apiPost('/api/admin/settings/checkout/publish', {}));
      toast.success('Footer & checkout settings published.');
    } catch (err) {
      setActionError(err.message || 'Footer & checkout settings could not be published.');
    } finally {
      setPublishing(false);
    }
  };

  if (loading && !loaded) {
    return (
      <div className="card">
        <Spinner label="Loading footer and checkout settings…" />
      </div>
    );
  }
  if (error || !form) {
    return (
      <Notice tone="danger" title="Footer and checkout settings could not be loaded.">
        {error} <Button variant="outline" size="sm" onClick={load}>Try again</Button>
      </Notice>
    );
  }

  const publishedOn = Boolean(setting?.published?.enabled && setting.published?.mode !== 'disabled');

  return (
    <div className="stack-lg">
      <DraftBar
        dirty={dirty}
        hasUnpublishedChanges={hasUnpublished}
        saving={saving}
        publishing={publishing}
        onSave={save}
        onPublish={publish}
        previewHref="/preview/shop"
        previewTarget="shop"
        saveLabel="Save draft"
        publishLabel="Publish"
        hint={publishedAt ? `Last published ${formatDateTime(publishedAt)}` : 'Never published — checkout is off on the live site by default.'}
      />

      <Notice tone={form.enabled && form.mode !== 'disabled' ? 'warning' : 'info'} title="Checkout is off by default before launch">
        The site never takes payments on its own. Ordering opens only when <strong>site status is Live</strong> (Launch &amp; visibility tab), <strong>checkout is enabled</strong> here, and a mode is chosen. In pre-launch and maintenance, the bag stays closed regardless of these settings. Currently the live site shows:{' '}
        <strong>{publishedOn ? (setting.published.mode === 'link' ? 'checkout via payment link' : 'order request') : 'checkout off'}</strong>.
      </Notice>

      {actionError ? (
        <Notice tone="danger" title="Footer & checkout settings were not saved">
          {actionError}
          <ErrorSummary errors={errors} />
        </Notice>
      ) : null}

      <Card title="Ordering & checkout" subtitle="How customers can order once the site is live.">
        <div className="form-stack">
          <div className="panel-soft">
            <Toggle
              checked={form.enabled}
              onChange={(v) => set('enabled', v)}
              label="Enable ordering (checkout)"
              hint="Master switch for ordering. Leave off before launch and during testing. Even when on, ordering only opens while the site status is Live."
            />
          </div>
          <div className="form-grid form-grid--2">
            <Field label="Ordering mode" error={errors.mode} hint="Choose how customers complete an order.">
              <Select value={form.mode} onChange={(e) => set('mode', e.target.value)} disabled={!form.enabled}>
                <option value="disabled">Disabled — browsing and enquiries only</option>
                <option value="request">Order request — customer sends their bag as a request (no online payment)</option>
                <option value="link">Payment link — send customers to your own secure checkout link</option>
              </Select>
            </Field>
            <Field
              label="Payment link (https://)"
              error={errors.paymentLink}
              required={form.enabled && form.mode === 'link'}
              hint="Required for Payment link mode. For example a secure payment page from your payment provider."
            >
              <div className="input-with-icon">
                <Link2 size={15} aria-hidden="true" />
                <TextInput
                  value={form.paymentLink}
                  maxLength={500}
                  placeholder="https://…"
                  onChange={(e) => set('paymentLink', e.target.value)}
                  disabled={!form.enabled || form.mode !== 'link'}
                  aria-invalid={errors.paymentLink ? 'true' : undefined}
                />
              </div>
            </Field>
          </div>
          <p className="field__hint">
            With <strong>Order request</strong>, the bag button becomes “Send order request” and customers confirm details with you directly — no payment is taken by this website. With <strong>Payment link</strong>, the bag button becomes “Continue to secure checkout” and points to the link above.
          </p>
        </div>
      </Card>

      <Card title="Payment & pricing wording" subtitle="Only text you enter here is shown. No payment, VAT or tax claims are made up for you.">
        <div className="form-stack">
          <Field
            label="Accepted payment methods"
            error={errors.paymentMethods}
            hint="Add a method only when it is actually available. Methods are listed in the footer only while checkout is enabled and published, and never shown as logos you do not have."
          >
            <StringListEditor
              values={form.paymentMethods}
              onChange={(v) => set('paymentMethods', v)}
              placeholder="e.g. Bank transfer"
              addLabel="Add payment method"
              max={10}
              itemLabel={(i) => `Payment method ${i + 1}`}
            />
          </Field>
          <Field label="Price note" error={errors.priceNote} hint="Shown near prices and in the bag, e.g. “Prices are shown in euros (EUR).”">
            <TextInput value={form.priceNote} maxLength={300} onChange={(e) => set('priceNote', e.target.value)} />
          </Field>
          <div className="panel-soft">
            <Toggle
              checked={form.showTaxText}
              onChange={(v) => set('showTaxText', v)}
              label="Show tax / VAT wording in the footer"
              hint="Only shown when the wording below is filled in. Write only what is accurate for your business — leave off if you are not VAT registered."
            />
            <Field label="Tax / VAT wording" hint="For example your VAT number wording if registered, or how tax is included. Nothing is invented by the CMS.">
              <TextInput
                value={form.taxText}
                maxLength={400}
                onChange={(e) => set('taxText', e.target.value)}
                disabled={!form.showTaxText}
                placeholder="Only shown when switched on above"
              />
            </Field>
          </div>
          <Field label="Bag / cart note" error={errors.cartNote} hint="Shown under the bag total, e.g. how delivery and taxes are confirmed.">
            <TextArea rows={2} maxLength={400} value={form.cartNote} onChange={(e) => set('cartNote', e.target.value)} />
          </Field>
        </div>
      </Card>

      <Card title="Footer content" subtitle="The public footer’s description, copyright, credit line and legal links.">
        <div className="form-stack">
          <Field label="Footer description" error={errors.footerDescription} hint="A short brand line under the logo in the footer.">
            <TextArea rows={2} maxLength={600} value={form.footerDescription} onChange={(e) => set('footerDescription', e.target.value)} />
          </Field>
          <div className="form-grid form-grid--2">
            <Field label="Copyright line" error={errors.footerCopyright} hint="Use {year} to insert the current year automatically.">
              <TextInput value={form.footerCopyright} maxLength={200} onChange={(e) => set('footerCopyright', e.target.value)} placeholder="© {year} MercyAmoure" />
            </Field>
            <Field label="Footer credit" error={errors.footerCredit} hint="Optional extra line in the footer bottom, e.g. a design or maker credit. Leave empty to hide.">
              <TextInput value={form.footerCredit} maxLength={160} onChange={(e) => set('footerCredit', e.target.value)} />
            </Field>
          </div>

          <div>
            <div className="editor-toolbar">
              <span className="field__label">Footer legal &amp; help links</span>
              {form.footerLegalLinks.length < 14 ? (
                <Button variant="outline" size="sm" onClick={addLegal}>
                  <Plus size={15} aria-hidden="true" /> Add link
                </Button>
              ) : null}
            </div>
            <p className="field__hint">
              Shown in the footer’s “Fine print” column in this order. Use page names like <span className="mono">privacy.html</span>, <span className="mono">terms.html</span>, <span className="mono">cookies.html</span>, <span className="mono">delivery.html</span>, <span className="mono">delivery-policy.html</span>, <span className="mono">returns.html</span>, or a full https:// address. A row with only one field filled is flagged; completely empty rows are ignored.
            </p>
            {errors.footerLegalLinks ? (
              <p className="field__error" role="alert">
                {errors.footerLegalLinks}
              </p>
            ) : null}
            <div className="legal-links-editor">
              {form.footerLegalLinks.map((link, index) => {
                const err = errors[`legal-${index}`];
                return (
                  <div key={index} className={cx('legal-link-row', err && 'has-error')}>
                    <div className="legal-link-row__fields">
                      <Field label={`Label ${index + 1}`} error={err}>
                        <TextInput
                          value={link.label}
                          maxLength={60}
                          placeholder="e.g. Privacy"
                          onChange={(e) => setLegal(index, 'label', e.target.value)}
                          aria-label={`Footer legal link ${index + 1} label`}
                        />
                      </Field>
                      <Field label={`Address ${index + 1}`} error={err ? '' : undefined}>
                        <TextInput
                          value={link.url}
                          maxLength={300}
                          placeholder="privacy.html"
                          className="mono"
                          onChange={(e) => setLegal(index, 'url', e.target.value)}
                          aria-label={`Footer legal link ${index + 1} address`}
                        />
                      </Field>
                    </div>
                    <div className="legal-link-row__actions">
                      <IconButton label={`Move link ${index + 1} up`} onClick={() => moveLegal(index, -1)} disabled={index === 0}>
                        <ChevronUp size={16} />
                      </IconButton>
                      <IconButton label={`Move link ${index + 1} down`} onClick={() => moveLegal(index, 1)} disabled={index === form.footerLegalLinks.length - 1}>
                        <ChevronDown size={16} />
                      </IconButton>
                      <IconButton label={`Remove link ${index + 1}`} className="icon-btn--danger" onClick={() => removeLegal(index)}>
                        <Trash2 size={16} />
                      </IconButton>
                    </div>
                  </div>
                );
              })}
              {form.footerLegalLinks.length === 0 ? (
                <p className="empty-inline">No footer legal links yet. Add links to your published legal and help pages.</p>
              ) : null}
            </div>
          </div>
        </div>
      </Card>

      <DraftBar
        dirty={dirty}
        hasUnpublishedChanges={hasUnpublished}
        saving={saving}
        publishing={publishing}
        onSave={save}
        onPublish={publish}
        previewHref="/preview/shop"
        previewTarget="shop"
        saveLabel="Save draft"
        publishLabel="Publish"
      />
    </div>
  );
}

/* ====================================================================== */
/*  Page                                                                   */
/* ====================================================================== */

const TABS = [
  { key: 'website', label: 'Website', icon: Settings2 },
  { key: 'launch', label: 'Launch & visibility', icon: Rocket },
  { key: 'business', label: 'Business details', icon: Building2 },
  { key: 'checkout', label: 'Footer & checkout', icon: ShoppingBag },
];

export default function SettingsPage() {
  const [tab, setTab] = useState('website');
  const dirtyRef = useRef(false);
  const guardRef = useHasGuard();
  const confirm = useConfirm();

  const changeTab = async (next) => {
    if (next === tab) return;
    const guarded = typeof guardRef?.current === 'function' ? guardRef.current() : dirtyRef.current;
    if (guarded) {
      const ok = await confirm({
        title: 'Discard unsaved setting changes?',
        message: 'You have unsaved edits on this tab. Switching tabs will lose them unless you stay and save the draft first.',
        confirmLabel: 'Discard and switch',
        cancelLabel: 'Stay on this tab',
        tone: 'danger',
      });
      if (!ok.confirmed) return;
    }
    setTab(next);
  };

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Configuration"
        title="Website Settings"
        description="Site identity, brand colours, launch announcement, launch status, business details, footer and checkout. Everything except launch status is edited as a draft, previewed, then published."
      />

      <div className="tabs" role="tablist" aria-label="Website settings sections">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              className={cx('tab', tab === t.key && 'is-active')}
              onClick={() => changeTab(t.key)}
            >
              <Icon size={15} aria-hidden="true" /> {t.label}
            </button>
          );
        })}
        <span className="tabs__aside">
          <Badge tone="neutral">Draft → Preview → Publish</Badge>
        </span>
      </div>

      {tab === 'website' ? <WebsiteTab dirtyRef={dirtyRef} /> : null}
      {tab === 'launch' ? <LaunchTab onOpenTab={setTab} /> : null}
      {tab === 'business' ? <BusinessTab dirtyRef={dirtyRef} /> : null}
      {tab === 'checkout' ? <CheckoutTab dirtyRef={dirtyRef} onOpenTab={setTab} /> : null}
    </div>
  );
}
