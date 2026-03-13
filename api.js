// src/routes/api.js
import { Router } from 'express';
import { getArticles, getCategorySummary, getFeedMeta } from '../db/articleRepo.js';
import { schedulerState } from '../scheduler.js';
import { feeds, CATEGORY_LABELS } from '../feeds.js';

const router = Router();

// GET /api/articles
// Query params: category, feedId, search, limit, offset
router.get('/articles', async (req, res) => {
  try {
    const limit  = Math.min(parseInt(req.query.limit  || '50'), 200);
    const offset = parseInt(req.query.offset || '0');
    const data   = await getArticles({
      category: req.query.category || null,
      feedId:   req.query.feedId   || null,
      search:   req.query.search   || null,
      limit,
      offset,
    });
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
// Returns configured feeds + their DB meta (last fetched, item count, errors)
router.get('/feeds', async (req, res) => {
  try {
    const meta    = await getFeedMeta();
    const metaMap = Object.fromEntries(meta.map(m => [m.feed_id, m]));
    const result  = feeds.map(f => ({
      ...f,
      meta: metaMap[f.id] || null,
    }));
    res.json({ ok: true, feeds: result });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// GET /api/status
// Scheduler health — used by the frontend status bar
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
