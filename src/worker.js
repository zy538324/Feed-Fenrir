import { DIGEST_WINDOW_MS, buildDigest, compactKev } from "./digest.js";

const CATEGORY_LABELS = {
  vulnerabilities: "Vulnerabilities",
  threats: "Threats & Breaches",
  industry: "Industry & Analysis",
  detections: "Detections & Research"
};

const FEEDS = [
  { id: "msrc", name: "Microsoft Security Response Center", url: "https://msrc.microsoft.com/update-guide/rss", category: "vulnerabilities" },
  { id: "project_zero", name: "Google Project Zero", url: "https://googleprojectzero.blogspot.com/feeds/posts/default", category: "vulnerabilities" },
  { id: "rapid7", name: "Rapid7 Blog", url: "https://www.rapid7.com/blog/rss/", category: "vulnerabilities" },
  { id: "tenable", name: "Tenable Research", url: "https://www.tenable.com/blog/feed", category: "vulnerabilities" },
  { id: "the_hacker_news", name: "The Hacker News", url: "https://feeds.feedburner.com/TheHackersNews", category: "threats" },
  { id: "bleeping_computer", name: "BleepingComputer", url: "https://www.bleepingcomputer.com/feed/", category: "threats" },
  { id: "krebs", name: "Krebs on Security", url: "https://krebsonsecurity.com/feed/", category: "threats" },
  { id: "threatpost", name: "Threatpost", url: "https://threatpost.com/feed/", category: "threats" },
  { id: "dark_reading", name: "Dark Reading", url: "https://www.darkreading.com/rss.xml", category: "industry" },
  { id: "security_week", name: "SecurityWeek", url: "https://feeds.feedburner.com/securityweek", category: "industry" },
  { id: "schneier", name: "Schneier on Security", url: "https://www.schneier.com/feed/atom/", category: "industry" },
  { id: "helpnet", name: "Help Net Security", url: "https://www.helpnetsecurity.com/feed/", category: "industry" },
  { id: "sans_isc", name: "SANS Internet Storm Center", url: "https://isc.sans.edu/rssfeed.xml", category: "detections" },
  { id: "unit42", name: "Palo Alto Unit 42", url: "https://unit42.paloaltonetworks.com/feed/", category: "detections" },
  { id: "mandiant", name: "Mandiant Threat Intelligence", url: "https://www.mandiant.com/resources/blog/rss.xml", category: "detections" },
  { id: "crowdstrike", name: "CrowdStrike Blog", url: "https://www.crowdstrike.com/blog/feed/", category: "detections" }
];

const CRITICAL_WORDS = ["critical", "rce", "remote code execution", "zero-day", "0-day", "0day", "actively exploited", "wormable", "ransomware"];
const HIGH_WORDS = ["high severity", "exploit", "vulnerability", "privilege escalation", "patch now", "under attack", "breach"];
// Match from the start of a word, so "rce" is not found inside "source" or "Salesforce".
const CRITICAL_RE = new RegExp(`\\b(?:${CRITICAL_WORDS.join("|")})`);
const HIGH_RE = new RegExp(`\\b(?:${HIGH_WORDS.join("|")})`);
const CVE_RE = /CVE-\d{4}-\d{4,7}/gi;
const PBKDF2_ITERATIONS = 100000;
const ACCESS_TOKEN_MAX_AGE = 3600;
const REFRESH_TOKEN_MAX_AGE = 60 * 60 * 24 * 7;
// CISA's own GitHub copy of its Known Exploited Vulnerabilities catalogue
const KEV_URL = "https://raw.githubusercontent.com/cisagov/kev-data/develop/known_exploited_vulnerabilities.json";
const KEV_MAX_AGE_MS = 6 * 60 * 60 * 1000;

function isApiRequest(pathname) {
  return pathname === "/api" || pathname.startsWith("/api/");
}

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...extraHeaders
    }
  });
}

function getCorsHeaders(request, env) {
  const origin = request.headers.get("origin") || "";
  const configured = (env.CORS_ORIGINS || "*").split(",").map((s) => s.trim()).filter(Boolean);
  let allowOrigin = "";
  if (configured.includes("*")) {
    allowOrigin = origin || "*";
  } else if (origin && configured.includes(origin)) {
    allowOrigin = origin;
  }

  if (!allowOrigin) {
    return {};
  }

  return {
    "access-control-allow-origin": allowOrigin,
    "access-control-allow-credentials": "true",
    "access-control-allow-methods": "GET,POST,DELETE,OPTIONS",
    "access-control-allow-headers": "content-type,authorization",
    vary: "origin"
  };
}

function withCors(response, request, env) {
  const headers = new Headers(response.headers);
  const cors = getCorsHeaders(request, env);
  for (const [k, v] of Object.entries(cors)) {
    headers.set(k, v);
  }
  return new Response(response.body, { status: response.status, headers });
}

function parseCookies(request) {
  const raw = request.headers.get("cookie") || "";
  const cookies = {};
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i === -1) continue;
    const key = part.slice(0, i).trim();
    const val = part.slice(i + 1).trim();
    cookies[key] = val;
  }
  return cookies;
}

function b64urlEncode(bytes) {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function b64urlDecode(s) {
  const normalized = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4 || 4)) % 4);
  const binary = atob(normalized);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hmacSign(input, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(input));
  return b64urlEncode(new Uint8Array(sig));
}

async function createToken(payload, secret) {
  const header = { alg: "HS256", typ: "JWT" };
  const encodedHeader = b64urlEncode(new TextEncoder().encode(JSON.stringify(header)));
  const encodedPayload = b64urlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  const signature = await hmacSign(`${encodedHeader}.${encodedPayload}`, secret);
  return `${encodedHeader}.${encodedPayload}.${signature}`;
}

async function verifyToken(token, secret) {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [h, p, s] = parts;
  const expected = await hmacSign(`${h}.${p}`, secret);
  if (!timingSafeEqual(s, expected)) return null;
  try {
    const payload = JSON.parse(new TextDecoder().decode(b64urlDecode(p)));
    if (typeof payload.exp !== "number" || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function randomBytes(length) {
  const out = new Uint8Array(length);
  crypto.getRandomValues(out);
  return out;
}

function bytesToHex(bytes) {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITERATIONS },
    key,
    256
  );
  return `pbkdf2$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(bits))}`;
}

async function verifyPassword(password, hash) {
  const parts = String(hash || "").split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = Number(parts[1]);
  const salt = parts[2];
  const expected = parts[3];
  if (!Number.isFinite(iterations) || !salt || !expected) return false;
  const saltBytes = new Uint8Array(salt.match(/.{1,2}/g).map((h) => Number.parseInt(h, 16)));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: saltBytes, iterations },
    key,
    expected.length * 4
  );
  const actual = bytesToHex(new Uint8Array(bits));
  return timingSafeEqual(actual, expected);
}

async function sha1Hex(input) {
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(input));
  return bytesToHex(new Uint8Array(digest));
}

function cleanHtml(s) {
  return String(s || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 600);
}

function extractSeverity(title, desc) {
  const text = `${title || ""} ${desc || ""}`.toLowerCase();
  if (CRITICAL_RE.test(text)) return "critical";
  if (HIGH_RE.test(text)) return "high";
  return "";
}

function extractCves(title, desc) {
  const found = new Set();
  for (const source of [title || "", desc || ""]) {
    const matches = source.match(CVE_RE) || [];
    for (const m of matches) found.add(m.toUpperCase());
  }
  return Array.from(found).sort();
}

function toArray(v) {
  if (Array.isArray(v)) return v;
  if (v == null) return [];
  return [v];
}

function firstText(v) {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number") return String(v);
  if (typeof v === "object") {
    if (typeof v["#text"] === "string") return v["#text"];
    if (typeof v.content === "string") return v.content;
    if (typeof v.value === "string") return v.value;
  }
  return "";
}

function parseDateMs(v) {
  const t = Date.parse(String(v || ""));
  return Number.isFinite(t) ? t : null;
}

function extractImageFromContent(content) {
  const m = String(content || "").match(/<img[^>]+src=["']([^"']+)["']/i);
  return m ? m[1] : "";
}

function parseRssXml(xml) {
  const items = [];
  const itemBlocks = String(xml).match(/<item\b[\s\S]*?<\/item>/gi) || [];
  for (const block of itemBlocks) {
    const pick = (tag) => {
      const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
      return m ? m[1] : "";
    };
    const rawDescription = pick("description") || pick("content:encoded");
    const image = (() => {
      const media = block.match(/<media:(?:thumbnail|content)[^>]+url=["']([^"']+)["']/i);
      if (media) return media[1];
      const enclosure = block.match(/<enclosure[^>]+type=["']image[^"']*["'][^>]+url=["']([^"']+)["']/i);
      if (enclosure) return enclosure[1];
      return extractImageFromContent(rawDescription);
    })();

    items.push({
      title: cleanHtml(pick("title") || "Untitled"),
      link: cleanHtml(pick("link")),
      description: cleanHtml(rawDescription),
      author: cleanHtml(pick("author") || pick("dc:creator")),
      pubDateMs: parseDateMs(pick("pubDate") || pick("updated") || pick("published")),
      imageUrl: image
    });
  }

  if (items.length > 0) return items;

  const entryBlocks = String(xml).match(/<entry\b[\s\S]*?<\/entry>/gi) || [];
  for (const block of entryBlocks) {
    const pick = (tag) => {
      const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
      return m ? m[1] : "";
    };
    const linkMatch = block.match(/<link[^>]+href=["']([^"']+)["'][^>]*\/?>/i);
    const rawContent = pick("summary") || pick("content") || pick("description");
    const media = block.match(/<media:(?:thumbnail|content)[^>]+url=["']([^"']+)["']/i);
    items.push({
      title: cleanHtml(pick("title") || "Untitled"),
      link: cleanHtml(linkMatch ? linkMatch[1] : pick("link")),
      description: cleanHtml(rawContent),
      author: cleanHtml(pick("author") || pick("name")),
      pubDateMs: parseDateMs(pick("updated") || pick("published")),
      imageUrl: media ? media[1] : extractImageFromContent(rawContent)
    });
  }

  return items;
}

async function setState(env, key, value) {
  await env.DB.prepare(
    "INSERT INTO app_state(key, value_json, updated_at_ms) VALUES(?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at_ms=excluded.updated_at_ms"
  ).bind(key, JSON.stringify(value), Date.now()).run();
}

async function getState(env, key) {
  const row = await env.DB.prepare("SELECT value_json FROM app_state WHERE key=?1").bind(key).first();
  if (!row || !row.value_json) return null;
  try {
    return JSON.parse(row.value_json);
  } catch {
    return null;
  }
}

async function upsertFeedMeta(env, feed, data) {
  await env.DB.prepare(
    "INSERT INTO feed_meta(feed_id, name, category, url, item_count, last_fetched_ms, last_error, last_new) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8) ON CONFLICT(feed_id) DO UPDATE SET name=excluded.name, category=excluded.category, url=excluded.url, item_count=excluded.item_count, last_fetched_ms=excluded.last_fetched_ms, last_error=excluded.last_error, last_new=excluded.last_new"
  ).bind(feed.id, feed.name, feed.category, feed.url, data.itemCount, Date.now(), data.error, data.newCount).run();
}

async function refreshFeeds(env) {
  const nowMs = Date.now();
  const lock = await getState(env, "refresh_lock");
  if (lock && Number(lock.untilMs || 0) > nowMs) {
    return { started: false, reason: "already running" };
  }
  await setState(env, "refresh_lock", { untilMs: nowMs + 120000 });

  let totalNew = 0;
  let errors = 0;

  try {
    for (const feed of FEEDS) {
      let newCount = 0;
      let error = "";
      let parsed = [];
      try {
        const res = await fetch(feed.url, {
          headers: {
            "user-agent": "Mozilla/5.0 (compatible; FeedFenrirWorker/1.0)",
            accept: "application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.8"
          }
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        parsed = parseRssXml(await res.text()).slice(0, 40);
      } catch (e) {
        error = String(e && e.message ? e.message : e);
        errors += 1;
      }

      const seen = new Set();
      for (const entry of parsed) {
        if (!entry.link || seen.has(entry.link)) continue;
        seen.add(entry.link);
        const articleId = await sha1Hex(`${feed.id}|${entry.link}`);
        const severity = extractSeverity(entry.title, entry.description);
        const cves = extractCves(entry.title, entry.description);
        const fetchedAt = Date.now();
        // A stored story is updated only when the source has changed its text.
        const saved = await env.DB.prepare(
          "INSERT INTO articles(id, feed_id, feed_name, category, title, link, description, image_url, pub_date_ms, author, severity, fetched_at_ms) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12) ON CONFLICT(id) DO UPDATE SET title=excluded.title, description=excluded.description, severity=excluded.severity WHERE articles.title<>excluded.title OR articles.description<>excluded.description RETURNING fetched_at_ms"
        ).bind(
          articleId,
          feed.id,
          feed.name,
          feed.category,
          entry.title || "Untitled",
          entry.link,
          entry.description || "",
          entry.imageUrl || "",
          entry.pubDateMs,
          entry.author || "",
          severity || "",
          fetchedAt
        ).first();

        if (saved) {
          if (saved.fetched_at_ms === fetchedAt) newCount += 1;
          for (const cve of cves) {
            await env.DB.prepare("INSERT OR IGNORE INTO article_cves(article_id, cve) VALUES(?1, ?2)").bind(articleId, cve).run();
          }
        }
      }

      totalNew += newCount;
      await upsertFeedMeta(env, feed, { itemCount: parsed.length, error, newCount });
    }

    const intervalMin = Math.max(5, Number(env.REFRESH_INTERVAL_MINUTES || 15));
    const state = {
      running: false,
      lastRun: Date.now(),
      nextRun: Date.now() + intervalMin * 60 * 1000,
      lastResult: { totalNew, errors, feeds: FEEDS.length }
    };
    await setState(env, "refresh_state", state);
    return { started: true, ...state.lastResult };
  } finally {
    await setState(env, "refresh_lock", { untilMs: 0 });
  }
}

async function getKev(env, now) {
  const kev = await getState(env, "kev");
  if (kev && now - kev.syncedMs < KEV_MAX_AGE_MS) return kev;
  try {
    const res = await fetch(KEV_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const fresh = { syncedMs: now, entries: compactKev(await res.json()) };
    await setState(env, "kev", fresh);
    return fresh;
  } catch (e) {
    // The digest still works from the last copy, or from headlines alone. kev_synced_at shows which.
    console.error("CISA list not refreshed:", e);
    return kev;
  }
}

async function updateDigest(env) {
  const now = Date.now();
  const rows = await env.DB.prepare(
    `SELECT a.*, (SELECT GROUP_CONCAT(c.cve) FROM article_cves c WHERE c.article_id = a.id) AS cves_csv
       FROM articles a
      WHERE a.pub_date_ms >= ?1 OR (a.pub_date_ms IS NULL AND a.fetched_at_ms >= ?1)`
  ).bind(now - DIGEST_WINDOW_MS).all();
  const feeds = await env.DB.prepare("SELECT name, item_count, last_error FROM feed_meta").all();
  const picks = (await getState(env, "digest_picks")) || [];

  const built = buildDigest({
    articles: rows.results.map((row) => ({ ...mapArticleRow(row), pub_date: row.pub_date_ms || row.fetched_at_ms })),
    feeds: feeds.results,
    kev: await getKev(env, now),
    picks,
    now
  });
  if (built.picks !== picks) await setState(env, "digest_picks", built.picks);
  await setState(env, "digest", built.digest);
}

async function refreshAndRank(env) {
  const { started } = await refreshFeeds(env);
  if (started) await updateDigest(env);
}

async function getCurrentUser(request, env) {
  const cookies = parseCookies(request);
  let token = cookies.access_token || "";
  if (!token) {
    const auth = request.headers.get("authorization") || "";
    if (auth.startsWith("Bearer ")) token = auth.slice(7);
  }
  if (!token) return null;
  const payload = await verifyToken(token, env.JWT_SECRET);
  if (!payload || payload.type !== "access") return null;
  const user = await env.DB.prepare("SELECT id, email, display_name, role FROM users WHERE id=?1").bind(payload.sub).first();
  return user || null;
}

function makeAuthCookies(access, refresh, secure) {
  const accessCookie = `access_token=${access}; Max-Age=${ACCESS_TOKEN_MAX_AGE}; Path=/; HttpOnly; SameSite=None${secure ? "; Secure" : ""}`;
  const refreshCookie = `refresh_token=${refresh}; Max-Age=${REFRESH_TOKEN_MAX_AGE}; Path=/; HttpOnly; SameSite=None${secure ? "; Secure" : ""}`;
  return [accessCookie, refreshCookie];
}

async function issueAuthResponse(user, env, request) {
  const now = Math.floor(Date.now() / 1000);
  const access = await createToken({ sub: user.id, email: user.email, type: "access", exp: now + ACCESS_TOKEN_MAX_AGE }, env.JWT_SECRET);
  const refresh = await createToken({ sub: user.id, type: "refresh", exp: now + REFRESH_TOKEN_MAX_AGE }, env.JWT_SECRET);
  const secureCookie = new URL(request.url).protocol === "https:";
  const [accessCookie, refreshCookie] = makeAuthCookies(access, refresh, secureCookie);
  const headers = new Headers({ "content-type": "application/json; charset=utf-8" });
  headers.append("set-cookie", accessCookie);
  headers.append("set-cookie", refreshCookie);
  return new Response(
    JSON.stringify({
      id: user.id,
      email: user.email,
      display_name: user.display_name,
      role: user.role || "user",
      access_token: access
    }),
    { status: 200, headers }
  );
}

function parseJsonBody(request) {
  return request.json().catch(() => ({}));
}

function badRequest(message) {
  return json({ detail: message }, 400);
}

function unauthorized(message = "Not authenticated") {
  return json({ detail: message }, 401);
}

function splitCsv(v) {
  return String(v || "").split(",").map((s) => s.trim()).filter(Boolean);
}

function mapArticleRow(row) {
  return {
    id: row.id,
    feed_id: row.feed_id,
    feed_name: row.feed_name,
    category: row.category,
    title: row.title,
    link: row.link,
    description: row.description,
    image_url: row.image_url || "",
    pub_date: row.pub_date_ms,
    author: row.author || "",
    severity: row.severity || "",
    cves: splitCsv(row.cves_csv)
  };
}

async function listArticles(url, env) {
  const category = url.searchParams.get("category") || "";
  const search = url.searchParams.get("search") || "";
  const severity = url.searchParams.get("severity") || "";
  const limit = Math.min(120, Math.max(1, Number(url.searchParams.get("limit") || 30)));
  const offset = Math.max(0, Number(url.searchParams.get("offset") || 0));

  const where = [];
  const bind = [];
  if (category) {
    where.push("a.category = ?");
    bind.push(category);
  }
  if (severity) {
    where.push("a.severity = ?");
    bind.push(severity);
  }
  if (search) {
    where.push("(lower(a.title) LIKE lower(?) OR lower(a.description) LIKE lower(?) OR EXISTS (SELECT 1 FROM article_cves c2 WHERE c2.article_id = a.id AND lower(c2.cve) LIKE lower(?)))");
    const q = `%${search}%`;
    bind.push(q, q, q);
  }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const totalStmt = env.DB.prepare(`SELECT COUNT(*) AS total FROM articles a ${whereSql}`).bind(...bind);
  const totalRow = await totalStmt.first();
  const total = Number(totalRow ? totalRow.total : 0);

  const rows = await env.DB.prepare(
    `SELECT a.*, GROUP_CONCAT(c.cve) AS cves_csv
       FROM articles a
       LEFT JOIN article_cves c ON c.article_id = a.id
       ${whereSql}
      GROUP BY a.id
      ORDER BY COALESCE(a.pub_date_ms, a.fetched_at_ms) DESC
      LIMIT ? OFFSET ?`
  ).bind(...bind, limit, offset).all();

  return json({
    articles: toArray(rows.results || []).map(mapArticleRow),
    total,
    limit,
    offset
  });
}

async function listCategories(env) {
  const rows = await env.DB.prepare("SELECT category, COUNT(*) AS total FROM articles GROUP BY category").all();
  return json({
    categories: toArray(rows.results || []).map((r) => ({ category: r.category, total: Number(r.total || 0) })),
    labels: CATEGORY_LABELS
  });
}

async function listFeeds(env) {
  const rows = await env.DB.prepare("SELECT * FROM feed_meta").all();
  const byId = new Map(toArray(rows.results || []).map((r) => [r.feed_id, r]));
  return json({
    feeds: FEEDS.map((f) => {
      const meta = byId.get(f.id) || {};
      return {
        id: f.id,
        name: f.name,
        category: f.category,
        meta: {
          item_count: Number(meta.item_count || 0),
          last_fetched: meta.last_fetched_ms || null,
          last_error: meta.last_error || "",
          last_new: Number(meta.last_new || 0)
        }
      };
    })
  });
}

async function listBookmarks(user, env) {
  const rows = await env.DB.prepare(
    `SELECT a.*, GROUP_CONCAT(c.cve) AS cves_csv, b.created_at_ms AS bookmarked_at
       FROM bookmarks b
       JOIN articles a ON a.id = b.article_id
       LEFT JOIN article_cves c ON c.article_id = a.id
      WHERE b.user_id = ?1
      GROUP BY a.id, b.created_at_ms
      ORDER BY b.created_at_ms DESC`
  ).bind(user.id).all();
  const articles = toArray(rows.results || []).map(mapArticleRow);
  return json({ articles, ids: articles.map((a) => a.id) });
}

async function getDigest(env) {
  const digest = await getState(env, "digest");
  if (!digest) return json({ detail: "No digest yet. The next feed refresh builds it." }, 503);
  return json(digest);
}

async function ensureAuth(request, env) {
  const user = await getCurrentUser(request, env);
  if (!user) return { user: null, response: unauthorized() };
  return { user, response: null };
}

async function handleApi(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname;

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204 });
  }

  if (path === "/api/" || path === "/api") {
    return json({ app: "CyberFeed", ok: true });
  }

  if (!env.JWT_SECRET) {
    return json({ detail: "JWT_SECRET is required" }, 500);
  }

  if (path === "/api/auth/register" && request.method === "POST") {
    const body = await parseJsonBody(request);
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const displayName = String(body.display_name || "").trim();
    if (!email || !email.includes("@")) return badRequest("Valid email is required");
    if (password.length < 6) return badRequest("Password must be at least 6 characters");
    const existing = await env.DB.prepare("SELECT id FROM users WHERE email=?1").bind(email).first();
    if (existing) return badRequest("Email already registered");
    const id = crypto.randomUUID();
    await env.DB.prepare(
      "INSERT INTO users(id, email, password_hash, display_name, role, created_at_ms) VALUES(?1, ?2, ?3, ?4, 'user', ?5)"
    ).bind(id, email, await hashPassword(password), displayName || email.split("@")[0], Date.now()).run();
    const user = await env.DB.prepare("SELECT id, email, display_name, role FROM users WHERE id=?1").bind(id).first();
    return issueAuthResponse(user, env, request);
  }

  if (path === "/api/auth/login" && request.method === "POST") {
    const body = await parseJsonBody(request);
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const ip = request.headers.get("cf-connecting-ip") || "?";
    const identifier = `${ip}:${email}`;

    const attempts = await env.DB.prepare("SELECT count, locked_until_ms FROM login_attempts WHERE identifier=?1").bind(identifier).first();
    if (attempts && Number(attempts.count || 0) >= 5 && Number(attempts.locked_until_ms || 0) > Date.now()) {
      return json({ detail: "Too many attempts. Try again later." }, 429);
    }

    const user = await env.DB.prepare("SELECT id, email, display_name, role, password_hash FROM users WHERE email=?1").bind(email).first();
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      await env.DB.prepare(
        "INSERT INTO login_attempts(identifier, count, locked_until_ms) VALUES(?1, 1, ?2) ON CONFLICT(identifier) DO UPDATE SET count = count + 1, locked_until_ms = excluded.locked_until_ms"
      ).bind(identifier, Date.now() + 15 * 60 * 1000).run();
      return unauthorized("Invalid credentials");
    }

    await env.DB.prepare("DELETE FROM login_attempts WHERE identifier=?1").bind(identifier).run();
    return issueAuthResponse({ id: user.id, email: user.email, display_name: user.display_name, role: user.role }, env, request);
  }

  if (path === "/api/auth/logout" && request.method === "POST") {
    const secureCookie = new URL(request.url).protocol === "https:";
    const c1 = `access_token=; Max-Age=0; Path=/; HttpOnly; SameSite=None${secureCookie ? "; Secure" : ""}`;
    const c2 = `refresh_token=; Max-Age=0; Path=/; HttpOnly; SameSite=None${secureCookie ? "; Secure" : ""}`;
    const headers = new Headers({ "content-type": "application/json; charset=utf-8" });
    headers.append("set-cookie", c1);
    headers.append("set-cookie", c2);
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
  }

  if (path === "/api/auth/me" && request.method === "GET") {
    const user = await getCurrentUser(request, env);
    if (!user) return unauthorized();
    return json(user);
  }

  // The only story data readable without a login. DIGEST_PUBLIC in wrangler.toml turns that off.
  if (path === "/api/digest" && request.method === "GET" && env.DIGEST_PUBLIC === "true") {
    return getDigest(env);
  }

  const auth = await ensureAuth(request, env);
  if (auth.response) return auth.response;

  if (path === "/api/digest" && request.method === "GET") {
    return getDigest(env);
  }

  if (path === "/api/refresh" && request.method === "POST") {
    ctx.waitUntil(refreshAndRank(env));
    return json({ started: true });
  }

  if (path === "/api/status" && request.method === "GET") {
    const scheduler = (await getState(env, "refresh_state")) || {
      running: false,
      lastRun: null,
      nextRun: null,
      lastResult: null
    };
    return json({ scheduler });
  }

  if (path === "/api/articles" && request.method === "GET") {
    return listArticles(url, env);
  }

  if (path === "/api/categories" && request.method === "GET") {
    return listCategories(env);
  }

  if (path === "/api/feeds" && request.method === "GET") {
    return listFeeds(env);
  }

  if (path === "/api/bookmarks" && request.method === "GET") {
    return listBookmarks(auth.user, env);
  }

  if (path === "/api/bookmarks" && request.method === "POST") {
    const body = await parseJsonBody(request);
    const articleId = String(body.article_id || "");
    if (!articleId) return badRequest("article_id is required");
    const art = await env.DB.prepare("SELECT id FROM articles WHERE id=?1").bind(articleId).first();
    if (!art) return json({ detail: "Article not found" }, 404);
    await env.DB.prepare(
      "INSERT OR IGNORE INTO bookmarks(user_id, article_id, created_at_ms) VALUES(?1, ?2, ?3)"
    ).bind(auth.user.id, articleId, Date.now()).run();
    return json({ ok: true });
  }

  if (path.startsWith("/api/bookmarks/") && request.method === "DELETE") {
    const articleId = decodeURIComponent(path.split("/").pop() || "");
    await env.DB.prepare("DELETE FROM bookmarks WHERE user_id=?1 AND article_id=?2").bind(auth.user.id, articleId).run();
    return json({ ok: true });
  }

  return json({ detail: "Not found" }, 404);
}

function shouldFallbackToAppShell(request) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return false;
  }
  const { pathname } = new URL(request.url);
  if (isApiRequest(pathname)) {
    return false;
  }
  return !pathname.includes(".");
}

async function serveAppShell(request, env) {
  const assetResponse = await env.ASSETS.fetch(request);
  if (assetResponse.status !== 404 || !shouldFallbackToAppShell(request)) {
    return assetResponse;
  }

  const fallbackUrl = new URL(request.url);
  fallbackUrl.pathname = "/index.html";
  return env.ASSETS.fetch(new Request(fallbackUrl.toString(), request));
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      if (isApiRequest(url.pathname)) {
        return withCors(await handleApi(request, env, ctx), request, env);
      }
      return serveAppShell(request, env);
    } catch (e) {
      const response = json({ detail: "Internal server error", error: String(e && e.message ? e.message : e) }, 500);
      return withCors(response, request, env);
    }
  },
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(refreshAndRank(env));
  }
};