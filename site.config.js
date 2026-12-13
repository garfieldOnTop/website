/**
 * Single source of truth for brand, deployment URL and page metadata.
 *
 * The canonical URL and base path adapt to the host:
 *   - GitHub Pages project site: https://<owner>.github.io/<repo>/ (the default)
 *   - Vercel: detected from VERCEL=1, served from the domain root
 *
 * Override with SITE_URL and BASE_PATH environment variables at build time
 * (for a custom domain, for example). VERCEL_PROJECT_PRODUCTION_URL is used
 * automatically on Vercel when present.
 */
const PAGES_URL = 'https://garfieldontop.github.io/website';
const onVercel = process.env.VERCEL === '1' || process.env.VERCEL === 'true';
const vercelHost = (
  process.env.VERCEL_PROJECT_PRODUCTION_URL ||
  process.env.VERCEL_URL ||
  ''
)
  .replace(/^https?:\/\//, '')
  .replace(/\/+$/, '');

const normalizeBase = (value) => {
  if (!value || value === '/') return '/';
  return `/${value.replace(/^\/+|\/+$/g, '')}/`;
};

const deploymentUrl = (
  process.env.SITE_URL || (onVercel && vercelHost ? `https://${vercelHost}` : PAGES_URL)
).replace(/\/+$/, '');

export const site = {
  name: 'MercyAmoure',
  url: deploymentUrl,
  base: normalizeBase(process.env.BASE_PATH || (onVercel ? '/' : '/website/')),
  locale: 'en_DK',
  email: 'hello@mercyamoure.com',
  phone: '+45 33 12 00 00',
  address: {
    street: 'Vesterbro',
    city: 'Copenhagen',
    postalCode: '1620',
    country: 'Denmark',
    countryCode: 'DK',
  },
  social: {
    instagram: 'https://www.instagram.com/',
    pinterest: 'https://www.pinterest.com/',
  },
  founded: '2019',
  ogImage: '/assets/og-image.jpg',
};

export const pages = [
  {
    slug: 'index',
    title: 'MercyAmoure — Hand-tied flowers & slow-poured candles',
    description:
      'Hand-tied bouquets and small-batch candles, made in our Copenhagen atelier. Thoughtful flowers and scents for the moments that deserve more than a card.',
    nav: 'home',
    priority: '1.0',
    changefreq: 'weekly',
    preloadImage: '/assets/img/hero-1400.webp',
    schema: {
      '@context': 'https://schema.org',
      '@type': 'Store',
      name: 'MercyAmoure',
      url: site.url + '/',
      image: site.url + '/assets/og-image.jpg',
      logo: site.url + '/icon-512.png',
      description:
        'Floral atelier and candle house in Copenhagen. Hand-tied bouquets and small-batch candles delivered across Europe.',
      email: site.email,
      telephone: site.phone,
      priceRange: '€€',
      currenciesAccepted: 'EUR',
      paymentAccepted: 'Credit card, Apple Pay, MobilePay',
      address: {
        '@type': 'PostalAddress',
        streetAddress: site.address.street,
        addressLocality: site.address.city,
        postalCode: site.address.postalCode,
        addressCountry: site.address.countryCode,
      },
      sameAs: [site.social.instagram, site.social.pinterest],
    },
  },
  {
    slug: 'shop',
    title: 'Shop flowers, candles & gifts — MercyAmoure',
    description:
      'Browse the MercyAmoure collection: seasonal hand-tied bouquets, small-batch candles and considered gift sets. Delivered across the EU.',
    nav: 'shop',
    priority: '0.9',
    changefreq: 'weekly',
  },
  {
    slug: 'about',
    title: 'Our atelier — flowers and candles made slowly | MercyAmoure',
    description:
      'Meet the florists and chandlers behind MercyAmoure. Seasonal stems, slow-poured wax and a small studio in Vesterbro, Copenhagen.',
    nav: 'about',
    priority: '0.7',
    changefreq: 'monthly',
  },
  {
    slug: 'contact',
    title: 'Contact the atelier — MercyAmoure',
    description:
      'Questions about an order, a wedding or a gift? Write to the MercyAmoure atelier in Copenhagen. We reply within one working day.',
    nav: 'contact',
    priority: '0.6',
    changefreq: 'monthly',
  },
  {
    slug: 'privacy',
    title: 'Privacy policy — MercyAmoure',
    description:
      'How MercyAmoure collects, uses and protects your personal data, the legal bases we rely on, and the rights you have under the GDPR.',
    priority: '0.3',
    changefreq: 'yearly',
  },
  {
    slug: 'terms',
    title: 'Terms & conditions — MercyAmoure',
    description:
      'The terms that apply when you order from MercyAmoure: prices, delivery, the 14-day right of withdrawal, returns and our responsibilities.',
    priority: '0.3',
    changefreq: 'yearly',
  },
  {
    slug: 'cookies',
    title: 'Cookie policy — MercyAmoure',
    description:
      'The small amount of storage MercyAmoure uses to run the shop, remember your bag and — only with your permission — measure visits.',
    priority: '0.3',
    changefreq: 'yearly',
  },
  {
    slug: '404',
    title: 'Page not found — MercyAmoure',
    description: 'This page has wilted. Find the MercyAmoure collection, the atelier or get in touch.',
    robots: 'noindex, follow',
    priority: null,
  },
];
