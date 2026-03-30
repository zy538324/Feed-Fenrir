import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import {
  markScrapeAttempted,
  updateArticleContent,
} from "./db/articleRepo.js";

const USER_AGENT =
  "Mozilla/5.0 (compatible; PalmerTechNewsBot/2.0; +https://news.palmertech.co.uk)";
const SCRAPE_TIMEOUT_MS = 12_000;
const MAX_CONTENT_BYTES = 500_000;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sanitiseHtml(html) {
  return html
    .replace(
      /<(script|iframe|form|object|embed|video|audio)[^>]*>[\s\S]*?<\/\1>/gi,
      "",
    )
    .replace(/\s(on\w+)=(".*?"|'.*?'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "");
}

export async function scrapeArticle(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SCRAPE_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-GB,en;q=0.9",
      },
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const bytes = await response.arrayBuffer();
    const limited = bytes.slice(0, MAX_CONTENT_BYTES);
    const html = new TextDecoder().decode(limited);

    const { document } = parseHTML(html);
    const article = new Readability(document, {
      charThreshold: 100,
      keepClasses: false,
    }).parse();

    if (!article?.content) {
      throw new Error("Readability could not extract content");
    }

    return {
      title: article.title || null,
      byline: article.byline || null,
      content: sanitiseHtml(article.content),
      excerpt: article.excerpt ? article.excerpt.slice(0, 300) : null,
      siteName: article.siteName || null,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function scrapeNewArticles(env, articles) {
  let scraped = 0;

  for (const article of articles) {
    try {
      const result = await scrapeArticle(article.link);
      await updateArticleContent(env, article.id, result);
      scraped += 1;
    } catch (error) {
      await markScrapeAttempted(env, article.id, error.message);
    }

    await delay(300);
  }

  return scraped;
}
