import { apiBlob } from './api.js';

const eur = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2 });

export function formatMoney(cents) {
  const value = Number(cents);
  return eur.format((Number.isFinite(value) ? value : 0) / 100);
}

export function centsToInput(cents) {
  if (cents === null || cents === undefined || cents === '') return '';
  const n = Number(cents);
  if (!Number.isFinite(n)) return '';
  return (n / 100).toFixed(2);
}

export function parseMoney(value) {
  if (value === null || value === undefined) return { ok: true, cents: null };
  const text = String(value).trim().replace(/\s/g, '').replace(',', '.');
  if (!text) return { ok: true, cents: null };
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return { ok: false };
  const n = Number(text);
  if (!Number.isFinite(n)) return { ok: false };
  return { ok: true, cents: Math.round(n * 100) };
}

export function parseWholeNumber(value) {
  const text = String(value ?? '').trim();
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d);
}

export function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
}

export function toDatetimeLocal(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromDatetimeLocal(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

export function cx(...values) {
  return values.filter(Boolean).join(' ');
}

export function deepEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function clone(value) {
  return value === undefined ? value : JSON.parse(JSON.stringify(value));
}

export function formatPercent(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0%';
  return `${Math.round(n * 10) / 10}%`;
}

/** Downscale and convert an image to WebP in the browser before uploading. */
export async function compressImage(file, { maxDimension = 2200, maxBytes = 2_400_000 } = {}) {
  if (!file) throw new Error('Choose an image file.');
  if (!/^image\//i.test(file.type || '')) {
    if (!/\.(jpe?g|png|webp|gif|avif|heic|heif|bmp|tiff?)$/i.test(file.name || '')) {
      throw new Error('Choose an image file (JPEG, PNG, WebP, GIF or AVIF).');
    }
  }
  if ((file.type || '').toLowerCase() === 'image/svg+xml' || /\.svg$/i.test(file.name || '')) {
    throw new Error('SVG files are not allowed. Use a photo or a raster image.');
  }
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    bitmap = await new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('The file could not be read as an image.'));
      };
      img.src = url;
    });
  }
  const srcW = bitmap.width || bitmap.naturalWidth || 0;
  const srcH = bitmap.height || bitmap.naturalHeight || 0;
  if (!srcW || !srcH) throw new Error('The image has no readable dimensions.');
  let scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
  const baseName = String(file.name || 'image').replace(/\.[^.]+$/, '') || 'image';
  let lastBlob = null;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const w = Math.max(1, Math.round(srcW * scale));
    const h = Math.max(1, Math.round(srcH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, w, h);
    const quality = Math.max(0.5, 0.86 - attempt * 0.09);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', quality));
    if (!blob) throw new Error('Your browser could not prepare this image. Try a JPEG or PNG file.');
    lastBlob = blob;
    if (blob.size <= maxBytes) return new File([blob], `${baseName}.webp`, { type: 'image/webp' });
    scale *= 0.78;
  }
  if (lastBlob && lastBlob.type === 'image/webp') return new File([lastBlob], `${baseName}.webp`, { type: 'image/webp' });
  throw new Error('The image is still too large after optimisation. Try a smaller file.');
}

export async function downloadFile(path, fallbackName) {
  const blob = await apiBlob(path);
  let name = fallbackName || 'download';
  const disposition = '';
  void disposition;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function mediaUsageList(usages) {
  if (!Array.isArray(usages) || !usages.length) return [];
  return usages.map((u) => (typeof u === 'string' ? u : u.label || u.description || u.type || JSON.stringify(u)));
}

export function priceSourceLabel(source) {
  const map = { seed: 'Initial', create: 'Created', change: 'Price change', daily: 'Daily snapshot' };
  return map[source] || source || 'Change';
}
