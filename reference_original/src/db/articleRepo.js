import { all, first, run } from "./d1.js";

function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, "\\$&");
}

export async function upsertArticles(env, articles) {
  let newCount = 0;

  for (const article of articles) {
    const result = await run(
      env,
      `INSERT INTO articles (
         feed_id,
         feed_name,
         category,
         guid,
         title,
         link,
         description,
         author,
         pub_date,
         image_url,
         fetched_at
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(feed_id, guid) DO NOTHING`,
      [
        article.feedId,
        article.feedName,
        article.category,
        article.guid,
        article.title,
        article.link,
        article.description,
        article.author,
        article.pubDate,
        article.imageUrl,
        Date.now(),
      ],
    );

    newCount += Number(result.meta?.changes || 0);
  }

  return newCount;
}

export async function getUnscrapedArticles(env, limit = 50) {
  return all(
    env,
    `SELECT id, link
     FROM articles
     WHERE content_scraped = 0
       AND (
         scrape_error IS NULL
         OR scraped_at IS NULL
         OR scraped_at < ?
       )
     ORDER BY pub_date DESC
     LIMIT ?`,
    [Date.now() - 24 * 60 * 60 * 1000, limit],
  );
}

export async function updateArticleContent(env, id, { content, excerpt, byline }) {
  return run(
    env,
    `UPDATE articles
     SET content = ?,
         content_scraped = 1,
         scrape_error = NULL,
         scraped_at = ?,
         description = COALESCE(?, description),
         author = COALESCE(?, author)
     WHERE id = ?`,
    [content, Date.now(), excerpt, byline, id],
  );
}

export async function markScrapeAttempted(env, id, error) {
  return run(
    env,
    `UPDATE articles
     SET content_scraped = 0,
         scrape_error = ?,
         scraped_at = ?
     WHERE id = ?`,
    [String(error || "unknown").slice(0, 500), Date.now(), id],
  );
}

export async function getArticles(
  env,
  { category, feedId, search, limit = 50, offset = 0 },
) {
  const conditions = [];
  const params = [];

  if (category) {
    conditions.push("category = ?");
    params.push(category);
  }

  if (feedId) {
    conditions.push("feed_id = ?");
    params.push(feedId);
  }

  if (search) {
    const term = `%${escapeLike(search)}%`;
    conditions.push(
      `(title LIKE ? ESCAPE '\\'
        OR COALESCE(description, '') LIKE ? ESCAPE '\\'
        OR COALESCE(content, '') LIKE ? ESCAPE '\\')`,
    );
    params.push(term, term, term);
  }

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const rows = await all(
    env,
    `SELECT id,
            feed_id,
            feed_name,
            category,
            guid,
            title,
            link,
            description,
            author,
            pub_date,
            image_url,
            content,
            content_scraped,
            fetched_at
     FROM articles
     ${where}
     ORDER BY pub_date DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  const count = await first(
    env,
    `SELECT COUNT(*) AS total
     FROM articles
     ${where}`,
    params,
  );

  return {
    articles: rows,
    total: Number(count?.total || 0),
  };
}

export async function getCategorySummary(env) {
  return all(
    env,
    `SELECT category,
            COUNT(*) AS total,
            MAX(pub_date) AS latest_pub,
            MAX(fetched_at) AS latest_fetch
     FROM articles
     GROUP BY category
     ORDER BY category`,
  );
}

export async function purgeOldArticles(env, retentionDays) {
  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  const result = await run(
    env,
    "DELETE FROM articles WHERE fetched_at < ?",
    [cutoff],
  );
  return Number(result.meta?.changes || 0);
}

export async function updateFeedMeta(
  env,
  feedId,
  { etag, lastModified, itemCount, error } = {},
) {
  if (error) {
    return run(
      env,
      `INSERT INTO feed_meta (
         feed_id,
         last_fetched,
         error_count,
         last_error
       )
       VALUES (?, ?, 1, ?)
       ON CONFLICT(feed_id) DO UPDATE
         SET last_fetched = excluded.last_fetched,
             error_count = feed_meta.error_count + 1,
             last_error = excluded.last_error`,
      [feedId, Date.now(), error],
    );
  }

  return run(
    env,
    `INSERT INTO feed_meta (
       feed_id,
       last_fetched,
       last_etag,
       last_modified,
       item_count,
       error_count,
       last_error
     )
     VALUES (?, ?, ?, ?, ?, 0, NULL)
     ON CONFLICT(feed_id) DO UPDATE
       SET last_fetched = excluded.last_fetched,
           last_etag = excluded.last_etag,
           last_modified = excluded.last_modified,
           item_count = excluded.item_count,
           error_count = 0,
           last_error = NULL`,
    [feedId, Date.now(), etag || null, lastModified || null, itemCount || 0],
  );
}

export async function getFeedMeta(env) {
  return all(env, "SELECT * FROM feed_meta ORDER BY feed_id");
}

export async function getFeedMetaById(env, feedId) {
  return first(
    env,
    "SELECT * FROM feed_meta WHERE feed_id = ?",
    [feedId],
  );
}
