# Feed-Fenrir

This repository is now wired for a Cloudflare Workers deployment.

The Cloudflare Worker serves the React app from the built frontend assets and proxies every request under `/api` to the existing FastAPI backend. That keeps the browser on one origin while leaving the Python service in place.

## What Cloudflare handles

- static frontend hosting from `frontend/build`
- SPA routing fallback for React Router
- same-origin proxying for `/api`
- D1 binding exposed as `DB`

## What still runs outside Cloudflare

- the FastAPI backend in `backend/`
- MongoDB for the current server implementation

The current Worker configuration includes the D1 binding you requested, but the application logic still proxies `/api` to FastAPI. If you want the app to use D1 only, the backend endpoints need to be ported into the Worker and rewritten to use `env.DB`.

## Local setup

1. Install dependencies from the repository root so the frontend workspace is available.
2. Build the frontend with `npm run build`.
3. Run the backend on the origin configured in `wrangler.toml`.
4. Start the Worker locally with `npm run dev:worker`.

## Deploy

1. Replace `BACKEND_ORIGIN` in `wrangler.toml` with the public origin of the FastAPI backend.
2. Build and deploy with `npm run deploy`.

If you want the entire backend migrated to Cloudflare-native storage and runtime, that is a separate rewrite from this deployment pass.