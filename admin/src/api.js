let csrfToken = '';
let unauthorizedHandler = null;

export function setCsrfToken(token) {
  csrfToken = token || '';
}

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

export class ApiError extends Error {
  constructor(message, info = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = info.status || 0;
    this.fields = info.fields || null;
    this.usages = info.usages || null;
    this.inUse = Boolean(info.inUse);
    this.code = info.code || '';
    this.body = info.body || null;
  }
}

export async function api(method, path, { json, form, signal } = {}) {
  const headers = {};
  const upper = method.toUpperCase();
  if (csrfToken && upper !== 'GET' && upper !== 'HEAD') headers['X-CSRF-Token'] = csrfToken;
  let body;
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (form) {
    body = form;
  }
  let res;
  try {
    res = await fetch(path, { method: upper, headers, body, credentials: 'same-origin', signal });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError('Could not reach the server. Check your connection and try again.');
  }
  const contentType = res.headers.get('content-type') || '';
  let data = null;
  if (contentType.includes('json')) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    if (res.status === 401 && data?.code === 'UNAUTHENTICATED' && unauthorizedHandler) unauthorizedHandler();
    throw new ApiError(data?.error || `The request could not be completed (${res.status}).`, {
      status: res.status,
      fields: data?.fields || null,
      usages: data?.usages || null,
      inUse: Boolean(data?.inUse),
      code: data?.code || '',
      body: data,
    });
  }
  return data;
}

export const apiGet = (path, options) => api('GET', path, options);
export const apiPost = (path, json, options) => api('POST', path, { ...options, json });
export const apiPut = (path, json, options) => api('PUT', path, { ...options, json });
export const apiDelete = (path, options) => api('DELETE', path, options);
export const apiForm = (path, form, method = 'POST') => api(method, path, { form });

export async function apiBlob(path) {
  const res = await fetch(path, { credentials: 'same-origin' });
  if (!res.ok) {
    let message = `Download failed (${res.status}).`;
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      /* ignore */
    }
    if (res.status === 401 && unauthorizedHandler) unauthorizedHandler();
    throw new ApiError(message, { status: res.status });
  }
  return res.blob();
}
