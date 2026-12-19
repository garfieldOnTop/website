import { config } from './config.js';
import { escapeHtml as e } from './sanitize.js';

/**
 * Newsletter email delivery via Resend (https://resend.com).
 *
 * Every outgoing email is built by buildNewsletterEmail(), which always adds:
 *   - a visible "Unsubscribe" button (plus a plain-text fallback link), and
 *   - List-Unsubscribe / List-Unsubscribe-Post headers so mail clients can offer
 *     one-click unsubscribe without the recipient signing in anywhere.
 * The admin composer never has to add or remember an unsubscribe link.
 */

const RESEND_BATCH_URL = 'https://api.resend.com/emails/batch';
const BATCH_SIZE = 50;

export function isEmailConfigured() {
  return Boolean(config.resendApiKey && config.mailFrom);
}

export function unsubscribeUrl(origin, token) {
  const base = String(origin || '').replace(/\/+$/, '');
  return `${base}/unsubscribe?token=${encodeURIComponent(String(token || ''))}`;
}

function plainTextFromHtml(html) {
  return String(html || '')
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/\s*(?:p|div|h[1-6]|li|tr|blockquote)\s*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Make relative links in the sanitised body absolute so they work in email clients. */
function absolutizeLinks(html, origin) {
  const base = String(origin || '').replace(/\/+$/, '');
  if (!base) return String(html || '');
  return String(html || '').replace(/href="([^"]*)"/gi, (match, rawHref) => {
    const href = String(rawHref || '').trim();
    if (!href || href.startsWith('#') || /^(?:https?:|mailto:|tel:)/i.test(href)) return match;
    try {
      return `href="${e(new URL(href, `${base}/`).href)}"`;
    } catch {
      return match;
    }
  });
}

/**
 * Build the branded newsletter email for one subscriber.
 * The unsubscribe button and fallback link are always present.
 */
export function buildNewsletterEmail({ subject, bodyHtml, origin, token, email, website = {} }) {
  const url = unsubscribeUrl(origin, token);
  const brand = String(website?.title || 'MercyAmoure');
  const colors = website?.colors || {};
  const hex = (value, fallback) => (/^#[0-9a-fA-F]{6}$/.test(String(value || '')) ? value : fallback);
  const paper = hex(colors.paper, '#fbf6f1');
  const ink = hex(colors.ink, '#2b1f22');
  const rose = hex(colors.rose, '#7a2b40');
  const muted = '#7a6a6d';
  const site = String(origin || '').replace(/\/+$/, '');
  const body = absolutizeLinks(String(bodyHtml || ''), origin);
  const safeSubject = e(subject);
  const safeBrand = e(brand);
  const safeUrl = e(url);

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light" />
  <title>${safeSubject}</title>
  <style>
    body { margin: 0; padding: 0; background: ${paper}; color: ${ink}; font-family: Georgia, 'Times New Roman', serif; }
    .mail { width: 100%; border-collapse: collapse; }
    .mail__inner { width: 100%; max-width: 640px; margin: 0 auto; padding: 28px 20px 40px; }
    .mail__card { background: #ffffff; border-radius: 14px; padding: 32px 32px 8px; }
    .mail__brand { margin: 0 0 24px; font-size: 13px; letter-spacing: 0.14em; text-transform: uppercase; color: ${rose}; }
    .mail__body { font-size: 17px; line-height: 1.7; }
    .mail__body h2, .mail__body h3 { line-height: 1.25; color: ${ink}; }
    .mail__body a { color: ${rose}; }
    .mail__body img { max-width: 100%; height: auto; }
    .mail__footer { padding: 22px 8px 0; font-family: Helvetica, Arial, sans-serif; font-size: 12px; line-height: 1.6; color: ${muted}; text-align: center; }
    .mail__footer a { color: ${muted}; word-break: break-all; }
    .mail__unsub { display: inline-block; margin: 4px 0 14px; padding: 12px 26px; border-radius: 999px; background: ${rose}; color: #ffffff !important; text-decoration: none; font-weight: 700; font-size: 14px; letter-spacing: 0.02em; }
  </style>
</head>
<body>
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${safeSubject}</div>
  <table role="presentation" class="mail" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${paper};">
    <tr>
      <td align="center">
        <div class="mail__inner">
          <div class="mail__card" style="background:#ffffff;border-radius:14px;padding:32px 32px 12px;">
            <p class="mail__brand" style="margin:0 0 24px;font-family:Helvetica,Arial,sans-serif;font-size:13px;letter-spacing:0.14em;text-transform:uppercase;color:${rose};">${safeBrand}</p>
            <div class="mail__body" style="font-size:17px;line-height:1.7;color:${ink};">
${body}
            </div>
          </div>
          <div class="mail__footer" style="padding:22px 8px 0;font-family:Helvetica,Arial,sans-serif;font-size:12px;line-height:1.6;color:${muted};text-align:center;">
            <p style="margin:0 0 14px;">You are receiving this email because this address subscribed to ${safeBrand} newsletter emails.</p>
            <p style="margin:0 0 14px;">
              <a class="mail__unsub" href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin:4px 0 14px;padding:12px 26px;border-radius:999px;background:${rose};color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;">Unsubscribe</a>
            </p>
            <p style="margin:0 0 14px;">If the button does not work, copy and paste this link into your browser:<br /><a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="color:${muted};word-break:break-all;">${safeUrl}</a></p>
            <p style="margin:0;">No account or sign-in is needed to unsubscribe.${site ? ` <a href="${e(site)}" style="color:${muted};">${e(brand.replace(/^https?:\/\//, ''))}</a>` : ''}</p>
          </div>
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = `${plainTextFromHtml(body)}

--
You are receiving this email because this address subscribed to ${brand} newsletter emails.
Unsubscribe: ${url}
No account or sign-in is needed to unsubscribe.`;

  return { html, text, unsubscribeUrl: url, subject: safeSubject };
}

function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

function cleanErrorMessage(status, data, rawText) {
  const message = data?.message || data?.error || (typeof rawText === 'string' && rawText && !/^\s*</.test(rawText) ? rawText : '');
  const text = String(message || '').replace(/\s+/g, ' ').trim().slice(0, 240);
  return text || `The email service returned HTTP ${status}.`;
}

/**
 * Send the newsletter to active subscribers through Resend's batch endpoint.
 * Returns counts instead of throwing on delivery errors so partial sends are visible.
 */
export async function sendNewsletter({
  subject,
  bodyHtml,
  origin,
  subscribers = [],
  website = {},
  apiKey = config.resendApiKey,
  from = config.mailFrom,
  replyTo = config.mailReplyTo,
  fetchImpl = globalThis.fetch,
}) {
  const list = (Array.isArray(subscribers) ? subscribers : []).filter((s) => s && s.email && s.token);
  if (!apiKey || !from) {
    const err = new Error('Email sending is not configured. Add RESEND_API_KEY and MAIL_FROM.');
    err.code = 'EMAIL_NOT_CONFIGURED';
    throw err;
  }
  if (typeof fetchImpl !== 'function') {
    throw new Error('No fetch implementation is available for email delivery.');
  }
  const result = { total: list.length, sent: 0, failed: 0, errors: [] };
  if (!list.length) return result;

  for (const batch of chunk(list, BATCH_SIZE)) {
    const emails = batch.map((subscriber) => {
      const content = buildNewsletterEmail({
        subject,
        bodyHtml,
        origin,
        token: subscriber.token,
        email: subscriber.email,
        website,
      });
      const payload = {
        from,
        to: [subscriber.email],
        subject,
        html: content.html,
        text: content.text,
        headers: {
          'List-Unsubscribe': `<${content.unsubscribeUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
      };
      if (replyTo) payload.reply_to = replyTo;
      return payload;
    });

    try {
      const response = await fetchImpl(RESEND_BATCH_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(emails),
      });
      const rawText = await response.text().catch(() => '');
      let data = null;
      try {
        data = rawText ? JSON.parse(rawText) : null;
      } catch {
        data = null;
      }
      if (!response.ok) {
        result.failed += batch.length;
        result.errors.push(cleanErrorMessage(response.status, data, rawText));
        continue;
      }
      const accepted = Array.isArray(data?.data) ? data.data.length : batch.length;
      result.sent += Math.min(batch.length, accepted);
      result.failed += Math.max(0, batch.length - accepted);
      if (accepted < batch.length) {
        result.errors.push('The email service accepted only part of a batch.');
      }
    } catch {
      result.failed += batch.length;
      result.errors.push('Could not reach the email service. Please try again.');
    }
  }
  return result;
}
