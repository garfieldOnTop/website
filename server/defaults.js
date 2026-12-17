/**
 * Neutral, source-of-truth defaults for everything editable in the CMS.
 * Only facts the owner has given us are filled in: the brand name, that this
 * is a small Estonian handmade candle and flower business, and the launch
 * announcement. Everything else is left empty on purpose so the public site
 * never claims details that have not been configured.
 */

export const DEFAULT_WEBSITE = {
  title: 'MercyAmoure — Handmade candles & flowers',
  description:
    'MercyAmoure is a small Estonian handmade candle and flower business. Seasonal flowers and small-batch candles, made by hand with care.',
  logoMediaId: null,
  faviconMediaId: null,
  colors: {
    paper: '#fbf6f1',
    blush: '#f0dad4',
    ink: '#2b1f22',
    rose: '#7a2b40',
    roseDeep: '#581d2e',
    gold: '#8a6a3f',
  },
  socials: { instagram: '', pinterest: '', facebook: '', tiktok: '' },
  contactEmail: '',
  contactPhone: '',
  seo: {
    title: 'MercyAmoure — Handmade candles & flowers',
    description:
      'A small Estonian handmade candle and flower business. Seasonal flowers and small-batch candles, made by hand.',
    ogMediaId: null,
  },
  announcement: {
    enabled: true,
    text: 'Launching Summer 2027',
    linkLabel: 'Get launch updates',
    linkUrl: 'contact.html',
    dismissible: true,
    countdownEnabled: false,
    countdownTarget: '2027-06-01T12:00:00Z',
    countdownLabel: 'Launching in',
    showOnHomepage: true,
  },
  status: 'prelaunch', // prelaunch | live | maintenance
  maintenanceMessage:
    'Our website is briefly closed for a little care and attention. Please come back soon.',
  homepageVisible: true,
  announcementBarEnabled: true,
};

export const DEFAULT_BUSINESS = {
  businessName: 'MercyAmoure',
  country: 'Estonia',
  city: '',
  street: '',
  postalCode: '',
  email: '',
  phone: '',
  contactPerson: '',
  contactInfo: '',
  registrationCode: '',
  vatNumber: '',
  showRegistrationCode: false,
  showVatNumber: false,
  shippingInfo: '',
  notes: '',
};

const emptyMethods = [];

export const DEFAULT_DELIVERY = {
  intro:
    'Delivery options are confirmed personally before any order is accepted.',
  areas: '',
  preparation:
    'Every candle and arrangement is made by hand in small batches. Preparation time is confirmed when we reply to your enquiry.',
  freeThresholdCents: null,
  methods: emptyMethods,
  pickup: { enabled: false, location: '', instructions: '', hours: '' },
  notes: '',
  leadTime: '',
};

export const DEFAULT_CHECKOUT = {
  enabled: false,
  mode: 'disabled', // disabled | link | request
  paymentLink: '',
  paymentMethods: [], // labels the owner explicitly enabled, e.g. ["Bank transfer"]
  priceNote: 'Prices are shown in euros (EUR).',
  taxText: '', // only rendered when non-empty
  showTaxText: false,
  footerDescription: 'Handmade candles and seasonal flowers, made in Estonia.',
  footerCopyright: '© {year} MercyAmoure',
  footerCredit: '',
  footerLegalLinks: [
    { label: 'Privacy', url: 'privacy.html' },
    { label: 'Terms of sale', url: 'terms.html' },
    { label: 'Cookies', url: 'cookies.html' },
    { label: 'Delivery', url: 'delivery.html' },
    { label: 'Returns & complaints', url: 'returns.html' },
  ],
  cartNote: 'Delivery and any applicable taxes are confirmed before payment.',
};

export const DEFAULT_CALCULATOR = {
  taxEnabled: true,
  taxName: 'Ettevõtluskonto',
  taxRatePercent: 20,
  taxNote:
    'Estimated assumption only, not tax advice. The simplified business account (ettevõtluskonto) rate and rules in Estonia change — verify the current rate and what it applies to with the Estonian Tax and Customs Board or a qualified advisor.',
  defaultProfitPercent: 60,
};

export const DEFAULT_HOMEPAGE = {
  hero: {
    eyebrow: 'Handmade candles & flowers · Estonia',
    title: 'Made by hand,',
    titleItalic: 'given with meaning.',
    description:
      'Small-batch candles and seasonal flowers, made in Estonia for the moments that deserve more than a card.',
    imageId: 'img-hero',
    primaryLabel: 'Shop the collection',
    primaryUrl: 'shop.html',
    secondaryLabel: 'Our story',
    secondaryUrl: 'about.html',
    points: ['Handmade in small batches', 'Small Estonian business'],
  },
  sections: {
    featured: true,
    bestsellers: true,
    collections: true,
    story: true,
    gifting: true,
    banner: true,
    newsletter: true,
  },
  featured: {
    eyebrow: 'The house edit',
    title: 'Made to be',
    titleItalic: 'remembered.',
    subtitle: 'A small selection of candles and flowers from the collection.',
  },
  bestsellers: {
    eyebrow: 'Most loved',
    title: 'The ones we keep',
    titleItalic: 'coming back to.',
    subtitle: 'Our best-selling candles and arrangements.',
  },
  story: {
    eyebrow: 'Our craft',
    title: 'Small batches,',
    titleItalic: 'made slowly.',
    body: 'MercyAmoure is a small Estonian business for handmade candles and flowers. Every piece is made by hand in small batches — no mass production, no shortcuts.',
    imageId: 'img-story',
    points: [
      { num: '01', label: 'Handmade in small batches' },
      { num: '02', label: 'Seasonal flowers' },
      { num: '03', label: 'Made in Estonia' },
    ],
    linkLabel: 'Meet the atelier',
    linkUrl: 'about.html',
  },
  gifting: {
    eyebrow: 'The gift edit',
    title: 'When a card',
    titleItalic: 'isn’t enough.',
    body: 'A birthday, a thank you, a quiet apology. Choose a ready-to-send gift, or write to us about the occasion and we will help you find the right thing.',
    imageId: 'img-gift',
    productIds: ['posy', 'duo'],
    buttonLabel: 'Shop gift sets',
    buttonUrl: 'shop.html?category=gift-sets',
  },
  banner: {
    eyebrow: 'For the moments that matter',
    quote: 'Some feelings don’t fit in a message.',
    after: 'Send flowers instead.',
    buttonLabel: 'Shop the collection',
    buttonUrl: 'shop.html',
    imageId: 'img-banner',
  },
  newsletter: {
    eyebrow: 'Notes from the atelier',
    title: 'Occasional letters,',
    titleItalic: 'straight from the bench.',
    body: 'What’s in season, what’s on the bench, and first access to small-batch drops. No noise.',
    buttonLabel: 'Join the list',
  },
};

export const DEFAULT_ABOUT = {
  eyebrow: 'Our atelier',
  title: 'Made slowly,',
  titleItalic: 'given with meaning.',
  lede: 'MercyAmoure is a small Estonian business for handmade candles and flowers.',
  imageId: 'img-about',
  bodyHtml:
    '<p>MercyAmoure began with a simple idea: that a candle or a bouquet can say something a card cannot. Everything is made by hand, in small batches, with care.</p><h2>How we work</h2><p>Our candles are poured in small batches so every one can be checked by eye. Our flowers are arranged seasonally, chosen for colour, texture and scent rather than volume.</p><h2>Where we are</h2><p>We are a small Estonian business. Our full contact and business details are published on our <a href="contact.html">contact page</a> once confirmed.</p>',
  facts: [],
};

export const DEFAULT_CONTACT = {
  eyebrow: 'Contact',
  title: 'Say',
  titleItalic: 'hello.',
  lede: 'Questions about an order, a candle or a gift? Write to us using the form and we will get back to you as soon as we can.',
  formTitle: 'Send a note',
  faqTitle: 'Questions, answered.',
};

export const DEFAULT_LEGAL = [
  {
    slug: 'privacy',
    title: 'Privacy Policy',
    template: true,
    content: `<div class="legal-notice"><strong>Draft template.</strong> This policy is a starting template for an Estonian small business operating under the GDPR. It is not legal advice. Replace every highlighted placeholder with your real details and have it reviewed before relying on it.</div>
<p>This privacy policy explains how <strong>[LEGAL ENTITY NAME]</strong> (“we”, “us”) processes personal data when you visit this website, contact us or place an order.</p>
<h2>1. Who is responsible for your data</h2>
<p>[LEGAL ENTITY NAME], registry code [REGISTRY CODE], [ADDRESS], Estonia. Contact for privacy matters: [PRIVACY EMAIL].</p>
<h2>2. What data we collect</h2>
<ul><li><strong>Contact and order data</strong> you give us: name, email address, phone number, delivery address, order contents and correspondence.</li><li><strong>Newsletter data</strong>: email address and your consent.</li><li><strong>Technical data</strong> strictly needed to deliver the website securely, such as server logs kept by our hosting provider.</li></ul>
<h2>3. Why we use it and on what legal basis</h2>
<ul><li>To answer enquiries and take steps before a contract — legitimate interest and/or your request (GDPR Art. 6(1)(b), (f)).</li><li>To fulfil and deliver orders, and to meet accounting obligations — contract and legal obligation (Art. 6(1)(b), (c)).</li><li>To send newsletters only where you have opted in — consent (Art. 6(1)(a)), which you can withdraw at any time.</li></ul>
<h2>4. Who we share it with</h2>
<p>Hosting, delivery, email, accounting and payment providers process data on our behalf as processors or, where relevant, as independent controllers. [LIST YOUR PROVIDERS AND THEIR ROLES]. We do not sell personal data.</p>
<h2>5. How long we keep it</h2>
<p>Enquiry messages are kept for [RETENTION PERIOD]. Order and accounting records are kept for the period required by Estonian accounting law. Newsletter data is kept until you unsubscribe.</p>
<h2>6. Your rights</h2>
<p>Under the GDPR you may request access, rectification, erasure, restriction or portability of your data, object to processing based on legitimate interests, and withdraw consent at any time. You may also lodge a complaint with the Estonian Data Protection Inspectorate (Andmekaitse Inspektsioon), <a href="https://www.aki.ee/">aki.ee</a>.</p>
<h2>7. Security and international transfers</h2>
<p>We use appropriate technical and organisational measures to protect your data. Where a provider processes data outside the EEA, we rely on an adequacy decision or standard contractual clauses. [CONFIRM YOUR PROVIDERS’ LOCATIONS].</p>
<h2>8. Changes and contact</h2>
<p>We may update this policy; the latest version is always on this page. Questions: [PRIVACY EMAIL]. Last updated: [DATE].</p>`,
  },
  {
    slug: 'terms',
    title: 'Terms of Sale',
    template: true,
    content: `<div class="legal-notice"><strong>Draft template.</strong> These terms are a starting template for selling handmade goods to consumers in Estonia and the EU. They are not legal advice. Check them against your actual sales process and have them reviewed before relying on them.</div>
<h2>1. Who we are</h2>
<p>This website is operated by <strong>[LEGAL ENTITY NAME]</strong>, registry code [REGISTRY CODE], [ADDRESS], Estonia, email [EMAIL], phone [PHONE].</p>
<h2>2. Products and prices</h2>
<p>All products are handmade and may vary slightly in colour, shape and size — natural variation is not a defect. Prices are shown in euros (EUR) and include VAT where applicable: [VAT TREATMENT]. The total price including delivery is confirmed before you accept an order.</p>
<h2>3. Placing an order</h2>
<p>An order enquiry is an offer to buy. A contract is formed only when we confirm the order and its delivery cost in writing. Because pieces are made by hand and flowers are seasonal, we may decline or adjust an order and will tell you promptly.</p>
<h2>4. Payment and delivery</h2>
<p>Accepted payment methods: [PAYMENT METHODS]. Delivery options, costs and estimated times are described on our <a href="delivery.html">delivery page</a> and confirmed before payment. Risk passes when you or a third party you nominate receives the goods.</p>
<h2>5. Right of withdrawal</h2>
<p>As a consumer you have 14 days from receiving the goods to withdraw from the purchase without giving a reason. This right does not apply to goods made to your specifications or clearly personalised, to perishable goods such as fresh flowers, or to sealed goods unsuitable for return for health or hygiene reasons once unsealed (for example, used candles). See our <a href="returns.html">Returns &amp; Complaints</a> page.</p>
<h2>6. Conformity and complaints</h2>
<p>We are liable for lack of conformity under Estonian law and Directive (EU) 2019/771 for two years from delivery. See <a href="returns.html">Returns &amp; Complaints</a>.</p>
<h2>7. Candle safety</h2>
<p>Always follow the safety instructions supplied with each candle. Never leave a burning candle unattended, keep it away from children, pets and flammable materials, and place it on a heat-resistant surface.</p>
<h2>8. Disputes</h2>
<p>These terms are governed by Estonian law. Consumers may contact the Consumer Protection and Technical Regulatory Authority (TTJA) or use the European ODR platform. Nothing in these terms limits your mandatory statutory rights.</p>`,
  },
  {
    slug: 'cookies',
    title: 'Cookie Policy',
    template: true,
    content: `<div class="legal-notice"><strong>Draft template.</strong> This cookie policy is a starting template and not legal advice. Update the table to match the cookies and storage your website actually uses before publishing.</div>
<p>This policy explains how this website uses cookies and similar browser storage.</p>
<h2>1. Essential storage</h2>
<p>The shop uses browser storage that is strictly necessary for it to work: remembering the items in your bag and the bag's prices, and remembering your cookie choice so we do not ask again. This storage does not require consent.</p>
<h2>2. Optional analytics</h2>
<p>[DESCRIBE ANALYTICS HERE IF YOU ENABLE IT, INCLUDING PROVIDER, COOKIES AND RETENTION.] If no analytics provider is configured, no analytics cookies are set and nothing is loaded unless you have allowed it through your browser or a configured tool.</p>
<h2>3. Managing your choice</h2>
<p>You can clear cookies and site storage through your browser settings at any time. You can change your choice on this website using the cookie settings link in the footer.</p>
<h2>4. Contact</h2>
<p>Questions about this policy: [PRIVACY EMAIL]. This page should be read together with our <a href="privacy.html">Privacy Policy</a>. Last updated: [DATE].</p>`,
  },
  {
    slug: 'delivery-policy',
    title: 'Delivery Policy',
    template: true,
    content: `<div class="legal-notice"><strong>Draft template.</strong> Delivery costs, areas and times have not been set yet. Complete this page from your real delivery arrangements before relying on it.</div>
<h2>1. Where we deliver</h2>
<p>[DESCRIBE DELIVERY AREAS — for example, Estonia only, or specific countries.] We do not claim delivery to countries we cannot actually serve.</p>
<h2>2. Delivery methods and costs</h2>
<p>Available delivery methods and prices are shown on our <a href="delivery.html">delivery information page</a> and confirmed with you before an order is accepted. If no methods are listed there yet, delivery is confirmed individually for each enquiry.</p>
<h2>3. Preparation and delivery times</h2>
<p>Every candle and flower arrangement is made by hand. Preparation time [ESTIMATE] and delivery time [ESTIMATE] are confirmed with your order confirmation. Seasonal demand may affect times.</p>
<h2>4. Pickup</h2>
<p>[PICKUP DETAILS OR STATE THAT PICKUP IS NOT OFFERED.]</p>
<h2>5. Receiving your order</h2>
<p>Please check your order on arrival and tell us promptly if anything is damaged or missing. Fresh flowers are perishable and should be unpacked and watered on arrival.</p>
<h2>6. Contact</h2>
<p>Questions about delivery: [EMAIL] [PHONE]. Last updated: [DATE].</p>`,
  },
  {
    slug: 'returns',
    title: 'Returns and Complaints',
    template: true,
    content: `<div class="legal-notice"><strong>Draft template.</strong> This page is a starting template for returns and complaints under Estonian and EU consumer law. It is not legal advice. Fill in every placeholder with your actual process.</div>
<h2>1. Your right of withdrawal</h2>
<p>As a consumer you have 14 days from receiving the goods to withdraw from your purchase without giving a reason. To withdraw, tell us clearly at [EMAIL] or [ADDRESS] with your order details. You must send the goods back within 14 days of telling us and bear the direct cost of returning them unless we agree otherwise.</p>
<h2>2. Exceptions</h2>
<p>The right of withdrawal does not apply to goods made to your specifications or clearly personalised, to perishable goods such as fresh flowers, or to sealed goods unsuitable for return for health or hygiene reasons once unsealed (for example, used candles).</p>
<h2>3. Refunds</h2>
<p>We refund the price of the returned goods, including standard delivery costs, without undue delay and within 14 days of receiving your withdrawal notice, withholding payment until we have received the goods back or proof that you sent them. We use the same means of payment you used unless you agree otherwise.</p>
<h2>4. Faulty or damaged goods</h2>
<p>If a product is damaged on arrival, does not match its description or is otherwise not in conformity, contact us at [EMAIL] with your order number and photos. Candle safety issues must be reported immediately; stop using the candle if you suspect a safety defect.</p>
<h2>5. Legal conformity rights</h2>
<p>Under Estonian law and Directive (EU) 2019/771 we are liable for a lack of conformity for two years from delivery. You may request repair, replacement, price reduction or termination of the contract as applicable. These rights are in addition to the withdrawal right above.</p>
<h2>6. Complaints and disputes</h2>
<p>Send complaints to [EMAIL] or [ADDRESS]. We reply within 15 days. If we cannot resolve a dispute, you may contact the Estonian Consumer Protection and Technical Regulatory Authority (TTJA), <a href="https://ttja.ee/">ttja.ee</a>, or use the European Consumer Centre / ODR platform.</p>
<p>Last updated: [DATE].</p>`,
  },
];

export const SEED_FAQS = [
  'How are your candles made?',
  'How should I care for my candle?',
  'How are flowers delivered?',
  'Where do you deliver?',
  'How long does delivery take?',
  'How can I contact you?',
];

/** Seed catalogue migrated from the original storefront data. */
export const SEED_CATEGORIES = [
  { id: 'cat-candles', name: 'Candles', slug: 'candles', description: 'Hand-poured, small-batch candles.', sort: 1 },
  { id: 'cat-flowers', name: 'Flowers', slug: 'flowers', description: 'Seasonal bouquets and arrangements.', sort: 2 },
  { id: 'cat-tulips', name: 'Tulips', slug: 'tulips', description: 'Tulip bouquets in season.', sort: 3 },
  { id: 'cat-gift-sets', name: 'Gift Sets', slug: 'gift-sets', description: 'Ready-to-send gifts and sets.', sort: 4 },
  {
    id: 'cat-seasonal',
    name: 'Seasonal Collections',
    slug: 'seasonal-collections',
    description: 'Limited collections for holidays and seasons.',
    sort: 5,
  },
];

export const SEED_MEDIA = [
  { id: 'img-hero', file: 'hero-1400.webp', title: 'Hero — candle and roses', alt: 'A hand-poured candle beside soft pink and deep red roses.', section: 'hero', width: 1400, height: 1750, size: 222982 },
  { id: 'img-story', file: 'story-800.webp', title: 'Atelier table', alt: 'Hands arranging flowers and candle-making tools on a workbench.', section: 'story', width: 800, height: 533, size: 42368 },
  { id: 'img-gift', file: 'gift-1000.webp', title: 'Gift wrapping', alt: 'A bouquet of dark red roses wrapped by hand.', section: 'gifting', width: 1000, height: 1250, size: 113858 },
  { id: 'img-banner', file: 'candles-wide-1800.webp', title: 'Candles wide', alt: 'Softly lit candles in a warm, dark setting.', section: 'banner', width: 1800, height: 1200, size: 68508 },
  { id: 'img-about', file: 'about-1400.webp', title: 'About the atelier', alt: 'Flowers being arranged in the MercyAmoure work space.', section: 'about', width: 1400, height: 1750, size: 281554 },
  { id: 'img-vanilla', file: 'vanilla-800.webp', title: 'Vanilla Bourbon candle', alt: 'Vanilla Bourbon candle in a blush pink glass vessel beside deep red roses.', section: 'product', width: 800, height: 1000, size: 28588 },
  { id: 'img-rouge', file: 'rouge-800.webp', title: 'Rouge Amour bouquet', alt: 'Rouge Amour bouquet of deep red garden roses wrapped in burgundy paper.', section: 'product', width: 800, height: 1000, size: 117016 },
  { id: 'img-amber', file: 'amber-800.webp', title: 'Amber Blossom candle', alt: 'Amber Blossom candle in a smoked amber glass vessel.', section: 'product', width: 800, height: 1000, size: 21210 },
  { id: 'img-blush', file: 'blush-800.webp', title: 'Blush Melody bouquet', alt: 'Bouquet of mauve and blush garden roses tied with lilac ribbon.', section: 'product', width: 800, height: 1000, size: 39798 },
  { id: 'img-fig', file: 'fig-800.webp', title: 'Fig & Cedar candle', alt: 'Dark glass candles beside deep red roses.', section: 'product', width: 800, height: 1000, size: 20486 },
  { id: 'img-posy', file: 'posy-800.webp', title: 'Petite Posy Box', alt: 'Pink and cream seasonal posy in a white hatbox.', section: 'product', width: 800, height: 1000, size: 27486 },
  { id: 'img-duo', file: 'duo-800.webp', title: 'The Atelier Duo', alt: 'Two lit amber candles beside a book and a cup of coffee.', section: 'product', width: 800, height: 1000, size: 66412 },
  { id: 'img-golden', file: 'golden-800.webp', title: 'Golden Hour Pillars', alt: 'Three lit garnet-red pillar candles.', section: 'product', width: 800, height: 1000, size: 28486 },
];

export const SEED_PRODUCTS = [
  {
    id: 'vanilla', name: 'Vanilla Bourbon Candle', price_cents: 3800, category_id: 'cat-candles', image_id: 'img-vanilla',
    notes: 'Bourbon vanilla · tonka bean · warm amber',
    description: 'A soft, enveloping candle for slow evenings. Hand-poured in small batches with a 45-hour burn.',
    featured: true, bestseller: true, sort: 1,
  },
  {
    id: 'rouge', name: 'Rouge Amour Bouquet', price_cents: 6500, category_id: 'cat-flowers', image_id: 'img-rouge',
    notes: '25 red garden roses · eucalyptus · baby’s breath',
    description: 'Our signature declaration. Deep red garden roses, hand-tied and wrapped in burgundy paper.',
    featured: true, bestseller: true, sort: 2,
  },
  {
    id: 'amber', name: 'Amber Blossom Candle', price_cents: 3400, category_id: 'cat-candles', image_id: 'img-amber',
    notes: 'Amber · cherry blossom · white musk',
    description: 'Warm resin and spring blossom in a smoked amber vessel. A quiet glow for the bath or bedside.',
    featured: true, bestseller: true, sort: 3,
  },
  {
    id: 'blush', name: 'Blush Melody Bouquet', price_cents: 5800, category_id: 'cat-flowers', image_id: 'img-blush',
    notes: 'Blush roses · ranunculus · eucalyptus',
    description: 'A softer note: mauve and blush roses gathered loosely and tied with a length of lilac silk.',
    featured: true, bestseller: true, sort: 4,
  },
  {
    id: 'fig', name: 'Fig & Cedar Candle', price_cents: 3600, category_id: 'cat-candles', image_id: 'img-fig',
    notes: 'Black fig · cedarwood · vetiver',
    description: 'Green fig and dry cedar, grounded with vetiver. Our most quietly magnetic scent.',
    featured: false, bestseller: false, sort: 5,
  },
  {
    id: 'posy', name: 'Petite Posy Box', price_cents: 4500, category_id: 'cat-gift-sets', image_id: 'img-posy',
    notes: 'Seasonal posy · hatbox · silk ribbon',
    description: 'A small, perfect gesture. Seasonal blooms arranged in our signature ivory hatbox.',
    featured: false, bestseller: false, sort: 6,
  },
  {
    id: 'duo', name: 'The Atelier Duo', price_cents: 7200, category_id: 'cat-gift-sets', image_id: 'img-duo',
    notes: 'Two candles · gift box · handwritten note',
    description: 'Two of our slow-burning candles, boxed with a note card in your own words.',
    featured: false, bestseller: false, sort: 7,
  },
  {
    id: 'golden', name: 'Golden Hour Pillars', price_cents: 4200, category_id: 'cat-candles', image_id: 'img-golden',
    notes: 'Set of three · unscented · 40 hour burn',
    description: 'A trio of tall, unscented pillars in a deep garnet red. Made for long tables and late suppers.',
    featured: false, bestseller: false, sort: 8,
  },
];
