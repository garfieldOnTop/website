/**
 * Force HTTPS everywhere except local development. Hosts such as GitHub Pages
 * already redirect, but this also protects preview URLs and any host that
 * serves both schemes.
 */
export function initHttps() {
  if (typeof window === 'undefined') return;
  if (window.location.protocol !== 'http:') return;

  const { hostname, port, pathname, search, hash } = window.location;
  const isLocal =
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '[::1]' ||
    /\.local$/.test(hostname);

  if (isLocal) return;

  window.location.replace(`https://${hostname}${port ? `:${port}` : ''}${pathname}${search}${hash}`);
}
