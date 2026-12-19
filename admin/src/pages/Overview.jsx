import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BadgePercent,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Images,
  Info,
  Mail,
  MessageSquare,
  Monitor,
  Package,
  Plus,
  RefreshCw,
  Scale,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Truck,
  Users,
} from 'lucide-react';
import { apiDelete, apiGet, apiPost } from '../api.js';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  IconButton,
  Notice,
  PageHeader,
  RichTextEditor,
  Spinner,
  StatusPill,
  TextInput,
  useConfirm,
  useToast,
} from '../ui.jsx';
import { cx, formatBytes, formatDateTime, formatMoney, formatDate } from '../utils.js';

const STATUS_LABEL = { prelaunch: 'Pre-launch', live: 'Live', maintenance: 'Maintenance' };
const STATUS_TONE = { prelaunch: 'draft', live: 'synced', maintenance: 'warning' };

function useCountdown(target, enabled) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!enabled) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [enabled]);
  if (!enabled || !target) return null;
  const targetMs = new Date(target).getTime();
  if (!Number.isFinite(targetMs)) return null;
  const diff = Math.max(0, targetMs - now);
  return {
    days: Math.floor(diff / 86400000),
    hours: Math.floor((diff % 86400000) / 3600000),
    minutes: Math.floor((diff % 3600000) / 60000),
    arrived: diff <= 0,
  };
}

/* ------------------------------------------------------------------ preview */

function WebsitePreview({ targets }) {
  const defaultTarget = targets.includes('home') ? 'home' : targets[0];
  const [target, setTarget] = useState(defaultTarget || 'home');
  const [device, setDevice] = useState('desktop');
  const [nonce, setNonce] = useState(1);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    setLoaded(false);
  }, [target, nonce]);
  const widths = { desktop: '100%', tablet: '768px', mobile: '390px' };
  return (
    <Card
      title="Website preview"
      subtitle="Draft content as signed-in admins see it. Visitors only ever see published changes."
      className="preview-card"
      actions={
        <div className="preview-controls">
          <div className="segmented" role="group" aria-label="Preview device">
            <button type="button" className={cx(device === 'desktop' && 'is-active')} onClick={() => setDevice('desktop')} aria-label="Desktop preview" title="Desktop">
              <Monitor size={15} />
            </button>
            <button type="button" className={cx(device === 'tablet' && 'is-active')} onClick={() => setDevice('tablet')} aria-label="Tablet preview" title="Tablet">
              <span className="segmented__text">Tablet</span>
            </button>
            <button type="button" className={cx(device === 'mobile' && 'is-active')} onClick={() => setDevice('mobile')} aria-label="Mobile preview" title="Mobile">
              <Smartphone size={15} />
            </button>
          </div>
          <IconButton label="Reload preview" onClick={() => setNonce((n) => n + 1)}>
            <RefreshCw size={16} />
          </IconButton>
          <a className="btn btn--ghost btn--sm" href={`/preview/${target}`} target="_blank" rel="noreferrer">
            <ArrowUpRight size={15} aria-hidden="true" /> Open full preview
          </a>
        </div>
      }
    >
      <div className="preview-tabs">
        {targets.map((t) => (
          <button key={t} type="button" className={cx('chip', target === t && 'is-active')} onClick={() => setTarget(t)}>
            {t === 'home' ? 'Home' : t.charAt(0).toUpperCase() + t.slice(1).replaceAll('-', ' ')}
          </button>
        ))}
      </div>
      <div className="preview-frame-wrap" style={{ '--preview-width': widths[device] }}>
        <div className="preview-frame">
          {!loaded ? (
            <div className="preview-frame__loading">
              <Spinner label="Rendering preview…" />
            </div>
          ) : null}
          <iframe
            key={`${target}-${device}-${nonce}`}
            title={`Draft preview of ${target}`}
            src={`/preview/${target}?preview=${nonce}`}
            onLoad={() => setLoaded(true)}
          />
        </div>
      </div>
      <p className="field__hint">
        Previews include saved drafts (not unsaved form edits). Publish a draft to show it to visitors.
      </p>
    </Card>
  );
}

/* ----------------------------------------------------------------- messages */

function Inbox({ initialUnread }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState('messages');
  const [messages, setMessages] = useState([]);
  const [subscribers, setSubscribers] = useState([]);
  const [unsubscribed, setUnsubscribed] = useState([]);
  const [newsletter, setNewsletter] = useState(null);
  const [subject, setSubject] = useState('');
  const [bodyHtml, setBodyHtml] = useState('');
  const [sending, setSending] = useState(false);
  const [composerError, setComposerError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [m, s, n] = await Promise.all([
        apiGet('/api/admin/messages'),
        apiGet('/api/admin/subscribers'),
        apiGet('/api/admin/newsletter'),
      ]);
      setMessages(m.messages || []);
      setSubscribers(s.subscribers || []);
      setUnsubscribed(s.unsubscribed || []);
      setNewsletter(n || null);
    } catch (err) {
      setError(err.message || 'Messages could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const unread = messages.filter((m) => !m.readAt).length;

  const markRead = async (id) => {
    try {
      await apiPost(`/api/admin/messages/${id}/read`, {});
      setMessages((list) => list.map((m) => (m.id === id ? { ...m, readAt: new Date().toISOString() } : m)));
      toast.success('Marked as read.');
    } catch (err) {
      toast.error(err.message || 'Could not update the message.');
    }
  };

  const removeMessage = async (id) => {
    const ok = await confirm({
      title: 'Delete this message?',
      message: 'The enquiry will be permanently removed from the database. This cannot be undone.',
      confirmLabel: 'Delete message',
      tone: 'danger',
    });
    if (!ok.confirmed) return;
    try {
      await apiDelete(`/api/admin/messages/${id}`);
      setMessages((list) => list.filter((m) => m.id !== id));
      toast.success('Message deleted.');
    } catch (err) {
      toast.error(err.message || 'Could not delete the message.');
    }
  };

  const removeSubscriber = async (id, email, alreadyUnsubscribed = false) => {
    const ok = await confirm({
      title: alreadyUnsubscribed ? 'Delete this unsubscribed record?' : 'Remove this subscriber?',
      message: alreadyUnsubscribed
        ? `${email} will be permanently deleted from the suppression list. They would be able to subscribe again later.`
        : `${email} will be removed from the newsletter list and will not receive future newsletter emails.`,
      confirmLabel: alreadyUnsubscribed ? 'Delete record' : 'Remove subscriber',
      tone: 'danger',
    });
    if (!ok.confirmed) return;
    try {
      await apiDelete(`/api/admin/subscribers/${id}`);
      setSubscribers((list) => list.filter((s) => s.id !== id));
      setUnsubscribed((list) => list.filter((s) => s.id !== id));
      toast.success(alreadyUnsubscribed ? 'Unsubscribed record deleted.' : 'Subscriber removed.');
    } catch (err) {
      toast.error(err.message || 'Could not remove the subscriber.');
    }
  };

  const sendNewsletter = async () => {
    setComposerError('');
    const cleanSubject = subject.trim();
    const plain = bodyHtml
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleanSubject.length < 2) {
      setComposerError('Please write a subject line.');
      return;
    }
    if (plain.length < 5) {
      setComposerError('Please write a short message for the newsletter.');
      return;
    }
    const active = newsletter?.activeSubscribers ?? subscribers.length;
    if (!active) {
      setComposerError('There are no active newsletter subscribers to send to yet.');
      return;
    }
    const ok = await confirm({
      title: 'Send this newsletter?',
      message: `This will email all ${active} active subscriber${active === 1 ? '' : 's'} right away. Every email automatically includes an Unsubscribe button, a fallback link and one-click unsubscribe headers. Unsubscribed addresses are skipped.`,
      confirmLabel: `Send to ${active} subscriber${active === 1 ? '' : 's'}`,
    });
    if (!ok.confirmed) return;
    setSending(true);
    try {
      const result = await apiPost('/api/admin/newsletter/send', { subject: cleanSubject, bodyHtml });
      toast.success(result.message || 'Newsletter sent.');
      setSubject('');
      setBodyHtml('');
      await load();
    } catch (err) {
      const detail = err.fields ? Object.values(err.fields).join(' ') : '';
      const message = detail || err.message || 'The newsletter could not be sent.';
      setComposerError(message);
      toast.error(message);
    } finally {
      setSending(false);
    }
  };

  const activeCount = newsletter?.activeSubscribers ?? subscribers.length;

  return (
    <Card
      title="Enquiries & newsletter"
      subtitle={`Messages sent through the contact form and visitors who joined the newsletter list.${unread ? ` ${unread} unread.` : ''}`}
      actions={
        <Button variant="ghost" size="sm" onClick={load} loading={loading}>
          <RefreshCw size={15} aria-hidden="true" /> Refresh
        </Button>
      }
    >
      <div className="subtabs" role="tablist" aria-label="Inbox sections">
        <button type="button" role="tab" aria-selected={tab === 'messages'} className={cx('subtab', tab === 'messages' && 'is-active')} onClick={() => setTab('messages')}>
          <MessageSquare size={15} aria-hidden="true" /> Messages <span className="tab__badge">{messages.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'subs'} className={cx('subtab', tab === 'subs' && 'is-active')} onClick={() => setTab('subs')}>
          <Users size={15} aria-hidden="true" /> Newsletter <span className="tab__badge">{activeCount}</span>
        </button>
      </div>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {loading ? (
        <Spinner label="Loading enquiries…" />
      ) : tab === 'messages' ? (
        messages.length ? (
          <ul className="message-list">
            {messages.map((m) => (
              <li key={m.id} className={cx('message-item', !m.readAt && 'is-unread')}>
                <div className="message-item__top">
                  <div className="message-item__who">
                    <span className="message-item__avatar" aria-hidden="true">
                      {(m.name || '?').slice(0, 1).toUpperCase()}
                    </span>
                    <div>
                      <strong>{m.name || 'Website visitor'}</strong>
                      <span className="message-item__meta">
                        {m.email}
                        {m.topic ? ` · ${m.topic}` : ''} · {m.kind === 'contact' ? 'Contact form' : m.kind}
                      </span>
                    </div>
                  </div>
                  <div className="message-item__actions">
                    <span className="message-item__date">{formatDateTime(m.createdAt)}</span>
                    {!m.readAt ? (
                      <Button variant="outline" size="sm" onClick={() => markRead(m.id)}>
                        Mark read
                      </Button>
                    ) : (
                      <Badge tone="neutral">Read</Badge>
                    )}
                    <IconButton label="Delete message" className="icon-btn--danger" onClick={() => removeMessage(m.id)}>
                      <Trash2 size={15} />
                    </IconButton>
                  </div>
                </div>
                <p className="message-item__body">{m.body}</p>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={MessageSquare} title="No enquiries yet">
            Messages sent through the public contact form will appear here. Newsletter sign-ups are kept in the separate tab.
          </EmptyState>
        )
      ) : (
        <div className="newsletter-panel">
          {newsletter && !newsletter.configured ? (
            <Notice tone="warning" title="Newsletter sending is not connected yet">
              Add <code>RESEND_API_KEY</code> and <code>MAIL_FROM</code> (and optionally <code>MAIL_REPLY_TO</code>) to the server environment, then redeploy. The composer and subscriber list work already, and every email will include the unsubscribe button automatically once sending is enabled.
            </Notice>
          ) : newsletter?.configured ? (
            <Notice tone="success" title="Unsubscribe is automatic on every email">
              Each email includes a visible Unsubscribe button, a plain-text fallback link and one-click unsubscribe headers. Unsubscribed addresses move to the suppression list below and are skipped on every send. Sending as {newsletter.from}
              {newsletter.replyTo ? ` · replies go to ${newsletter.replyTo}` : ''}.
            </Notice>
          ) : null}

          <div className="newsletter-composer">
            <Field label="Subject line" htmlFor="newsletter-subject">
              <TextInput
                id="newsletter-subject"
                value={subject}
                maxLength={150}
                placeholder="A little note from the atelier"
                onChange={(e) => setSubject(e.target.value)}
                disabled={sending}
              />
            </Field>
            <Field label="Message" htmlFor="newsletter-body" hint="Write in rich text. The unsubscribe footer is added automatically below your message in every email.">
              <RichTextEditor
                id="newsletter-body"
                value={bodyHtml}
                onChange={setBodyHtml}
                label="Newsletter message"
                placeholder="What's new at MercyAmoure…"
                minHeight={220}
              />
            </Field>
            {composerError ? <Notice tone="danger">{composerError}</Notice> : null}
            <div className="newsletter-composer__actions">
              <p className="newsletter-composer__hint">
                {activeCount
                  ? `Will send to ${activeCount} active subscriber${activeCount === 1 ? '' : 's'}. ${unsubscribed.length} unsubscribed address${unsubscribed.length === 1 ? '' : 'es'} excluded.`
                  : 'No active subscribers yet.'}
              </p>
              <Button
                variant="primary"
                onClick={sendNewsletter}
                loading={sending}
                disabled={!newsletter?.configured || !activeCount || sending}
              >
                <Send size={15} aria-hidden="true" /> Send newsletter
              </Button>
            </div>
          </div>

          <h3 className="newsletter-section-title">Active subscribers ({subscribers.length})</h3>
          {subscribers.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Email address</th>
                    <th>Subscribed</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {subscribers.map((s) => (
                    <tr key={s.id}>
                      <td className="mono">{s.email}</td>
                      <td>{formatDateTime(s.createdAt)}</td>
                      <td className="table__actions">
                        <IconButton label={`Remove ${s.email}`} className="icon-btn--danger" onClick={() => removeSubscriber(s.id, s.email, false)}>
                          <Trash2 size={15} />
                        </IconButton>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState icon={Users} title="No active newsletter subscribers yet">
              Visitors who opt in through the website newsletter form will be listed here. Only add people who have given consent.
            </EmptyState>
          )}

          <h3 className="newsletter-section-title">Unsubscribed — suppressed automatically ({unsubscribed.length})</h3>
          {unsubscribed.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Email address</th>
                    <th>Unsubscribed</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {unsubscribed.map((s) => (
                    <tr key={s.id} className="is-muted-row">
                      <td className="mono">{s.email}</td>
                      <td>{formatDateTime(s.unsubscribedAt)}</td>
                      <td className="table__actions">
                        <IconButton label={`Delete unsubscribed record ${s.email}`} className="icon-btn--danger" onClick={() => removeSubscriber(s.id, s.email, true)}>
                          <Trash2 size={15} />
                        </IconButton>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="newsletter-composer__hint">
              No one has unsubscribed yet. When a subscriber uses the automatic Unsubscribe button, they move here and are skipped in every future send.
            </p>
          )}
        </div>
      )}
    </Card>
  );
}

/* ----------------------------------------------------------------- overview */

export default function Overview({ admin, navigate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const result = await apiGet('/api/admin/overview');
      setData(result);
    } catch (err) {
      setError(err.message || 'The overview could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const countdown = useCountdown(data?.launch?.countdownTarget, data?.launch?.countdownEnabled);

  const unpubSettings = useMemo(() => {
    if (!data) return [];
    const settings = (data.settings || []).filter((s) => s.hasUnpublishedChanges).map((s) => ({ key: s.key, label: `Website settings · ${s.key}`, route: 'settings' }));
    const blocks = (data.blocks || []).filter((b) => b.hasUnpublishedChanges).map((b) => ({ key: `content-${b.key}`, label: `Website content · ${b.key}`, route: 'content' }));
    return [...settings, ...blocks];
  }, [data]);

  if (loading) {
    return (
      <>
        <PageHeader eyebrow="Overview" title="Atelier at a glance" />
        <div className="card">
          <Spinner label="Loading live figures from the CMS…" />
        </div>
      </>
    );
  }
  if (error) {
    return (
      <>
        <PageHeader eyebrow="Overview" title="Atelier at a glance" />
        <Notice tone="danger" title="The overview could not be loaded.">
          {error} <Button variant="outline" size="sm" onClick={load}>Try again</Button>
        </Notice>
      </>
    );
  }
  if (!data) return null;

  const { products, promotions, launch, ordering, safety, legal, faqs, media, messages } = data;
  const statusTone = STATUS_TONE[launch.status] || 'neutral';
  const orderingText = ordering.open
    ? ordering.mode === 'link'
      ? 'Ordering is open — customers can check out through your configured payment link.'
      : 'Ordering is open — customers send an order request through the website.'
    : ordering.reason === 'prelaunch'
      ? 'Ordering is closed — the website is in pre-launch mode.'
      : ordering.reason === 'maintenance'
        ? 'Ordering is closed — the website is in maintenance mode.'
        : ordering.reason === 'disabled'
          ? 'Ordering is closed — online ordering is disabled in Footer & checkout settings.'
          : 'Ordering is closed — no checkout method is configured yet.';

  const quickActions = [
    { label: 'Add a product', icon: Plus, onClick: () => navigate('products') },
    { label: 'Upload media', icon: Images, onClick: () => navigate('media') },
    { label: 'Edit homepage', icon: FileText, onClick: () => navigate('content') },
    { label: 'Create a promotion', icon: BadgePercent, onClick: () => navigate('pricing') },
  ];

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Overview"
        title="Atelier at a glance"
        description={`Signed in as ${admin.email}. Every figure below is read live from your own database — no invented sales or revenue stats.`}
        actions={
          <Button variant="outline" onClick={load}>
            <RefreshCw size={15} aria-hidden="true" /> Refresh
          </Button>
        }
      />

      {statusTone === 'draft' ? (
        <Notice tone="info" title={`Website status: ${STATUS_LABEL[launch.status] || launch.status}`}>
          The public site is in pre-launch mode and online ordering is off. Publish products, content and legal pages as drafts first; switch to Live only when you are ready to accept customers.
        </Notice>
      ) : null}
      {launch.status === 'maintenance' ? (
        <Notice tone="warning" title="Maintenance mode is active">
          Visitors currently see the maintenance message instead of most pages. Remember to switch the website back to Live when you are done.
        </Notice>
      ) : null}

      <div className="quick-actions">
        {quickActions.map((a) => {
          const Icon = a.icon;
          return (
            <Button key={a.label} variant="outline" onClick={a.onClick}>
              <Icon size={16} aria-hidden="true" /> {a.label}
            </Button>
          );
        })}
        <a className="btn btn--ghost" href="/" target="_blank" rel="noreferrer">
          <Eye size={16} aria-hidden="true" /> View live website
        </a>
      </div>

      <div className="stat-grid">
        <button type="button" className="stat-card" onClick={() => navigate('products')}>
          <div className="stat-card__head">
            <span className="stat-card__icon">
              <Package size={18} />
            </span>
            <ArrowUpRight size={16} className="stat-card__arrow" />
          </div>
          <p className="stat-card__label">Products</p>
          <p className="stat-card__value">{products.total}</p>
          <p className="stat-card__foot">
            <Badge tone="success">{products.published} published</Badge>
            <Badge tone={products.draft ? 'warning' : 'neutral'}>{products.draft} draft</Badge>
          </p>
          <p className="stat-card__meta">
            {products.featured} featured · {products.bestsellers} bestsellers · {products.discounted} currently discounted
          </p>
        </button>

        <button type="button" className="stat-card" onClick={() => navigate('media')}>
          <div className="stat-card__head">
            <span className="stat-card__icon">
              <Images size={18} />
            </span>
            <ArrowUpRight size={16} className="stat-card__arrow" />
          </div>
          <p className="stat-card__label">Media Library</p>
          <p className="stat-card__value">{media.count}</p>
          <p className="stat-card__foot">
            <Badge tone="neutral">images stored</Badge>
          </p>
          <p className="stat-card__meta">{formatBytes(media.bytes)} used by product, content and uploaded images</p>
        </button>

        <button type="button" className="stat-card" onClick={() => navigate('pricing')}>
          <div className="stat-card__head">
            <span className="stat-card__icon">
              <BadgePercent size={18} />
            </span>
            <ArrowUpRight size={16} className="stat-card__arrow" />
          </div>
          <p className="stat-card__label">Discounts & promotions</p>
          <p className="stat-card__value">{promotions.active}</p>
          <p className="stat-card__foot">
            <Badge tone="success">{promotions.active} active</Badge>
            <Badge tone={promotions.scheduled ? 'info' : 'neutral'}>{promotions.scheduled} scheduled</Badge>
          </p>
          <p className="stat-card__meta">
            {promotions.expired} expired · {promotions.disabled} disabled · {promotions.total} total
          </p>
        </button>

        <button type="button" className="stat-card" onClick={() => navigate('settings')}>
          <div className="stat-card__head">
            <span className="stat-card__icon">
              <Sparkles size={18} />
            </span>
            <ArrowUpRight size={16} className="stat-card__arrow" />
          </div>
          <p className="stat-card__label">Launch</p>
          <p className="stat-card__value stat-card__value--sm">{STATUS_LABEL[launch.status] || launch.status}</p>
          <p className="stat-card__foot">
            <StatusPill tone={statusTone}>{STATUS_LABEL[launch.status] || launch.status}</StatusPill>
          </p>
          <p className="stat-card__meta">
            {countdown
              ? countdown.arrived
                ? 'Countdown target reached'
                : `Countdown: ${countdown.days}d ${countdown.hours}h ${countdown.minutes}m to ${formatDate(launch.countdownTarget)}`
              : launch.announcementEnabled
                ? `Announcement live: “${launch.announcementText}”`
                : 'Announcement bar is turned off'}
          </p>
        </button>

        <div className="stat-card stat-card--static">
          <div className="stat-card__head">
            <span className="stat-card__icon">
              <Truck size={18} />
            </span>
          </div>
          <p className="stat-card__label">Ordering</p>
          <p className="stat-card__value stat-card__value--sm">{ordering.open ? 'Open' : 'Closed'}</p>
          <p className="stat-card__foot">
            <StatusPill tone={ordering.open ? 'synced' : 'draft'}>{ordering.open ? 'Accepting orders' : 'Not accepting orders'}</StatusPill>
          </p>
          <p className="stat-card__meta">{orderingText}</p>
          <button type="button" className="link-btn" onClick={() => navigate('settings')}>
            Footer & checkout settings
          </button>
        </div>

        <button type="button" className="stat-card" onClick={() => navigate('safety')}>
          <div className="stat-card__head">
            <span className="stat-card__icon">
              {safety.summary.incomplete ? <ShieldAlert size={18} /> : <ShieldCheck size={18} />}
            </span>
            <ArrowUpRight size={16} className="stat-card__arrow" />
          </div>
          <p className="stat-card__label">Safety & compliance</p>
          <p className="stat-card__value">{safety.summary.incomplete}</p>
          <p className="stat-card__foot">
            <Badge tone={safety.summary.complete ? 'success' : 'neutral'}>{safety.summary.complete} complete</Badge>
            {safety.summary.candlesIncomplete ? <Badge tone="warning">{safety.summary.candlesIncomplete} candles missing docs</Badge> : null}
          </p>
          <p className="stat-card__meta">
            {safety.summary.docs} SDS records · {safety.summary.labels} CLP labels · {safety.summary.incomplete ? 'products still need documents' : 'every product has documents'}
          </p>
        </button>

        <button type="button" className="stat-card" onClick={() => navigate('legal')}>
          <div className="stat-card__head">
            <span className="stat-card__icon">
              <Scale size={18} />
            </span>
            <ArrowUpRight size={16} className="stat-card__arrow" />
          </div>
          <p className="stat-card__label">Legal & policies</p>
          <p className="stat-card__value">{legal.total}</p>
          <p className="stat-card__foot">
            <Badge tone={legal.templates ? 'warning' : 'success'}>{legal.templates} draft template{legal.templates === 1 ? '' : 's'}</Badge>
            {legal.unpublishedChanges ? <Badge tone="warning">{legal.unpublishedChanges} unpublished</Badge> : null}
          </p>
          <p className="stat-card__meta">Templates are marked “draft template” and noindex until you review and publish them.</p>
        </button>

        <button type="button" className="stat-card" onClick={() => navigate('delivery')}>
          <div className="stat-card__head">
            <span className="stat-card__icon">
              <MessageSquare size={18} />
            </span>
            <ArrowUpRight size={16} className="stat-card__arrow" />
          </div>
          <p className="stat-card__label">FAQs & enquiries</p>
          <p className="stat-card__value">{faqs.published}</p>
          <p className="stat-card__foot">
            <Badge tone="neutral">{faqs.published} of {faqs.total} FAQs published</Badge>
            {messages.unread ? <Badge tone="warning">{messages.unread} unread</Badge> : null}
          </p>
          <p className="stat-card__meta">
            {messages.subscribers} newsletter subscriber{messages.subscribers === 1 ? '' : 's'}
            {messages.unsubscribed ? ` · ${messages.unsubscribed} unsubscribed` : ''} · {messages.unread} unread message{messages.unread === 1 ? '' : 's'}
          </p>
        </button>
      </div>

      <div className="grid-2 grid-2--wide-left">
        <WebsitePreview targets={data.previewTargets || ['home']} />

        <div className="stack-md">
          <Card title="Launch announcement" subtitle="Shown on the homepage and announcement bar when enabled.">
            <div className="launch-box">
              <p className="launch-box__eyebrow">Current announcement</p>
              <p className="launch-box__text">{launch.announcementEnabled ? `“${launch.announcementText}”` : 'Announcement bar is disabled'}</p>
              <dl className="kv">
                <div>
                  <dt>Homepage visibility</dt>
                  <dd>{launch.homepageVisible ? 'Homepage visible' : 'Homepage hidden'}</dd>
                </div>
                <div>
                  <dt>Countdown</dt>
                  <dd>
                    {launch.countdownEnabled
                      ? launch.countdownTarget
                        ? `${formatDate(launch.countdownTarget)}${countdown && !countdown.arrived ? ` · ${countdown.days} days away` : countdown?.arrived ? ' · reached' : ''}`
                        : 'Enabled, no date set'
                      : 'Off'}
                  </dd>
                </div>
                <div>
                  <dt>Days to launch</dt>
                  <dd>{launch.daysToLaunch === null ? 'Not scheduled' : `${launch.daysToLaunch} day${launch.daysToLaunch === 1 ? '' : 's'}`}</dd>
                </div>
                <div>
                  <dt>Website status</dt>
                  <dd>
                    <StatusPill tone={statusTone}>{STATUS_LABEL[launch.status] || launch.status}</StatusPill>
                  </dd>
                </div>
              </dl>
              <div className="launch-box__actions">
                <Button variant="primary" size="sm" onClick={() => navigate('settings')}>
                  Edit launch settings
                </Button>
                <a className="btn btn--outline btn--sm" href="/preview/home" target="_blank" rel="noreferrer">
                  <Eye size={15} aria-hidden="true" /> Preview homepage
                </a>
              </div>
            </div>
          </Card>

          <Card title="Unpublished changes" subtitle="Drafts saved in Website Settings or Website Content that visitors cannot see yet.">
            {unpubSettings.length ? (
              <ul className="simple-list">
                {unpubSettings.map((item) => (
                  <li key={item.key}>
                    <button type="button" className="link-row" onClick={() => navigate(item.route)}>
                      <span>
                        <Clock size={15} aria-hidden="true" /> {item.label}
                      </span>
                      <ArrowUpRight size={15} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty-inline">
                <CheckCircle2 size={17} aria-hidden="true" /> Every website setting and content block is published and in sync.
              </p>
            )}
            <div className="divider" />
            <h3 className="mini-title">Upcoming & active promotions</h3>
            {promotions.upcoming?.length ? (
              <ul className="promo-mini-list">
                {promotions.upcoming.map((p) => (
                  <li key={p.id}>
                    <div>
                      <strong>{p.name}</strong>
                      <span className="muted">
                        {p.type === 'percentage' ? `${p.value}% off` : p.type === 'fixed' ? `${formatMoney(p.value)} off` : `Price set to ${formatMoney(p.value)}`}
                        {p.label ? ` · ${p.label}` : ''}
                      </span>
                    </div>
                    <Badge tone={p.status === 'active' ? 'success' : 'info'}>{p.status}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty-inline">No active or scheduled promotions.</p>
            )}
          </Card>
        </div>
      </div>

      <Inbox initialUnread={messages.unread} />

      <div className="grid-2">
        <Card title="Recent admin activity" subtitle="Most recent entries from the audit log.">
          {data.audit?.length ? (
            <ul className="audit-mini">
              {data.audit.map((a) => (
                <li key={a.id}>
                  <span className="audit-mini__dot" aria-hidden="true" />
                  <div>
                    <strong>{a.action}</strong>
                    <span className="muted">
                      {a.adminEmail || 'system'}
                      {a.entity ? ` · ${a.entity}` : ''} · {formatDateTime(a.createdAt)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={Info} title="No activity recorded yet" />
          )}
          <div className="card__footer-link">
            <button type="button" className="link-btn" onClick={() => navigate('security')}>
              Open the full audit log
            </button>
          </div>
        </Card>

        <Card title="Legal documents" subtitle="Review template status before launch.">
          <ul className="legal-mini-list">
            {(legal.docs || []).map((doc) => (
              <li key={doc.slug}>
                <div>
                  <strong>{doc.title}</strong>
                  <span className="muted">
                    {doc.publishedAt ? `Published ${formatDate(doc.publishedAt)}` : 'Not published'}
                    {!doc.inSync ? ' · unpublished draft changes' : ''}
                  </span>
                </div>
                <Badge tone={doc.isTemplate ? 'warning' : 'success'}>{doc.isTemplate ? 'Template' : 'Reviewed'}</Badge>
              </li>
            ))}
          </ul>
          <div className="card__footer-link">
            <button type="button" className="link-btn" onClick={() => navigate('legal')}>
              Review legal & policies
            </button>
          </div>
        </Card>
      </div>
    </div>
  );
}
