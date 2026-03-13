import 'dotenv/config';
import express        from 'express';
import cors           from 'cors';
import path           from 'path';
import session        from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import { fileURLToPath } from 'url';

import apiRouter                         from './routes/api.js';
import authRouter                        from './routes/auth.js';
import { requireAuth }                   from './auth/middleware.js';
import { startScheduler, stopScheduler } from './scheduler.js';
import pool                              from './db/pool.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT      = parseInt(process.env.PORT || '3000', 10);

const PgSession = connectPgSimple(session);

const app = express();
app.use(cors({ origin: false }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ── Session ───────────────────────────────────────────────────────────────────
app.use(session({
  store: new PgSession({
    pool,
    tableName: 'session',
    createTableIfMissing: false,  // migrate.js creates it
  }),
  secret:            process.env.SESSION_SECRET || 'change_me_in_production',
  resave:            false,
  saveUninitialized: false,
  name:              'nf.sid',
  cookie: {
    httpOnly: true,
    secure:   process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge:   8 * 60 * 60 * 1000,  // 8 hours
  },
}));

// ── Auth routes (public — before requireAuth) ─────────────────────────────────
app.use('/auth', authRouter);

// ── Auth wall — everything below requires a valid session + MFA ───────────────
app.use(requireAuth);

// ── Static frontend ───────────────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, '..', 'public')));

// ── API ───────────────────────────────────────────────────────────────────────
app.use('/api', apiRouter);

// ── Logout button helper on frontend ─────────────────────────────────────────
app.get('/api/me', (req, res) => {
  res.json({ ok: true, username: req.session.userId, displayName: req.session.displayName });
});

// ── SPA fallback ──────────────────────────────────────────────────────────────
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

async function boot() {
  try {
    await pool.query('SELECT 1');
    console.log('[db] Connected to PostgreSQL');
  } catch (err) {
    console.error('[db] Cannot connect to PostgreSQL:', err.message);
    process.exit(1);
  }

  app.listen(PORT, () => {
    console.log(`[server] Listening on http://localhost:${PORT}`);
    startScheduler();
  });
}

process.on('SIGTERM', async () => { stopScheduler(); await pool.end(); process.exit(0); });
process.on('SIGINT',  async () => { stopScheduler(); await pool.end(); process.exit(0); });

boot();
