// Run once: npm run migrate
// Safe to re-run on existing installs — all statements are idempotent.
import pool from './pool.js';

// Step 1 — core tables (no new columns yet)
const SQL_TABLES = `
CREATE TABLE IF NOT EXISTS articles (
  id          BIGSERIAL PRIMARY KEY,
  feed_id     TEXT        NOT NULL,
  feed_name   TEXT        NOT NULL,
  category    TEXT        NOT NULL,
  guid        TEXT        NOT NULL,
  title       TEXT        NOT NULL,
  link        TEXT        NOT NULL,
  description TEXT,
  author      TEXT,
  pub_date    TIMESTAMPTZ,
  image_url   TEXT,
  fetched_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT articles_guid_feed_unique UNIQUE (feed_id, guid)
);

CREATE TABLE IF NOT EXISTS feed_meta (
  feed_id        TEXT PRIMARY KEY,
  last_fetched   TIMESTAMPTZ,
  last_etag      TEXT,
  last_modified  TEXT,
  item_count     INT DEFAULT 0,
  error_count    INT DEFAULT 0,
  last_error     TEXT
);
`;

// Step 2 — add new columns to existing installs (all idempotent)
// content_scraped is added nullable first, default set after, then NOT NULL
// constraint added — this is the only order Postgres accepts on live tables.
const SQL_COLUMNS = `
ALTER TABLE articles ADD COLUMN IF NOT EXISTS content      TEXT;
ALTER TABLE articles ADD COLUMN IF NOT EXISTS scrape_error TEXT;
ALTER TABLE articles ADD COLUMN IF NOT EXISTS scraped_at   TIMESTAMPTZ;

ALTER TABLE articles ADD COLUMN IF NOT EXISTS content_scraped BOOLEAN;
UPDATE articles SET content_scraped = FALSE WHERE content_scraped IS NULL;
ALTER TABLE articles ALTER COLUMN content_scraped SET DEFAULT FALSE;
ALTER TABLE articles ALTER COLUMN content_scraped SET NOT NULL;
`;

// Step 3 — indexes (safe to run after columns exist)
const SQL_INDEXES = `
CREATE INDEX IF NOT EXISTS idx_articles_category_pub ON articles (category,  pub_date DESC);
CREATE INDEX IF NOT EXISTS idx_articles_feed_pub     ON articles (feed_id,   pub_date DESC);
CREATE INDEX IF NOT EXISTS idx_articles_pub_date     ON articles (pub_date   DESC);
CREATE INDEX IF NOT EXISTS idx_articles_fetched_at   ON articles (fetched_at DESC);
CREATE INDEX IF NOT EXISTS idx_articles_unscraped    ON articles (id) WHERE content_scraped = FALSE;

CREATE INDEX IF NOT EXISTS idx_articles_fts ON articles
  USING gin(to_tsvector('english',
    coalesce(title,'') || ' ' || coalesce(description,'') || ' ' || coalesce(content,'')
  ));
`;

async function migrate() {
  const client = await pool.connect();
  try {
    console.log('[migrate] Running migrations…');
    await client.query('BEGIN');
    await client.query(SQL_TABLES);
    await client.query(SQL_COLUMNS);
    await client.query('COMMIT');
    // Indexes outside the transaction — CREATE INDEX can't run inside one
    await client.query(SQL_INDEXES);
    console.log('[migrate] Done — tables, columns, and indexes are ready.');
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch {}
    console.error('[migrate] Error:', err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

migrate();
