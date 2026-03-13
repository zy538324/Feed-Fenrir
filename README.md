# News Feed

UK & World news aggregator with PostgreSQL persistence and background RSS refresh.
Hosted at [news.palmertech.co.uk](https://news.palmertech.co.uk).

## Requirements

- Node.js >= 18 (recommended: Node 20 — see `.nvmrc`)
- PostgreSQL >= 13

## Quick start (local / VPS)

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

---

## cPanel Deployment (news.palmertech.co.uk)

cPanel shared hosting does not run Node apps natively — you need to use
**cPanel Node.js Selector** (available on most modern cPanel hosts via
CloudLinux/EasyApache).

### 1. Set up the Node.js app in cPanel

1. Log into cPanel → **Software** → **Setup Node.js App**
2. Click **Create Application**
3. Set:
   - **Node.js version**: 20.x (or highest available)
   - **Application mode**: Production
   - **Application root**: `news_feed` (the folder you'll upload to)
   - **Application URL**: `news.palmertech.co.uk`
   - **Application startup file**: `src/server.js`
4. Click **Create** — cPanel generates a virtual environment and a `.htaccess`
   file in `public_html/news.palmertech.co.uk` (or the subdomain doc root)
   that reverse-proxies requests to your Node process.

### 2. Upload the project

Upload the entire project folder (excluding `node_modules`) to the
**Application root** you set above, either via:
- cPanel **File Manager** (zip → upload → extract), or
- **Git Version Control** in cPanel (recommended — point it at this repo)

### 3. Set environment variables

In the Node.js App screen, find the **Environment Variables** section and
add each variable from `env.example`:

| Key | Value |
|-----|-------|
| `DB_HOST` | Your cPanel PostgreSQL host (usually `localhost`) |
| `DB_PORT` | `5432` |
| `DB_NAME` | The database name you created |
| `DB_USER` | The database user |
| `DB_PASSWORD` | The database password |
| `DB_SSL` | `false` (unless your host requires SSL) |
| `REFRESH_INTERVAL_MINUTES` | `15` |
| `RETENTION_DAYS` | `30` |
| `PORT` | Leave unset — cPanel controls the port |

### 4. Install dependencies & run migrations

In the Node.js App screen, click **Run NPM Install**.

Then open a **Terminal** (cPanel → Advanced → Terminal) and run:

```bash
cd ~/news_feed
node src/db/migrate.js
```

### 5. Start the app

Click **Restart** (or **Start**) in the Node.js App screen.
Your app should now be live at `https://news.palmertech.co.uk`.

### 6. PostgreSQL on cPanel

1. cPanel → **Databases** → **PostgreSQL Databases**
2. Create a new database (e.g. `palmertech_newsfeed`)
3. Create a new user and assign it to the database with **all privileges**
4. Use those credentials in the environment variables above

> **Note:** On some cPanel hosts, PostgreSQL is not available by default —
> check with your host. If only MySQL is available you'll need to either
> request PostgreSQL be enabled, or use a remote Postgres instance
> (e.g. [Neon](https://neon.tech) free tier) with `DB_SSL=true`.

### Keeping the app running after server restarts

cPanel's Node.js Selector uses **Phusion Passenger** under the hood, which
automatically restarts the app if it crashes or the server reboots. No
additional process manager (pm2 etc.) is needed.

---

## Project structure

```
src/
  server.js            — Express entry point
  feeds.js             — Feed definitions (add/remove feeds here)
  fetcher.js           — RSS fetcher with conditional HTTP requests
  scheduler.js         — Background refresh cycle (node-cron)
  routes/
    api.js             — REST API routes
  db/
    pool.js            — PostgreSQL connection pool
    articleRepo.js     — All DB queries
    migrate.js         — Schema migration (run once)
public/
  index.html           — Frontend SPA
env.example            — Environment variable template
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
| `PORT` | `3000` | HTTP port (ignored on cPanel — Passenger sets this) |
| `DB_HOST` | `localhost` | PostgreSQL host |
| `DB_PORT` | `5432` | PostgreSQL port |
| `DB_NAME` | `newsfeed` | Database name |
| `DB_USER` | `postgres` | Database user |
| `DB_PASSWORD` | _(empty)_ | Database password |
| `DB_SSL` | `false` | Set `true` for cloud/remote Postgres |
| `REFRESH_INTERVAL_MINUTES` | `15` | How often feeds are polled |
| `RETENTION_DAYS` | `30` | How long articles are kept |

## Categories

| Key | Label | Feeds |
|---|---|---|
| `news_uk` | UK News | Telegraph, Daily Mail, Guardian UK, The Times, Independent, Sky UK |
| `news_world` | World News | Guardian World, BBC World, Sky World, Al Jazeera, Reuters (RSSHub) |
| `news_uk_politics` | UK Politics | BBC Politics, Guardian Politics, Sky Politics, Independent Politics, Telegraph Politics, PoliticsHome |
| `news_world_politics` | World Politics | Guardian World Politics, BBC World, Politico Europe, Foreign Affairs, Al Jazeera, Foreign Policy |
| `news_local` | Somerset & Devon | Somerset Live, Somerset County Gazette, Devon Live, Exeter Express, BBC Somerset, BBC Devon |
