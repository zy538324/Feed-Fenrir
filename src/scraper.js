// src/scraper.js
// Scrapes full article content from a URL using @mozilla/readability.
// Returns cleaned HTML suitable for storing in the DB and rendering in-app.

import fetch  from 'node-fetch';
import { JSDOM } from 'jsdom';
import { Readability } from '@mozilla/readability';

const USER_AGENT =
  'Mozilla/5.0 (compatible; NewsFeedBot/1.0; +https://news.palmertech.co.uk)';

const SCRAPE_TIMEOUT_MS = 12000;
const MAX_CONTENT_BYTES = 500_000; // ~500 KB HTML cap before Readability

/**
 * Scrape a single article URL.
 * Returns { title, byline, content, excerpt, siteName } or throws on failure.
 * `content` is sanitised HTML; `excerpt` is plain text (~200 chars).
 */
export async function scrapeArticle(url) {
  const controller = new AbortController();
  const timer      = setTimeout(() => controller.abort(), SCRAPE_TIMEOUT_MS);

  let html;
  try {
    const res = await fetch(url, {
      signal:   controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent':      USER_AGENT,
        'Accept':          'text/html,application/xhtml+xml',
        'Accept-Language': 'en-GB,en;q=0.9',
      },
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    // Read up to MAX_CONTENT_BYTES to avoid storing enormous pages
    const buf  = await res.arrayBuffer();
    const full = Buffer.from(buf);
    html = full.slice(0, MAX_CONTENT_BYTES).toString('utf8');
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }

  const dom     = new JSDOM(html, { url });
  const reader  = new Readability(dom.window.document, {
    charThreshold: 100,
    keepClasses:   false,
  });
  const article = reader.parse();

  if (!article || !article.content) {
    throw new Error('Readability could not extract content');
  }

  return {
    title:    article.title    || null,
    byline:   article.byline   || null,
    content:  sanitiseHtml(article.content),
    excerpt:  article.excerpt  ? article.excerpt.slice(0, 300) : null,
    siteName: article.siteName || null,
  };
}

/**
 * Scrape a batch of articles that don't yet have content.
 * Runs sequentially with a small delay between requests to be polite.
 * Returns the number of articles successfully scraped.
 */
export async function scrapeNewArticles(articles) {
  let scraped = 0;
  for (const article of articles) {
    try {
      const result = await scrapeArticle(article.link);
      await import('./db/articleRepo.js').then(m =>
        m.updateArticleContent(article.id, result)
      );
      scraped++;
    } catch (err) {
      // Non-fatal — article stays in DB with null content, card links out
      await import('./db/articleRepo.js').then(m =>
        m.markScrapeAttempted(article.id, err.message)
      );
    }
    // Polite delay — 300ms between requests per domain would be ideal but
    // since we're mixing domains a flat delay is fine
    await delay(300);
  }
  return scraped;
}

/**
 * Strip unsafe tags/attrs from Readability output.
 * Readability already removes scripts; we additionally remove iframes,
 * forms, and on* event attributes.
 */
function sanitiseHtml(html) {
  return html
    .replace(/<(script|iframe|form|object|embed|video|audio)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]+ on\w+="[^"]*"/gi, '')
    .replace(/javascript:/gi, '');
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
