import { local } from './store.js';
import { showToast } from './ui.js';

const CONSENT_KEY = 'ma:consent:v1';
const CONSENT_VERSION = 1;

const env = import.meta.env;

const gpcEnabled = () => {
  if (typeof navigator === 'undefined') return false;
  return navigator.globalPrivacyControl === true || navigator.doNotTrack === '1';
};

const readConsent = () => {
  const value = local.get(CONSENT_KEY, null);
  if (!value || typeof value !== 'object') return null;
  if (value.version !== CONSENT_VERSION) return null;

  const updated = Date.parse(value.updated || '');
  const twelveMonths = 365 * 24 * 60 * 60 * 1000;
  if (!Number.isFinite(updated) || Date.now() - updated > twelveMonths) return null;

  return value;
};

const banner = () => document.querySelector('[data-cookie-banner]');

const analyticsAllowed = () => {
  if (gpcEnabled()) return false;
  const consent = readConsent();
  return Boolean(consent && consent.analytics === true);
};

let analyticsLoaded = false;

function loadAnalytics() {
  if (analyticsLoaded || !analyticsAllowed()) return;

  const domain = env.VITE_ANALYTICS_DOMAIN;
  if (!domain) return;

  const src = env.VITE_ANALYTICS_SCRIPT || 'https://plausible.io/js/script.js';

  // Plausible exposes a queue so events fired before the script arrives are kept.
  window.plausible =
    window.plausible ||
    function plausibleQueue() {
      window.plausible.q = window.plausible.q || [];
      window.plausible.q.push(arguments);
    };

  const script = document.createElement('script');
  script.defer = true;
  script.src = src;
  script.dataset.domain = domain;
  document.head.appendChild(script);

  analyticsLoaded = true;
}

export function track(name, props = {}) {
  if (!analyticsAllowed() || typeof window.plausible !== 'function') return;
  window.plausible(name, { props });
}

function hideBanner() {
  const el = banner();
  if (!el) return;
  el.hidden = true;
}

function showBanner() {
  const el = banner();
  if (!el) return;
  el.hidden = false;
  const first = el.querySelector('[data-consent]');
  if (first) first.focus({ preventScroll: true });
}

function setConsent(kind) {
  const analytics = kind === 'all' && !gpcEnabled();
  local.set(CONSENT_KEY, {
    analytics,
    essential: true,
    version: CONSENT_VERSION,
    updated: new Date().toISOString(),
  });
  hideBanner();

  if (analytics) {
    loadAnalytics();
    showToast('Thank you — analytics is on, and nothing else is tracked.');
  } else {
    showToast('Saved. Only the essentials are stored.');
  }

  document.dispatchEvent(new CustomEvent('ma:consent', { detail: { analytics } }));
}

export function initConsent() {
  const el = banner();
  if (!el) return;

  // Global Privacy Control is a binding opt-out. Honour it silently.
  if (gpcEnabled()) {
    hideBanner();
    document.addEventListener('click', (event) => {
      if (event.target.closest('[data-open-consent]')) {
        showToast('Your browser sends a Global Privacy Control signal, so analytics stays off.');
      }
    });
    return;
  }

  const consent = readConsent();
  if (!consent) {
    // Give the page a beat to paint before the banner slides in.
    window.setTimeout(() => {
      el.hidden = false;
    }, 900);
  } else if (consent.analytics) {
    loadAnalytics();
  }

  el.addEventListener('click', (event) => {
    const button = event.target.closest('[data-consent]');
    if (!button) return;
    setConsent(button.dataset.consent);
  });

  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-open-consent]')) {
      event.preventDefault();
      el.hidden = false;
      const first = el.querySelector('[data-consent]');
      if (first) first.focus({ preventScroll: true });
    }
  });

  // Keep tabs in sync when a visitor changes their mind elsewhere.
  window.addEventListener('storage', (event) => {
    if (event.key !== CONSENT_KEY) return;
    if (readConsent()?.analytics) loadAnalytics();
  });
}

export { analyticsAllowed };
