import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  History,
  KeyRound,
  Laptop,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { apiDelete, apiGet, apiPost, setCsrfToken } from '../api.js';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  IconButton,
  Notice,
  PageHeader,
  Spinner,
  StatusPill,
  TextInput,
  useConfirm,
  useToast,
} from '../ui.jsx';
import { cx, downloadFile, formatDateTime } from '../utils.js';

function passwordProblem(password, email) {
  const value = String(password || '');
  if (value.length < 12) return 'Password must be at least 12 characters long.';
  if (value.length > 200) return 'Password is too long.';
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) return 'Password must contain at least one letter and one number.';
  const local = String(email || '').toLowerCase().split('@')[0];
  if (local && value.toLowerCase().includes(local)) return 'Password must not contain your email name.';
  return '';
}

function formatDetails(details) {
  if (details === null || details === undefined) return '—';
  if (typeof details !== 'object') return String(details);
  const entries = Object.entries(details).filter(([, v]) => v !== undefined && v !== null && v !== '');
  if (!entries.length) return '—';
  return entries
    .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
    .join(' · ');
}

const ACTION_TONE = (action = '') => {
  if (/fail|denied|error/i.test(action)) return 'danger';
  if (/delete|password|revoke|status|maintenance/i.test(action)) return 'warning';
  if (/publish|enable|login|create/i.test(action)) return 'success';
  return 'neutral';
};

/* ====================================================================== */
/*  Password                                                               */
/* ====================================================================== */

function PasswordCard({ admin, onChanged }) {
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const set = (field, value) => setForm((f) => ({ ...f, [field]: value }));

  const submit = async (event) => {
    event.preventDefault();
    const nextErrors = {};
    if (!form.current) nextErrors.currentPassword = 'Enter your current password.';
    const problem = passwordProblem(form.next, admin?.email || '');
    if (!form.next) nextErrors.newPassword = 'Choose a new password.';
    else if (problem) nextErrors.newPassword = problem;
    else if (form.next === form.current) nextErrors.newPassword = 'Choose a password that is different from your current one.';
    if (form.next !== form.confirm) nextErrors.confirmPassword = 'The passwords do not match.';
    setErrors(nextErrors);
    setFormError('');
    if (Object.keys(nextErrors).length) return;
    setBusy(true);
    try {
      const data = await apiPost('/api/admin/account/password', {
        currentPassword: form.current,
        newPassword: form.next,
      });
      if (data?.csrfToken) setCsrfToken(data.csrfToken);
      setForm({ current: '', next: '', confirm: '' });
      toast.success('Password changed. Every other session has been signed out.');
      onChanged?.();
    } catch (err) {
      setFormError(err.message || 'The password could not be changed.');
      if (err.fields) setErrors(err.fields);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Change password" subtitle="Choose a long, unique password. Changing it signs out every other session and rotates your security token.">
      <form className="form-stack" onSubmit={submit} noValidate>
        {formError ? <Notice tone="danger">{formError}</Notice> : null}
        <input type="text" value={admin?.email || ''} autoComplete="username" readOnly hidden aria-hidden="true" tabIndex={-1} />
        <Field label="Current password" error={errors.currentPassword} required>
          <TextInput
            type="password"
            value={form.current}
            autoComplete="current-password"
            maxLength={200}
            onChange={(e) => set('current', e.target.value)}
            aria-invalid={errors.currentPassword ? 'true' : undefined}
          />
        </Field>
        <Field
          label="New password"
          error={errors.newPassword}
          hint="At least 12 characters, with at least one letter and one number. Avoid names, email words and common passwords."
          required
        >
          <TextInput
            type="password"
            value={form.next}
            autoComplete="new-password"
            maxLength={200}
            onChange={(e) => set('next', e.target.value)}
            aria-invalid={errors.newPassword ? 'true' : undefined}
          />
        </Field>
        <Field label="Confirm new password" error={errors.confirmPassword} required>
          <TextInput
            type="password"
            value={form.confirm}
            autoComplete="new-password"
            maxLength={200}
            onChange={(e) => set('confirm', e.target.value)}
            aria-invalid={errors.confirmPassword ? 'true' : undefined}
          />
        </Field>
        <div className="form-actions">
          <Button variant="primary" type="submit" loading={busy}>
            <KeyRound size={15} aria-hidden="true" /> Update password
          </Button>
        </div>
        <p className="field__hint">
          Passwords are stored only as salted scrypt hashes. They never appear in the admin interface, logs, backups or exported data.
        </p>
      </form>
    </Card>
  );
}

/* ====================================================================== */
/*  Sessions                                                               */
/* ====================================================================== */

function SessionsCard({ admin, sessions, loading, error, onReload, onSignedOut }) {
  const [busyId, setBusyId] = useState('');
  const toast = useToast();
  const confirm = useConfirm();

  const revoke = async (session) => {
    const ok = await confirm({
      title: session.current ? 'Sign out this session?' : 'Sign out this session?',
      message: session.current
        ? 'This is the browser you are using now. You will be signed out immediately and will need to sign in again.'
        : 'That browser will be signed out immediately and will need to sign in again. Any unsaved edits there could be lost.',
      confirmLabel: session.current ? 'Sign out now' : 'Sign out session',
      tone: 'danger',
    });
    if (!ok.confirmed) return;
    setBusyId(session.id);
    try {
      const data = await apiDelete(`/api/admin/sessions/${encodeURIComponent(session.id)}`);
      if (data?.current) {
        setCsrfToken('');
        toast.info('You have been signed out.');
        onSignedOut?.();
        return;
      }
      toast.success('Session signed out.');
      onReload?.();
    } catch (err) {
      toast.error(err.message || 'The session could not be signed out.');
    } finally {
      setBusyId('');
    }
  };

  return (
    <Card
      title="Active sessions"
      subtitle="Browsers currently signed in to this admin account. Sessions expire automatically."
      actions={
        <Button variant="outline" size="sm" onClick={onReload} loading={loading}>
          <RefreshCw size={15} aria-hidden="true" /> Refresh
        </Button>
      }
      padded={false}
    >
      {error ? (
        <div className="card__body">
          <Notice tone="danger">{error}</Notice>
        </div>
      ) : loading && sessions.length === 0 ? (
        <Spinner label="Loading sessions…" />
      ) : sessions.length === 0 ? (
        <EmptyState icon={Laptop} title="No sessions found">
          <Button variant="outline" size="sm" onClick={onReload}>Refresh</Button>
        </EmptyState>
      ) : (
        <div className="table-wrap">
          <table className="table table--compact">
            <thead>
              <tr>
                <th>Device / session</th>
                <th>Signed in</th>
                <th>Last active</th>
                <th>Expires</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {sessions.map((s) => (
                <tr key={s.id} className={cx(s.current && 'is-current-row')}>
                  <td>
                    <div className="session-cell">
                      <span className="session-cell__icon" aria-hidden="true">
                        {s.current ? <ShieldCheck size={17} /> : <Laptop size={17} />}
                      </span>
                      <div>
                        <div className="session-cell__title">
                          {s.current ? 'This browser' : 'Another browser'}
                          {s.current ? <Badge tone="success">Current</Badge> : null}
                        </div>
                        <div className="muted small mono session-cell__id">{s.id.length > 18 ? `${s.id.slice(0, 8)}…${s.id.slice(-6)}` : s.id}</div>
                        <div className="muted small session-cell__ua" title={s.userAgent || ''}>
                          {s.userAgent ? s.userAgent.slice(0, 92) : 'Unknown device'}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="nowrap small">{formatDateTime(s.createdAt)}</td>
                  <td className="nowrap small">{formatDateTime(s.lastSeen || s.createdAt)}</td>
                  <td className="nowrap small">{formatDateTime(s.expiresAt)}</td>
                  <td className="table__actions">
                    <Button variant={s.current ? 'ghost' : 'outline'} size="sm" onClick={() => revoke(s)} loading={busyId === s.id}>
                      {s.current ? <LogOut size={14} aria-hidden="true" /> : <Trash2 size={14} aria-hidden="true" />}
                      {s.current ? 'Sign out' : 'Revoke'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="card__note">
        <p className="field__hint">
          This browser’s session is for <strong>{admin?.email}</strong> and ends {formatDateTime(admin?.expiresAt)}. Sessions are protected with a secure, HttpOnly cookie and CSRF token.
        </p>
      </div>
    </Card>
  );
}

/* ====================================================================== */
/*  Backups                                                                */
/* ====================================================================== */

function BackupCard() {
  const [busy, setBusy] = useState('');
  const toast = useToast();

  const download = async (withAssets) => {
    setBusy(withAssets ? 'assets' : 'plain');
    try {
      const date = new Date().toISOString().slice(0, 10);
      await downloadFile(
        withAssets ? '/api/admin/backup?assets=1' : '/api/admin/backup',
        withAssets ? `mercyamoure-backup-with-media-${date}.json` : `mercyamoure-backup-${date}.json`
      );
      toast.success(withAssets ? 'Backup with media files downloaded.' : 'Content backup downloaded.');
    } catch (err) {
      toast.error(err.message || 'The backup could not be downloaded.');
    } finally {
      setBusy('');
    }
  };

  return (
    <Card title="Backups" subtitle="Export your content, catalogue, settings, orders/enquiries and history as a JSON file.">
      <div className="stack-md">
        <Notice tone="info" title="What is and is not in a backup">
          Backups contain products, media records, promotions, content, legal documents, delivery, settings, messages, subscribers and audit history. Administrator accounts, password hashes, sessions and rate-limit records are <strong>never</strong> exported. The plain backup leaves out image and safety-file binaries (they stay in the database); the complete backup includes them as base64 and can be large.
        </Notice>
        <div className="form-actions form-actions--wrap">
          <Button variant="primary" onClick={() => download(false)} loading={busy === 'plain'} disabled={Boolean(busy)}>
            <Download size={15} aria-hidden="true" /> Download content backup (JSON)
          </Button>
          <Button variant="outline" onClick={() => download(true)} loading={busy === 'assets'} disabled={Boolean(busy)}>
            <Download size={15} aria-hidden="true" /> Download with media files
          </Button>
        </div>
        <p className="field__hint">
          For a full database-level backup on your server, use <span className="mono">pg_dump</span> against your PostgreSQL <span className="mono">DATABASE_URL</span>. Store backups securely — they contain customer enquiry and newsletter data.
        </p>
      </div>
    </Card>
  );
}

/* ====================================================================== */
/*  Audit log                                                              */
/* ====================================================================== */

function AuditCard({ entries, loading, error, onReload }) {
  const [search, setSearch] = useState('');
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((e) =>
      `${e.adminEmail} ${e.action} ${e.entity} ${e.entityId} ${formatDetails(e.details)}`.toLowerCase().includes(q)
    );
  }, [entries, search]);

  return (
    <Card
      title={`Audit log${entries.length ? ` (${entries.length})` : ''}`}
      subtitle="Recent security and content changes recorded by the server. Newest first. Secrets, passwords and tokens are never written to the log."
      actions={
        <div className="toolbar">
          <div className="search-box search-box--sm">
            <History size={14} aria-hidden="true" />
            <input
              type="search"
              className="input"
              placeholder="Filter actions…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Filter audit log"
            />
          </div>
          <Button variant="outline" size="sm" onClick={onReload} loading={loading}>
            <RefreshCw size={15} aria-hidden="true" /> Refresh
          </Button>
        </div>
      }
      padded={false}
    >
      {error ? (
        <div className="card__body">
          <Notice tone="danger">
            {error} <Button variant="outline" size="sm" onClick={onReload}>Try again</Button>
          </Notice>
        </div>
      ) : loading && entries.length === 0 ? (
        <Spinner label="Loading audit log…" />
      ) : entries.length === 0 ? (
        <EmptyState icon={History} title="No audit entries yet">
          Sign-ins, content changes, publishing and settings updates are recorded here automatically.
        </EmptyState>
      ) : filtered.length === 0 ? (
        <EmptyState icon={History} title="No entries match that filter">
          <Button variant="outline" size="sm" onClick={() => setSearch('')}>Clear filter</Button>
        </EmptyState>
      ) : (
        <div className="table-wrap audit-table-wrap" tabIndex={0} role="region" aria-label="Audit log table, scrollable">
          <table className="table table--compact">
            <thead>
              <tr>
                <th>When</th>
                <th>Admin</th>
                <th>Action</th>
                <th>Target</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((e) => {
                const details = formatDetails(e.details);
                return (
                  <tr key={e.id}>
                    <td className="nowrap small">{formatDateTime(e.createdAt)}</td>
                    <td className="small">{e.adminEmail || <span className="muted">system</span>}</td>
                    <td>
                      <Badge tone={ACTION_TONE(e.action)}>{e.action}</Badge>
                    </td>
                    <td className="small">
                      {e.entity || '—'}
                      {e.entityId ? <div className="mono muted small audit-id">{e.entityId}</div> : null}
                    </td>
                    <td className="small cell-wrap audit-details" title={details}>
                      {details}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/* ====================================================================== */
/*  Page                                                                   */
/* ====================================================================== */

export default function Security({ admin, onSignedOut }) {
  const [sessions, setSessions] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionsError, setSessionsError] = useState('');
  const [audit, setAudit] = useState([]);
  const [auditLoading, setAuditLoading] = useState(true);
  const [auditError, setAuditError] = useState('');
  const toast = useToast();
  const confirm = useConfirm();

  const loadSessions = useCallback(async () => {
    setSessionsError('');
    setSessionsLoading(true);
    try {
      const data = await apiGet('/api/admin/sessions');
      setSessions(data.sessions || []);
    } catch (err) {
      setSessionsError(err.message || 'Sessions could not be loaded.');
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  const loadAudit = useCallback(async () => {
    setAuditError('');
    setAuditLoading(true);
    try {
      const data = await apiGet('/api/admin/audit?limit=100');
      setAudit(data.entries || []);
    } catch (err) {
      setAuditError(err.message || 'The audit log could not be loaded.');
    } finally {
      setAuditLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSessions();
    loadAudit();
  }, [loadSessions, loadAudit]);

  const refreshAll = () => {
    loadSessions();
    loadAudit();
  };

  const signOutEverywhere = async () => {
    const others = sessions.filter((s) => !s.current);
    if (!others.length) {
      toast.info('There are no other active sessions.');
      return;
    }
    const ok = await confirm({
      title: `Sign out ${others.length} other session${others.length === 1 ? '' : 's'}?`,
      message: 'Every other browser signed in to this account will be signed out immediately. This browser stays signed in.',
      confirmLabel: 'Sign out other sessions',
      tone: 'danger',
    });
    if (!ok.confirmed) return;
    let done = 0;
    for (const s of others) {
      try {
        await apiDelete(`/api/admin/sessions/${encodeURIComponent(s.id)}`);
        done += 1;
      } catch {
        /* keep going */
      }
    }
    await loadSessions();
    if (done) toast.success(`${done} other session${done === 1 ? '' : 's'} signed out.`);
    else toast.error('The other sessions could not be signed out.');
  };

  const otherCount = sessions.filter((s) => !s.current).length;

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Account"
        title="Security"
        description="Password, active sessions, audit history and backups. Admin access is protected by real server-side authentication — not by hiding this page."
        actions={
          <Button variant="outline" onClick={refreshAll} loading={sessionsLoading || auditLoading}>
            <RefreshCw size={15} aria-hidden="true" /> Refresh
          </Button>
        }
      />

      <Notice tone="info" title="How this admin is protected">
        Passwords are hashed with scrypt; sessions use HttpOnly, SameSite=Strict cookies that are Secure on HTTPS and expire after {Math.round(((new Date(admin?.expiresAt).getTime() || 0) - Date.now()) / 3600000) || 12} hours or the configured session window. Every change requires a per-session CSRF token, login attempts are rate-limited, and every sensitive action is written to the audit log. Secrets live only in server environment variables.
      </Notice>

      <div className="grid-2 grid-2--security">
        <PasswordCard admin={admin} onChanged={loadSessions} />
        <Card title="At a glance" subtitle="Your current admin session.">
          <dl className="kv kv--single">
            <div>
              <dt>Signed in as</dt>
              <dd>
                <strong>{admin?.email}</strong>
              </dd>
            </div>
            <div>
              <dt>Session ends</dt>
              <dd>
                {formatDateTime(admin?.expiresAt)}{' '}
                {new Date(admin?.expiresAt).getTime() - Date.now() < 30 * 60 * 1000 ? <StatusPill tone="warning">Expiring soon</StatusPill> : <StatusPill tone="synced">Active</StatusPill>}
              </dd>
            </div>
            <div>
              <dt>Active sessions</dt>
              <dd>
                {sessions.length} total · {otherCount} other
              </dd>
            </div>
            <div>
              <dt>Recommended hygiene</dt>
              <dd className="small">Use a unique password, sign out unknown sessions, and download a backup before big changes.</dd>
            </div>
          </dl>
          <div className="form-actions" style={{ marginTop: 16 }}>
            <Button variant="outline" onClick={signOutEverywhere} disabled={otherCount === 0}>
              <AlertTriangle size={15} aria-hidden="true" /> Sign out other sessions
            </Button>
            <Button
              variant="ghost"
              onClick={async () => {
                const ok = await confirm({
                  title: 'Sign out of the admin?',
                  message: 'You will need to enter your email and password again to return.',
                  confirmLabel: 'Sign out',
                  cancelLabel: 'Stay signed in',
                  tone: 'danger',
                });
                if (!ok.confirmed) return;
                try {
                  await apiPost('/api/admin/logout', {});
                } catch {
                  /* session may already be gone */
                }
                setCsrfToken('');
                onSignedOut?.();
              }}
            >
              <LogOut size={15} aria-hidden="true" /> Sign out
            </Button>
          </div>
        </Card>
      </div>

      <SessionsCard admin={admin} sessions={sessions} loading={sessionsLoading} error={sessionsError} onReload={loadSessions} onSignedOut={onSignedOut} />

      <BackupCard />

      <AuditCard entries={audit} loading={auditLoading} error={auditError} onReload={loadAudit} />
    </div>
  );
}
