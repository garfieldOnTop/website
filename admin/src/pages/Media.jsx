import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  Eye,
  Image as ImageIcon,
  Images,
  Info,
  RefreshCw,
  Replace,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiDelete, apiForm, apiGet, apiPut } from '../api.js';
import {
  Badge,
  Button,
  Card,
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
  invalidateMediaCache,
  useConfirm,
  useToast,
} from '../ui.jsx';
import { compressImage, cx, formatBytes, formatDateTime, mediaUsageList } from '../utils.js';

const SECTION_OPTIONS = [
  { value: '', label: 'Unassigned / general' },
  { value: 'hero', label: 'Homepage — hero' },
  { value: 'story', label: 'Homepage — story' },
  { value: 'gifting', label: 'Homepage — gifting' },
  { value: 'banner', label: 'Homepage — banner' },
  { value: 'about', label: 'About page' },
  { value: 'product', label: 'Products' },
  { value: 'general', label: 'General / other' },
];

const sectionLabel = (value) => {
  if (!value) return 'Unassigned';
  const found = SECTION_OPTIONS.find((o) => o.value === value);
  return found ? found.label.replace('Homepage — ', 'Homepage · ') : value;
};

const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,image/avif,image/tiff,image/heic,image/heif';

export default function MediaLibrary() {
  const [media, setMedia] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [sectionFilter, setSectionFilter] = useState('all');
  const [sort, setSort] = useState('newest');
  const [uploadSection, setUploadSection] = useState('');
  const [uploading, setUploading] = useState({ active: false, current: 0, total: 0, name: '' });
  const [dragging, setDragging] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ title: '', filename: '', alt: '', section: '' });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [replacingId, setReplacingId] = useState('');
  const [lightbox, setLightbox] = useState(null);
  const fileInputRef = useRef(null);
  const dragDepth = useRef(0);
  const toast = useToast();
  const confirm = useConfirm();

  const load = useCallback(async () => {
    setError('');
    try {
      const data = await apiGet('/api/admin/media');
      setMedia(data.media || []);
    } catch (err) {
      setError(err.message || 'The Media Library could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const sections = useMemo(() => {
    const set = new Set(SECTION_OPTIONS.map((o) => o.value));
    for (const m of media) set.add(m.section || '');
    return [...set];
  }, [media]);

  const totalBytes = useMemo(() => media.reduce((sum, m) => sum + (Number(m.size) || 0), 0), [media]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = media.filter((m) => {
      if (sectionFilter !== 'all' && (m.section || '') !== sectionFilter) return false;
      if (!q) return true;
      return `${m.title} ${m.filename} ${m.originalName} ${m.alt} ${m.section}`.toLowerCase().includes(q);
    });
    list = [...list].sort((a, b) => {
      if (sort === 'oldest') return new Date(a.createdAt) - new Date(b.createdAt);
      if (sort === 'name') return String(a.title || a.filename).localeCompare(String(b.title || b.filename));
      if (sort === 'largest') return (b.size || 0) - (a.size || 0);
      return new Date(b.createdAt) - new Date(a.createdAt);
    });
    return list;
  }, [media, search, sectionFilter, sort]);

  const refresh = useCallback(async () => {
    invalidateMediaCache();
    await load();
  }, [load]);

  /* ------------------------------------------------------------ uploads */

  const uploadFiles = async (fileList) => {
    const files = [...(fileList || [])].filter(Boolean);
    if (!files.length) return;
    if (files.length > 20) {
      toast.error('Upload up to 20 images at a time.');
      return;
    }
    setUploading({ active: true, current: 0, total: files.length, name: files[0].name });
    let ok = 0;
    const failed = [];
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      setUploading({ active: true, current: i + 1, total: files.length, name: file.name });
      try {
        const optimised = await compressImage(file);
        const fd = new FormData();
        fd.append('file', optimised, optimised.name);
        fd.append('title', optimised.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim());
        fd.append('alt', '');
        fd.append('section', uploadSection);
        await apiForm('/api/admin/media', fd);
        ok += 1;
      } catch (err) {
        failed.push(`${file.name}: ${err.message || 'upload failed'}`);
      }
    }
    setUploading({ active: false, current: 0, total: 0, name: '' });
    await refresh();
    if (ok) toast.success(`${ok} image${ok === 1 ? '' : 's'} optimised to WebP and uploaded.`);
    if (failed.length) toast.error(`${failed.length} image${failed.length === 1 ? '' : 's'} could not be uploaded. ${failed[0]}`);
  };

  const onDrop = (event) => {
    event.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    if (uploading.active) return;
    uploadFiles(event.dataTransfer?.files);
  };

  const onDragEnter = (event) => {
    event.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  };

  const onDragLeave = (event) => {
    event.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  };

  /* ------------------------------------------------------------- edit */

  const openEdit = (m) => {
    setEditing(m);
    setForm({ title: m.title || '', filename: m.filename || '', alt: m.alt || '', section: m.section || '' });
    setErrors({});
    setFormError('');
  };

  const saveEdit = async (event) => {
    event.preventDefault();
    const next = {};
    if (!form.title.trim()) next.title = 'Add a short title for this image.';
    if (!form.filename.trim()) next.filename = 'Filename is required.';
    setErrors(next);
    if (Object.keys(next).length) return;
    setSaving(true);
    setFormError('');
    try {
      const data = await apiPut(`/api/admin/media/${editing.id}`, {
        title: form.title.trim(),
        filename: form.filename.trim(),
        alt: form.alt.trim(),
        section: form.section,
      });
      await refresh();
      toast.success('Image details saved.');
      if (data?.media?.url && data.media.storage === 'db') {
        setEditing(null);
      } else {
        setEditing(null);
      }
    } catch (err) {
      setFormError(err.message || 'The image could not be updated.');
      if (err.fields) setErrors(err.fields);
    } finally {
      setSaving(false);
    }
  };

  const replaceFile = async (m, file) => {
    if (!file) return;
    setReplacingId(m.id);
    try {
      const optimised = await compressImage(file);
      const fd = new FormData();
      fd.append('file', optimised, optimised.name);
      const data = await apiForm(`/api/admin/media/${m.id}/replace`, fd);
      await refresh();
      toast.success(`“${m.title || m.filename}” was replaced with the new image. It updates everywhere the image is used.`);
      if (editing?.id === m.id && data?.media) {
        setForm((f) => ({ ...f, title: data.media.title ?? f.title, filename: data.media.filename ?? f.filename, alt: data.media.alt ?? f.alt }));
      }
    } catch (err) {
      toast.error(err.message || 'The image could not be replaced.');
    } finally {
      setReplacingId('');
    }
  };

  /* ----------------------------------------------------------- delete */

  const remove = async (m) => {
    const label = m.title || m.filename;
    const first = await confirm({
      title: `Delete “${label}”?`,
      message:
        'First we check where this image is used. If it is still assigned to a product, homepage section or legal page you will be asked to confirm clearing those references.',
      confirmLabel: 'Check and delete',
      tone: 'danger',
    });
    if (!first.confirmed) return;
    try {
      await apiDelete(`/api/admin/media/${m.id}`);
      await refresh();
      toast.success(`“${label}” deleted.`);
    } catch (err) {
      if (err.inUse) {
        const usages = mediaUsageList(err.usages);
        const forced = await confirm({
          title: 'This image is still in use',
          message: 'Deleting it will clear every reference listed below and cannot be undone. Consider replacing the file instead if you only want a new version.',
          children: (
            <div className="usage-box">
              <p className="usage-box__title">
                <AlertTriangle size={15} aria-hidden="true" /> Used in {usages.length} place{usages.length === 1 ? '' : 's'}
              </p>
              <ul className="usage-list">
                {usages.map((u, i) => (
                  <li key={i}>{u}</li>
                ))}
              </ul>
            </div>
          ),
          confirmLabel: 'Delete and clear references',
          cancelLabel: 'Keep image',
          tone: 'danger',
        });
        if (!forced.confirmed) return;
        try {
          await apiDelete(`/api/admin/media/${m.id}?force=1`);
          await refresh();
          toast.success(`“${label}” deleted and its references were cleared.`);
        } catch (forceErr) {
          toast.error(forceErr.message || 'The image could not be deleted.');
        }
      } else {
        toast.error(err.message || 'The image could not be deleted.');
      }
    }
  };

  const bundled = media.filter((m) => m.storage === 'static').length;

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Library"
        title="Media Library"
        description="Every image used by the website. Uploads are converted to WebP automatically, stored server-side, and served with cache-busting URLs."
        actions={
          <>
            <Button variant="outline" onClick={refresh} loading={loading}>
              <RefreshCw size={15} aria-hidden="true" /> Refresh
            </Button>
            <Button variant="primary" onClick={() => fileInputRef.current?.click()} loading={uploading.active}>
              <Upload size={16} aria-hidden="true" /> Upload images
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPT}
              multiple
              aria-label="Upload images to the Media Library"
              className="visually-hidden"
              onChange={(e) => {
                const files = e.target.files;
                uploadFiles(files);
                e.target.value = '';
              }}
            />
          </>
        }
      />

      {error ? (
        <Notice tone="danger" title="The Media Library could not be loaded.">
          {error} <Button variant="outline" size="sm" onClick={load}>Try again</Button>
        </Notice>
      ) : null}

      <div className="stat-grid stat-grid--compact">
        <div className="stat-card stat-card--static stat-card--mini">
          <p className="stat-card__label">Images stored</p>
          <p className="stat-card__value">{media.length}</p>
          <p className="stat-card__meta">{bundled} bundled with the site · {media.length - bundled} uploaded</p>
        </div>
        <div className="stat-card stat-card--static stat-card--mini">
          <p className="stat-card__label">Storage used</p>
          <p className="stat-card__value stat-card__value--sm">{formatBytes(totalBytes)}</p>
          <p className="stat-card__meta">Uploads are optimised in your browser and re-encoded on the server.</p>
        </div>
      </div>

      <div
        className={cx('dropzone', dragging && 'is-dragging', uploading.active && 'is-busy')}
        onDragEnter={onDragEnter}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <span className="dropzone__icon" aria-hidden="true">
          {uploading.active ? <Spinner label="" /> : <Upload size={22} />}
        </span>
        <div className="dropzone__text">
          {uploading.active ? (
            <>
              <strong>
                Uploading {uploading.current} of {uploading.total}…
              </strong>
              <span className="muted">Optimising “{uploading.name}” to WebP.</span>
            </>
          ) : (
            <>
              <strong>Drop images here to upload</strong>
              <span className="muted">or choose files — JPEG, PNG, WebP, GIF or AVIF. Large photos are resized and converted to WebP.</span>
            </>
          )}
        </div>
        <div className="dropzone__side">
          <Field label="Assign uploads to" htmlFor="upload-section">
            <Select id="upload-section" value={uploadSection} onChange={(e) => setUploadSection(e.target.value)} disabled={uploading.active}>
              {SECTION_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </div>

      <Notice tone="info" title="Using images on the website">
        Tag images with a section here to keep the library tidy, then choose them in <strong>Website Content</strong> (homepage and about images) or on a product in <strong>Products</strong>. An image can be used in several places; replacing its file updates every place at once.
      </Notice>

      <Card
        title={`${filtered.length} of ${media.length} image${media.length === 1 ? '' : 's'}`}
        subtitle="Search, filter and sort your library."
        actions={
          <div className="toolbar">
            <div className="search-box">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                className="input"
                placeholder="Search title, filename or alt text…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search media"
              />
            </div>
            <Select aria-label="Filter by section" value={sectionFilter} onChange={(e) => setSectionFilter(e.target.value)}>
              <option value="all">All sections</option>
              {sections.map((s) => (
                <option key={s} value={s}>
                  {s === '' ? 'Unassigned' : sectionLabel(s)}
                </option>
              ))}
            </Select>
            <Select aria-label="Sort media" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="name">Title A–Z</option>
              <option value="largest">Largest file</option>
            </Select>
          </div>
        }
      >
        {loading ? (
          <Spinner label="Loading Media Library…" />
        ) : media.length === 0 ? (
          <EmptyState icon={Images} title="No images yet">
            Upload your first images above. Every upload is optimised and stored durably with the CMS.
          </EmptyState>
        ) : filtered.length === 0 ? (
          <EmptyState icon={Search} title="No images match these filters">
            Try a different search or section, or clear the filters.
            <div className="empty-state__reset">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearch('');
                  setSectionFilter('all');
                }}
              >
                Clear filters
              </Button>
            </div>
          </EmptyState>
        ) : (
          <div className="media-grid">
            {filtered.map((m) => (
              <article key={m.id} className="media-card">
                <button type="button" className="media-card__img" onClick={() => setLightbox(m)} aria-label={`Preview ${m.title || m.filename}`}>
                  <img src={m.url} alt={m.alt || m.title || m.filename} loading="lazy" />
                  <span className="media-card__zoom">
                    <Eye size={15} aria-hidden="true" /> Preview
                  </span>
                </button>
                <div className="media-card__body">
                  <div className="media-card__title-row">
                    <h3 className="media-card__title" title={m.title || m.filename}>
                      {m.title || m.filename}
                    </h3>
                    <Badge tone={m.storage === 'db' ? 'info' : 'neutral'}>{m.storage === 'db' ? 'Uploaded' : 'Bundled'}</Badge>
                  </div>
                  <p className="media-card__meta">
                    {m.width} × {m.height} px · {formatBytes(m.size)}
                  </p>
                  <p className="media-card__meta media-card__meta--section">
                    <span className="badge badge--outline">{sectionLabel(m.section)}</span>
                  </p>
                  {m.alt ? (
                    <p className="media-card__alt" title={m.alt}>
                      Alt: {m.alt}
                    </p>
                  ) : (
                    <p className="media-card__alt media-card__alt--missing">No alt text yet — add a short description for accessibility.</p>
                  )}
                  <div className="media-card__footer">
                    <div className="media-card__actions">
                      <IconButton label={`Edit details for ${m.title || m.filename}`} onClick={() => openEdit(m)}>
                        <Edit3 size={16} />
                      </IconButton>
                      <label className={cx('icon-btn', replacingId === m.id && 'is-busy')} title="Replace image file" aria-label={`Replace image file for ${m.title || m.filename}`}>
                        <Replace size={16} aria-hidden="true" />
                        <input
                          type="file"
                          accept={ACCEPT}
                          className="visually-hidden"
                          disabled={replacingId === m.id}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (file) replaceFile(m, file);
                          }}
                        />
                      </label>
                      <IconButton label={`Delete ${m.title || m.filename}`} className="icon-btn--danger" onClick={() => remove(m)}>
                        <Trash2 size={16} />
                      </IconButton>
                    </div>
                    <span className="media-card__date">{formatDateTime(m.updatedAt || m.createdAt)}</span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </Card>

      {editing ? (
        <Modal
          title="Image details"
          subtitle={`${editing.width} × ${editing.height} px · ${formatBytes(editing.size)} · ${editing.storage === 'db' ? 'stored in the CMS database' : 'bundled static asset'}`}
          size="md"
          onClose={() => !saving && setEditing(null)}
        >
          <div className="edit-media-layout">
            <div className="edit-media-preview">
              <img key={editing.updatedAt} src={`${editing.url}`} alt={form.alt || form.title || editing.filename} />
              <label className={cx('btn btn--outline btn--sm', replacingId === editing.id && 'is-disabled')}>
                <Replace size={15} aria-hidden="true" />
                {replacingId === editing.id ? 'Replacing…' : 'Replace image file'}
                <input
                  type="file"
                  accept={ACCEPT}
                  className="visually-hidden"
                  disabled={replacingId === editing.id}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) replaceFile(editing, file);
                  }}
                />
              </label>
              <p className="field__hint">Replacing keeps the same image record and URL, so products, homepage sections and legal pages that use it show the new image immediately.</p>
            </div>
            <form id="media-edit-form" className="form-stack" onSubmit={saveEdit} noValidate>
              {formError ? <Notice tone="danger">{formError}</Notice> : null}
              <Field label="Title" error={errors.title} hint="Used to find the image in pickers and lists." required>
                <TextInput value={form.title} maxLength={160} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
              </Field>
              <Field label="Filename" error={errors.filename} hint="Lower-case, ends in .webp. Changing it does not change the image URL." required>
                <TextInput value={form.filename} maxLength={120} onChange={(e) => setForm((f) => ({ ...f, filename: e.target.value }))} />
              </Field>
              <Field label="Alt text" error={errors.alt} hint="Describe the image for visitors who cannot see it. Leave empty only for purely decorative images.">
                <TextArea rows={2} maxLength={300} value={form.alt} onChange={(e) => setForm((f) => ({ ...f, alt: e.target.value }))} />
              </Field>
              <Field label="Suggested section" error={errors.section} hint="A tag for organising the library and assigning images to website areas.">
                <Select value={form.section} onChange={(e) => setForm((f) => ({ ...f, section: e.target.value }))}>
                  {sections.map((s) => (
                    <option key={s} value={s}>
                      {s === '' ? 'Unassigned / general' : sectionLabel(s)}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="modal__foot modal__foot--inline">
                <Button variant="ghost" onClick={() => setEditing(null)} disabled={saving}>
                  Cancel
                </Button>
                <Button variant="primary" type="submit" loading={saving}>
                  Save details
                </Button>
              </div>
            </form>
          </div>
        </Modal>
      ) : null}

      {lightbox ? (
        <Modal
          title={lightbox.title || lightbox.filename}
          subtitle={`${lightbox.width} × ${lightbox.height} px · ${formatBytes(lightbox.size)} · ${sectionLabel(lightbox.section)}`}
          size="lg"
          onClose={() => setLightbox(null)}
        >
          <div className="lightbox">
            <img src={lightbox.url} alt={lightbox.alt || lightbox.title || lightbox.filename} />
            <dl className="kv kv--single">
              <div>
                <dt>Filename</dt>
                <dd className="mono">{lightbox.filename}</dd>
              </div>
              <div>
                <dt>Alt text</dt>
                <dd>{lightbox.alt || <span className="muted">Not set</span>}</dd>
              </div>
              <div>
                <dt>Storage</dt>
                <dd>{lightbox.storage === 'db' ? 'Uploaded — stored in the CMS database' : 'Bundled static asset'}</dd>
              </div>
              <div>
                <dt>Uploaded / created</dt>
                <dd>{formatDateTime(lightbox.createdAt)}</dd>
              </div>
            </dl>
            <div className="form-actions form-actions--end">
              <Button
                variant="outline"
                onClick={() => {
                  const current = lightbox;
                  setLightbox(null);
                  openEdit(current);
                }}
              >
                <Edit3 size={15} aria-hidden="true" /> Edit details
              </Button>
              <Button variant="primary" onClick={() => setLightbox(null)}>
                Close
              </Button>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
