import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BadgePercent,
  Eye,
  FileText,
  FolderTree,
  Images,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Moon,
  Package,
  Scale,
  Settings,
  ShieldCheck,
  Sun,
  Truck,
  X,
} from 'lucide-react';
import { apiGet, apiPost, setCsrfToken, setUnauthorizedHandler } from './api.js';
import {
  Button,
  ConfirmProvider,
  Field,
  GuardProvider,
  Notice,
  Spinner,
  TextInput,
  ToastProvider,
  useConfirm,
  useHasGuard,
  useToast,
} from './ui.jsx';
import { cx, formatDateTime } from './utils.js';
import Overview from './pages/Overview.jsx';
import Products from './pages/Products.jsx';
import Categories from './pages/Categories.jsx';
import MediaLibrary from './pages/Media.jsx';
import Pricing from './pages/Pricing.jsx';
import Content from './pages/Content.jsx';
import Delivery from './pages/Delivery.jsx';
import Legal from './pages/Legal.jsx';
import Safety from './pages/Safety.jsx';
import SettingsPage from './pages/Settings.jsx';
import Security from './pages/Security.jsx';

const NAV = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'products', label: 'Products', icon: Package },
  { key: 'categories', label: 'Categories', icon: FolderTree },
  { key: 'media', label: 'Media Library', icon: Images },
  { key: 'pricing', label: 'Pricing & Discounts', icon: BadgePercent },
  { key: 'content', label: 'Website Content', icon: FileText },
  { key: 'delivery', label: 'Shipping & Delivery', icon: Truck },
  { key: 'legal', label: 'Legal & Policies', icon: Scale },
  { key: 'safety', label: 'Safety & Compliance', icon: ShieldCheck },
  { key: 'settings', label: 'Website Settings', icon: Settings },
  { key: 'security', label: 'Security', icon: Lock },
];

const ROUTE_KEYS = new Set(NAV.map((n) => n.key));

function parseHash() {
  const raw = window.location.hash.replace(/^#\/?/, '').split('?')[0];
  return ROUTE_KEYS.has(raw) ? raw : 'overview';
}

function BrandMark({ size = 34 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M32 12.5c10.2 0 18.5 8.3 18.5 18.5S42.2 49.5 32 49.5 13.5 41.2 13.5 31 19.8 16.5 27 16.5s12 4.8 12 10.7-4.3 9.8-9.5 9.8-7.7-3.3-7.7-7.2 2.7-6.2 5.8-6.2 4.8 1.9 4.8 4.3" />
      <path d="M32 49.5V57" />
      <path d="M32 53.5c-5.2 0-8.4-2.6-9.4-6.2 4.2-1 8.4.5 9.4 4.1" />
      <path d="M32 56c5.2 0 8.4-2.6 9.4-6.2-4.2-1-8.4.5-9.4 4.1" />
    </svg>
  );
}

/* ====================================================================== */
/*  Auth screens                                                          */
/* ====================================================================== */

function AuthLayout({ children, title, subtitle }) {
  return (
    <div className="auth">
      <div className="auth__brand">
        <div className="auth__brand-top">
          <span className="auth__mark">
            <BrandMark size={30} />
          </span>
          <span className="auth__wordmark">MercyAmoure</span>
        </div>
        <div className="auth__brand-copy">
          <p className="eyebrow eyebrow--light">Atelier admin</p>
          <h2 className="auth__display">
            The quiet side of <em>the house.</em>
          </h2>
          <p>
            Products, media, website content, pricing and compliance — kept in one calm place and published to the MercyAmoure storefront when you are ready.
          </p>
        </div>
        <a className="auth__site-link" href="/" target="_blank" rel="noreferrer">
          <Eye size={15} aria-hidden="true" /> View the public website
        </a>
      </div>
      <div className="auth__panel">
        <div className="auth__card">
          <p className="eyebrow">MercyAmoure Admin</p>
          <h1 className="auth__title">{title}</h1>
          {subtitle ? <p className="auth__subtitle">{subtitle}</p> : null}
          {children}
        </div>
        <p className="auth__legal">
          Protected administration area. Access is logged and rate-limited.{' '}
          <a href="/">Back to the website</a>
        </p>
      </div>
    </div>
  );
}

function LoginScreen({ notice, onDone }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(notice || '');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    const next = {};
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) next.email = 'Enter your admin email address.';
    if (!password) next.password = 'Enter your password.';
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    setMessage('');
    try {
      const data = await apiPost('/api/admin/login', { email: email.trim(), password });
      setCsrfToken(data.csrfToken);
      onDone(data);
    } catch (error) {
      setMessage(error.message || 'Sign-in failed.');
      if (error.fields) setErrors(error.fields);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Welcome back." subtitle="Sign in to manage the MercyAmoure website.">
      <form className="form-stack" onSubmit={submit} noValidate>
        {message ? <Notice tone="danger">{message}</Notice> : null}
        <Field label="Email address" error={errors.email} required>
          <TextInput
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            autoFocus
            required
          />
        </Field>
        <Field label="Password" error={errors.password} required>
          <TextInput
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Your password"
            required
          />
        </Field>
        <Button type="submit" variant="primary" loading={busy} className="btn--block">
          {busy ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
      <p className="auth__hint">Sessions expire automatically after a period of inactivity for your security.</p>
    </AuthLayout>
  );
}

function SetupScreen({ status, onDone }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [setupToken, setSetupToken] = useState('');
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    const next = {};
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) next.email = 'Enter a valid email address.';
    if (password.length < 12) next.password = 'Use at least 12 characters.';
    else if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) next.password = 'Include at least one letter and one number.';
    else if (email && password.toLowerCase().includes(email.split('@')[0].toLowerCase())) next.password = 'Do not include your email name in the password.';
    if (password !== confirmPw) next.confirmPassword = 'The passwords do not match.';
    if (status?.setupTokenRequired && !setupToken.trim()) next.setupToken = 'Enter the setup token from your environment settings.';
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    setMessage('');
    try {
      const data = await apiPost('/api/admin/setup', { email: email.trim(), password, confirmPassword: confirmPw, setupToken: setupToken.trim() });
      setCsrfToken(data.csrfToken);
      onDone(data);
    } catch (error) {
      setMessage(error.message || 'Setup could not be completed.');
      if (error.fields) setErrors(error.fields);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Create your admin account." subtitle="This one-time setup creates the first administrator for the MercyAmoure CMS.">
      <form className="form-stack" onSubmit={submit} noValidate>
        <Notice tone="info">
          Choose a long, unique password of at least 12 characters with letters and numbers. Store it in a password manager — it cannot be recovered by email.
        </Notice>
        {message ? <Notice tone="danger">{message}</Notice> : null}
        <Field label="Admin email address" error={errors.email} required>
          <TextInput type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="owner@your-domain.ee" autoFocus />
        </Field>
        <Field label="Password" error={errors.password} hint="At least 12 characters, including a letter and a number." required>
          <TextInput type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field label="Confirm password" error={errors.confirmPassword} required>
          <TextInput type="password" autoComplete="new-password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} />
        </Field>
        {status?.setupTokenRequired ? (
          <Field label="Setup token" error={errors.setupToken} hint="The one-time token configured as SETUP_TOKEN in the server environment." required>
            <TextInput type="password" autoComplete="off" value={setupToken} onChange={(e) => setSetupToken(e.target.value)} />
          </Field>
        ) : null}
        <Button type="submit" variant="primary" loading={busy} className="btn--block">
          {busy ? 'Creating account…' : 'Create admin account'}
        </Button>
      </form>
    </AuthLayout>
  );
}

function DatabaseScreen({ status }) {
  return (
    <AuthLayout title="Database setup required." subtitle="The admin CMS needs a persistent PostgreSQL database before it can be used.">
      <Notice tone="warning" title="DATABASE_URL is not configured">
        {status?.message ||
          'Add a PostgreSQL connection string as DATABASE_URL in your Vercel project environment variables (and optionally DATABASE_SSL), then redeploy and reload this page.'}
      </Notice>
      <div className="form-stack" style={{ marginTop: 18 }}>
        <p className="muted">
          Until the database is configured, the public website shows a short holding page. All CMS content — products, media, settings, legal documents and safety files — is stored server-side in the database, never in the browser.
        </p>
        <p className="muted">
          Setup guide: see <span className="mono">README.md</span> in the repository for the exact environment variables and first-run steps.
        </p>
        <a className="btn btn--outline" href="/" target="_blank" rel="noreferrer">
          <Eye size={16} aria-hidden="true" /> Open the public website
        </a>
      </div>
    </AuthLayout>
  );
}

function LoadingScreen({ label = 'Loading admin…' }) {
  return (
    <div className="auth auth--loading">
      <div className="auth__loading">
        <span className="auth__mark auth__mark--rose">
          <BrandMark size={34} />
        </span>
        <Spinner label={label} />
      </div>
    </div>
  );
}

/* ====================================================================== */
/*  Shell                                                                 */
/* ====================================================================== */

function AdminShell({ admin, status, initialNotice, onSignedOut }) {
  const [route, setRoute] = useState(parseHash);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('ma-admin-theme') || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    } catch {
      return 'light';
    }
  });
  const guardRef = useHasGuard();
  const confirm = useConfirm();
  const toast = useToast();
  const routeRef = useRef(route);
  routeRef.current = route;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('ma-admin-theme', theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  useEffect(() => {
    setMobileOpen(false);
    const main = document.getElementById('admin-main');
    main?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  }, [route]);

  const askingRef = useRef(false);

  const askDiscard = useCallback(async () => {
    if (askingRef.current) return false;
    askingRef.current = true;
    try {
      const result = await confirm({
        title: 'Discard unsaved changes?',
        message: 'You have unsaved changes on this page. Leaving now will lose them unless you save the draft first.',
        confirmLabel: 'Discard and leave',
        cancelLabel: 'Stay on this page',
        tone: 'danger',
      });
      return Boolean(result.confirmed);
    } finally {
      askingRef.current = false;
    }
  }, [confirm]);

  useEffect(() => {
    const onHash = async () => {
      const next = parseHash();
      if (next === routeRef.current) return;
      const dirty = typeof guardRef.current === 'function' && guardRef.current();
      if (!dirty) {
        setRoute(next);
        return;
      }
      // Revert the address bar immediately, then ask before applying the change.
      window.history.replaceState(null, '', `#/${routeRef.current}`);
      if (askingRef.current) return;
      const ok = await askDiscard();
      if (ok) {
        window.history.pushState(null, '', `#/${next}`);
        setRoute(next);
      }
    };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('popstate', onHash);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('popstate', onHash);
    };
  }, [askDiscard, guardRef]);

  const navigate = async (key) => {
    if (key === route) {
      setMobileOpen(false);
      return;
    }
    const dirty = typeof guardRef.current === 'function' && guardRef.current();
    if (dirty) {
      const ok = await askDiscard();
      if (!ok) return;
    }
    window.history.pushState(null, '', `#/${key}`);
    setRoute(key);
  };

  const handleLogout = async () => {
    const result = await confirm({
      title: 'Sign out of the admin?',
      message: 'You will need to enter your email and password again to return.',
      confirmLabel: 'Sign out',
      cancelLabel: 'Stay signed in',
      tone: 'danger',
    });
    if (!result.confirmed) return;
    try {
      await apiPost('/api/admin/logout', {});
    } catch {
      /* session may already be gone */
    }
    setCsrfToken('');
    toast.info('You have been signed out.');
    onSignedOut();
  };

  useEffect(() => {
    if (!initialNotice) return;
    toast.info(initialNotice);
  }, [initialNotice, toast]);

  // Client-side session expiry countdown: sign out when the session ends.
  useEffect(() => {
    const expires = new Date(admin.expiresAt).getTime();
    if (!Number.isFinite(expires)) return undefined;
    const timer = setInterval(() => {
      if (Date.now() >= expires) {
        setCsrfToken('');
        onSignedOut('Your session expired. Please sign in again.');
      }
    }, 15000);
    return () => clearInterval(timer);
  }, [admin.expiresAt, onSignedOut]);

  const activeNav = NAV.find((n) => n.key === route) || NAV[0];
  const isExpiringSoon = new Date(admin.expiresAt).getTime() - Date.now() < 30 * 60 * 1000;

  return (
    <div className="admin-shell">
      <aside className={cx('sidebar', mobileOpen && 'is-open')} aria-label="Admin navigation">
        <div className="sidebar__brand">
          <span className="sidebar__mark">
            <BrandMark size={28} />
          </span>
          <div>
            <div className="sidebar__wordmark">MercyAmoure</div>
            <div className="sidebar__tag">Atelier Admin</div>
          </div>
          <button type="button" className="icon-btn sidebar__close" onClick={() => setMobileOpen(false)} aria-label="Close navigation">
            <X size={18} />
          </button>
        </div>
        <nav className="sidebar__nav">
          {NAV.map((item) => {
            const Icon = item.icon;
            return (
              <a
                key={item.key}
                href={`#/${item.key}`}
                className={cx('nav-item', route === item.key && 'is-active')}
                aria-current={route === item.key ? 'page' : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(item.key);
                }}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{item.label}</span>
              </a>
            );
          })}
          <button type="button" className="nav-item nav-item--logout" onClick={handleLogout}>
            <LogOut size={18} aria-hidden="true" />
            <span>Logout</span>
          </button>
        </nav>
        <div className="sidebar__foot">
          <div className="sidebar__user" title={admin.email}>
            <span className="sidebar__avatar" aria-hidden="true">
              {admin.email.slice(0, 1).toUpperCase()}
            </span>
            <div className="sidebar__user-text">
              <span className="sidebar__user-label">Signed in as</span>
              <span className="sidebar__user-email">{admin.email}</span>
            </div>
          </div>
          <a className="sidebar__site-link" href="/" target="_blank" rel="noreferrer">
            <Eye size={15} aria-hidden="true" /> View public website
          </a>
          <p className="sidebar__fine">Pre-launch defaults protect customers: checkout stays off until you enable it in Website Settings.</p>
        </div>
      </aside>
      {mobileOpen ? <button type="button" className="sidebar-overlay" aria-label="Close navigation" onClick={() => setMobileOpen(false)} /> : null}
      <div className="admin-main">
        <header className="topbar">
          <div className="topbar__left">
            <button type="button" className="icon-btn topbar__menu" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
              <Menu size={20} />
            </button>
            <div>
              <p className="topbar__crumb">Admin / {activeNav.label}</p>
              <p className="topbar__title">{activeNav.label}</p>
            </div>
          </div>
          <div className="topbar__right">
            {isExpiringSoon ? (
              <span className="topbar__session" title={`Session expires ${formatDateTime(admin.expiresAt)}`}>
                Session ends {formatDateTime(admin.expiresAt)}
              </span>
            ) : null}
            <button
              type="button"
              className="icon-btn topbar__theme"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
        </header>
        <main id="admin-main" className="admin-content" tabIndex={-1}>
          <div className="page-enter" key={route}>
            {route === 'overview' ? <Overview admin={admin} navigate={navigate} /> : null}
            {route === 'products' ? <Products /> : null}
            {route === 'categories' ? <Categories /> : null}
            {route === 'media' ? <MediaLibrary /> : null}
            {route === 'pricing' ? <Pricing /> : null}
            {route === 'content' ? <Content /> : null}
            {route === 'delivery' ? <Delivery /> : null}
            {route === 'legal' ? <Legal /> : null}
            {route === 'safety' ? <Safety /> : null}
            {route === 'settings' ? <SettingsPage /> : null}
            {route === 'security' ? (
              <Security admin={admin} onSignedOut={() => onSignedOut('Please sign in again.')} />
            ) : null}
          </div>
        </main>
        <footer className="admin-foot">
          <span>MercyAmoure Admin · session security: {status?.sessionHours || 12}h expiry</span>
          <a href="/" target="_blank" rel="noreferrer">
            Open website
          </a>
        </footer>
      </div>
    </div>
  );
}

/* ====================================================================== */
/*  Root                                                                  */
/* ====================================================================== */

function Root() {
  const [state, setState] = useState({ phase: 'loading', admin: null, status: null, notice: '' });
  const authedRef = useRef(false);
  authedRef.current = state.phase === 'authed';

  useEffect(() => {
    setUnauthorizedHandler(() => {
      const wasAuthed = authedRef.current;
      if (!wasAuthed) return;
      setCsrfToken('');
      authedRef.current = false;
      setState((prev) => ({
        ...prev,
        phase: 'login',
        admin: null,
        notice: prev.phase === 'authed' ? 'Your session has ended. Please sign in again.' : '',
      }));
    });
  }, []);

  const boot = useCallback(async () => {
    setState({ phase: 'loading', admin: null, status: null, notice: '' });
    try {
      const status = await apiGet('/api/admin/status');
      if (!status.ok) {
        setState({ phase: 'db', admin: null, status, notice: '' });
        return;
      }
      if (status.needsSetup) {
        setState({ phase: 'setup', admin: null, status, notice: '' });
        return;
      }
      if (status.authenticated === false) {
        setState({ phase: 'login', admin: null, status, notice: '' });
        return;
      }
      try {
        const me = await apiGet('/api/admin/me');
        if (!me?.admin || !me.csrfToken) throw new Error('Not signed in');
        setCsrfToken(me.csrfToken);
        setState({ phase: 'authed', admin: { ...me.admin, expiresAt: me.expiresAt, sessionId: me.sessionId }, status, notice: '' });
      } catch (error) {
        if (error?.status && error.status !== 401) {
          setState({ phase: 'error', admin: null, status, notice: error.message || 'The admin could not be loaded.' });
        } else {
          setState({ phase: 'login', admin: null, status, notice: '' });
        }
      }
    } catch (error) {
      setState({ phase: 'error', admin: null, status: null, notice: error.message || 'The admin could not be reached.' });
    }
  }, []);

  useEffect(() => {
    boot();
  }, [boot]);

  const finishAuth = (data) => {
    setCsrfToken(data.csrfToken);
    setState((prev) => ({
      phase: 'authed',
      status: prev.status,
      notice: '',
      admin: { ...data.admin, expiresAt: data.expiresAt, sessionId: data.sessionId || 'current' },
    }));
    if (window.location.hash === '#/login' || !ROUTE_KEYS.has(parseHash())) window.location.hash = '#/overview';
  };

  const signOut = useCallback((notice = '') => {
    setCsrfToken('');
    setState((prev) => ({ ...prev, phase: 'login', admin: null, notice }));
  }, []);

  if (state.phase === 'loading') return <LoadingScreen />;
  if (state.phase === 'db') return <DatabaseScreen status={state.status} />;
  if (state.phase === 'setup') return <SetupScreen status={state.status} onDone={finishAuth} />;
  if (state.phase === 'login') return <LoginScreen key={state.notice} notice={state.notice} onDone={finishAuth} />;
  if (state.phase === 'error') {
    return (
      <AuthLayout title="Admin unavailable." subtitle="Something stopped the admin from loading.">
        <Notice tone="danger">{state.notice}</Notice>
        <div className="form-stack" style={{ marginTop: 18 }}>
          <Button variant="primary" onClick={boot}>
            Try again
          </Button>
          <a className="btn btn--ghost" href="/">
            Back to the website
          </a>
        </div>
      </AuthLayout>
    );
  }
  if (state.phase === 'authed' && state.admin) {
    return <AdminShell admin={state.admin} status={state.status} initialNotice={state.notice} onSignedOut={signOut} />;
  }
  return <LoadingScreen />;
}

export default function App() {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <GuardProvider>
          <Root />
        </GuardProvider>
      </ConfirmProvider>
    </ToastProvider>
  );
}
