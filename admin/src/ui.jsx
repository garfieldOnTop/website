import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  Info,
  Loader2,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { apiForm, apiGet } from './api.js';
import { compressImage, cx } from './utils.js';

/* ====================================================================== */
/*  Toasts                                                                */
/* ====================================================================== */

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timers = useRef(new Map());
  const dismiss = useCallback((id) => {
    setToasts((list) => list.filter((t) => t.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);
  const push = useCallback(
    (type, message) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setToasts((list) => [...list.slice(-3), { id, type, message }]);
      timers.current.set(
        id,
        setTimeout(() => dismiss(id), type === 'error' ? 6500 : 4200)
      );
    },
    [dismiss]
  );
  useEffect(() => () => timers.current.forEach((t) => clearTimeout(t)), []);
  const value = useMemo(
    () => ({
      success: (message) => push('success', message),
      error: (message) => push('error', message),
      info: (message) => push('info', message),
    }),
    [push]
  );
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toasts" role="region" aria-live="polite" aria-label="Notifications">
        {toasts.map((t) => (
          <div key={t.id} className={cx('toast', `toast--${t.type}`)} role={t.type === 'error' ? 'alert' : 'status'}>
            {t.type === 'success' ? <CheckCircle2 size={18} /> : t.type === 'error' ? <XCircle size={18} /> : <Info size={18} />}
            <span className="toast__message">{t.message}</span>
            <button type="button" className="toast__close" onClick={() => dismiss(t.id)} aria-label="Dismiss notification">
              <X size={15} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}

/* ====================================================================== */
/*  Confirm dialog                                                        */
/* ====================================================================== */

const ConfirmContext = createContext(null);

export function ConfirmProvider({ children }) {
  const [state, setState] = useState(null);
  const resolverRef = useRef(null);
  const checkboxRef = useRef(false);

  const confirm = useCallback((options) => {
    return new Promise((resolve) => {
      resolverRef.current = resolve;
      checkboxRef.current = false;
      setState({
        title: options.title || 'Please confirm',
        message: options.message || '',
        confirmLabel: options.confirmLabel || 'Confirm',
        cancelLabel: options.cancelLabel || 'Cancel',
        tone: options.tone || 'default',
        details: options.details || null,
        checkboxLabel: options.checkboxLabel || '',
        requireCheckbox: Boolean(options.requireCheckbox),
        children: options.children || null,
      });
    });
  }, []);

  const close = (result) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setState(null);
    if (resolve) resolve(result);
  };

  useEffect(() => {
    if (!state) return;
    const onKey = (event) => {
      if (event.key === 'Escape') close({ confirmed: false, checked: false });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state]);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {state ? (
        <div className="modal-overlay" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && close({ confirmed: false, checked: false })}>
          <div className="modal modal--sm" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
            <div className="modal__head">
              <h2 id="confirm-title" className="modal__title">
                {state.tone === 'danger' ? <AlertTriangle size={19} className="text-danger" aria-hidden="true" /> : null}
                {state.title}
              </h2>
              <button type="button" className="icon-btn" onClick={() => close({ confirmed: false, checked: false })} aria-label="Close dialog">
                <X size={18} />
              </button>
            </div>
            <div className="modal__body">
              {state.message ? <p className="confirm__message">{state.message}</p> : null}
              {state.children}
              {state.details ? <div className="confirm__details">{state.details}</div> : null}
              {state.checkboxLabel ? (
                <label className="checkline">
                  <input
                    type="checkbox"
                    onChange={(e) => {
                      checkboxRef.current = e.target.checked;
                      setState((s) => (s ? { ...s, checked: e.target.checked } : s));
                    }}
                  />
                  <span>{state.checkboxLabel}</span>
                </label>
              ) : null}
            </div>
            <div className="modal__foot">
              <Button variant="ghost" onClick={() => close({ confirmed: false, checked: false })}>
                {state.cancelLabel}
              </Button>
              <Button
                variant={state.tone === 'danger' ? 'danger' : 'primary'}
                disabled={state.requireCheckbox && !state.checked}
                onClick={() => close({ confirmed: true, checked: Boolean(checkboxRef.current) })}
              >
                {state.confirmLabel}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used inside ConfirmProvider');
  return ctx;
}

/* ====================================================================== */
/*  Unsaved-change guard                                                  */
/* ====================================================================== */

const GuardContext = createContext(() => {});
// Separate context so App (inside the provider) can read the active guard ref.
const GuardCheckContext = createContext({ current: null });

export function GuardProvider({ children }) {
  const guardRef = useRef(null);
  const register = useCallback((fn) => {
    guardRef.current = fn;
    return () => {
      if (guardRef.current === fn) guardRef.current = null;
    };
  }, []);
  return (
    <GuardCheckContext.Provider value={guardRef}>
      <GuardContext.Provider value={register}>{children}</GuardContext.Provider>
    </GuardCheckContext.Provider>
  );
}

export function useHasGuard() {
  return useContext(GuardCheckContext);
}

export function useUnsavedGuard(dirty, message = 'You have unsaved changes.') {
  const register = useContext(GuardContext);
  useEffect(() => {
    if (!dirty) return undefined;
    const onBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = message;
      return message;
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    const unregister = register(() => true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      if (typeof unregister === 'function') unregister();
    };
  }, [dirty, message, register]);
}

/* ====================================================================== */
/*  Primitive UI                                                          */
/* ====================================================================== */

export function Button({ variant = 'default', size = 'md', className = '', loading = false, children, disabled, type = 'button', ...rest }) {
  return (
    <button
      type={type}
      className={cx('btn', variant !== 'default' && `btn--${variant}`, size !== 'md' && `btn--${size}`, className)}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Loader2 size={16} className="spin" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

export function IconButton({ label, className = '', children, ...rest }) {
  return (
    <button type="button" className={cx('icon-btn', className)} aria-label={label} title={label} {...rest}>
      {children}
    </button>
  );
}

export function Spinner({ label = 'Loading…' }) {
  return (
    <div className="loading-block" role="status">
      <Loader2 size={22} className="spin" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({ icon: Icon = Info, title, children, action }) {
  return (
    <div className="empty-state">
      <div className="empty-state__icon" aria-hidden="true">
        <Icon size={24} />
      </div>
      <h3>{title}</h3>
      {children ? <div className="empty-state__body">{children}</div> : null}
      {action ? <div className="empty-state__action">{action}</div> : null}
    </div>
  );
}

export function PageHeader({ eyebrow, title, description, actions }) {
  return (
    <header className="page-head">
      <div>
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h1 className="page-title">{title}</h1>
        {description ? <p className="page-desc">{description}</p> : null}
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </header>
  );
}

export function Card({ title, subtitle, actions, children, className = '', padded = true }) {
  return (
    <section className={cx('card', className)}>
      {title || actions ? (
        <div className="card__head">
          <div>
            {title ? <h2 className="card__title">{title}</h2> : null}
            {subtitle ? <p className="card__subtitle">{subtitle}</p> : null}
          </div>
          {actions ? <div className="card__actions">{actions}</div> : null}
        </div>
      ) : null}
      <div className={padded ? 'card__body' : undefined}>{children}</div>
    </section>
  );
}

function withFieldControl(child, id, invalid) {
  if (!React.isValidElement(child)) return child;
  if (typeof child.type !== 'string') {
    return React.cloneElement(child, { ...(child.props.id ? {} : { id }), 'aria-invalid': invalid });
  }
  if (['input', 'select', 'textarea'].includes(child.type)) {
    return React.cloneElement(child, { ...(child.props.id ? {} : { id }), 'aria-invalid': invalid });
  }
  if (['div', 'span'].includes(child.type) && child.props.children !== undefined) {
    let assigned = false;
    const mapped = React.Children.map(child.props.children, (sub) => {
      if (assigned || !React.isValidElement(sub)) return sub;
      if (typeof sub.type !== 'string' || !['input', 'select', 'textarea'].includes(sub.type)) return sub;
      assigned = true;
      return React.cloneElement(sub, { ...(sub.props.id ? {} : { id }), 'aria-invalid': invalid });
    });
    return assigned ? React.cloneElement(child, undefined, mapped) : child;
  }
  return child;
}

export function Field({ label, hint, error, required, children, className = '', htmlFor }) {
  const autoId = useId();
  const id = htmlFor || autoId;
  let control = children;
  if (React.isValidElement(children)) {
    control = withFieldControl(children, id, error ? 'true' : undefined);
  }
  return (
    <div className={cx('field', error && 'field--error', className)}>
      {label ? (
        <label className="field__label" htmlFor={id}>
          {label}
          {required ? <span className="field__req" aria-hidden="true"> *</span> : null}
        </label>
      ) : null}
      {control}
      {hint && !error ? <p className="field__hint">{hint}</p> : null}
      {error ? (
        <p className="field__error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function TextInput({ className = '', ...rest }) {
  return <input className={cx('input', className)} {...rest} />;
}

export function TextArea({ className = '', rows = 4, ...rest }) {
  return <textarea className={cx('textarea', className)} rows={rows} {...rest} />;
}

export function Select({ className = '', children, ...rest }) {
  return (
    <select className={cx('select', className)} {...rest}>
      {children}
    </select>
  );
}

export function Checkbox({ label, checked, onChange, hint, disabled }) {
  const id = useId();
  return (
    <div className="checkline-wrap">
      <label className="checkline" htmlFor={id}>
        <input id={id} type="checkbox" checked={Boolean(checked)} onChange={(e) => onChange(e.target.checked)} disabled={disabled} />
        <span>{label}</span>
      </label>
      {hint ? <p className="field__hint field__hint--indent">{hint}</p> : null}
    </div>
  );
}

export function Toggle({ checked, onChange, label, hint, disabled }) {
  const id = useId();
  return (
    <div className="toggle-row">
      <button
        type="button"
        id={id}
        role="switch"
        aria-checked={Boolean(checked)}
        aria-label={label}
        className={cx('toggle', checked && 'is-on')}
        onClick={() => !disabled && onChange(!checked)}
        disabled={disabled}
      >
        <span className="toggle__thumb" />
      </button>
      <div className="toggle-row__text">
        <label htmlFor={id} className="toggle-row__label" onClick={() => !disabled && onChange(!checked)}>
          {label}
        </label>
        {hint ? <p className="field__hint">{hint}</p> : null}
      </div>
    </div>
  );
}

export function Badge({ tone = 'neutral', children, className = '' }) {
  return <span className={cx('badge', `badge--${tone}`, className)}>{children}</span>;
}

export function StatusPill({ tone = 'neutral', children }) {
  return (
    <span className={cx('status-pill', `status-pill--${tone}`)}>
      <span className="status-pill__dot" aria-hidden="true" />
      {children}
    </span>
  );
}

export function Modal({ title, subtitle, onClose, children, footer, size = 'md', className = '' }) {
  const titleId = useId();
  const panelRef = useRef(null);
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusable = panelRef.current?.querySelector('[autofocus], input:not([type=hidden]), textarea, select, button');
    if (focusable) setTimeout(() => focusable.focus?.(), 30);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div className="modal-overlay" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div ref={panelRef} className={cx('modal', `modal--${size}`, className)} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="modal__head">
          <div>
            <h2 id={titleId} className="modal__title">
              {title}
            </h2>
            {subtitle ? <p className="modal__subtitle">{subtitle}</p> : null}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close dialog">
            <X size={18} />
          </button>
        </div>
        <div className="modal__body">{children}</div>
        {footer ? <div className="modal__foot">{footer}</div> : null}
      </div>
    </div>
  );
}

export function Tabs({ tabs, active, onChange, label }) {
  return (
    <div className="tabs" role="tablist" aria-label={label || 'Sections'}>
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          role="tab"
          aria-selected={active === tab.key}
          className={cx('tab', active === tab.key && 'is-active')}
          onClick={() => onChange(tab.key)}
        >
          {tab.label}
          {tab.badge !== undefined && tab.badge !== null ? <span className="tab__badge">{tab.badge}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Notice({ tone = 'info', title, children }) {
  const Icon = tone === 'warning' ? AlertTriangle : tone === 'danger' ? XCircle : tone === 'success' ? CheckCircle2 : Info;
  return (
    <div className={cx('notice', `notice--${tone}`)} role={tone === 'danger' || tone === 'warning' ? 'note' : undefined}>
      <Icon size={18} className="notice__icon" aria-hidden="true" />
      <div className="notice__content">
        {title ? <strong>{title}</strong> : null}
        {children ? <div>{children}</div> : null}
      </div>
    </div>
  );
}

export function DraftBar({
  dirty = false,
  hasUnpublishedChanges = false,
  saving = false,
  publishing = false,
  onSave,
  onPublish,
  previewHref,
  previewTarget,
  saveLabel = 'Save draft',
  publishLabel = 'Publish',
  publishDisabled = false,
  hint,
  children,
}) {
  let statusTone = 'synced';
  let statusText = 'Published and in sync';
  if (dirty) {
    statusTone = 'dirty';
    statusText = 'Unsaved changes';
  } else if (hasUnpublishedChanges) {
    statusTone = 'draft';
    statusText = 'Draft saved — not yet published';
  }
  return (
    <div className="draft-bar">
      <div className="draft-bar__status">
        <StatusPill tone={statusTone}>{statusText}</StatusPill>
        {hint ? <span className="draft-bar__hint">{hint}</span> : null}
      </div>
      <div className="draft-bar__actions">
        {children}
        {previewHref ? (
          <a className="btn btn--ghost" href={previewHref} target="_blank" rel="noreferrer">
            Preview {previewTarget ? <span className="visually-hidden"> {previewTarget}</span> : null}
          </a>
        ) : null}
        {onSave ? (
          <Button variant="outline" onClick={onSave} loading={saving} disabled={!dirty || publishing}>
            {saveLabel}
          </Button>
        ) : null}
        {onPublish ? (
          <Button variant="primary" onClick={onPublish} loading={publishing} disabled={publishing || saving || publishDisabled}>
            {publishLabel}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/* ====================================================================== */
/*  Rich text editor                                                      */
/* ====================================================================== */

const RICH_COMMANDS = [
  { cmd: 'bold', label: 'B', title: 'Bold', className: 'rte__b' },
  { cmd: 'italic', label: 'I', title: 'Italic', className: 'rte__i' },
  { cmd: 'formatBlock', arg: '<p>', label: 'P', title: 'Paragraph' },
  { cmd: 'formatBlock', arg: '<h2>', label: 'H2', title: 'Heading 2' },
  { cmd: 'formatBlock', arg: '<h3>', label: 'H3', title: 'Heading 3' },
  { cmd: 'insertUnorderedList', label: '• List', title: 'Bulleted list' },
  { cmd: 'insertOrderedList', label: '1. List', title: 'Numbered list' },
  { cmd: 'formatBlock', arg: '<blockquote>', label: 'Quote', title: 'Quote' },
];

export function RichTextEditor({ value = '', onChange, placeholder = 'Write here…', label = 'Rich text editor', minHeight = 260, id }) {
  const ref = useRef(null);
  const initial = useRef(value || '');
  useEffect(() => {
    if (!ref.current) return;
    if (document.activeElement !== ref.current && ref.current.innerHTML !== (value || '')) {
      ref.current.innerHTML = value || '';
    }
  }, [value]);
  const run = (cmd, arg) => {
    ref.current?.focus();
    if (arg) document.execCommand('formatBlock', false, arg);
    else document.execCommand(cmd, false, null);
    if (ref.current) onChange?.(ref.current.innerHTML);
  };
  const addLink = () => {
    const url = window.prompt('Link address (https://…, /page.html, mailto:… or tel:…)');
    if (!url) return;
    ref.current?.focus();
    document.execCommand('createLink', false, url.trim());
    if (ref.current) onChange?.(ref.current.innerHTML);
  };
  return (
    <div className="rte" id={id}>
      <div className="rte__toolbar" role="toolbar" aria-label={label}>
        {RICH_COMMANDS.map((c) => (
          <button
            key={`${c.cmd}-${c.arg || c.label}`}
            type="button"
            className={cx('rte__btn', c.className)}
            title={c.title}
            aria-label={c.title}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => run(c.cmd, c.arg)}
          >
            {c.label}
          </button>
        ))}
        <button type="button" className="rte__btn" title="Add link" aria-label="Add link" onMouseDown={(e) => e.preventDefault()} onClick={addLink}>
          Link
        </button>
        <button type="button" className="rte__btn" title="Remove formatting" aria-label="Clear formatting" onMouseDown={(e) => e.preventDefault()} onClick={() => run('removeFormat')}>
          Clear
        </button>
      </div>
      <div
        ref={ref}
        className="rte__area"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={label}
        data-placeholder={placeholder}
        style={{ minHeight }}
        onInput={(e) => onChange?.(e.currentTarget.innerHTML)}
        dangerouslySetInnerHTML={{ __html: initial.current }}
      />
    </div>
  );
}

/* ====================================================================== */
/*  Media cache + image picker                                            */
/* ====================================================================== */

let mediaCache = null;
export function invalidateMediaCache() {
  mediaCache = null;
}

export async function loadMedia(force = false) {
  if (!mediaCache || force) {
    mediaCache = apiGet('/api/admin/media')
      .then((data) => data.media || [])
      .catch((error) => {
        mediaCache = null;
        throw error;
      });
  }
  return mediaCache;
}

export function ImagePicker({ value, onChange, label = 'Image', hint, error, allowEmpty = true, onMediaListChange }) {
  const [open, setOpen] = useState(false);
  const [media, setMedia] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [uploading, setUploading] = useState(false);
  const [localError, setLocalError] = useState('');
  const toast = useToast();
  const fieldId = useId();

  useEffect(() => {
    let alive = true;
    loadMedia()
      .then((list) => {
        if (alive) setMedia(list);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const selected = media.find((m) => m.id === value) || null;
  const refresh = async (force = true) => {
    const list = await loadMedia(force);
    setMedia(list);
    onMediaListChange?.(list);
    return list;
  };

  const openPicker = async () => {
    setOpen(true);
    setLocalError('');
    setLoading(true);
    try {
      await refresh(false);
    } catch {
      setLocalError('The Media Library could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

  const upload = async (file) => {
    if (!file) return;
    setUploading(true);
    setLocalError('');
    try {
      const optimised = await compressImage(file);
      const form = new FormData();
      form.append('file', optimised, optimised.name);
      form.append('title', optimised.name.replace(/\.[^.]+$/, '').replaceAll('-', ' '));
      form.append('section', '');
      const data = await apiForm('/api/admin/media', form);
      await refresh(true);
      onChange?.(data.media.id);
      toast.success('Image uploaded to the Media Library.');
    } catch (err) {
      setLocalError(err.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const filtered = media.filter((m) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${m.title} ${m.filename} ${m.alt} ${m.section}`.toLowerCase().includes(q);
  });

  return (
    <div className="field image-picker">
      {label ? (
        <span className="field__label" id={`${fieldId}-label`}>
          {label}
        </span>
      ) : null}
      <div className="image-picker__row">
        <div className="image-picker__preview">
          {selected ? (
            <img src={selected.url} alt={selected.alt || selected.title || ''} />
          ) : value ? (
            <img src={`/api/media/${encodeURIComponent(value)}/file`} alt="" />
          ) : (
            <span className="image-picker__empty">
              <ImageIcon size={22} aria-hidden="true" />
              No image selected
            </span>
          )}
        </div>
        <div className="image-picker__meta">
          {selected ? (
            <>
              <strong>{selected.title || selected.filename}</strong>
              <span>
                {selected.width} × {selected.height} px{selected.section ? ` · ${selected.section}` : ''}
              </span>
            </>
          ) : value ? (
            <span className="mono">{value}</span>
          ) : (
            <span>Choose an image from the Media Library.</span>
          )}
          <div className="image-picker__buttons">
            <Button size="sm" variant="outline" onClick={openPicker}>
              {value ? 'Change image' : 'Choose image'}
            </Button>
            {allowEmpty && value ? (
              <Button size="sm" variant="ghost" onClick={() => onChange?.('')}>
                Remove
              </Button>
            ) : null}
          </div>
        </div>
      </div>
      {hint && !error ? <p className="field__hint">{hint}</p> : null}
      {error ? (
        <p className="field__error" role="alert">
          {error}
        </p>
      ) : null}
      {open ? (
        <Modal
          title="Choose an image"
          subtitle="Pick from the Media Library or upload a new image. Uploads are optimised to WebP."
          size="lg"
          onClose={() => setOpen(false)}
        >
          <div className="picker-toolbar">
            <div className="search-box">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                className="input"
                placeholder="Search title, filename, alt text or section…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search media"
              />
            </div>
            <label className="btn btn--outline btn--sm upload-label">
              {uploading ? <Loader2 size={15} className="spin" aria-hidden="true" /> : <Upload size={15} aria-hidden="true" />}
              {uploading ? 'Uploading…' : 'Upload new'}
              <input
                type="file"
                accept="image/*"
                className="visually-hidden"
                disabled={uploading}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  upload(file);
                }}
              />
            </label>
          </div>
          {localError ? (
            <Notice tone="danger">{localError}</Notice>
          ) : null}
          {loading ? (
            <Spinner label="Loading Media Library…" />
          ) : filtered.length ? (
            <div className="media-grid media-grid--picker">
              {filtered.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={cx('media-tile', m.id === value && 'is-selected')}
                  onClick={() => {
                    onChange?.(m.id);
                    setOpen(false);
                  }}
                >
                  <span className="media-tile__img">
                    <img src={m.url} alt={m.alt || m.title || m.filename} loading="lazy" />
                    {m.id === value ? (
                      <span className="media-tile__check">
                        <Check size={15} aria-hidden="true" />
                      </span>
                    ) : null}
                  </span>
                  <span className="media-tile__name">{m.title || m.filename}</span>
                </button>
              ))}
            </div>
          ) : (
            <EmptyState icon={ImageIcon} title="No images match">
              Try a different search, or upload a new image.
            </EmptyState>
          )}
          <div className="modal__foot modal__foot--inline">
            {allowEmpty && value ? (
              <Button
                variant="ghost"
                onClick={() => {
                  onChange?.('');
                  setOpen(false);
                }}
              >
                Remove image
              </Button>
            ) : (
              <span />
            )}
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Close
            </Button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

/* ====================================================================== */
/*  String list editor                                                    */
/* ====================================================================== */

export function StringListEditor({ values = [], onChange, placeholder = 'Add an item…', addLabel = 'Add', max = 12, itemLabel = (i) => `Item ${i + 1}`, textarea = false }) {
  const list = Array.isArray(values) ? values : [];
  const update = (index, value) => {
    const next = [...list];
    next[index] = value;
    onChange(next);
  };
  const move = (index, dir) => {
    const target = index + dir;
    if (target < 0 || target >= list.length) return;
    const next = [...list];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };
  const add = () => {
    if (list.length >= max) return;
    onChange([...list, '']);
  };
  return (
    <div className="list-editor">
      {list.map((item, index) => (
        <div className="list-editor__row" key={index}>
          <span className="list-editor__index" aria-hidden="true">
            {index + 1}
          </span>
          {textarea ? (
            <textarea
              className="textarea"
              rows={2}
              value={item}
              placeholder={placeholder}
              aria-label={itemLabel(index)}
              onChange={(e) => update(index, e.target.value)}
            />
          ) : (
            <input
              className="input"
              value={item}
              placeholder={placeholder}
              aria-label={itemLabel(index)}
              onChange={(e) => update(index, e.target.value)}
            />
          )}
          <div className="list-editor__actions">
            <IconButton label={`Move item ${index + 1} up`} onClick={() => move(index, -1)} disabled={index === 0}>
              <ChevronUp size={16} />
            </IconButton>
            <IconButton label={`Move item ${index + 1} down`} onClick={() => move(index, 1)} disabled={index === list.length - 1}>
              <ChevronDown size={16} />
            </IconButton>
            <IconButton
              label={`Remove item ${index + 1}`}
              className="icon-btn--danger"
              onClick={() => onChange(list.filter((_, i) => i !== index))}
            >
              <Trash2 size={15} />
            </IconButton>
          </div>
        </div>
      ))}
      {list.length < max ? (
        <Button variant="outline" size="sm" onClick={add}>
          <Plus size={15} aria-hidden="true" /> {addLabel}
        </Button>
      ) : null}
    </div>
  );
}

/* ====================================================================== */
/*  Form helpers                                                          */
/* ====================================================================== */

export function ErrorSummary({ errors }) {
  const entries = Object.entries(errors || {}).filter(([, v]) => v);
  if (!entries.length) return null;
  return (
    <Notice tone="danger" title="Please check the highlighted fields.">
      <ul className="error-list">
        {entries.map(([key, value]) => (
          <li key={key}>{value}</li>
        ))}
      </ul>
    </Notice>
  );
}

export function SectionLabel({ children, hint }) {
  return (
    <div className="section-label">
      <h3>{children}</h3>
      {hint ? <p>{hint}</p> : null}
    </div>
  );
}
