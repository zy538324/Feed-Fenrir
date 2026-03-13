# News Feed

UK & World news aggregator with PostgreSQL persistence and background RSS refresh.

## Requirements

- Node.js >= 18 (see `.nvmrc` — recommended: Node 20)
- PostgreSQL >= 13

## Quick start

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp env.example .env
# Edit .env with your DB credentials

# 3. Create tables
npm run migrate

# 4. Start the server
npm start
# or for development with auto-reload:
npm run dev
```

The server runs on `http://localhost:3000` by default.

## Project structure

```
src/
  server.js          — Express entry point
  feeds.js           — Feed definitions (add/remove feeds here)
  fetcher.js         — RSS fetcher with conditional HTTP requests
  scheduler.js       — Background refresh cycle (node-cron)
  routes/
    api.js           — REST API routes
  db/
    pool.js          — PostgreSQL connection pool
    articleRepo.js   — All DB queries
    migrate.js       — Schema migration (run once)
public/
  index.html         — Frontend SPA
env.example          — Environment variable template
```

## API

| Endpoint | Description |
|---|---|
| `GET /api/articles` | Paginated articles. Params: `category`, `feedId`, `search`, `limit`, `offset` |
| `GET /api/categories` | Article counts per category |
| `GET /api/feeds` | Configured feeds + their fetch metadata |
| `GET /api/status` | Scheduler health and last run result |

## Environment variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `DB_HOST` | `localhost` | PostgreSQL host |
| `DB_PORT` | `5432` | PostgreSQL port |
| `DB_NAME` | `newsfeed` | Database name |
| `DB_USER` | `postgres` | Database user |
| `DB_PASSWORD` | _(empty)_ | Database password |
| `DB_SSL` | `false` | Set `true` for cloud Postgres |
| `REFRESH_INTERVAL_MINUTES` | `15` | How often feeds are polled |
| `RETENTION_DAYS` | `30` | How long articles are kept |
