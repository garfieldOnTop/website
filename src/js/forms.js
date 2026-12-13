import { session, local } from './store.js';
import { escapeHtml, showToast } from './ui.js';
import { track } from './analytics.js';

const RATE_KEY = 'ma:form-rate:v1';
const RATE_WINDOW = 60 * 60 * 1000;
const RATE_MAX = 4;
const MIN_FILL_TIME = 2500;
const CHECKOUT_KEY = 'ma:checkout:v1';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const messages = {
  name: 'Please tell us your name, at least 2 characters.',
  email: 'Enter an email address like you@example.com.',
  topic: 'Choose a topic so we can send your note to the right person.',
  message: 'A few more words, please — at least 10 characters.',
  consent: 'Please accept the privacy policy so we can reply.',
  required: 'This field is required.',
};

const formKind = (form) => (form.hasAttribute('data-newsletter') ? 'newsletter' : 'contact');

function statusElement(form) {
  return form.querySelector('[data-status]');
}

function setStatus(form, message, type = '') {
  const el = statusElement(form);
  if (!el) return;
  el.textContent = message;
  el.classList.toggle('is-success', type === 'success');
  el.classList.toggle('is-error', type === 'error');
}

function fieldWrap(input) {
  return input.closest('.field');
}

function errorElement(input) {
  const form = input.form;
  if (!form) return null;
  return form.querySelector(`[data-error-for="${input.name}"]`);
}

function setError(input, message) {
  const wrap = fieldWrap(input);
  const error = errorElement(input);
  const invalid = Boolean(message);

  if (wrap) wrap.dataset.invalid = String(invalid);
  input.setAttribute('aria-invalid', String(invalid));

  if (error) error.textContent = message || '';
}

function clearError(input) {
  setError(input, '');
}

function labelFor(input) {
  if (!input.id) return input.name;
  const label = document.querySelector(`label[for="${input.id}"]`);
  return label ? label.textContent.replace(/\s+/g, ' ').trim() : input.name;
}

function validate(input) {
  const value = input.type === 'checkbox' ? input.checked : input.value.trim();
  const required = input.required;
  const name = input.name;

  if (input.type === 'checkbox') {
    if (required && !value) return messages.consent;
    return '';
  }

  if (required && !value) {
    return messages[name] || messages.required;
  }

  if (!value) return '';

  if (name === 'email' || input.type === 'email') {
    if (!emailPattern.test(value)) return messages.email;
  }

  if (name === 'name' && value.length < 2) return messages.name;
  if (name === 'message' && value.length < 10) return messages.message;
  if (name === 'topic' && !value) return messages.topic;

  const min = Number.parseInt(input.getAttribute('minlength') || '', 10);
  if (Number.isFinite(min) && value.length < min) {
    return messages[name] || `Please use at least ${min} characters.`;
  }

  const max = Number.parseInt(input.getAttribute('maxlength') || '', 10);
  if (Number.isFinite(max) && value.length > max) {
    return `Please keep this under ${max} characters.`;
  }

  return '';
}

function validateForm(form) {
  const invalid = [];

  form.querySelectorAll('input, select, textarea').forEach((input) => {
    if (input.disabled || input.type === 'hidden' || input.closest('.hp')) return;
    const message = validate(input);
    setError(input, message);
    if (message) invalid.push({ input, message });
  });

  return invalid;
}

function renderSummary(form, invalid) {
  const summary = form.querySelector('[data-form-summary]');
  const list = form.querySelector('[data-form-summary-list]');
  if (!summary || !list) return;

  if (!invalid.length) {
    summary.hidden = true;
    list.innerHTML = '';
    return;
  }

  list.innerHTML = invalid
    .map(
      ({ input, message }) =>
        `<li><a href="#${input.id}">${escapeHtml(labelFor(input))}: ${escapeHtml(message)}</a></li>`
    )
    .join('');
  summary.hidden = false;

  list.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      const target = document.querySelector(link.getAttribute('href'));
      target?.focus();
      target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  });
}

function recentSubmissions() {
  const stored = local.get(RATE_KEY, []);
  if (!Array.isArray(stored)) return [];
  const now = Date.now();
  return stored.filter((time) => typeof time === 'number' && now - time < RATE_WINDOW);
}

function recordSubmission() {
  const recent = recentSubmissions();
  recent.push(Date.now());
  local.set(RATE_KEY, recent);
}

function undoSubmission() {
  const recent = recentSubmissions();
  recent.pop();
  local.set(RATE_KEY, recent);
}

function setLoading(form, loading) {
  const button = form.querySelector('[type="submit"]');
  if (!button) return;

  if (loading) {
    button.dataset.originalLabel = button.textContent;
    button.textContent = 'Sending…';
    button.disabled = true;
  } else {
    button.textContent = button.dataset.originalLabel || button.textContent;
    button.disabled = false;
  }
}

function prefillContact(form) {
  if (formKind(form) !== 'contact') return;

  const params = new URLSearchParams(window.location.search);
  const topic = params.get('topic');
  const select = form.querySelector('[name="topic"]');
  if (topic && select) {
    const match = [...select.options].find((option) => option.value === topic);
    if (match) select.value = topic;
  }

  const checkout = session.get(CHECKOUT_KEY, null);
  if (checkout && Array.isArray(checkout.items) && Date.now() - (checkout.createdAt || 0) < 2 * 60 * 60 * 1000) {
    const textarea = form.querySelector('[name="message"]');
    if (textarea && !textarea.value) {
      textarea.value = `I'd like to order:\n${checkout.items.map((line) => `· ${line}`).join('\n')}\n\nPlease send me a payment link and confirm delivery.`;
      form.dataset.fromCheckout = 'true';
      if (select && !select.value) select.value = 'order';
    }
  }
}

function finishContact(form, { mailto = false } = {}) {
  if (form.dataset.fromCheckout === 'true') {
    session.remove(CHECKOUT_KEY);
    delete form.dataset.fromCheckout;
  }

  if (mailto) {
    setStatus(
      form,
      'Your email app should open with the message ready. Send it and we’ll reply within one working day.',
      'success'
    );
    return;
  }

  setStatus(form, 'Thank you — your note is on its way. We reply within one working day.', 'success');
  form.reset();
  showToast('Message sent — thank you.');
}

function finishNewsletter(form, { mailto = false } = {}) {
  if (mailto) {
    setStatus(
      form,
      'Your email app should open with the signup ready. Send it and we’ll add you to the list.',
      'success'
    );
    return;
  }

  setStatus(form, 'You’re on the list. Look out for a note every other Sunday.', 'success');
  form.reset();
  showToast('Welcome to the list.');
}

function mailtoFor(form, kind) {
  const data = new FormData(form);
  const email = String(data.get('email') || '').trim();
  const subject =
    kind === 'newsletter'
      ? 'Newsletter signup — MercyAmoure'
      : `Website enquiry${data.get('topic') ? ` — ${data.get('topic')}` : ''}`;

  const lines =
    kind === 'newsletter'
      ? [`Please add ${email} to the MercyAmoure letter.`, '', 'Sent from mercyamoure.com']
      : [
          `Name: ${data.get('name') || ''}`,
          `Email: ${email}`,
          `Topic: ${data.get('topic') || ''}`,
          data.get('order') ? `Order number: ${data.get('order')}` : '',
          '',
          String(data.get('message') || ''),
        ].filter((line) => line !== '');

  const url = new URL('mailto:hello@mercyamoure.com');
  url.searchParams.set('subject', subject);
  url.searchParams.set('body', lines.join('\n'));
  window.location.href = url.href;
}

async function deliver(form, kind) {
  const endpoint = import.meta.env.VITE_FORM_ENDPOINT;

  if (!endpoint) {
    mailtoFor(form, kind);
    if (kind === 'newsletter') finishNewsletter(form, { mailto: true });
    else finishContact(form, { mailto: true });
    return;
  }

  const data = new FormData(form);
  const payload = {
    form: kind,
    page: window.location.pathname,
    submittedAt: new Date().toISOString(),
  };

  data.forEach((value, key) => {
    if (key === 'company') return;
    payload[key] = typeof value === 'string' ? value.trim() : value;
  });
  payload.consent = data.get('consent') ? 'yes' : 'no';

  setLoading(form, true);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) throw new Error(`Form endpoint returned ${response.status}`);

    undoSubmission();
    if (kind === 'newsletter') {
      track('newsletter_signup');
      finishNewsletter(form);
    } else {
      track('contact_submit', { topic: payload.topic || 'other' });
      finishContact(form);
    }
  } catch {
    setStatus(
      form,
      'Something went wrong sending that. Please try again, or email hello@mercyamoure.com.',
      'error'
    );
  } finally {
    setLoading(form, false);
  }
}

export function initForms() {
  document.querySelectorAll('[data-contact-form], [data-newsletter]').forEach((form) => {
    const kind = formKind(form);
    form.dataset.loadedAt = String(Date.now());
    prefillContact(form);

    form.addEventListener('input', (event) => {
      const input = event.target.closest('input, select, textarea');
      if (input) clearError(input);
    });

    form.addEventListener('change', (event) => {
      const input = event.target.closest('input, select, textarea');
      if (input) clearError(input);
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      setStatus(form, '');

      const honeypot = form.querySelector('[name="company"]');
      if (honeypot && honeypot.value.trim()) {
        // Quietly accept and discard: no feedback worth giving a bot.
        if (kind === 'newsletter') finishNewsletter(form);
        else finishContact(form);
        return;
      }

      const invalid = validateForm(form);
      renderSummary(form, invalid);

      if (invalid.length) {
        setStatus(form, 'Please check the highlighted fields and try again.', 'error');
        invalid[0].input.focus();
        return;
      }

      if (Date.now() - Number(form.dataset.loadedAt || 0) < MIN_FILL_TIME) {
        if (kind === 'newsletter') finishNewsletter(form);
        else finishContact(form);
        return;
      }

      if (recentSubmissions().length >= RATE_MAX) {
        setStatus(
          form,
          'That’s a few messages in a short time. Please wait an hour, or email hello@mercyamoure.com.',
          'error'
        );
        return;
      }

      recordSubmission();
      await deliver(form, kind);
    });
  });

  // Arriving from "Request checkout" or an event CTA: put the form in view.
  if (document.getElementById('contact-form') && window.location.hash === '#contact-form') {
    window.setTimeout(() => {
      document.getElementById('contact-form')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }, 300);
  }
}
