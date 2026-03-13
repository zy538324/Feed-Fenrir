// Fetches all enabled RSS feeds, deduplicates against DB, stores new items,
// then scrapes full article content for any newly inserted articles.

import fetch  from 'node-fetch';
import Parser from 'rss-parser';
import { feeds }                                                        from './feeds.js';
import { upsertArticles, updateFeedMeta, purgeOldArticles,
         getFeedMetaById, getUnscrapedArticles }                        from './db/articleRepo.js';
import { scrapeNewArticles }                                            from './scraper.js';

const USER_AGENT = 'NewsFeedApp/1.0 (+https://news.palmertech.co.uk)';

const parser = new Parser({
  timeout: 10000,
  headers: { 'User-Agent': USER_AGENT },
  customFields: {
    item: [
      ['media:content',   'mediaContent',   { keepArray: false }],
      ['media:thumbnail', 'mediaThumbnail', { keepArray: false }],
      ['enclosure',       'enclosure'],
    ],
  },
});

function extractImage(item) {
  if (item?.mediaContent?.$?.url)   return item.mediaContent.$.url;
  if (item?.mediaThumbnail?.$?.url) return item.mediaThumbnail.$.url;
  if (item?.enclosure?.url && item.enclosure.type?.startsWith('image/')) return item.enclosure.url;
  const html  = item.content || item.contentSnippet || item.summary || '';
  const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
  return match ? match[1] : null;
}

function normaliseItem(item, feed) {
  const guid = item.guid || item.id || item.link || item.title;
  if (!guid) return null;
  const rawDesc     = item.contentSnippet || item.summary || item.content || '';
  const description = rawDesc.replace(/<[^>]+>/g, '').trim().slice(0, 500) || null;
  return {
    feedId:      feed.id,
    feedName:    feed.name,
    category:    feed.category,
    guid,
    title:       (item.title || '').trim().slice(0, 400),
    link:        item.link || item.guid || '',
    description,
    author:      item.creator || item.author || null,
    pubDate:     item.pubDate ? new Date(item.pubDate) : null,
    imageUrl:    extractImage(item),
  };
}

async function fetchFeed(feed) {
  try {
    const meta       = await getFeedMetaById(feed.id);
    const reqHeaders = { 'User-Agent': USER_AGENT };
    if (meta?.last_etag)     reqHeaders['If-None-Match']     = meta.last_etag;
    if (meta?.last_modified) reqHeaders['If-Modified-Since'] = meta.last_modified;

    const response = await fetch(feed.url, { headers: reqHeaders, redirect: 'follow' });

    if (response.status === 304) {
      console.log(`[fetch] ${feed.name}: 304 Not Modified — skipped`);
      return { feedId: feed.id, newItems: 0, error: null };
    }
    if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);

    const etag         = response.headers.get('etag')          || null;
    const lastModified = response.headers.get('last-modified') || null;
    const text         = await response.text();
    const result       = await parser.parseString(text);

    const items = (result.items || [])
      .map(item => normaliseItem(item, feed))
      .filter(Boolean);

    const newCount = await upsertArticles(items);
    await updateFeedMeta(feed.id, { etag, lastModified, itemCount: items.length });
    console.log(`[fetch] ${feed.name}: ${items.length} items, ${newCount} new`);
    return { feedId: feed.id, newItems: newCount, error: null };

  } catch (err) {
    const msg = err.message || String(err);
    console.warn(`[fetch] ${feed.name}: ERROR — ${msg}`);
    await updateFeedMeta(feed.id, { error: msg });
    return { feedId: feed.id, newItems: 0, error: msg };
  }
}

export async function fetchAllFeeds() {
  const enabled = feeds.filter(f => f.enabled);
  console.log(`[fetch] Starting refresh of ${enabled.length} feeds…`);

  // Fetch RSS in batches of 5
  const BATCH   = 5;
  const results = [];
  for (let i = 0; i < enabled.length; i += BATCH) {
    const batchResults = await Promise.all(enabled.slice(i, i + BATCH).map(fetchFeed));
    results.push(...batchResults);
  }

  const totalNew = results.reduce((sum, r) => sum + r.newItems, 0);
  const errors   = results.filter(r => r.error).length;
  console.log(`[fetch] Refresh complete — ${totalNew} new articles, ${errors} feed errors.`);

  // Scrape full content for any articles not yet scraped
  // Runs after RSS fetch so it never blocks the feed cycle
  const unscraped = await getUnscrapedArticles(50);
  if (unscraped.length > 0) {
    console.log(`[scrape] Scraping content for ${unscraped.length} articles…`);
    const scraped = await scrapeNewArticles(unscraped);
    console.log(`[scrape] Done — ${scraped}/${unscraped.length} articles scraped.`);
  }

  await purgeOldArticles();
  return { totalNew, errors, results };
}
