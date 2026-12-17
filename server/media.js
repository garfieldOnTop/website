import { randomBytes, randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { all, getDb, one } from './db.js';
import { mediaUrl } from './content.js';
import { cleanSingleLine, cleanText, slugify } from './sanitize.js';

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // server limit; client compresses below Vercel's 4.5 MB body limit
export const MAX_FILE_BYTES = 3.5 * 1024 * 1024; // safety documents (must pass Vercel request size limits)
const ALLOWED_INPUT_FORMATS = new Set(['jpeg', 'jpg', 'png', 'webp', 'gif', 'avif', 'tiff', 'heif']);
const ALLOWED_OUTPUT_MIME = 'image/webp';

export class UploadError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function assertLooksLikeImage(buffer) {
  if (!buffer || buffer.length < 12) throw new UploadError('The uploaded file is empty or too small.');
  const sig = buffer.subarray(0, 12);
  const isJpeg = sig[0] === 0xff && sig[1] === 0xd8 && sig[2] === 0xff;
  const isPng = sig[0] === 0x89 && sig[1] === 0x50 && sig[2] === 0x4e && sig[3] === 0x47;
  const isWebp = sig.subarray(0, 4).toString('ascii') === 'RIFF' && sig.subarray(8, 12).toString('ascii') === 'WEBP';
  const isGif = sig.subarray(0, 3).toString('ascii') === 'GIF';
  const isIsoBmff = sig.subarray(4, 8).toString('ascii') === 'ftyp';
  if (!isJpeg && !isPng && !isWebp && !isGif && !isIsoBmff) {
    throw new UploadError('Only JPEG, PNG, WebP, GIF, AVIF or HEIC images can be uploaded.');
  }
}

/** Validates, resizes and converts an uploaded image to optimised WebP. */
export async function processImage(input) {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (!buffer.length) throw new UploadError('The uploaded file is empty.');
  if (buffer.length > MAX_IMAGE_BYTES) throw new UploadError('Image is larger than 8 MB.', 413);
  assertLooksLikeImage(buffer);
  let meta;
  try {
    meta = await sharp(buffer, { limitInputPixels: 50_000_000, failOn: 'error' }).metadata();
  } catch {
    throw new UploadError('The file could not be read as a valid image.');
  }
  if (!ALLOWED_INPUT_FORMATS.has(String(meta.format || '').toLowerCase())) {
    throw new UploadError('Unsupported image format.');
  }
  if (meta.format === 'svg') throw new UploadError('SVG uploads are not allowed.');
  if ((meta.width || 0) < 1 || (meta.height || 0) < 1) throw new UploadError('The image has no readable dimensions.');

  let pipeline;
  try {
    pipeline = sharp(buffer, { limitInputPixels: 50_000_000, failOn: 'error', animated: false })
      .rotate()
      .resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82, effort: 4 });
    const output = await pipeline.toBuffer({ resolveWithObject: true });
    return {
      buffer: output.data,
      mime: ALLOWED_OUTPUT_MIME,
      width: output.info.width,
      height: output.info.height,
      size: output.data.length,
    };
  } catch {
    throw new UploadError('The image could not be processed. Try a different file.');
  }
}

function safeFilename(originalName, fallback = 'image') {
  const base = String(originalName || '').replace(/\.[^.]+$/, '');
  const slug = slugify(base, fallback).slice(0, 48) || fallback;
  return `${slug}-${randomBytes(4).toString('hex')}.webp`;
}

export async function createMedia({ buffer, originalName = '', title = '', alt = '', section = '' }) {
  const processed = await processImage(buffer);
  const id = randomUUID();
  const now = new Date().toISOString();
  const filename = safeFilename(originalName);
  const db = await getDb();
  await db.query(
    `INSERT INTO media (id, filename, original_name, title, alt, section, mime, width, height, size, storage, url, data, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'db',NULL,$11,$12,$12)`,
    [
      id,
      filename,
      cleanSingleLine(originalName, 160),
      cleanSingleLine(title, 160) || filename.replace(/\.webp$/i, '').replace(/-[0-9a-f]{8}$/i, '').replaceAll('-', ' '),
      cleanSingleLine(alt, 300),
      cleanSingleLine(section, 40),
      processed.mime,
      processed.width,
      processed.height,
      processed.size,
      processed.buffer,
      now,
    ]
  );
  const row = await one(`SELECT id, filename, original_name, title, alt, section, mime, width, height, size, storage, url, created_at, updated_at FROM media WHERE id = $1`, [id]);
  return shapeMedia(row);
}

export async function replaceMediaFile(id, buffer) {
  const existing = await one(`SELECT id, filename FROM media WHERE id = $1`, [id]);
  if (!existing) throw new UploadError('Image not found.', 404);
  const processed = await processImage(buffer);
  const now = new Date().toISOString();
  await (await getDb()).query(
    `UPDATE media SET data = $2, storage = 'db', url = NULL, mime = $3, width = $4, height = $5, size = $6, updated_at = $7 WHERE id = $1`,
    [id, processed.buffer, processed.mime, processed.width, processed.height, processed.size, now]
  );
  const row = await one(`SELECT id, filename, original_name, title, alt, section, mime, width, height, size, storage, url, created_at, updated_at FROM media WHERE id = $1`, [id]);
  return shapeMedia(row);
}

export function shapeMedia(row) {
  if (!row) return null;
  return {
    id: row.id,
    filename: row.filename,
    originalName: row.original_name || '',
    title: row.title || '',
    alt: row.alt || '',
    section: row.section || '',
    mime: row.mime,
    width: Number(row.width) || 0,
    height: Number(row.height) || 0,
    size: Number(row.size) || 0,
    storage: row.storage,
    url: mediaUrl(row),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function getMediaRow(id) {
  return one(`SELECT * FROM media WHERE id = $1`, [id]);
}

export async function listMedia() {
  const rows = await all(`SELECT id, filename, original_name, title, alt, section, mime, width, height, size, storage, url, created_at, updated_at FROM media ORDER BY created_at DESC`);
  return rows.map(shapeMedia);
}

/** Validates an uploaded safety document or label design (PDF or raster image). */
export function validateSafetyFile(buffer, originalName = '', mime = '') {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  if (!buf.length) throw new UploadError('The file is empty.');
  if (buf.length > MAX_FILE_BYTES) throw new UploadError('File is larger than 3.5 MB.', 413);
  const name = cleanSingleLine(originalName, 160) || 'document';
  const ext = (name.match(/\.([A-Za-z0-9]+)$/)?.[1] || '').toLowerCase();
  if (buf.subarray(0, 5).toString('ascii') === '%PDF-') {
    return { buffer: buf, mime: 'application/pdf', filename: name.replace(/[^\w.\- ()]/g, '_') };
  }
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isWebp = buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  if ((isPng || isJpeg || isWebp) && ['png', 'jpg', 'jpeg', 'webp', ''].includes(ext)) {
    const outMime = isPng ? 'image/png' : isJpeg ? 'image/jpeg' : 'image/webp';
    return { buffer: buf, mime: outMime, filename: name.replace(/[^\w.\- ()]/g, '_') };
  }
  throw new UploadError('Only PDF, PNG, JPEG or WebP files are accepted for safety documents and labels.');
}

export async function saveSafetyFile({ buffer, originalName, mime }) {
  const valid = validateSafetyFile(buffer, originalName, mime);
  const id = randomUUID();
  await (await getDb()).query(
    `INSERT INTO safety_files (id, filename, original_name, mime, size, data, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [id, valid.filename, cleanSingleLine(originalName, 160), valid.mime, valid.buffer.length, valid.buffer, new Date().toISOString()]
  );
  return { id, filename: valid.filename, mime: valid.mime, size: valid.buffer.length };
}

export async function getSafetyFile(id) {
  return one(`SELECT id, filename, original_name, mime, size, data, created_at FROM safety_files WHERE id = $1`, [id]);
}
