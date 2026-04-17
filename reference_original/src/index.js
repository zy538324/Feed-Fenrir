import bcrypt from "bcryptjs";
import { generateQRDataURL, generateSecret, verifyToken } from "./auth/totp.js";
import { clearSessionCookie, createSessionCookie, readSession } from "./auth/session.js";
import { findUser, getDummyHash } from "./auth/userStore.js";
import {
  getArticles,
  getCategorySummary,
  getFeedMeta,
} from "./db/articleRepo.js";
import { getMfaSecret, markMfaVerified, saveMfaSecret } from "./db/authRepo.js";
import { getSchedulerState, mergeSchedulerState } from "./db/stateRepo.js";
import { feeds, CATEGORY_LABELS } from "./feeds.js";
import { fetchAllFeeds } from "./fetcher.js";
import { getNextRunTime, getRefreshIntervalMinutes } from "./scheduler.js";

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...headers,
    },
  });
}

function redirect(location, status = 302, headers = {}) {
  return new Response(null, {
    status,
    headers: {
      Location: location,
      ...headers,
    },
  });
}

function isLocalRequest(url) {
  return ["localhost", "127.0.0.1"].includes(url.hostname);
}

function normaliseAuthError(session, isApiRequest) {
  const nextAuthPath =
    session?.mfaStage === "setup" ? "/auth/mfa-setup" : "/auth/mfa";

  if (!session?.userId) {
    return isApiRequest
      ? json({ ok: false, error: "Unauthorised" }, 401)
      : redirect("/auth/login");
  }

  if (!session.mfaVerified) {
    return isApiRequest
      ? json({ ok: false, error: "MFA required" }, 401)
      : redirect(nextAuthPath);
  }

  return null;
}

function assetRequest(request, pathname) {
  const url = new URL(request.url);
  url.pathname = pathname;
  url.search = "";
  return new Request(url.toString(), request);
}

function serveAsset(env, request, pathname = null) {
  if (!pathname) return env.ASSETS.fetch(request);
  return env.ASSETS.fetch(assetRequest(request, pathname));
}

async function parseJsonBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

async function getConfiguredUser(env, username) {
  try {
    return findUser(env, username);
  } catch (error) {
    throw new Error(error.message);
  }
}

async function runRefreshCycle(env, trigger = "cron") {
  const current = await getSchedulerState(env);
  const now = Date.now();
  const startedAt = current.startedAt || now;
  const staleWindowMs = 20 * 60 * 1000;

  if (current.running && current.lastRun && now - current.lastRun < staleWindowMs) {
    return {
      skipped: true,
      reason: "already-running",
      lastRun: current.lastRun,
    };
  }

  await mergeSchedulerState(env, {
    running: true,
    lastRun: now,
    startedAt,
  });

  try {
    const result = await fetchAllFeeds(env);
    const payload = {
      ...result,
      trigger,
      completedAt: Date.now(),
    };
    await mergeSchedulerState(env, {
      running: false,
      lastRun: now,
      lastResult: payload,
      startedAt,
    });
    return payload;
  } catch (error) {
    const payload = {
      totalNew: 0,
      errors: 1,
      scraped: 0,
      purged: 0,
      trigger,
      error: error.message || String(error),
      completedAt: Date.now(),
    };
    await mergeSchedulerState(env, {
      running: false,
      lastRun: now,
      lastResult: payload,
      startedAt,
    });
    throw error;
  }
}

async function handleArticles(url, env) {
  const limit = clamp(Number.parseInt(url.searchParams.get("limit") || "30", 10), 1, 200);
  const offset = Math.max(Number.parseInt(url.searchParams.get("offset") || "0", 10), 0);
  const data = await getArticles(env, {
    category: url.searchParams.get("category") || null,
    feedId: url.searchParams.get("feedId") || null,
    search: url.searchParams.get("search") || null,
    limit,
    offset,
  });
  return json({ ok: true, ...data });
}

async function handleCategories(env) {
  const summary = await getCategorySummary(env);
  return json({
    ok: true,
    categories: summary.map((row) => ({
      ...row,
      total: Number(row.total || 0),
      label: CATEGORY_LABELS[row.category] || row.category,
    })),
  });
}

async function handleFeeds(env) {
  const meta = await getFeedMeta(env);
  const metaMap = Object.fromEntries(meta.map((row) => [row.feed_id, row]));
  return json({
    ok: true,
    feeds: feeds.map((feed) => ({
      ...feed,
      meta: metaMap[feed.id] || null,
    })),
  });
}

async function handleStatus(env) {
  const scheduler = await getSchedulerState(env);
  const intervalMinutes = getRefreshIntervalMinutes(env);
  return json({
    ok: true,
    scheduler: {
      running: scheduler.running,
      lastRun: scheduler.lastRun,
      nextRun: getNextRunTime(intervalMinutes),
      lastResult: scheduler.lastResult,
      startedAt: scheduler.startedAt,
    },
    feeds: {
      total: feeds.length,
      enabled: feeds.filter((feed) => feed.enabled).length,
    },
  });
}

async function handleRefresh(env, ctx) {
  const scheduler = await getSchedulerState(env);
  if (
    scheduler.running &&
    scheduler.lastRun &&
    Date.now() - scheduler.lastRun < 20 * 60 * 1000
  ) {
    return json({ ok: true, started: false, reason: "already-running" });
  }

  ctx.waitUntil(runRefreshCycle(env, "manual"));
  return json({ ok: true, started: true });
}

async function handleApi(request, url, env, ctx, session) {
  const authError = normaliseAuthError(session, true);
  if (authError) return authError;

  if (request.method === "GET" && url.pathname === "/api/articles") {
    return handleArticles(url, env);
  }

  if (request.method === "GET" && url.pathname === "/api/categories") {
    return handleCategories(env);
  }

  if (request.method === "GET" && url.pathname === "/api/feeds") {
    return handleFeeds(env);
  }

  if (request.method === "GET" && url.pathname === "/api/status") {
    return handleStatus(env);
  }

  if (request.method === "GET" && url.pathname === "/api/me") {
    return json({
      ok: true,
      username: session.userId,
      displayName: session.displayName,
    });
  }

  if (request.method === "POST" && url.pathname === "/api/refresh") {
    return handleRefresh(env, ctx);
  }

  return json({ ok: false, error: "Not found" }, 404);
}

async function handleLogin(request, env) {
  const body = await parseJsonBody(request);
  const username = body?.username?.trim();
  const password = body?.password;

  if (!username || !password) {
    return json({ ok: false, error: "Username and password required" }, 400);
  }

  let user = null;
  try {
    user = await getConfiguredUser(env, username);
  } catch (error) {
    return json({ ok: false, error: error.message }, 500);
  }

  const valid = await bcrypt.compare(password, user?.hash || getDummyHash());
  if (!user || !valid) {
    return json({ ok: false, error: "Invalid username or password" }, 401);
  }

  const secure = !isLocalRequest(new URL(request.url));
  const mfa = await getMfaSecret(env, user.username);
  const mfaStage = mfa?.verified ? "verify" : "setup";
  const next = mfaStage === "verify" ? "/auth/mfa" : "/auth/mfa-setup";

  return json(
    { ok: true, next },
    200,
    {
      "Set-Cookie": await createSessionCookie(
        env.SESSION_SECRET,
        {
          userId: user.username,
          displayName: user.displayName,
          mfaVerified: false,
          mfaStage,
        },
        { secure },
      ),
    },
  );
}

async function handleMfaSetupQr(request, env, session) {
  if (!session?.userId) {
    return json({ ok: false, error: "Unauthorised" }, 401);
  }

  const { base32, otpauth } = generateSecret(session.userId, env.APP_NAME || "PalmerTech News");
  await saveMfaSecret(env, session.userId, base32);
  const qr = await generateQRDataURL(otpauth);
  return json({ ok: true, qr, manual: base32 });
}

async function handleMfaSetupVerify(request, env, session) {
  if (!session?.userId) {
    return json({ ok: false, error: "Unauthorised" }, 401);
  }

  const body = await parseJsonBody(request);
  const token = body?.token;
  const mfa = await getMfaSecret(env, session.userId);

  if (!mfa) {
    return json(
      { ok: false, error: "No MFA secret found. Reload the setup page." },
      400,
    );
  }

  if (!(await verifyToken(mfa.totp_secret, token))) {
    return json(
      { ok: false, error: "Invalid code. Check your authenticator and try again." },
      401,
    );
  }

  await markMfaVerified(env, session.userId);
  const secure = !isLocalRequest(new URL(request.url));
  return json(
    { ok: true, next: "/" },
    200,
    {
      "Set-Cookie": await createSessionCookie(
        env.SESSION_SECRET,
        {
          userId: session.userId,
          displayName: session.displayName,
          mfaVerified: true,
          mfaStage: "complete",
        },
        { secure },
      ),
    },
  );
}

async function handleMfaVerify(request, env, session) {
  if (!session?.userId) {
    return json({ ok: false, error: "Unauthorised" }, 401);
  }

  const body = await parseJsonBody(request);
  const token = body?.token;
  const mfa = await getMfaSecret(env, session.userId);

  if (!mfa?.verified) {
    return json({ ok: false, error: "MFA is not set up for this account." }, 400);
  }

  if (!(await verifyToken(mfa.totp_secret, token))) {
    return json({ ok: false, error: "Invalid code. Try again." }, 401);
  }

  const secure = !isLocalRequest(new URL(request.url));
  return json(
    { ok: true, next: "/" },
    200,
    {
      "Set-Cookie": await createSessionCookie(
        env.SESSION_SECRET,
        {
          userId: session.userId,
          displayName: session.displayName,
          mfaVerified: true,
          mfaStage: "complete",
        },
        { secure },
      ),
    },
  );
}

async function handleAuth(request, url, env, session) {
  const secure = !isLocalRequest(url);

  if (request.method === "GET" && url.pathname === "/auth/login") {
    if (session?.userId && session?.mfaVerified) return redirect("/");
    if (session?.userId) {
      return redirect(session.mfaStage === "setup" ? "/auth/mfa-setup" : "/auth/mfa");
    }
    return serveAsset(env, request);
  }

  if (request.method === "POST" && url.pathname === "/auth/login") {
    return handleLogin(request, env);
  }

  if (request.method === "GET" && url.pathname === "/auth/mfa-setup") {
    if (!session?.userId) return redirect("/auth/login");
    if (session?.mfaVerified) return redirect("/");
    return serveAsset(env, request);
  }

  if (request.method === "GET" && url.pathname === "/auth/mfa-setup/qr") {
    return handleMfaSetupQr(request, env, session);
  }

  if (request.method === "POST" && url.pathname === "/auth/mfa-setup/verify") {
    return handleMfaSetupVerify(request, env, session);
  }

  if (request.method === "GET" && url.pathname === "/auth/mfa") {
    if (!session?.userId) return redirect("/auth/login");
    if (session?.mfaVerified) return redirect("/");
    return serveAsset(env, request);
  }

  if (request.method === "POST" && url.pathname === "/auth/mfa") {
    return handleMfaVerify(request, env, session);
  }

  if (request.method === "POST" && url.pathname === "/auth/logout") {
    return json(
      { ok: true },
      200,
      {
        "Set-Cookie": clearSessionCookie({ secure }),
      },
    );
  }

  return json({ ok: false, error: "Not found" }, 404);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    try {
      const session = await readSession(request, env.SESSION_SECRET);

      if (url.pathname.startsWith("/api/")) {
        return await handleApi(request, url, env, ctx, session);
      }

      if (url.pathname.startsWith("/auth/")) {
        return await handleAuth(request, url, env, session);
      }

      if (url.pathname === "/favicon.ico") {
        return new Response(null, { status: 404 });
      }

      const authError = normaliseAuthError(session, false);
      if (authError) return authError;

      return serveAsset(env, request);
    } catch (error) {
      console.error("request_error", {
        path: url.pathname,
        method: request.method,
        message: error.message || String(error),
      });
      return json({ ok: false, error: "Internal server error" }, 500);
    }
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runRefreshCycle(env, controller.cron || "cron"));
  },
};
