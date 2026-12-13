# MercyAmoure

A production-minded storefront for a fictional floral atelier and candle house in Copenhagen. Eight pages, a working bag and wishlist, considered motion, and no framework.

**Live site (GitHub Pages):** https://garfieldontop.github.io/website/

**Vercel-ready:** import the repository — the build detects Vercel, serves from the domain root and adapts its canonical URLs automatically.

![MercyAmoure homepage — editorial hero with candle and roses](docs/preview.jpg)

> **Demonstration content.** MercyAmoure is a design and engineering showcase. The brand, products, prices, address, phone number, email address and legal documents are examples, not a real shop. No payment is taken and no order is fulfilled.

---

## What is here

- **Eight static pages** — home, shop, atelier (about), contact, privacy, terms, cookie policy and a custom 404.
- **A real client-side bag** — add/remove, quantities, persisted in `localStorage`, with a wishlist and a live count in the header.
- **Shop filtering and search** — category filters, price-aware product cards and an accessible search dialog.
- **Editorial design** — warm ivory, blush and burgundy; self-hosted Fraunces and Manrope; asymmetric layouts and a dark, textured footer.
- **Motion with restraint** — GSAP scroll reveals, hero parallax and page transitions; Lenis for smooth scrolling. Everything is disabled under `prefers-reduced-motion` and when JavaScript fails.
- **Consent-gated analytics** — no analytics script is loaded until the visitor accepts. Global Privacy Control and Do Not Track are honoured.
- **Forms that work without a backend** — honeypot, time trap and rate limiting; posts to a configurable endpoint or falls back to a pre-filled email.
- **Built-in quality gates** — internal link checker, WCAG contrast checker, and Playwright + axe accessibility checks with screenshots.

## Stack

| Concern | Choice |
| --- | --- |
| Build | Vite 7, vanilla ES modules |
| Pages | Generated at build time from HTML partials and content files |
| Styling | One hand-written CSS design system (`src/styles/main.css`) |
| Motion | GSAP 3 + Lenis |
| Images | Sharp-generated responsive WebP/JPEG at build-prep time |
| Tests | Playwright, `@axe-core/playwright` |
| Hosting | GitHub Pages via GitHub Actions |

No UI framework, no runtime dependencies beyond GSAP and Lenis. The production bundle is roughly 48 KB of CSS and 172 KB of JS before gzip.

## Getting started

Requires Node 20 or newer (CI uses Node 22).

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # generates pages, bundles to dist/
npm run preview    # serve dist/ at http://localhost:4173/website/
```

`npm run dev` and `npm run build` first run `scripts/build-html.mjs`, which assembles the root `*.html` entry points from `src/content`, `src/partials` and `src/data/products.js`. Those generated root HTML files are ignored by git; edit the sources, not the output.

### Quality checks

Run these after a production build:

```bash
npm run check:links     # every internal href, asset and #anchor across dist/
npm run check:contrast  # WCAG AA check of the colour pairs used in the design
npm run test:a11y       # axe audit at desktop + mobile, screenshots, interaction smoke tests
```

`test:a11y` needs a Playwright browser (`npx playwright install chromium`). Screenshots and `tests/report.json` are written to `tests/`, which is git-ignored.

## Project structure

```
site.config.js            Brand, canonical URL, base path, page titles/descriptions, schema
vite.config.js            Multi-page build inputs, base path, dev/preview ports
src/
  content/*.html          Page bodies (one file per page, front-matter-free HTML)
  partials/               head, header, footer, consent banner, shared SVG icons
  data/products.js        Catalogue, categories, prices, image alt text
  styles/main.css         Design tokens, layout, components, motion, print styles
  styles/fonts.css        Self-hosted @font-face declarations
  js/                     store, ui, bag, wishlist, menu, search, forms, shop, motion, analytics
  assets/icons/           Source SVGs for the wordmark and interface icons
public/                   Static files copied verbatim: fonts, images, favicons, sitemap, robots, _headers
scripts/
  build-html.mjs          Page generator: meta, OG/Twitter tags, CSP, sitemap, robots, manifest
  optimize-images.mjs     Responsive WebP/JPEG generation and OG image composition
  check-links.mjs         Crawls dist/ and verifies links, assets and anchors
  check-contrast.mjs      Computes contrast ratios for the palette pairs
  a11y.mjs                Playwright smoke test, axe audit, screenshots
assets-src/               Original photography and fetch scripts (not shipped)
```

## Editing the site

### Brand, URL and page metadata

`site.config.js` is the single source of truth. `site.base` must match the deployment path (`/website/` for a GitHub Pages project site). If you move to a custom domain, update `site.url`, `site.base`, `vite.config.js`, `public/robots.txt` and regenerate the build.

### Products

Edit `src/data/products.js`. Prices are integer cents. Each product needs an `image` key matching a `public/assets/img/<name>-*.webp` set and descriptive `alt` text. The generator uses the same file for the shop grid, featured products, the bag and structured metadata.

### Page copy

Page bodies live in `src/content/`. Shared chrome lives in `src/partials/`. Titles, descriptions and navigation are in `site.config.js`. Rebuild to regenerate the root HTML.

### Images

Drop originals into `assets-src/selected/`, update the mapping in `scripts/optimize-images.mjs` if needed, then run:

```bash
npm run images
```

The script writes responsive WebP and JPEG variants, a 1200×630 social preview and the favicon set. Keep new photography licensed for commercial use and add it to `CREDITS.md`.

### Fonts

Fraunces and Manrope are self-hosted as WOFF2 in `public/fonts/` (SIL Open Font License). Add or replace files there and update `src/styles/fonts.css`. No third-party font requests are made at runtime.

## Configuration

Copy `.env.example` to `.env` for local overrides. Only `VITE_*` values are exposed, and they are compiled into the public bundle — **never put a secret in one**.

| Variable | Purpose | If unset |
| --- | --- | --- |
| `VITE_FORM_ENDPOINT` | JSON POST endpoint for contact and newsletter forms (Formspree, Web3Forms, your own) | The form opens a pre-filled email to the atelier |
| `VITE_ANALYTICS_DOMAIN` | Plausible domain, loaded only after consent | No analytics are loaded |
| `VITE_ANALYTICS_SCRIPT` | Self-hosted, Plausible-compatible script URL | `https://plausible.io/js/script.js` |
| `VITE_CHECKOUT_URL` | Stripe Payment Link / hosted checkout | The bag hands off to the contact form |

On GitHub, set the same names as **repository variables** (Settings → Secrets and variables → Actions → Variables). The deploy workflow passes them to the build. On Vercel, add them under **Project → Settings → Environment Variables**. They are public by design; use repository or project *secrets* only for anything that must never reach the browser, and note that the site has no server-side code to consume them.

Two optional build-time overrides are read from the shell or CI environment (not from `.env`): `SITE_URL` sets the canonical origin for a custom domain, and `BASE_PATH` sets the sub-path (default `/website/`, or `/` on Vercel). Vercel is detected automatically through its system environment variables.

### Analytics and consent

The consent banner stores a choice in `localStorage`. Analytics load only after “Accept analytics”; “Essential only” keeps the site fully functional. Visitors with Global Privacy Control or Do Not Track enabled are treated as having declined. The cookie policy describes the storage used. Update `VITE_ANALYTICS_DOMAIN` before launch and review the policy if you add any other third party.

### Security posture

- HTTPS is enforced by GitHub Pages and Vercel (with HSTS on Vercel and `_headers` on hosts that support it).
- A strict `Content-Security-Policy` is generated for production and only widens for origins you configure. `frame-ancestors` is omitted from the meta tag because browsers ignore it there; Vercel's `X-Frame-Options: DENY` and `_headers` cover clickjacking on header-capable hosts.
- No secrets, API keys or payment credentials exist in the front end.
- Contact and newsletter forms use a honeypot, a minimum completion time and a local rate limit. These reduce casual spam; they are not a substitute for server-side validation at your form provider.
- `vercel.json` adds security headers and long-lived caching for hashed assets. `public/_headers` does the same for Netlify and Cloudflare Pages; GitHub Pages ignores it.

## Deployment

The workflow in `.github/workflows/deploy.yml` builds and deploys on every push to `main`:

1. Install with `npm ci`.
2. Build, then run the link and contrast checks (the deploy fails if either does).
3. Upload `dist/` and publish with GitHub Pages.

One-time setup: in the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**. The site is served from `https://<owner>.github.io/website/`.

### Vercel

1. Import `garfieldOnTop/website` at [vercel.com/new](https://vercel.com/new). Vercel reads `vercel.json` and uses `npm run build` with `dist` as the output directory.
2. Deploy. The build detects Vercel, sets the base path to `/`, and uses the project's production domain for canonical URLs, Open Graph tags, the sitemap and `robots.txt`.
3. If you attach a custom domain, set `SITE_URL` to that origin in the project's environment variables and redeploy (for example `SITE_URL=https://mercyamoure.com`). `BASE_PATH` should stay unset unless the site is served from a sub-path.
4. Add the public `VITE_*` values (form endpoint, analytics domain, checkout link) in **Settings → Environment Variables**.

`vercel.json` supplies security headers (including `X-Frame-Options`, which meta CSP cannot enforce), immutable caching for hashed assets and revalidation for HTML. Vercel serves `404.html` automatically for unknown routes. The GitHub Pages workflow is unaffected.

The 404 page's `<base>` tag is generated from the deployment base path, so its relative links work at arbitrary missing URLs on both hosts. If you change `BASE_PATH`, no manual edit is needed.

## Accessibility, performance and SEO

- Semantic landmarks, a skip link, visible focus styles, labelled controls and live regions for bag/search updates.
- Tested with axe at 1440 px and 390 px: zero violations across the page set.
- Contrast checked against WCAG AA (4.5:1 for body text, large-text rules where applicable).
- Responsive images with `srcset`/`sizes`, explicit dimensions where layout depends on them, lazy loading below the fold and a preloaded hero.
- Full `prefers-reduced-motion` support, including Lenis and GSAP.
- Unique titles and descriptions, canonical URLs, Open Graph/Twitter cards, a generated social image, JSON-LD for the store, `sitemap.xml`, `robots.txt`, a web manifest and a full favicon set.
- Custom 404 with recovery links.

## Placeholder details to replace before any real launch

- [ ] Brand story, product names, prices and copy (all fictional).
- [ ] `hello@mercyamoure.com`, `+45 33 12 00 00`, Vesterbro address and social links.
- [ ] Legal pages: privacy, terms and cookie policy are templates, not legal advice. Have them reviewed for your jurisdiction and actual processors.
- [ ] `VITE_FORM_ENDPOINT`, `VITE_ANALYTICS_DOMAIN` and, if selling, `VITE_CHECKOUT_URL`.
- [ ] Photography: replace with your own or keep the credited Pexels images.
- [ ] Company registration, VAT number, delivery and returns terms.

## Credits

Photography, fonts and third-party licences are listed in [CREDITS.md](CREDITS.md).

## Licence

The source code is provided for demonstration and portfolio use. Photography remains under the Pexels License and fonts under the SIL Open Font License; see `CREDITS.md`. The MercyAmoure name, copy and visual identity are fictional and not a registered trademark.
