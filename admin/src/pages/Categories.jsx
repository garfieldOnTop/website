import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Edit3, FolderTree, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { apiDelete, apiGet, apiPost, apiPut } from '../api.js';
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
  Spinner,
  TextArea,
  TextInput,
  useConfirm,
  useToast,
} from '../ui.jsx';
import { formatDateTime } from '../utils.js';

const EMPTY = { name: '', description: '', sort: '' };

export default function Categories() {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null); // { id?, ...fields }
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const toast = useToast();
  const confirm = useConfirm();

  const load = useCallback(async () => {
    setError('');
    try {
      const data = await apiGet('/api/admin/categories');
      setCategories(data.categories || []);
    } catch (err) {
      setError(err.message || 'Categories could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const totalProducts = useMemo(() => categories.reduce((sum, c) => sum + (c.productCount || 0), 0), [categories]);

  const openCreate = () => {
    const nextSort = categories.length ? Math.max(...categories.map((c) => c.sort || 0)) + 1 : 1;
    setForm({ name: '', description: '', sort: String(nextSort) });
    setEditing({ id: null });
    setErrors({});
    setFormError('');
  };

  const openEdit = (cat) => {
    setForm({ name: cat.name, description: cat.description || '', sort: String(cat.sort) });
    setEditing({ id: cat.id, name: cat.name });
    setErrors({});
    setFormError('');
  };

  const close = () => {
    setEditing(null);
    setErrors({});
    setFormError('');
  };

  const save = async (event) => {
    event.preventDefault();
    const next = {};
    if (!form.name.trim()) next.name = 'Category name is required.';
    if (form.sort !== '' && (!/^\d+$/.test(String(form.sort).trim()) || Number(form.sort) > 100000)) next.sort = 'Sort order must be a whole number between 0 and 100000.';
    setErrors(next);
    if (Object.keys(next).length) return;
    setSaving(true);
    setFormError('');
    const body = {
      name: form.name.trim(),
      description: form.description.trim(),
      sort: form.sort === '' ? null : Number(form.sort),
    };
    try {
      if (editing.id) {
        await apiPut(`/api/admin/categories/${editing.id}`, body);
        toast.success(`Category “${body.name}” updated.`);
      } else {
        await apiPost('/api/admin/categories', body);
        toast.success(`Category “${body.name}” created.`);
      }
      close();
      await load();
    } catch (err) {
      setFormError(err.message || 'The category could not be saved.');
      if (err.fields) setErrors(err.fields);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (cat) => {
    const ok = await confirm({
      title: `Delete “${cat.name}”?`,
      message:
        cat.productCount > 0
          ? `This category still has ${cat.productCount} product${cat.productCount === 1 ? '' : 's'}. Move ${cat.productCount === 1 ? 'it' : 'them'} to another category first.`
          : 'Products in this category would lose their category. This cannot be undone.',
      confirmLabel: 'Delete category',
      tone: 'danger',
    });
    if (!ok.confirmed) return;
    try {
      await apiDelete(`/api/admin/categories/${cat.id}`);
      setCategories((list) => list.filter((c) => c.id !== cat.id));
      toast.success(`Category “${cat.name}” deleted.`);
    } catch (err) {
      await confirm({
        title: 'Category is still in use',
        message: err.message || 'Move its products to another category before deleting it.',
        confirmLabel: 'OK',
        cancelLabel: 'Close',
      });
      load();
    }
  };

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Catalogue"
        title="Categories"
        description="How the shop is organised. Changes appear on the public website as soon as they are saved."
        actions={
          <>
            <Button variant="outline" onClick={load} loading={loading}>
              <RefreshCw size={15} aria-hidden="true" /> Refresh
            </Button>
            <Button variant="primary" onClick={openCreate}>
              <Plus size={16} aria-hidden="true" /> New category
            </Button>
          </>
        }
      />

      {error ? (
        <Notice tone="danger" title="Categories could not be loaded.">
          {error} <Button variant="outline" size="sm" onClick={load}>Try again</Button>
        </Notice>
      ) : null}

      <Card
        title={`${categories.length} categor${categories.length === 1 ? 'y' : 'ies'}`}
        subtitle={`${totalProducts} product${totalProducts === 1 ? '' : 's'} assigned across the catalogue. Lower sort numbers appear first.`}
        padded={false}
      >
        {loading ? (
          <Spinner label="Loading categories…" />
        ) : categories.length === 0 ? (
          <EmptyState
            icon={FolderTree}
            title="No categories yet"
            action={
              <Button variant="primary" onClick={openCreate}>
                <Plus size={16} aria-hidden="true" /> Create the first category
              </Button>
            }
          >
            Categories group products on the shop page, like Candles, Flowers or Gift Sets.
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th style={{ width: 80 }}>Order</th>
                  <th>Name</th>
                  <th>Description</th>
                  <th>Products</th>
                  <th>Updated</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {categories.map((cat) => (
                  <tr key={cat.id}>
                    <td>
                      <span className="sort-pill">{cat.sort}</span>
                    </td>
                    <td>
                      <strong>{cat.name}</strong>
                      <div className="mono muted small">/{cat.slug}</div>
                    </td>
                    <td className="cell-wrap">{cat.description || <span className="muted">No description</span>}</td>
                    <td>
                      <Badge tone={cat.productCount ? 'info' : 'neutral'}>
                        {cat.productCount} product{cat.productCount === 1 ? '' : 's'}
                      </Badge>
                    </td>
                    <td className="nowrap muted small">{formatDateTime(cat.updatedAt)}</td>
                    <td className="table__actions">
                      <IconButton label={`Edit ${cat.name}`} onClick={() => openEdit(cat)}>
                        <Edit3 size={16} />
                      </IconButton>
                      <IconButton label={`Delete ${cat.name}`} className="icon-btn--danger" onClick={() => remove(cat)}>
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

      {editing ? (
        <Modal
          title={editing.id ? `Edit “${editing.name}”` : 'New category'}
          subtitle="Renaming a category updates it everywhere on the website. Its URL slug stays the same so existing links keep working."
          size="sm"
          onClose={close}
          footer={
            <>
              <Button variant="ghost" onClick={close} disabled={saving}>
                Cancel
              </Button>
              <Button variant="primary" type="submit" form="category-form" loading={saving}>
                {editing.id ? 'Save changes' : 'Create category'}
              </Button>
            </>
          }
        >
          <form id="category-form" className="form-stack" onSubmit={save} noValidate>
            {formError ? <Notice tone="danger">{formError}</Notice> : null}
            <Field label="Category name" error={errors.name} required>
              <TextInput
                value={form.name}
                maxLength={80}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Seasonal Collections"
                autoFocus
              />
            </Field>
            <Field label="Short description" error={errors.description} hint="Optional. Shown under the category heading on the shop page.">
              <TextArea
                rows={3}
                maxLength={400}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              />
            </Field>
            <Field label="Sort order" error={errors.sort} hint="Lower numbers come first. Leave as suggested to place it at the end.">
              <TextInput
                type="number"
                min="0"
                max="100000"
                step="1"
                value={form.sort}
                onChange={(e) => setForm((f) => ({ ...f, sort: e.target.value }))}
              />
            </Field>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
