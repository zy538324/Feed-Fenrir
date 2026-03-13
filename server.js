// src/server.js
import 'dotenv/config';
import express from 'express';
import cors    from 'cors';
import path    from 'path';
import { fileURLToPath } from 'url';

import apiRouter        from './routes/api.js';
import { startScheduler, stopScheduler } from './scheduler.js';
import pool             from './db/pool.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT      = parseInt(process.env.PORT || '3000');

const app = express();
app.use(cors());
app.use(express.json());

// Static frontend
app.use(express.static(path.join(__dirname, '..', 'public')));

// API
app.use('/api', apiRouter);

// Catch-all → SPA index
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

// Verify DB connection, then start
async function boot() {
  try {
    await pool.query('SELECT 1');
    console.log('[db] Connected to PostgreSQL');
  } catch (err) {
    console.error('[db] Cannot connect to PostgreSQL:', err.message);
    console.error('     Check your .env settings and run: npm run migrate');
    process.exit(1);
  }

  app.listen(PORT, () => {
    console.log(`[server] Listening on http://localhost:${PORT}`);
    startScheduler();
  });
}

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('[server] SIGTERM received — shutting down');
  stopScheduler();
  await pool.end();
  process.exit(0);
});
process.on('SIGINT', async () => {
  stopScheduler();
  await pool.end();
  process.exit(0);
});

boot();
