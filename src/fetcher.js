import { XMLParser } from "fast-xml-parser";
import { feeds } from "./feeds.js";
import {
  getFeedMetaById,
  getUnscrapedArticles,
  purgeOldArticles,
  updateFeedMeta,
  upsertArticles,
} from "./db/articleRepo.js";
import { scrapeNewArticles } from "./scraper.js";

const USER_AGENT =
  "NewsFeedWorker/2.0 (+https://news.palmertech.co.uk)";
const FEED_TIMEOUT_MS = 10_000;
const FEED_BATCH_SIZE = 5;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "",
  trimValues: true,
  parseTagValue: false,
  parseAttributeValue: false,
});

function ensureArray(value) {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

function pickText(value) {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) return pickText(value[0]);
  if (typeof value === "object") {
    return (
      value["#text"] ||
      value.__cdata ||
      value["content:encoded"] ||
      value.href ||
      ""
    );
  }
  return String(value);
}

function stripHtml(value) {
  return pickText(value).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function pickLink(item) {
  if (typeof item.link === "string") return item.link;

  for (const link of ensureArray(item.link)) {
    if (!link) continue;
    if (typeof link === "string") return link;
    if (!link.rel || link.rel === "alternate") return link.href || "";
  }

  return pickText(item.id);
}

function extractImage(item) {
  const mediaContent = ensureArray(item["media:content"]);
  const mediaThumb = ensureArray(item["media:thumbnail"]);
  const enclosures = ensureArray(item.enclosure);

  for (const entry of [...mediaContent, ...mediaThumb]) {
    if (entry?.url) return entry.url;
  }

  for (const entry of enclosures) {
    if (entry?.url && String(entry.type || "").startsWith("image/")) {
      return entry.url;
    }
  }

  const html =
    pickText(item["content:encoded"]) ||
    pickText(item.description) ||
    pickText(item.summary) ||
    pickText(item.content);
  const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
  return match ? match[1] : null;
}

function getFeedItems(parsed) {
  const rssItems = parsed?.rss?.channel?.item;
  if (rssItems) return ensureArray(rssItems);

  const atomItems = parsed?.feed?.entry;
  if (atomItems) return ensureArray(atomItems);

  return [];
}

function normaliseItem(item, feed) {
  const guid = pickText(item.guid) || pickText(item.id) || pickLink(item) || pickText(item.title);
  if (!guid) return null;

  const title = stripHtml(item.title).slice(0, 400);
  if (!title) return null;

  const published = pickText(item.pubDate) || pickText(item.published) || pickText(item.updated);
  const pubDate = published ? Date.parse(published) : null;
  const description = stripHtml(
    item.description || item.summary || item["content:encoded"] || item.content,
  ).slice(0, 500);

  return {
    feedId: feed.id,
    feedName: feed.name,
    category: feed.category,
    guid,
    title,
    link: pickLink(item),
    description: description || null,
    author: stripHtml(item.creator || item.author) || null,
    pubDate: Number.isFinite(pubDate) ? pubDate : null,
    imageUrl: extractImage(item),
  };
}

async function fetchText(url, headers = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FEED_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": USER_AGENT,
        ...headers,
      },
      redirect: "follow",
      signal: controller.signal,
    });

    return response;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFeed(env, feed) {
  try {
    const meta = await getFeedMetaById(env, feed.id);
    const requestHeaders = {};
    if (meta?.last_etag) requestHeaders["If-None-Match"] = meta.last_etag;
    if (meta?.last_modified) requestHeaders["If-Modified-Since"] = meta.last_modified;

    const response = await fetchText(feed.url, requestHeaders);

    if (response.status === 304) {
      return { feedId: feed.id, newItems: 0, error: null };
    }

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }

    const xml = await response.text();
    const parsed = parser.parse(xml);
    const items = getFeedItems(parsed)
      .map((item) => normaliseItem(item, feed))
      .filter(Boolean);

    const newCount = await upsertArticles(env, items);
    await updateFeedMeta(env, feed.id, {
      etag: response.headers.get("etag"),
      lastModified: response.headers.get("last-modified"),
      itemCount: items.length,
    });

    return { feedId: feed.id, newItems: newCount, error: null };
  } catch (error) {
    const message = error.message || String(error);
    await updateFeedMeta(env, feed.id, { error: message });
    return { feedId: feed.id, newItems: 0, error: message };
  }
}

export async function fetchAllFeeds(env) {
  const enabledFeeds = feeds.filter((feed) => feed.enabled);
  const results = [];

  for (let index = 0; index < enabledFeeds.length; index += FEED_BATCH_SIZE) {
    const batch = enabledFeeds.slice(index, index + FEED_BATCH_SIZE);
    const batchResults = await Promise.all(batch.map((feed) => fetchFeed(env, feed)));
    results.push(...batchResults);
  }

  const totalNew = results.reduce((sum, result) => sum + result.newItems, 0);
  const errors = results.filter((result) => result.error).length;

  const unscraped = await getUnscrapedArticles(env, 50);
  const scraped = unscraped.length ? await scrapeNewArticles(env, unscraped) : 0;

  const retentionDays = Number.parseInt(env.RETENTION_DAYS || "30", 10);
  const purged = await purgeOldArticles(env, retentionDays);

  return {
    totalNew,
    errors,
    scraped,
    purged,
    results,
  };
}
