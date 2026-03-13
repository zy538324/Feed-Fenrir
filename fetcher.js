// src/fetcher.js
// Fetches all enabled RSS feeds, deduplicates against DB, stores new items.
// Runs in the background — never blocks the HTTP server.

import Parser from 'rss-parser';
import { feeds } from './feeds.js';
import { upsertArticles, updateFeedMeta, purgeOldArticles } from './db/articleRepo.js';

const parser = new Parser({
  timeout: 10000,
  headers: { 'User-Agent': 'NewsFeedApp/1.0 (+https://github.com/your-org/newsfeed)' },
  customFields: {
    item: [
      ['media:content', 'mediaContent', { keepArray: false }],
      ['media:thumbnail', 'mediaThumbnail', { keepArray: false }],
      ['enclosure', 'enclosure'],
    ],
  },
});

/** Extract the best image URL from a parsed RSS item */
function extractImage(item) {
  if (item?.mediaContent?.$?.url)   return item.mediaContent.$.url;
  if (item?.mediaThumbnail?.$?.url) return item.mediaThumbnail.$.url;
  if (item?.enclosure?.url && item.enclosure.type?.startsWith('image/')) return item.enclosure.url;
  // Try scraping first <img> from content/summary
  const html = item.content || item.contentSnippet || item.summary || '';
  const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
  return match ? match[1] : null;
}

/** Normalise a single RSS item into our DB shape */
function normaliseItem(item, feed) {
  const guid = item.guid || item.id || item.link || item.title;
  if (!guid) return null;

  // Clamp description to 500 chars to keep DB lean
  const rawDesc = item.contentSnippet || item.summary || item.content || '';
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

/** Fetch & persist a single feed. Returns { feedId, newItems, error } */
async function fetchFeed(feed) {
  try {
    const result = await parser.parseURL(feed.url);
    const items = (result.items || [])
      .map(item => normaliseItem(item, feed))
      .filter(Boolean);

    const newCount = await upsertArticles(items);
    await updateFeedMeta(feed.id, { itemCount: items.length });

    console.log(`[fetch] ${feed.name}: ${items.length} items fetched, ${newCount} new`);
    return { feedId: feed.id, newItems: newCount, error: null };
  } catch (err) {
    const msg = err.message || String(err);
    console.warn(`[fetch] ${feed.name}: ERROR — ${msg}`);
    await updateFeedMeta(feed.id, { error: msg });
    return { feedId: feed.id, newItems: 0, error: msg };
  }
}

/** Run all enabled feeds concurrently (max 5 at a time to be polite) */
export async function fetchAllFeeds() {
  const enabled = feeds.filter(f => f.enabled);
  console.log(`[fetch] Starting refresh of ${enabled.length} feeds…`);

  // Process in batches of 5
  const BATCH = 5;
  const results = [];
  for (let i = 0; i < enabled.length; i += BATCH) {
    const batch = enabled.slice(i, i + BATCH);
    const batchResults = await Promise.all(batch.map(fetchFeed));
    results.push(...batchResults);
  }

  const totalNew = results.reduce((sum, r) => sum + r.newItems, 0);
  const errors   = results.filter(r => r.error).length;
  console.log(`[fetch] Refresh complete. ${totalNew} new articles, ${errors} feed errors.`);

  // Housekeeping: purge old articles after each refresh cycle
  await purgeOldArticles();

  return { totalNew, errors, results };
}
