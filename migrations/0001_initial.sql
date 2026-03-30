CREATE TABLE IF NOT EXISTS articles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  feed_id TEXT NOT NULL,
  feed_name TEXT NOT NULL,
  category TEXT NOT NULL,
  guid TEXT NOT NULL,
  title TEXT NOT NULL,
  link TEXT NOT NULL,
  description TEXT,
  author TEXT,
  pub_date INTEGER,
  image_url TEXT,
  fetched_at INTEGER NOT NULL,
  content TEXT,
  content_scraped INTEGER NOT NULL DEFAULT 0,
  scrape_error TEXT,
  scraped_at INTEGER,
  UNIQUE(feed_id, guid)
);

CREATE TABLE IF NOT EXISTS feed_meta (
  feed_id TEXT PRIMARY KEY,
  last_fetched INTEGER,
  last_etag TEXT,
  last_modified TEXT,
  item_count INTEGER NOT NULL DEFAULT 0,
  error_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT
);

CREATE TABLE IF NOT EXISTS mfa_secrets (
  username TEXT PRIMARY KEY,
  totp_secret TEXT NOT NULL,
  verified INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS app_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_articles_category_pub
  ON articles (category, pub_date DESC);

CREATE INDEX IF NOT EXISTS idx_articles_feed_pub
  ON articles (feed_id, pub_date DESC);

CREATE INDEX IF NOT EXISTS idx_articles_pub_date
  ON articles (pub_date DESC);

CREATE INDEX IF NOT EXISTS idx_articles_fetched_at
  ON articles (fetched_at DESC);

CREATE INDEX IF NOT EXISTS idx_articles_unscraped
  ON articles (content_scraped, scraped_at DESC);
