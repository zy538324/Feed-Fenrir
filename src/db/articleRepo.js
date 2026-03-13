import pool from './pool.js';

const RETENTION_DAYS = parseInt(process.env.RETENTION_DAYS || '30', 10);

export async function upsertArticles(articles) {
  if (!articles.length) return 0;
  const client = await pool.connect();
  let newCount = 0;
  try {
    await client.query('BEGIN');
    for (const a of articles) {
      const res = await client.query(
        `INSERT INTO articles
           (feed_id, feed_name, category, guid, title, link, description, author, pub_date, image_url)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (feed_id, guid) DO NOTHING
         RETURNING id`,
        [a.feedId, a.feedName, a.category, a.guid, a.title,
         a.link, a.description, a.author, a.pubDate, a.imageUrl]
      );
      if (res.rowCount > 0) newCount++;
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  return newCount;
}

/**
 * Returns articles that have not yet been scraped (content_scraped = false
 * and no previous scrape error, or scrape_error IS NOT NULL but scraped_at
 * is older than 24h — allows one retry).
 */
export async function getUnscrapedArticles(limit = 50) {
  const { rows } = await pool.query(
    `SELECT id, link FROM articles
     WHERE content_scraped = FALSE
       AND (
         scrape_error IS NULL
         OR scraped_at < NOW() - INTERVAL '24 hours'
       )
     ORDER BY pub_date DESC NULLS LAST
     LIMIT $1`,
    [limit]
  );
  return rows;
}

/** Store scraped content against an article */
export async function updateArticleContent(id, { title, byline, content, excerpt, siteName }) {
  await pool.query(
    `UPDATE articles
     SET content         = $2,
         content_scraped = TRUE,
         scrape_error    = NULL,
         scraped_at      = NOW(),
         -- Override description with cleaner excerpt if we got one
         description     = COALESCE($3, description),
         author          = COALESCE($4, author)
     WHERE id = $1`,
    [id, content, excerpt, byline]
  );
}

/** Record that scraping was attempted but failed */
export async function markScrapeAttempted(id, error) {
  await pool.query(
    `UPDATE articles
     SET content_scraped = FALSE,
         scrape_error    = $2,
         scraped_at      = NOW()
     WHERE id = $1`,
    [id, error ? String(error).slice(0, 500) : 'unknown']
  );
}

/**
 * Fetch articles for the frontend.
 * Returns content HTML when available so the frontend can render inline.
 * The `search` param must already have ILIKE wildcards escaped by the caller.
 */
export async function getArticles({ category, feedId, search, limit = 50, offset = 0 }) {
  const conditions = [];
  const params     = [];
  let   p          = 1;

  if (category) { conditions.push(`category = $${p++}`); params.push(category); }
  if (feedId)   { conditions.push(`feed_id  = $${p++}`); params.push(feedId); }
  if (search) {
    conditions.push(`(title ILIKE $${p} OR description ILIKE $${p}) ESCAPE '\\'`);
    params.push(`%${search}%`);
    p++;
  }

  const where       = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const countParams = [...params];
  params.push(limit, offset);

  const sql = `
    SELECT id, feed_id, feed_name, category, guid, title, link,
           description, author, pub_date, image_url,
           content, content_scraped, fetched_at
    FROM   articles
    ${where}
    ORDER  BY pub_date DESC NULLS LAST
    LIMIT  $${p} OFFSET $${p + 1}
  `;

  const [rows, count] = await Promise.all([
    pool.query(sql, params),
    pool.query(`SELECT COUNT(*) FROM articles ${where}`, countParams),
  ]);

  return { articles: rows.rows, total: parseInt(count.rows[0].count, 10) };
}

export async function getCategorySummary() {
  const { rows } = await pool.query(`
    SELECT category, COUNT(*) AS total,
           MAX(pub_date) AS latest_pub, MAX(fetched_at) AS latest_fetch
    FROM   articles
    GROUP  BY category ORDER BY category
  `);
  return rows;
}

export async function purgeOldArticles() {
  const { rowCount } = await pool.query(
    `DELETE FROM articles WHERE fetched_at < NOW() - ($1 || ' days')::interval`,
    [String(RETENTION_DAYS)]
  );
  if (rowCount > 0) console.log(`[purge] Removed ${rowCount} articles older than ${RETENTION_DAYS} days`);
  return rowCount;
}

export async function updateFeedMeta(feedId, { etag, lastModified, itemCount, error } = {}) {
  if (error) {
    await pool.query(
      `INSERT INTO feed_meta (feed_id, last_fetched, error_count, last_error)
       VALUES ($1, NOW(), 1, $2)
       ON CONFLICT (feed_id) DO UPDATE
         SET last_fetched = NOW(), error_count = feed_meta.error_count + 1, last_error = $2`,
      [feedId, error]
    );
  } else {
    await pool.query(
      `INSERT INTO feed_meta (feed_id, last_fetched, last_etag, last_modified, item_count, error_count, last_error)
       VALUES ($1, NOW(), $2, $3, $4, 0, NULL)
       ON CONFLICT (feed_id) DO UPDATE
         SET last_fetched = NOW(), last_etag = $2, last_modified = $3,
             item_count = $4, error_count = 0, last_error = NULL`,
      [feedId, etag || null, lastModified || null, itemCount]
    );
  }
}

export async function getFeedMeta() {
  const { rows } = await pool.query('SELECT * FROM feed_meta ORDER BY feed_id');
  return rows;
}

export async function getFeedMetaById(feedId) {
  const { rows } = await pool.query('SELECT * FROM feed_meta WHERE feed_id = $1', [feedId]);
  return rows[0] || null;
}
