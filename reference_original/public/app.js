const CATEGORY_LABELS = {
  news_uk: "UK News",
  news_world: "World News",
  news_uk_politics: "UK Politics",
  news_world_politics: "World Politics",
  news_local: "Somerset & Devon",
};

const state = {
  category: "",
  search: "",
  offset: 0,
  limit: 30,
  loading: false,
  allLoaded: false,
  total: 0,
  articles: [],
  categories: {},
  feeds: [],
  scheduler: null,
  me: null,
};

const overlay = document.getElementById("modal-overlay");
const modalClose = document.getElementById("modal-close");
const toast = document.getElementById("refresh-toast");

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatDate(timestamp, options = {}) {
  if (!timestamp) return "Unknown time";
  return new Date(Number(timestamp)).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    ...options,
  });
}

function formatRelative(timestamp) {
  if (!timestamp) return "never";
  const diffSeconds = Math.max(0, Math.floor((Date.now() - Number(timestamp)) / 1000));
  if (diffSeconds < 60) return `${diffSeconds}s ago`;
  if (diffSeconds < 3600) return `${Math.floor(diffSeconds / 60)}m ago`;
  if (diffSeconds < 86400) return `${Math.floor(diffSeconds / 3600)}h ago`;
  return `${Math.floor(diffSeconds / 86400)}d ago`;
}

function categoryLabel() {
  return CATEGORY_LABELS[state.category] || "All coverage";
}

function isFresh(article) {
  return article.pub_date && Date.now() - Number(article.pub_date) < 90 * 60 * 1000;
}

function statusTone(feed) {
  if (feed.meta?.last_error) return "error";
  if ((feed.meta?.item_count || 0) > 0) return "good";
  return "warn";
}

function statusText(tone) {
  if (tone === "error") return "Issue";
  if (tone === "good") return "Healthy";
  return "Watching";
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });

  if (response.status === 401) {
    window.location.href = "/auth/login";
    throw new Error("Unauthorised");
  }

  const data = await response.json();
  if (!response.ok || data.ok === false) {
    throw new Error(data.error || `HTTP ${response.status}`);
  }
  return data;
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2600);
}

function articleCard(article) {
  const card = document.createElement("article");
  card.className = "story-card";

  const fresh = isFresh(article);
  const fullArticle = Boolean(article.content_scraped);
  const chips = [
    fresh ? `<span class="fresh-chip">Fresh</span>` : "",
    fullArticle ? `<span class="fresh-chip full">Full article</span>` : "",
  ]
    .filter(Boolean)
    .join("");

  card.innerHTML = `
    <div class="story-header">
      <div class="story-meta">
        <span class="feed-label">${escapeHtml(article.feed_name)}</span>
        <span>${formatDate(article.pub_date, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
      </div>
      ${
        article.image_url
          ? `<img class="story-image" src="${escapeHtml(article.image_url)}" alt="${escapeHtml(article.title)}" loading="lazy" />`
          : ""
      }
      <h3 class="story-title">${escapeHtml(article.title)}</h3>
    </div>
    ${
      article.description
        ? `<p class="story-desc">${escapeHtml(article.description)}</p>`
        : ""
    }
    <div class="story-actions">
      <div>${chips}</div>
      <button class="story-button" type="button">Read in app</button>
    </div>
  `;

  card.querySelector(".story-button").addEventListener("click", () => openArticle(article));
  card.addEventListener("click", (event) => {
    if (event.target.closest(".story-button")) return;
    openArticle(article);
  });
  return card;
}

function briefCard(article) {
  const card = document.createElement("article");
  card.className = "brief-card";
  card.innerHTML = `
    <div class="story-meta">
      <span class="feed-label">${escapeHtml(article.feed_name)}</span>
      <span>${formatRelative(article.pub_date)}</span>
    </div>
    <h3>${escapeHtml(article.title)}</h3>
    ${
      article.description
        ? `<p>${escapeHtml(article.description)}</p>`
        : ""
    }
    <div class="story-actions">
      <button class="story-button" type="button">Open</button>
      <a class="source-link" href="${escapeHtml(article.link)}" target="_blank" rel="noopener noreferrer">Source</a>
    </div>
  `;
  card.querySelector(".story-button").addEventListener("click", () => openArticle(article));
  return card;
}

function renderLead(main, articles) {
  if (!articles.length) return;
  const [lead, ...rest] = articles;
  const leadSection = document.createElement("section");
  leadSection.className = "lead-story";

  const leadCard = document.createElement("article");
  leadCard.className = "lead-card";
  if (lead.image_url) {
    leadCard.style.setProperty(
      "--lead-image",
      `url("${String(lead.image_url).replace(/"/g, '\\"')}")`,
    );
  }

  leadCard.innerHTML = `
    <div class="lead-topline">
      <span class="feed-label">${escapeHtml(lead.feed_name)}</span>
      <span>${formatDate(lead.pub_date)}</span>
    </div>
    <div>
      <h2 class="lead-title">${escapeHtml(lead.title)}</h2>
      ${
        lead.description
          ? `<p class="lead-summary">${escapeHtml(lead.description)}</p>`
          : ""
      }
    </div>
    <div class="lead-actions">
      <button class="story-button" type="button">Open story</button>
      <a class="lead-link" href="${escapeHtml(lead.link)}" target="_blank" rel="noopener noreferrer">Read at source</a>
      ${lead.content_scraped ? `<span class="fresh-chip full">Full article in app</span>` : ""}
    </div>
  `;
  leadCard.querySelector(".story-button").addEventListener("click", () => openArticle(lead));

  const sidekick = document.createElement("div");
  sidekick.className = "lead-sidekick";
  rest.slice(0, 2).forEach((article) => sidekick.appendChild(briefCard(article)));

  leadSection.appendChild(leadCard);
  if (sidekick.children.length) leadSection.appendChild(sidekick);
  main.appendChild(leadSection);
}

function renderGroupedArticles(main, articles) {
  const groups = new Map();
  for (const article of articles) {
    if (!groups.has(article.feed_id)) {
      groups.set(article.feed_id, {
        name: article.feed_name,
        articles: [],
      });
    }
    groups.get(article.feed_id).articles.push(article);
  }

  for (const group of groups.values()) {
    const section = document.createElement("section");
    section.className = "feed-section";
    section.innerHTML = `
      <div class="story-meta">
        <span class="feed-label">${escapeHtml(group.name)}</span>
        <span>${group.articles.length} stories</span>
      </div>
    `;
    const grid = document.createElement("div");
    grid.className = "story-grid";
    group.articles.forEach((article) => grid.appendChild(articleCard(article)));
    section.appendChild(grid);
    main.appendChild(section);
  }
}

function renderFlatGrid(main, articles) {
  const grid = document.createElement("div");
  grid.className = "story-grid";
  articles.forEach((article) => grid.appendChild(articleCard(article)));
  main.appendChild(grid);
}

function loadMoreMarkup() {
  if (state.allLoaded) return null;
  const wrap = document.createElement("div");
  wrap.className = "load-more-wrap";
  wrap.innerHTML = `<button class="load-more-btn" id="load-more-btn" type="button">Load more stories</button>`;
  wrap.querySelector("button").addEventListener("click", () => loadArticles(false));
  return wrap;
}

function renderMain(showSkeleton = false) {
  const main = document.getElementById("main-content");
  main.innerHTML = "";

  const shell = document.createElement("section");
  shell.className = "section-shell";
  shell.innerHTML = `
    <div class="section-heading">
      <div>
        <div class="section-meta">Editorial stream</div>
        <h2 class="section-title">${escapeHtml(categoryLabel())}</h2>
      </div>
      <div class="section-meta">${state.total.toLocaleString()} articles available</div>
    </div>
  `;

  if (showSkeleton) {
    const loading = document.createElement("div");
    loading.className = "skeleton-grid";
    loading.innerHTML = Array.from({ length: 6 })
      .map(
        () => `
          <div class="skeleton-card">
            <div class="skeleton-block hero"></div>
            <div class="skeleton-block line short"></div>
            <div class="skeleton-block line"></div>
            <div class="skeleton-block line"></div>
          </div>
        `,
      )
      .join("");
    shell.appendChild(loading);
    main.appendChild(shell);
    return;
  }

  if (!state.articles.length) {
    shell.innerHTML += `
      <div class="empty-state">
        <h3 class="empty-title">No stories match this view</h3>
        <p>Try a different category or loosen the search term to widen the front page.</p>
      </div>
    `;
    main.appendChild(shell);
    return;
  }

  if (!state.category && !state.search) {
    renderLead(shell, state.articles.slice(0, 3));
    renderGroupedArticles(shell, state.articles.slice(3));
  } else {
    renderFlatGrid(shell, state.articles);
  }

  const loadMore = loadMoreMarkup();
  if (loadMore) shell.appendChild(loadMore);
  main.appendChild(shell);
}

function renderError(message) {
  const main = document.getElementById("main-content");
  main.innerHTML = `
    <section class="section-shell">
      <div class="error-state">
        <h3 class="empty-title">Could not load the briefing</h3>
        <p>${escapeHtml(message)}</p>
      </div>
    </section>
  `;
}

function renderRail() {
  const rail = document.getElementById("signal-rail");
  const lastResult = state.scheduler?.lastResult;
  const topFeeds = [...state.feeds]
    .sort((a, b) => (b.meta?.item_count || 0) - (a.meta?.item_count || 0))
    .slice(0, 6);

  const categoryRows = Object.entries(CATEGORY_LABELS)
    .map(([category, label]) => {
      const total = Number(state.categories[category] || 0);
      return `
        <div class="rail-row">
          <span>${escapeHtml(label)}</span>
          <strong>${total.toLocaleString()}</strong>
        </div>
      `;
    })
    .join("");

  const feedRows = topFeeds
    .map((feed) => {
      const tone = statusTone(feed);
      return `
        <div class="feed-health-row">
          <div>
            <strong>${escapeHtml(feed.name)}</strong>
            <small>${feed.meta?.item_count || 0} items tracked</small>
          </div>
          <span class="health-pill ${tone}">${statusText(tone)}</span>
        </div>
      `;
    })
    .join("");

  rail.innerHTML = `
    <section class="signal-card">
      <div class="rail-label">Desk notes</div>
      <h3>${escapeHtml(categoryLabel())}</h3>
      <p>
        ${
          state.search
            ? `Filtered by "${escapeHtml(state.search)}" across ${state.total.toLocaleString()} matching stories.`
            : `Tracking ${state.total.toLocaleString()} stories across ${state.feeds.length} configured feeds.`
        }
      </p>
      <div class="rail-list">
        <div class="rail-row">
          <span>Last refresh</span>
          <strong>${state.scheduler?.lastRun ? formatRelative(state.scheduler.lastRun) : "never"}</strong>
        </div>
        <div class="rail-row">
          <span>New on last run</span>
          <strong>${Number(lastResult?.totalNew || 0).toLocaleString()}</strong>
        </div>
        <div class="rail-row">
          <span>Scraped in app</span>
          <strong>${Number(lastResult?.scraped || 0).toLocaleString()}</strong>
        </div>
      </div>
    </section>

    <section class="signal-card">
      <div class="rail-label">Category totals</div>
      <div class="rail-list">
        ${categoryRows}
      </div>
    </section>

    <section class="signal-card">
      <div class="rail-label">Feed health</div>
      <div class="feed-health-list">
        ${feedRows || `<p>No feed metadata yet.</p>`}
      </div>
    </section>
  `;
}

function updateTopBar() {
  document.getElementById("article-total").textContent = `${state.total.toLocaleString()}`;
  document.getElementById("current-user-name").textContent = state.me?.displayName || "-";
  document.getElementById("current-user-hint").textContent = state.me
    ? state.me.username
    : "Waiting for account";

  const statusDot = document.getElementById("status-dot");
  const statusText = document.getElementById("status-text");
  const statusDetail = document.getElementById("status-detail");
  const nextRefresh = document.getElementById("next-refresh-label");
  const refreshButton = document.getElementById("refresh-now-btn");

  if (!state.scheduler) {
    statusDot.className = "status-dot";
    statusText.textContent = "Connecting";
    statusDetail.textContent = "Waiting for worker status";
    nextRefresh.textContent = "-";
    refreshButton.disabled = false;
    return;
  }

  if (state.scheduler.running) {
    statusDot.className = "status-dot busy";
    statusText.textContent = "Refreshing";
    statusDetail.textContent = "Feeds are being polled right now";
    refreshButton.disabled = true;
  } else {
    statusDot.className = "status-dot live";
    statusText.textContent = "Standing by";
    statusDetail.textContent = state.scheduler.lastRun
      ? `Last run ${formatRelative(state.scheduler.lastRun)}`
      : "No completed run recorded yet";
    refreshButton.disabled = false;
  }

  nextRefresh.textContent = state.scheduler.nextRun
    ? new Date(state.scheduler.nextRun).toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "-";
}

function openArticle(article) {
  document.getElementById("modal-source").textContent = article.feed_name;
  document.getElementById("modal-title").textContent = article.title;

  const meta = [];
  if (article.author) meta.push(`By ${article.author}`);
  if (article.pub_date) meta.push(formatDate(article.pub_date));
  document.getElementById("modal-meta").innerHTML = meta
    .map((item) => `<span>${escapeHtml(item)}</span>`)
    .join("");

  const image = document.getElementById("modal-image");
  if (article.image_url) {
    image.src = article.image_url;
    image.alt = article.title;
    image.classList.remove("hidden");
  } else {
    image.src = "";
    image.alt = "";
    image.classList.add("hidden");
  }

  const area = document.getElementById("modal-content-area");
  if (article.content) {
    area.innerHTML = `<div class="modal-body">${article.content}</div>`;
    area.querySelectorAll("a").forEach((link) => {
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    });
  } else {
    area.innerHTML = `
      <div class="modal-fallback">
        <p>${escapeHtml(article.description || "The full article text has not been captured yet.")}</p>
        <p><a href="${escapeHtml(article.link)}" target="_blank" rel="noopener noreferrer">Read the story at the source</a></p>
      </div>
    `;
  }

  overlay.classList.add("open");
  document.body.style.overflow = "hidden";
}

function closeModal() {
  overlay.classList.remove("open");
  document.body.style.overflow = "";
}

async function loadCounts() {
  const data = await api("/api/categories");
  state.categories = Object.fromEntries(
    data.categories.map((entry) => [entry.category, Number(entry.total || 0)]),
  );
  const total = Object.values(state.categories).reduce((sum, value) => sum + value, 0);

  document.querySelectorAll(".category-btn").forEach((button) => {
    const category = button.dataset.category;
    const count = category ? state.categories[category] || 0 : total;
    let badge = button.querySelector(".category-count");
    if (!badge) {
      badge = document.createElement("span");
      badge.className = "category-count";
      button.appendChild(badge);
    }
    badge.textContent = count.toLocaleString();
  });
}

async function loadStatus() {
  const data = await api("/api/status");
  state.scheduler = data.scheduler;
  updateTopBar();
}

async function loadFeeds() {
  const data = await api("/api/feeds");
  state.feeds = data.feeds;
}

async function loadMe() {
  const data = await api("/api/me");
  state.me = data;
  updateTopBar();
}

async function loadArticles(reset = false) {
  if (state.loading) return;
  if (!reset && state.allLoaded) return;

  state.loading = true;
  if (reset) {
    state.offset = 0;
    state.articles = [];
    state.allLoaded = false;
    renderMain(true);
  }

  try {
    const params = new URLSearchParams({
      limit: String(state.limit),
      offset: String(state.offset),
    });
    if (state.category) params.set("category", state.category);
    if (state.search) params.set("search", state.search);

    const data = await api(`/api/articles?${params.toString()}`);
    state.total = Number(data.total || 0);
    state.articles = reset ? data.articles : [...state.articles, ...data.articles];
    state.offset = state.articles.length;
    state.allLoaded = state.articles.length >= state.total;
    renderMain(false);
    updateTopBar();
    renderRail();
  } catch (error) {
    renderError(error.message);
  } finally {
    state.loading = false;
  }
}

async function silentRefreshCheck() {
  const previousTotal = state.total;
  await Promise.all([loadStatus(), loadCounts(), loadFeeds()]);
  if (!state.scheduler?.running && Number(state.scheduler?.lastResult?.totalNew || 0) > 0) {
    await loadArticles(true);
    if (state.total !== previousTotal) {
      showToast("Briefing updated with newly fetched stories");
    }
  } else {
    renderRail();
  }
}

async function refreshNow() {
  const button = document.getElementById("refresh-now-btn");
  button.disabled = true;
  try {
    const data = await api("/api/refresh", { method: "POST", body: JSON.stringify({}) });
    showToast(
      data.started
        ? "Refresh started in the background"
        : "A refresh is already in progress",
    );
    await loadStatus();
  } catch (error) {
    showToast(error.message);
  } finally {
    button.disabled = false;
  }
}

async function logout() {
  await fetch("/auth/logout", {
    method: "POST",
  });
  window.location.href = "/auth/login";
}

function setEditionDate() {
  document.getElementById("edition-date").textContent = new Date().toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function bindEvents() {
  document.querySelectorAll(".category-btn").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelectorAll(".category-btn").forEach((entry) => entry.classList.remove("active"));
      button.classList.add("active");
      state.category = button.dataset.category || "";
      loadArticles(true);
    });
  });

  let searchTimer;
  document.getElementById("search-input").addEventListener("input", (event) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.search = event.target.value.trim();
      loadArticles(true);
    }, 320);
  });

  document.getElementById("refresh-now-btn").addEventListener("click", refreshNow);
  document.getElementById("logout-btn").addEventListener("click", logout);

  modalClose.addEventListener("click", closeModal);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) closeModal();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeModal();
  });
}

async function boot() {
  setEditionDate();
  bindEvents();
  await Promise.all([loadMe(), loadStatus(), loadCounts(), loadFeeds()]);
  renderRail();
  await loadArticles(true);
  setInterval(() => void loadStatus(), 30_000);
  setInterval(() => void silentRefreshCheck(), 120_000);
}

boot().catch((error) => {
  renderError(error.message);
});
