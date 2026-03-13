import { Router } from 'express';
import { getArticles, getCategorySummary, getFeedMeta } from '../db/articleRepo.js';
import { schedulerState } from '../scheduler.js';
import { feeds, CATEGORY_LABELS } from '../feeds.js';

const router = Router();

// GET /api/articles
// Query params: category, feedId, search, limit, offset
router.get('/articles', async (req, res) => {
  try {
    const limit  = Math.min(parseInt(req.query.limit  || '50', 10), 200);
    const offset = Math.max(parseInt(req.query.offset || '0',  10), 0);

    // Sanitise search: escape ILIKE wildcards to prevent catastrophic backtracking
    const rawSearch = typeof req.query.search === 'string' ? req.query.search.trim() : null;
    const search    = rawSearch ? rawSearch.replace(/[%_\\]/g, '\\$&') : null;

    const data = await getArticles({ category: req.query.category || null, feedId: req.query.feedId || null, search, limit, offset });
    res.json({ ok: true, ...data });
  } catch (err) {
    console.error('[api] /articles error:', err.message);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// GET /api/categories
router.get('/categories', async (req, res) => {
  try {
    const summary = await getCategorySummary();
    const result  = summary.map(row => ({
      ...row,
      label: CATEGORY_LABELS[row.category] || row.category,
    }));
    res.json({ ok: true, categories: result });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// GET /api/feeds
router.get('/feeds', async (req, res) => {
  try {
    const meta    = await getFeedMeta();
    const metaMap = Object.fromEntries(meta.map(m => [m.feed_id, m]));
    const result  = feeds.map(f => ({ ...f, meta: metaMap[f.id] || null }));
    res.json({ ok: true, feeds: result });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// GET /api/status
router.get('/status', (_req, res) => {
  res.json({
    ok: true,
    scheduler: {
      running:    schedulerState.running,
      lastRun:    schedulerState.lastRun,
      nextRun:    schedulerState.nextRun,
      lastResult: schedulerState.lastResult,
      startedAt:  schedulerState.startedAt,
    },
    feeds: {
      total:   feeds.length,
      enabled: feeds.filter(f => f.enabled).length,
    },
  });
});

export default router;
