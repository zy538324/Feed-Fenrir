# Feed-Fenrir

This repository is wired to run frontend and backend together in one Cloudflare Worker deployment.

The Worker serves the React app from Worker assets and handles API routes under `/api` directly, backed by Cloudflare D1.

## What Cloudflare handles

- static frontend hosting from `frontend/build`
- SPA routing fallback for React Router
- API backend under `/api`
- D1 storage through binding `DB`
- scheduled feed refresh with cron trigger

The legacy Python backend in `backend/` is no longer required for deployment when using the Worker API.

## Local setup

1. Install dependencies from the repository root so the frontend workspace is available.
2. Create or confirm the D1 database in Cloudflare: `wrangler d1 create feed-fenrir`.
3. Apply migrations: `npm run d1:migrate:local` for local or `npm run d1:migrate:remote` for remote.
4. Set secret: `wrangler secret put JWT_SECRET`.
5. Build and run the Worker: `npm run dev:worker`.

## Deploy

1. Apply remote migrations with `npm run d1:migrate:remote`.
2. Ensure `JWT_SECRET` is set via Wrangler secrets.
3. Deploy with `npm run deploy`.