# MercyAmoure

MercyAmoure is a small Estonian handmade candle and flower business. This repository contains its public storefront and a secure, persistent admin CMS at `/admin`, built to run as one Vercel Function backed by PostgreSQL.

Only confirmed facts are seeded by default: the brand name `MercyAmoure`, the country `Estonia`, and that it is a small handmade candle and flower business. Address, phone, registration or VAT numbers, payment details, delivery prices and product safety classifications are left empty or marked as drafts for the owner to complete. Ordering is disabled before launch.

**Vercel site:** https://mercyamore.vercel.app  
**Admin:** https://mercyamore.vercel.app/admin  
**Legacy static site (GitHub Pages):** https://garfieldontop.github.io/website/

---

## What is here

### Public storefront

- Server-rendered pages for home, shop, about, contact, FAQ, delivery, and legal documents (privacy, terms, cookies, delivery policy, returns & complaints), all fed from the CMS database.
- Newsletter sign-up with double opt-out friendly unsubscribe: every recipient gets a private `/unsubscribe?token=…` page with a one-click Unsubscribe button, and no sign-in is required. Unsubscribe links are `noindex`, rate limited, and GET requests never change subscription state.
- Catalogue management: products, draft/publish status, categories seeded as Candles, Flowers, Tulips, Gift Sets and Seasonal Collections, multi-image galleries, variations, availability, featured and bestseller flags.
- Pricing and promotions with scheduled percentage/fixed discounts, badges, preview, history, non-stacking rules by default and an optional pricing estimator. The estimator’s assumed 20% ettevõtluskonto rate is an editable, clearly-labelled estimate and never changes product prices.
- Editable homepage, hero, about and contact content, section visibility, and a launch announcement (`Launching Summer 2027`) with optional countdown and dismiss.
- Legal pages are seeded rich-text draft templates for Estonian/EU/GDPR review; FAQ items are seeded as drafts with empty answers until the owner fills them in.
- Ordering stays closed until the website status is `live`, checkout is explicitly enabled, and (for payment-link mode) a valid `https://` payment link is configured. Tax and payment wording is only shown once configured.
- Online `/theme.css`, `/sitemap.xml` and `/robots.txt` reflect published CMS settings; `/preview/:target` renders drafts inside the admin iframe only.

### Admin CMS (`/admin`)

Sidebar sections: Overview, Products, Categories, Media Library, Pricing & Discounts, Website Content, Shipping & Delivery, Legal & Policies, Safety & Compliance, Website Settings, Security and Logout.

- Premium responsive interface with light/dark mode, notifications, confirmation dialogs, search/filter/sort, empty and loading states, validation, unsaved-change guards, rich-text editing and draft previews.
- Media Library with multi-file drag-and-drop upload, Sharp WebP conversion, dimensions/size, alt text, rename/replace/delete and in-use warnings before deleting referenced images.
- Safety & Compliance: SDS document upload and tracking linked to products, wax or fragrance oils, with supplier, date, notes and missing-document checks; CLP label records with classification, H/P statements, allergens, pictograms, fire instructions, artwork, review state and explicit placeholders rather than invented classifications.
- Security: sessions list/revoke, password change, audit log filter, JSON backup export (optional media binaries as base64), and guided first-run setup.
- Newsletter sending from **Overview → Enquiries & newsletter → Newsletter** (via [Resend](https://resend.com), enabled by `RESEND_API_KEY` + `MAIL_FROM`). Every email is built server-side with a visible **Unsubscribe** button, a plain-text fallback link, and `List-Unsubscribe` / `List-Unsubscribe-Post: List-Unsubscribe=One-Click` headers — the admin never adds an unsubscribe link manually. Unsubscribed addresses are stored as a suppression list and skipped on every send; the subscriber API never returns unsubscribe tokens.

## Security model

- Real server-side authentication. Passwords are hashed with salted **scrypt** (`N=16384, r=8, p=1`, 64-byte key); passwords must be at least 12 characters with letters and digits. Password changes invalidate other sessions and rotate the CSRF token.
- Sessions use an opaque random token stored only as a SHA-256 hash in the database. The cookie `ma_admin_session` is `HttpOnly`, `SameSite=Strict`, `Path=/`, and `Secure` over HTTPS; sessions expire after 12 hours by default (`SESSION_HOURS`, 1–24).
- CSRF token returned to the authenticated SPA and required in `X-CSRF-Token` on state-changing admin requests; same-origin checks on login/setup; login rate limited per IP and per email (10 attempts per 15 minutes), setup rate limited as well.
- Authorization is enforced on the server for every admin API route; `/admin` is a static shell that contains no data or secrets. API responses are `no-store`.
- Strict Content-Security-Policy on public pages, previews and the admin SPA; `X-Frame-Options: DENY` except same-origin draft previews (`SAMEORIGIN` + `frame-ancestors 'self'`); `nosniff`, referrer, permissions and COOP headers; HSTS on HTTPS. Admin routes are `noindex, nofollow`.
- Input validation/normalization, parameterised SQL, HTML sanitisation for rich text, image signature/format validation (JPEG/PNG/WebP/GIF/AVIF/HEIC input converted to WebP, max 8 MB) and size limits for uploaded safety files (3.5 MB).
- Audit log for sign-ins, content changes, media, newsletter sends/unsubscribes, backups and security events. Errors never return stack traces, secrets, passwords or tokens.
- Newsletter unsubscribe tokens are 192-bit random per subscriber, stored only server-side; the public unsubscribe page never exposes tokens in the admin UI, sets `Cache-Control: no-store` and `Referrer-Policy: no-referrer`, is rate limited, and one-click POSTs from mail clients (`List-Unsubscribe=One-Click`) are supported alongside the visible button and `/api/public/unsubscribe`.
- Secrets come only from server environment variables (`.env` locally, Vercel project settings in production). `.env` is gitignored and `.env.example` lists variable names without values.
- Backups: JSON export from Security (content/settings/catalogue/history; optional media binaries) and `pg_dump` for full PostgreSQL backups.

## Architecture and stack

| Concern | Choice |
| --- | --- |
| Runtime API + SSR | [Hono](https://hono.dev/) in a single Vercel Function (`api/index.js` → `server/entry.js`) |
| Public client | Vite 7 vanilla ES module bundle (`src/public/`), locally hosted Fraunces + Manrope |
| Admin SPA | React 19 + Vite, built into `dist/admin/` by `vite.admin.config.js` |
| Database | PostgreSQL via `pg` when `DATABASE_URL` is set; PGlite (`.data/pglite`) locally |
| Media storage | Image binaries stored in the database (`media.data`), served through `/api/media/:id/file`; seed images remain static under `/assets/img/` |
| Image processing / files | `sharp` converts uploads to WebP; documents stored in DB after validation |
| Validation / sanitising | `zod`, custom normalizers, `sanitize-html` |
| Legacy static build | Vite multi-page build + `scripts/build-html.mjs` for GitHub Pages (`npm run build:pages`) |
| Hosting | Vercel (storefront + admin + API), GitHub Pages workflow kept for the legacy static site |

Vercel routing lives in `vercel.json`: `/api/:path*` is rewritten to the function with an `__api` marker, clean and `.html` page URLs, legal slugs, previews, theme CSS, sitemap and robots are rewritten with `__page` markers, and `/(.*)` falls back to the server-rendered 404. `normalizeRequest()` in `server/entry.js` turns those markers back into real request paths. The existing query string is combined with rewrite destination parameters.

## Local development

Requires Node 20 or newer (CI uses Node 22).

```bash
npm install
npm run build        # public client + admin SPA into dist/
npm start            # http://localhost:3000, admin at /admin
```

Useful scripts:

| Script | Purpose |
| --- | --- |
| `npm run build` | Vercel build: public Vite client and admin SPA |
| `npm start` / `npm run dev:server` | Local Node server using built assets |
| `npm run dev` | Legacy static site dev server (Vite) |
| `npm run build:pages` | Legacy static GitHub Pages build (also runs link/contrast inputs) |
| `npm run check:links`, `npm run check:contrast` | Legacy static link and contrast checks against `dist/` after `build:pages` |
| `npm run images` | Legacy image optimisation / OG image / favicon generation from `assets-src/` |

Local data persists in `.data/pglite` (PGlite) and is gitignored. Do not delete or edit `.data/` while the server is running; stop the server first. The database schema and seed run automatically on first connect.

### First-run setup

1. Start the server and open `/admin` (or `http://localhost:3000/admin`).
2. When no administrator exists, the admin shows a one-time setup screen. Create the first admin with an email and a strong password (12+ characters, letters and digits). Set `SETUP_TOKEN` if you want setup to require a token; this is recommended on public deployments.
3. After one admin exists, `/api/admin/setup` returns a conflict and only sign-in is possible.

PGlite works for local development only; it is not used on Vercel. Local uploads and CMS data live in the database and survive restarts and rebuilds.

## Environment variables

Copy `.env.example` to `.env.local` (or `.env`) for local development; the server loads `.env.local` first, then `.env`, without overriding real environment variables. This repository is linked to a Neon project through `neon.ts` and the Neon CLI writes `DATABASE_URL` to `.env.local` (`neon env pull`). Never commit env files; production values belong in Vercel Project Settings.

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes on Vercel | PostgreSQL connection string. When unset locally, PGlite is used; when unset on Vercel, the app shows a `DB_NOT_CONFIGURED` holding screen and admin status reports the same |
| `DATABASE_SSL` | Optional | `strict` verifies the Postgres TLS certificate; `disable` turns TLS off (local Postgres). Unset uses TLS unless the URL specifies `sslmode` or points at localhost |
| `SETUP_TOKEN` | Optional, recommended on public deployments | One-time token required when creating the first administrator |
| `SESSION_HOURS` | Optional | Admin session lifetime in hours (default 12, clamped 1–24) |
| `SITE_URL` | Optional | Public origin used for canonical/OG URLs and sitemap, e.g. `https://mercyamoure.vercel.app` |
| `DATA_DIR` | Local only | PGlite data directory (default `.data`) |
| `PORT` | Local only | Local HTTP port (default 3000) |
| `RESEND_API_KEY` | Optional (needed to send newsletters) | Server-side [Resend](https://resend.com) API key. Never exposed to the browser; without it the admin composer is visible but Send is disabled |
| `MAIL_FROM` | Optional (needed to send newsletters) | Verified sender, e.g. `MercyAmoure <notes@your-verified-domain.com>`. The domain must be verified in Resend |
| `MAIL_REPLY_TO` | Optional | Reply-To address for newsletter emails |

The `VITE_*` variables in `.env.example` are public build-time values used only by the legacy `build:pages` site. Never put secrets in them; the server never reads them.

## Deploying to Vercel

1. Import the repository in Vercel. `vercel.json` sets the build command to `npm run build`, output to `dist`, and includes `dist/.vite/manifest.json` in the `api/index.js` function bundle so server-rendered pages reference the hashed public assets.
2. Provision PostgreSQL (for example Neon, Supabase or Vercel Postgres) and add `DATABASE_URL` (and TLS settings if needed) to the project’s environment variables. Add `SETUP_TOKEN` and, for a custom domain, `SITE_URL`. Uploaded media and CMS data are stored in this database, which is required for persistence across serverless invocations.
   To send newsletters, also add `RESEND_API_KEY` and `MAIL_FROM` (and optionally `MAIL_REPLY_TO`) after verifying your sending domain in Resend, then redeploy. Every email sent through the admin composer automatically includes the Unsubscribe button and one-click headers.
3. Deploy. The function creates/migrates the schema and seeds defaults on first connection. If no `DATABASE_URL` is configured, the public site and `/api/admin/status` show the `DB_NOT_CONFIGURED` state instead of crashing.
4. Open `https://<your-domain>/admin`, complete first-run setup, and verify content in `/admin`. Ordering remains closed until you publish `status: live` and explicitly enable checkout in Website Settings.
5. Configure backups (`pg_dump`) according to your database provider’s retention plan. Take a JSON backup from Security before large edits if desired.

Vercel rewrites both clean and `.html` URLs (`/shop` and `/shop.html`, `/privacy` and `/privacy.html`, etc.) to the Hono app, and serves `/assets/*`, `/fonts/*` and `/admin/assets/*` directly from `dist/` with immutable caching. Static `dist/robots.txt` and `dist/sitemap.xml` are intentionally not committed; the server generates both dynamically.

### Legacy GitHub Pages deployment

The original static demonstration site is still built by `.github/workflows/deploy.yml` on every push to `main`: it runs `npm run build:pages`, then `check:links` and `check:contrast`, and publishes `dist/` to GitHub Pages. `build:pages` writes generated root `*.html` files plus `public/robots.txt`, `public/sitemap.xml` and `public/site.webmanifest`; the generated outputs are gitignored. Legacy copy is kept free of fictional address/phone/payment claims; its legal pages are marked as draft templates too. The Vercel build (`npm run build`) does not run `build:pages`.

## Project structure

```
api/index.js              Vercel Function entry (re-exports server/entry.js)
vercel.json               Rewrites, headers (admin CSP), function includeFiles, caching
server/
  app.js                  Hono app: security headers, public API, admin API, SSR pages
  entry.js                Manifest asset lookup + Vercel query-marker routing
  config.js               Env-driven configuration
  db.js                   Postgres / PGlite drivers, migrations and seed
  schema.js               Database tables
  defaults.js             Neutral seeded content (Estonia-only business facts)
  auth.js                 scrypt passwords, session cookie, CSRF helpers, rate limits
  media.js                Sharp WebP processing, media CRUD helpers
  email.js                Resend newsletter delivery, automatic unsubscribe footer and headers
  content.js, pricing.js  Public site data and price calculation rules
  render.js               Server-side HTML rendering and theming
  normalize.js, sanitize.js, errors.js
  local.js                Local static + app HTTP server
admin/                    React admin SPA source, built to dist/admin
src/public/               Public storefront client bundle source (CSS + JS)
src/content/, src/partials/, src/js/, src/data/, src/styles/
                          Legacy static GitHub Pages site source
public/                   Static images, fonts, icons copied verbatim
scripts/                  Legacy build, image, link and contrast checks
dist/                     Build output (gitignored)
.data/                    Local PGlite database (gitignored)
```

## Content and compliance notes

- Business defaults state only MercyAmoure, Estonia, and that it is a small handmade candle and flower business. Fill in the real address, email, phone, registration/VAT details and social links in **Website Settings** before launch.
- Legal documents (privacy, terms, cookies, delivery policy, returns & complaints) are draft templates with visible draft notices and placeholders. They are not legal advice; have them reviewed for Estonian/EU/GDPR requirements.
- FAQ entries are seeded as unpublished drafts with empty answers.
- Product safety documents and CLP labels are record-keeping tools. Do not guess hazard classifications, H/P statements or allergens; enter only values confirmed by your supplier documentation or qualified advisor, and mark labels reviewed once checked.
- The pricing estimator’s 20% ettevõtluskonto rate is an editable assumption and not tax advice; verify current rates with the Estonian Tax and Customs Board or an advisor.
- Photography is from Pexels under the Pexels License; the social preview was recomposed for the Estonian wording. Fonts are Fraunces and Manrope under the SIL Open Font License. See [CREDITS.md](CREDITS.md).

## Licence

Source code in this repository is provided for MercyAmoure’s use. Third-party photography, fonts and libraries remain under their respective licences listed in `CREDITS.md`.
