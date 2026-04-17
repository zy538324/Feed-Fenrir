# CyberFeed — Test Credentials

## Admin (seeded on startup)
- **Email:** `admin@cyberfeed.app`
- **Password:** `CyberAdmin!23`
- **Role:** `admin`

## Auth Endpoints (all under `/api/auth/`)
- `POST /api/auth/register` — body `{ email, password, display_name? }`
- `POST /api/auth/login` — body `{ email, password }`
- `POST /api/auth/logout`
- `GET  /api/auth/me`

## Feature Endpoints
- `GET  /api/articles?category=&severity=&search=&limit=&offset=`
- `GET  /api/categories`
- `GET  /api/feeds`
- `GET  /api/status`
- `POST /api/refresh`
- `GET  /api/bookmarks`
- `POST /api/bookmarks` — body `{ article_id }`
- `DELETE /api/bookmarks/{article_id}`

## Test User for testing agent (register new)
Use `/api/auth/register` with any fresh email e.g. `analyst+<ts>@cyberfeed.app` / password `Analyst!234`.
