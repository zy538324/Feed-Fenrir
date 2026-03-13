// src/db/migrate.js
// Run once: node src/db/migrate.js
import pool from './pool.js';

const SQL = `
-- Articles table: one row per unique article (keyed by guid/link)
CREATE TABLE IF NOT EXISTS articles (
  id           BIGSERIAL PRIMARY KEY,
  feed_id      TEXT        NOT NULL,
  feed_name    TEXT        NOT NULL,
  category     TEXT        NOT NULL,
  guid         TEXT        NOT NULL,
  title        TEXT        NOT NULL,
  link         TEXT        NOT NULL,
  description  TEXT,
  author       TEXT,
  pub_date     TIMESTAMPTZ,
  image_url    TEXT,
  fetched_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT articles_guid_feed_unique UNIQUE (feed_id, guid)
);

-- Index for fast category + date queries used by the frontend
CREATE INDEX IF NOT EXISTS idx_articles_category_pub  ON articles (category, pub_date DESC);
CREATE INDEX IF NOT EXISTS idx_articles_feed_pub      ON articles (feed_id,  pub_date DESC);
CREATE INDEX IF NOT EXISTS idx_articles_pub_date      ON articles (pub_date DESC);
CREATE INDEX IF NOT EXISTS idx_articles_fetched_at    ON articles (fetched_at DESC);

-- Feed metadata: track last successful fetch & etag per feed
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

async function migrate() {
  const client = await pool.connect();
  try {
    console.log('[migrate] Running migrations…');
    await client.query(SQL);
    console.log('[migrate] Done — tables and indexes are ready.');
  } catch (err) {
    console.error('[migrate] Error:', err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

migrate();
