/**
 * Server-side schema. Idempotent DDL shared by PostgreSQL (production, e.g.
 * Neon/Supabase/Vercel Postgres) and PGlite (local persistent development).
 */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS admins (
  id text PRIMARY KEY,
  email text UNIQUE NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  last_login_at timestamptz
);

CREATE TABLE IF NOT EXISTS sessions (
  id text PRIMARY KEY,
  admin_id text NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  token_hash text UNIQUE NOT NULL,
  csrf_token text NOT NULL,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL,
  ip_hash text,
  user_agent text
);
CREATE INDEX IF NOT EXISTS sessions_admin_idx ON sessions(admin_id);
CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS rate_limits (
  key text PRIMARY KEY,
  count integer NOT NULL DEFAULT 0,
  window_start bigint NOT NULL,
  blocked_until bigint NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS settings (
  key text PRIMARY KEY,
  draft jsonb NOT NULL,
  published jsonb NOT NULL,
  updated_at timestamptz NOT NULL,
  published_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS content_blocks (
  key text PRIMARY KEY,
  draft jsonb NOT NULL,
  published jsonb NOT NULL,
  updated_at timestamptz NOT NULL,
  published_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id text PRIMARY KEY,
  name text NOT NULL,
  slug text UNIQUE NOT NULL,
  description text NOT NULL DEFAULT '',
  sort integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS media (
  id text PRIMARY KEY,
  filename text NOT NULL,
  original_name text NOT NULL DEFAULT '',
  title text NOT NULL DEFAULT '',
  alt text NOT NULL DEFAULT '',
  section text NOT NULL DEFAULT '',
  mime text NOT NULL DEFAULT 'image/webp',
  width integer NOT NULL DEFAULT 0,
  height integer NOT NULL DEFAULT 0,
  size integer NOT NULL DEFAULT 0,
  storage text NOT NULL DEFAULT 'db',
  url text,
  data bytea,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id text PRIMARY KEY,
  name text NOT NULL,
  slug text UNIQUE NOT NULL,
  description text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  price_cents integer NOT NULL,
  sale_price_cents integer,
  category_id text REFERENCES categories(id) ON DELETE SET NULL,
  image_id text REFERENCES media(id) ON DELETE SET NULL,
  featured boolean NOT NULL DEFAULT false,
  bestseller boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'draft',
  availability text NOT NULL DEFAULT '',
  variations jsonb NOT NULL DEFAULT '[]'::jsonb,
  sort integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS products_category_idx ON products(category_id);
CREATE INDEX IF NOT EXISTS products_status_idx ON products(status);

CREATE TABLE IF NOT EXISTS product_images (
  product_id text NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  media_id text NOT NULL REFERENCES media(id) ON DELETE CASCADE,
  position integer NOT NULL DEFAULT 0,
  PRIMARY KEY (product_id, media_id)
);

CREATE TABLE IF NOT EXISTS promotions (
  id text PRIMARY KEY,
  name text NOT NULL,
  label text NOT NULL DEFAULT '',
  type text NOT NULL CHECK (type IN ('percentage', 'fixed', 'fixed_price')),
  value integer NOT NULL,
  starts_at timestamptz,
  ends_at timestamptz,
  enabled boolean NOT NULL DEFAULT true,
  stackable boolean NOT NULL DEFAULT false,
  badge_color text NOT NULL DEFAULT '#7a2b40',
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS promotion_products (
  promotion_id text NOT NULL REFERENCES promotions(id) ON DELETE CASCADE,
  product_id text NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  PRIMARY KEY (promotion_id, product_id)
);

CREATE TABLE IF NOT EXISTS promotion_history (
  id text PRIMARY KEY,
  promotion_id text NOT NULL,
  action text NOT NULL,
  snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS price_history (
  id text PRIMARY KEY,
  product_id text NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  effective_cents integer NOT NULL,
  regular_cents integer NOT NULL,
  source text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS price_history_product_idx ON price_history(product_id, created_at);

CREATE TABLE IF NOT EXISTS legal_docs (
  slug text PRIMARY KEY,
  title text NOT NULL,
  draft_content text NOT NULL,
  published_content text NOT NULL,
  is_template boolean NOT NULL DEFAULT true,
  draft_updated_at timestamptz NOT NULL,
  published_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS faqs (
  id text PRIMARY KEY,
  question text NOT NULL,
  answer text NOT NULL DEFAULT '',
  sort integer NOT NULL DEFAULT 0,
  published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS safety_docs (
  id text PRIMARY KEY,
  title text NOT NULL,
  scope text NOT NULL DEFAULT 'other',
  product_id text REFERENCES products(id) ON DELETE SET NULL,
  supplier text NOT NULL DEFAULT '',
  doc_date text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  media_id text,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS safety_labels (
  id text PRIMARY KEY,
  product_id text REFERENCES products(id) ON DELETE SET NULL,
  candle_name text NOT NULL DEFAULT '',
  fragrance text NOT NULL DEFAULT '',
  supplier_info text NOT NULL DEFAULT '',
  hazard_classification text NOT NULL DEFAULT '',
  hazard_statements text NOT NULL DEFAULT '',
  precautionary_statements text NOT NULL DEFAULT '',
  allergens text NOT NULL DEFAULT '',
  pictograms jsonb NOT NULL DEFAULT '[]'::jsonb,
  fire_instructions text NOT NULL DEFAULT '',
  label_media_id text,
  reviewed boolean NOT NULL DEFAULT false,
  review_notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS safety_files (
  id text PRIMARY KEY,
  filename text NOT NULL,
  original_name text NOT NULL DEFAULT '',
  mime text NOT NULL,
  size integer NOT NULL DEFAULT 0,
  data bytea NOT NULL,
  created_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id text PRIMARY KEY,
  admin_id text,
  admin_email text NOT NULL DEFAULT '',
  action text NOT NULL,
  entity text NOT NULL DEFAULT '',
  entity_id text NOT NULL DEFAULT '',
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_hash text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_created_idx ON audit_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS messages (
  id text PRIMARY KEY,
  kind text NOT NULL DEFAULT 'contact',
  name text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  topic text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  id text PRIMARY KEY,
  email text UNIQUE NOT NULL,
  unsubscribe_token text,
  unsubscribed_at timestamptz,
  created_at timestamptz NOT NULL
);
`;
