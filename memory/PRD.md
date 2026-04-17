# CyberFeed — Cybersecurity RSS Dashboard · PRD

## Original problem statement
> Clone the newsfeed app's layout/style but target cybersecurity RSS feeds.
> Features required: category filters, search, save/bookmark articles, CVE severity
> highlighting, dark mode, user accounts. No AI summarization.

The source repository (Cloudflare Workers + D1) has been preserved untouched under
`/app/reference_original/` — the new implementation is a fresh clone in the Emergent
stack (FastAPI + MongoDB + React) that faithfully reproduces the editorial
"private briefing" layout, retheming it for a cybersecurity security-operations-desk
aesthetic.

## Architecture
- **Backend:** FastAPI (`/app/backend`) — JWT auth with httpOnly cookies (+ bearer
  fallback), feed ingestion via `feedparser`/`httpx`, CVE + severity extraction,
  bookmarks.
- **Frontend:** React 18 + React Router (`/app/frontend`) — dark cybersec theme
  (Fraunces serif / JetBrains Mono), editorial layout with hero, command bar,
  signal rail and editorial story grid.
- **Storage:** MongoDB (`cyberfeed` db) — `users`, `articles`, `feed_meta`,
  `bookmarks`, `login_attempts` collections.
- **Ingestion:** background task refreshes every 15 minutes on startup.

## User personas
- **Analyst** — signs in, filters by category/severity/CVE, bookmarks relevant
  stories for follow-up.
- **Admin** — seeded on startup, has analyst abilities.

## Core requirements (all delivered)
- [x] Authentication (JWT cookies + bearer)
- [x] Cybersecurity-focused RSS feed registry (16 reputable sources across
      Vulnerabilities, Threats & Breaches, Industry & Analysis,
      Detections & Research)
- [x] Category filters with live counts
- [x] Full-text search across title, description, and CVE ids
- [x] Severity filter (Any / Critical / High) with visual red/amber card borders
- [x] CVE chip extraction and display (regex across articles)
- [x] Bookmark / unbookmark + dedicated Bookmarks tab
- [x] Reader modal with source link, CVE + severity chips, relative times
- [x] Live status pill (Standing by / Refreshing) + on-demand "Refresh now"
- [x] Dark cybersec theme with solid contrast and accent animations

## Feed registry
- **Vulnerabilities:** MSRC, Google Project Zero, Rapid7, Tenable
- **Threats & Breaches:** The Hacker News, BleepingComputer, Krebs on Security, Threatpost
- **Industry & Analysis:** Dark Reading, SecurityWeek, Schneier, Help Net Security
- **Detections & Research:** SANS ISC, Unit 42, Mandiant, CrowdStrike

## Implementation log
- **2026-04-17** — MVP built & tested
  - Backend: 34/34 tests passed (auth, articles, categories, feeds, status,
    refresh, bookmarks, access-control)
  - Frontend: 11/11 tests passed (login flow, hero, category tabs, severity
    filter, search, story cards, reader modal, bookmark toggle, refresh,
    sign-out, visual contrast)

## Known notes
- CISA RSS feeds are blocked by an edge ACL from the Emergent egress IP range;
  replaced with MSRC, Rapid7, Tenable in the Vulnerabilities category.
- Brute-force lockout is IP-scoped — in a load-balanced environment the incoming
  IP varies, so lockout may not consistently trip from the outside (mechanism
  verified correct via MongoDB).

## Backlog (P1)
- OPML import/export of custom feeds
- Per-user custom feed list editor
- Daily digest email (SendGrid / Resend)
- NVD / CISA re-enabled via a cached proxy worker

## Backlog (P2)
- Saved searches with alerting
- Per-tag / per-vendor filters derived from content
- Chart of CVE volume over time
