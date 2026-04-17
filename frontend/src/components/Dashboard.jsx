import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import { useAuth } from "../AuthContext";
import { CATEGORY_LABELS, CATEGORY_ORDER, formatDate, formatRelative, isFresh } from "../constants";
import StoryCard from "./StoryCard";
import ReaderModal from "./ReaderModal";

const SEVERITIES = [
  { id: "", label: "Any" },
  { id: "critical", label: "Critical" },
  { id: "high", label: "High" },
];

export default function Dashboard() {
  const { user, logout } = useAuth();
  const [state, setState] = useState({
    category: "",
    search: "",
    severity: "",
    offset: 0,
    limit: 30,
    loading: false,
    allLoaded: false,
    total: 0,
    articles: [],
    categories: {},
    feeds: [],
    scheduler: null,
    bookmarkIds: [],
    bookmarks: [],
  });
  const [modalArticle, setModalArticle] = useState(null);
  const [toast, setToast] = useState("");
  const toastTimer = useRef(null);
  const viewingBookmarks = state.category === "bookmarks";

  const showToast = useCallback((msg) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2600);
  }, []);

  const loadCounts = useCallback(async () => {
    const { data } = await api.get("/categories");
    const cats = Object.fromEntries((data.categories || []).map((e) => [e.category, Number(e.total || 0)]));
    setState((s) => ({ ...s, categories: cats }));
  }, []);

  const loadStatus = useCallback(async () => {
    try {
      const { data } = await api.get("/status");
      setState((s) => ({ ...s, scheduler: data.scheduler }));
    } catch (_) {}
  }, []);

  const loadFeeds = useCallback(async () => {
    const { data } = await api.get("/feeds");
    setState((s) => ({ ...s, feeds: data.feeds || [] }));
  }, []);

  const loadBookmarks = useCallback(async () => {
    const { data } = await api.get("/bookmarks");
    setState((s) => ({ ...s, bookmarkIds: data.ids || [], bookmarks: data.articles || [] }));
  }, []);

  const loadArticles = useCallback(async (reset = false, overrides = {}) => {
    setState((s) => {
      if (s.loading) return s;
      return { ...s, loading: true, ...(reset ? { articles: [], offset: 0, allLoaded: false } : {}) };
    });

    const snap = { ...state, ...overrides };
    const params = new URLSearchParams({
      limit: String(snap.limit),
      offset: reset ? "0" : String(snap.offset),
    });
    if (snap.category) params.set("category", snap.category);
    if (snap.search) params.set("search", snap.search);
    if (snap.severity) params.set("severity", snap.severity);

    try {
      const { data } = await api.get(`/articles?${params.toString()}`);
      setState((s) => {
        const merged = reset ? data.articles : [...s.articles, ...data.articles];
        return {
          ...s,
          articles: merged,
          offset: merged.length,
          total: Number(data.total || 0),
          allLoaded: merged.length >= Number(data.total || 0),
          loading: false,
        };
      });
    } catch (e) {
      setState((s) => ({ ...s, loading: false }));
      showToast(e?.response?.data?.detail || "Failed to load articles");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.category, state.search, state.severity, state.offset, state.limit, showToast]);

  // initial load
  useEffect(() => {
    loadStatus();
    loadCounts();
    loadFeeds();
    loadBookmarks();
    loadArticles(true);
    const statusT = setInterval(loadStatus, 30_000);
    const silentT = setInterval(async () => {
      await Promise.all([loadStatus(), loadCounts(), loadFeeds()]);
    }, 90_000);
    return () => { clearInterval(statusT); clearInterval(silentT); };
    // eslint-disable-next-line
  }, []);

  // debounced search
  const searchTimer = useRef(null);
  const onSearchChange = (v) => {
    setState((s) => ({ ...s, search: v }));
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      loadArticles(true, { search: v, offset: 0 });
    }, 300);
  };

  const setCategory = (cat) => {
    setState((s) => ({ ...s, category: cat, offset: 0 }));
    if (cat !== "bookmarks") loadArticles(true, { category: cat, offset: 0 });
  };

  const setSeverity = (sev) => {
    setState((s) => ({ ...s, severity: sev, offset: 0 }));
    if (state.category !== "bookmarks") loadArticles(true, { severity: sev, offset: 0 });
  };

  const refreshNow = async () => {
    try {
      await api.post("/refresh", {});
      showToast("Refresh started · feeds polling");
      setTimeout(loadStatus, 500);
      setTimeout(async () => {
        await Promise.all([loadCounts(), loadFeeds()]);
        await loadArticles(true);
      }, 5_000);
    } catch (e) {
      showToast(e?.response?.data?.detail || "Refresh failed");
    }
  };

  const onToggleBookmark = async (article) => {
    const id = article.id;
    const isBookmarked = state.bookmarkIds.includes(id);
    try {
      if (isBookmarked) {
        await api.delete(`/bookmarks/${id}`);
        setState((s) => ({
          ...s,
          bookmarkIds: s.bookmarkIds.filter((x) => x !== id),
          bookmarks: s.bookmarks.filter((a) => a.id !== id),
        }));
        showToast("Bookmark removed");
      } else {
        await api.post("/bookmarks", { article_id: id });
        setState((s) => ({
          ...s,
          bookmarkIds: [id, ...s.bookmarkIds],
          bookmarks: [article, ...s.bookmarks.filter((a) => a.id !== id)],
        }));
        showToast("Bookmarked");
      }
    } catch (e) {
      showToast(e?.response?.data?.detail || "Bookmark error");
    }
  };

  const schedulerStatus = useMemo(() => {
    const sc = state.scheduler;
    if (!sc) return { tone: "", label: "Connecting", detail: "Waiting for worker status" };
    if (sc.running) return { tone: "busy", label: "Refreshing", detail: "Polling feeds now" };
    return {
      tone: "live",
      label: "Standing by",
      detail: sc.lastRun ? `Last run ${formatRelative(sc.lastRun)}` : "No completed run yet",
    };
  }, [state.scheduler]);

  const currentCategoryLabel = viewingBookmarks
    ? "Saved stories"
    : CATEGORY_LABELS[state.category] || "All coverage";

  const articles = viewingBookmarks ? state.bookmarks : state.articles;
  const totalShown = viewingBookmarks ? state.bookmarks.length : state.total;

  const allCount = Object.values(state.categories).reduce((a, b) => a + Number(b || 0), 0);

  const leadSet = useMemo(() => {
    if (viewingBookmarks || state.search || state.category || state.severity) return null;
    return articles.slice(0, 3);
  }, [articles, viewingBookmarks, state.search, state.category, state.severity]);

  const groupedRest = useMemo(() => {
    if (!leadSet) return null;
    const rest = articles.slice(3);
    const groups = new Map();
    for (const a of rest) {
      if (!groups.has(a.feed_id)) groups.set(a.feed_id, { name: a.feed_name, articles: [] });
      groups.get(a.feed_id).articles.push(a);
    }
    return [...groups.values()];
  }, [leadSet, articles]);

  const nextRefreshLabel = state.scheduler?.nextRun
    ? new Date(state.scheduler.nextRun).toLocaleTimeString("en-GB",
        { hour: "2-digit", minute: "2-digit" })
    : "—";

  return (
    <div className="page-shell" data-testid="dashboard-shell">
      {/* Hero */}
      <header className="hero">
        <div className="hero-grid">
          <div className="hero-copy">
            <div className="edition-row">
              <span className="edition-line" />
              <span className="edition-label" data-testid="edition-date">
                {new Date().toLocaleDateString("en-GB",
                  { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
              </span>
              <span className="edition-line" />
            </div>
            <p className="hero-kicker">Private briefing · Security intelligence desk</p>
            <h1 className="serif">Cyber <em>Feed</em></h1>
            <p className="hero-dek">
              A calm front page for vulnerabilities, breaches, detections and
              threat research — refreshed continuously and pinned by CVE severity.
            </p>
            <div className="hero-actions">
              <button
                className="hero-btn hero-btn-dark"
                onClick={refreshNow}
                disabled={state.scheduler?.running}
                data-testid="refresh-now-btn"
              >
                {state.scheduler?.running ? "Refreshing…" : "Refresh now"}
              </button>
              <button
                className="hero-btn hero-btn-light"
                onClick={logout}
                data-testid="logout-btn"
              >
                Sign out
              </button>
            </div>
          </div>
          <div className="hero-panel">
            <div className="panel-heading">Live desk</div>
            <div className="hero-stat-grid">
              <div className="hero-stat">
                <span className="stat-label">Articles</span>
                <strong data-testid="stat-articles">{allCount.toLocaleString()}</strong>
              </div>
              <div className="hero-stat">
                <span className="stat-label">Next run</span>
                <strong data-testid="stat-next-run">{nextRefreshLabel}</strong>
              </div>
              <div className="hero-stat hero-stat-wide">
                <span className="stat-label">Status</span>
                <strong data-testid="stat-status">{schedulerStatus.label}</strong>
                <span className="status-pill">
                  <span className={`status-dot ${schedulerStatus.tone}`} />
                  <span>{schedulerStatus.detail}</span>
                </span>
              </div>
              <div className="hero-stat hero-stat-wide">
                <span className="stat-label">Signed in</span>
                <strong data-testid="stat-user">{user?.display_name || user?.email || "—"}</strong>
                <span className="muted-note">{user?.role === "admin" ? "Desk administrator" : "Analyst"}</span>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Command bar */}
      <section className="command-bar">
        <div className="category-nav" data-testid="category-nav">
          <button
            type="button"
            className={`category-btn ${state.category === "" ? "active" : ""}`}
            data-category=""
            onClick={() => setCategory("")}
            data-testid="cat-btn-all"
          >
            All <span className="category-count">{allCount.toLocaleString()}</span>
          </button>
          {CATEGORY_ORDER.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`category-btn ${state.category === cat ? "active" : ""}`}
              data-category={cat}
              onClick={() => setCategory(cat)}
              data-testid={`cat-btn-${cat}`}
            >
              {CATEGORY_LABELS[cat]}
              <span className="category-count">{Number(state.categories[cat] || 0).toLocaleString()}</span>
            </button>
          ))}
          <button
            type="button"
            className={`category-btn ${viewingBookmarks ? "active" : ""}`}
            data-category="bookmarks"
            onClick={() => setCategory("bookmarks")}
            data-testid="cat-btn-bookmarks"
          >
            ★ Bookmarks
            <span className="category-count">{state.bookmarkIds.length}</span>
          </button>
        </div>
        <label className="search-box" htmlFor="search-input">
          <span className="search-label">Search · CVE, vendor, keyword</span>
          <input
            id="search-input"
            type="search"
            value={state.search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="CVE-2025-…, ransomware, cisco, ivanti"
            autoComplete="off"
            data-testid="search-input"
          />
        </label>
      </section>

      {/* Content */}
      <main className="content-grid">
        <aside className="signal-rail" data-testid="signal-rail">
          <section className="signal-card">
            <div className="rail-label">Desk notes</div>
            <h3 className="serif">{currentCategoryLabel}</h3>
            <p>
              {state.search
                ? `Filtered by “${state.search}” across ${totalShown.toLocaleString()} matching stories.`
                : `Tracking ${totalShown.toLocaleString()} stories across ${state.feeds.length} cybersecurity feeds.`}
            </p>
            <div className="rail-list">
              <div className="rail-row">
                <span>Last refresh</span>
                <strong>{state.scheduler?.lastRun ? formatRelative(state.scheduler.lastRun) : "never"}</strong>
              </div>
              <div className="rail-row">
                <span>New on last run</span>
                <strong>{Number(state.scheduler?.lastResult?.totalNew || 0).toLocaleString()}</strong>
              </div>
              <div className="rail-row">
                <span>Bookmarked</span>
                <strong>{state.bookmarkIds.length.toLocaleString()}</strong>
              </div>
            </div>
          </section>

          <section className="signal-card">
            <div className="rail-label">Severity filter</div>
            <div className="rail-list" style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
              {SEVERITIES.map((s) => (
                <button
                  key={s.id || "any"}
                  type="button"
                  className={`category-btn ${state.severity === s.id ? "active" : ""}`}
                  onClick={() => setSeverity(s.id)}
                  data-testid={`sev-btn-${s.id || "any"}`}
                  style={{ flex: "0 0 auto" }}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </section>

          <section className="signal-card">
            <div className="rail-label">Category totals</div>
            <div className="rail-list">
              {CATEGORY_ORDER.map((cat) => (
                <div className="rail-row" key={cat}>
                  <span>{CATEGORY_LABELS[cat]}</span>
                  <strong>{Number(state.categories[cat] || 0).toLocaleString()}</strong>
                </div>
              ))}
            </div>
          </section>

          <section className="signal-card">
            <div className="rail-label">Feed health</div>
            <div className="feed-health-list">
              {state.feeds.length === 0 ? <p>No feed metadata yet.</p> :
                state.feeds.slice(0, 8).map((f) => {
                  const tone = f.meta?.last_error
                    ? "error"
                    : (f.meta?.item_count || 0) > 0 ? "good" : "warn";
                  const label = tone === "good" ? "Healthy" : tone === "error" ? "Issue" : "Watching";
                  return (
                    <div className="feed-health-row" key={f.id}>
                      <div>
                        <strong>{f.name}</strong>
                        <small>{(f.meta?.item_count || 0)} items tracked</small>
                      </div>
                      <span className={`health-pill ${tone}`}>{label}</span>
                    </div>
                  );
                })
              }
            </div>
          </section>
        </aside>

        <section className="news-stage" data-testid="news-stage">
          <section className="section-shell">
            <div className="section-heading">
              <div>
                <div className="section-meta">Editorial stream</div>
                <h2 className="section-title serif" data-testid="section-title">
                  {currentCategoryLabel}
                </h2>
              </div>
              <div className="section-meta">
                {totalShown.toLocaleString()} {viewingBookmarks ? "saved" : "articles"} available
              </div>
            </div>

            {state.loading && !articles.length ? (
              <div className="skeleton-grid">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div className="skeleton-card" key={i}>
                    <div className="skeleton-block hero" />
                    <div className="skeleton-block line short" />
                    <div className="skeleton-block line" />
                    <div className="skeleton-block line" />
                  </div>
                ))}
              </div>
            ) : articles.length === 0 ? (
              <div className="empty-state" data-testid="empty-state">
                <h3 className="empty-title serif">No stories match this view</h3>
                <p>
                  {viewingBookmarks
                    ? "Bookmark a story from any feed to pin it here for later."
                    : "Try a different category, severity filter, or relax the search term."}
                </p>
              </div>
            ) : leadSet ? (
              <>
                <section className="lead-story">
                  <LeadCard article={leadSet[0]} onOpen={setModalArticle} />
                  <div className="lead-sidekick">
                    {leadSet.slice(1, 3).map((a) => (
                      <BriefCard key={a.id} article={a} onOpen={setModalArticle} />
                    ))}
                  </div>
                </section>
                {groupedRest?.map((g) => (
                  <section className="feed-section" key={g.name}>
                    <div className="story-meta">
                      <span className="feed-label">{g.name}</span>
                      <span>{g.articles.length} stories</span>
                    </div>
                    <div className="story-grid">
                      {g.articles.map((a) => (
                        <StoryCard
                          key={a.id}
                          article={a}
                          onOpen={setModalArticle}
                          bookmarked={state.bookmarkIds.includes(a.id)}
                          onToggleBookmark={onToggleBookmark}
                        />
                      ))}
                    </div>
                  </section>
                ))}
              </>
            ) : (
              <div className="story-grid">
                {articles.map((a) => (
                  <StoryCard
                    key={a.id}
                    article={a}
                    onOpen={setModalArticle}
                    bookmarked={state.bookmarkIds.includes(a.id)}
                    onToggleBookmark={onToggleBookmark}
                  />
                ))}
              </div>
            )}

            {!viewingBookmarks && !state.allLoaded && articles.length > 0 && (
              <div className="load-more-wrap">
                <button
                  type="button"
                  className="load-more-btn"
                  disabled={state.loading}
                  onClick={() => loadArticles(false)}
                  data-testid="load-more-btn"
                >
                  {state.loading ? "Loading…" : "Load more stories"}
                </button>
              </div>
            )}
          </section>
        </section>
      </main>

      <ReaderModal article={modalArticle} onClose={() => setModalArticle(null)} />
      <div className={`toast ${toast ? "show" : ""}`} data-testid="toast">{toast}</div>
    </div>
  );
}

function LeadCard({ article, onOpen }) {
  const style = article.image_url
    ? { "--lead-image": `url("${String(article.image_url).replace(/"/g, '\\"')}")` }
    : {};
  return (
    <article className="lead-card" style={style} data-testid="lead-card">
      <div className="lead-topline">
        <span className="feed-label">{article.feed_name}</span>
        <span>{formatDate(article.pub_date)}</span>
      </div>
      <div>
        <h2 className="lead-title serif">{article.title}</h2>
        {article.description && <p className="lead-summary">{article.description}</p>}
      </div>
      <div className="lead-actions">
        <button
          type="button"
          className="story-button"
          onClick={() => onOpen(article)}
          data-testid="lead-open-btn"
        >
          Open brief
        </button>
        <a
          className="lead-link"
          href={article.link}
          target="_blank"
          rel="noopener noreferrer"
        >
          Read at source ↗
        </a>
        {article.severity && (
          <span className={`sev-chip ${article.severity}`}>{article.severity}</span>
        )}
        {isFresh(article) && <span className="fresh-chip">Fresh</span>}
      </div>
    </article>
  );
}

function BriefCard({ article, onOpen }) {
  return (
    <article className="brief-card" data-testid="brief-card">
      <div className="story-meta">
        <span className="feed-label">{article.feed_name}</span>
        <span>{formatRelative(article.pub_date)}</span>
      </div>
      <h3 className="serif">{article.title}</h3>
      {article.description && <p>{article.description}</p>}
      <div style={{ marginTop: 12, display: "flex", gap: 10 }}>
        <button
          type="button"
          className="story-button"
          onClick={() => onOpen(article)}
        >
          Open
        </button>
        <a
          className="source-link"
          href={article.link}
          target="_blank"
          rel="noopener noreferrer"
        >
          Source
        </a>
      </div>
    </article>
  );
}
