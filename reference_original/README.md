# News Feed

Private editorial news feed rebuilt for Cloudflare Workers and D1.

The app now runs as a single Worker that:

- serves the site and auth pages from Worker assets
- protects the feed behind signed cookie sessions plus TOTP MFA
- stores articles, feed metadata, scheduler state, and MFA secrets in D1
- refreshes RSS feeds on a Cloudflare cron trigger
- scrapes article bodies into the in-app reader when possible

## Stack

- Cloudflare Workers
- Cloudflare D1
- Static assets from `public/`
- `fast-xml-parser` for RSS parsing
- `@mozilla/readability` + `linkedom` for article extraction

## Project layout

```text
public/
  index.html          App shell
  styles.css          Frontend styles
  app.js              Frontend behaviour
  auth/               Login + MFA pages

src/
  index.js            Worker entrypoint
  feeds.js            Feed definitions
  fetcher.js          RSS refresh pipeline
  scraper.js          Article extraction
  scheduler.js        Refresh timing helpers
  auth/
    session.js        Signed cookie sessions
    totp.js           TOTP helpers
    userStore.js      USERS_JSON loader
  db/
    articleRepo.js    Article/feed queries
    authRepo.js       MFA persistence
    stateRepo.js      Scheduler state persistence
    d1.js             D1 helpers

migrations/
  0001_initial.sql    D1 schema
```

## Local setup

### 1. Install dependencies

```bash
npm install
```

### 2. Create a D1 database

```bash
wrangler d1 create news-feed
```

Copy the returned database ID into `wrangler.jsonc`.

### 3. Apply the schema locally

```bash
wrangler d1 migrations apply news-feed --local
```

### 4. Create local user secrets

Start from `users.local.example.json`:

```json
[
  {
    "username": "Matt.Palmer",
    "displayName": "Matt Palmer",
    "password": "replace-me"
  }
]
```

Save your real local file as `users.local.json`, then build the `USERS_JSON` payload:

```bash
npm run users:build -- users.local.json
```

That prints hashed user records you can paste into `.dev.vars`.

### 5. Create `.dev.vars`

```env
SESSION_SECRET=replace_with_a_long_random_value
USERS_JSON=[{"username":"Matt.Palmer","displayName":"Matt Palmer","hash":"$2a$12$..."}]
APP_NAME=PalmerTech News
REFRESH_INTERVAL_MINUTES=15
RETENTION_DAYS=30
```

### 6. Run the Worker locally

```bash
npm run dev:cron
```

Open `http://localhost:8787`.

With `dev:cron`, Wrangler exposes `http://localhost:8787/__scheduled`, which is useful for testing the background refresh manually.

## Deploy to Cloudflare

### 1. Create the production D1 database

```bash
wrangler d1 create news-feed
```

Update the production `database_id` in `wrangler.jsonc`.

### 2. Apply the migration remotely

```bash
wrangler d1 migrations apply news-feed --remote
```

### 3. Set secrets

```bash
wrangler secret put SESSION_SECRET
wrangler secret put USERS_JSON
```

`USERS_JSON` should be the hashed JSON payload produced by `npm run users:build`.

### 4. Deploy

```bash
npm run deploy
```

The Worker will then:

- serve the app and auth pages
- run scheduled refreshes every 15 minutes
- store feed state in D1

## Cloudflare dashboard settings

This repo is a Worker-first project, not a traditional static Pages build.

- Recommended: deploy it as a Worker using Wrangler / Workers Builds.
- If the dashboard asks for a build command, `npm run build` is now a harmless no-op.
- The real deployment step is `npm run deploy` or `npx wrangler deploy`.
- If you imported this as a Pages project, switch it to a Worker deployment path instead of expecting a static build output directory.

## Useful commands

```bash
npm run check
npm run dev
npm run dev:cron
npm run users:hash -- "example-password"
npm run users:build -- users.local.json
```

## Security notes

- Plaintext passwords and hardcoded database credentials from the old Node version were removed.
- User records now come from the `USERS_JSON` secret instead of a generated checked-out file.
- Session state is signed with `SESSION_SECRET` and stored in an HttpOnly cookie.
- MFA secrets stay in D1.

## Current feed groups

- UK News
- World News
- UK Politics
- World Politics
- Somerset & Devon
