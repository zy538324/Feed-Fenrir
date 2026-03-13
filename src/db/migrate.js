// Run once: npm run migrate
// Safe to re-run — all statements are idempotent.
import pool from './pool.js';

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

-- Session store (connect-pg-simple)
CREATE TABLE IF NOT EXISTS session (
  sid    VARCHAR    NOT NULL COLLATE "default" PRIMARY KEY,
  sess   JSON       NOT NULL,
  expire TIMESTAMP(6) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_session_expire ON session (expire);

-- Per-user MFA secrets (keyed by username)
CREATE TABLE IF NOT EXISTS mfa_secrets (
  username      TEXT PRIMARY KEY,
  totp_secret   TEXT        NOT NULL,
  verified      BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

const SQL_COLUMNS = `
ALTER TABLE articles ADD COLUMN IF NOT EXISTS content      TEXT;
ALTER TABLE articles ADD COLUMN IF NOT EXISTS scrape_error TEXT;
ALTER TABLE articles ADD COLUMN IF NOT EXISTS scraped_at   TIMESTAMPTZ;

ALTER TABLE articles ADD COLUMN IF NOT EXISTS content_scraped BOOLEAN;
UPDATE articles SET content_scraped = FALSE WHERE content_scraped IS NULL;
ALTER TABLE articles ALTER COLUMN content_scraped SET DEFAULT FALSE;
ALTER TABLE articles ALTER COLUMN content_scraped SET NOT NULL;
`;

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
