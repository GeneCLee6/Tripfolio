# Tripfolio

An offline-first trip planner and shared wallet for a small group of friends: plan the itinerary together, log expenses in any currency on the road, and let the app work out who owes whom.

**Live:** https://tripfolio.genelee.dev (also https://tripfolio.genelee-pro.workers.dev) (no account needed: create a trip and share the invite link)

![Tripfolio home screen in English](docs/screenshots/home.png)

## What it does

- **Plan** a trip day by day: stops on a map with driving times, lodging and bookings, must-eat / must-buy picks with photos, prep checklists and a budget.
- **Travel together**: friends join through an invite link (no sign-up); edits appear live on everyone's device, and the app keeps working without signal.
- **Split costs**: multi-currency expenses with automatic exchange rates (always manually overridable), a shared fund, five split methods, balances and suggested settlements.
- **Share and look back**: a read-only share page with server-side hiding of money and private details, calendar export (.ics), and a recap mode once the trip is over.
- **Bilingual**: Traditional Chinese and English (Australian spelling and date formats); every UI string exists in both.

## Tech stack

- **Frontend:** React 19, TypeScript (strict), styled-components, Vite, React Router, MapLibre GL JS (OpenFreeMap tiles), dnd-kit, zod
- **Backend:** Cloudflare Workers (REST API + static assets), D1 (SQLite), R2 (photos, documents, backups), Durable Objects (one per trip, for live sync over WebSockets), cron jobs for backups and clean-up
- **PWA:** custom service worker, IndexedDB write queue, offline map tiles
- **External APIs**, all proxied through the Worker with caching, rate limits and usage counters: Photon / Nominatim (place search), OpenRouteService (routes), open.er-api.com (exchange rates)
- **Tooling:** Vitest, Playwright + axe-core, oxlint, GitHub Actions, Wrangler

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    App["App (React PWA)"]
    Share["Share page (separate light bundle)"]
    SW["Service worker + IndexedDB queue"]
  end
  subgraph Cloudflare
    W["Worker: REST API, auth, API proxies, cron"]
    DO["TripDO (Durable Object per trip)"]
    D1[(D1)]
    R2[(R2)]
  end
  App --> SW --> W
  Share --> W
  App <-->|WebSocket| DO
  W --> D1
  W --> R2
  W -->|notify change| DO
```

D1 is the single source of truth. Every write goes through REST; the trip's Durable Object only broadcasts "what changed" with a revision number, and clients refetch what they need. A reconnecting client sends the last revision it saw and gets the missed events back, or a full resync if it has fallen too far behind.

## Engineering highlights

- **Offline writes that replay in order.** Writes made without signal go into an IndexedDB queue and are replayed one at a time when the device is back online. A stop created offline gets a temporary `pending-…` ID so later edits (moving it, adding a leg to it) can refer to it; once the create succeeds, every queued mutation is rewritten with the server's real ID before it is sent. Replay stops at the first rejected write so dependent changes don't go out on a broken base (`src/lib/offline/queue.ts`).
- **Field-level merge instead of "last save wins".** The stop editor does a three-way merge (last server value, local form, new remote value): fields you didn't touch take the other person's update, fields you both changed are flagged as a conflict with a "use their version" option, and saving sends only the fields you changed (`src/lib/itinerary/merge.ts`).
- **Money that always adds up.** All amounts are integers in minor units, with per-currency decimal places (not every currency has two). A split floors each share, then hands out the leftover cents one at a time starting from the payer, so the shares always sum exactly to the total. Settlement uses a deterministic greedy match needing at most n − 1 transfers (`shared/money/`).
- **Privacy enforced on the server.** The public share page receives data the Worker has already filtered; the frontend never hides anything. Documents and receipts are served only to members with `no-store`, and photos are re-encoded in the browser before upload, which strips EXIF.
- **Budgets enforced in CI.** The app, the share page and the MapLibre chunk each have a gzip size budget checked on every PR, and a translation checker fails the build on missing keys or hard-coded UI strings.

## Getting started

Requires Node.js 22 (see `.nvmrc`).

```bash
npm install
npm run dev          # http://localhost:5176 (Worker and app together via the Cloudflare Vite plugin)
```

Configuration lives in `wrangler.jsonc` (`vars` plus D1, R2 and Durable Object bindings). Secrets go in `.dev.vars` locally and `wrangler secret put` in production, never in the repo. All are optional:

| Name | Purpose |
| --- | --- |
| `ORS_API_KEY` | OpenRouteService routing; without it, driving times fall back to straight-line estimates |
| `GOOGLE_CLIENT_SECRET` (with the `GOOGLE_CLIENT_ID` and `APP_ORIGIN` vars) | Google sign-in; hidden when not configured |
| `ADMIN_KEY`, `CF_ANALYTICS_TOKEN` | Admin usage page |

Deployment and one-off setup are described in `DEPLOY.md`.

## Testing and CI

```bash
npm run lint          # oxlint
npm run check-i18n    # en / zh-TW keys match, no hard-coded UI strings
npm run typecheck     # tsc -b
npm test              # Vitest: ~1,000 unit, component and Worker tests (Worker tests run the real D1 migrations on node:sqlite)
npm run build         # app and share page entry points
npm run budget        # gzip size budgets
npm run test:browser  # Playwright end-to-end, including axe accessibility checks across routes, themes and languages
```

GitHub Actions runs lint, translations, typecheck, unit tests, build and budgets on every PR. Merging to `main` deploys to Cloudflare (D1 migrations, deploy, smoke test); a workflow also builds a preview Worker per PR. Playwright runs locally and is not yet part of CI.

## Project status

All 71 planned tasks are implemented and the app is live. A handful of acceptance checks still need verifying on real phones (installing the PWA and using it in flight mode, offline maps, two-phone live editing) or depend on optional setup (Google sign-in). Known gaps: the share page scores 72–80 for Lighthouse mobile performance against a target of 90, and grouping picks by nearest lodging city isn't built yet. It's a personal project for one group of friends, not a commercial product.

## Documentation

Planning and design documents in `docs/` are written in Chinese, the working language of the project: product requirements and epics with acceptance criteria (`docs/PRD/`), roadmap, architecture, design tokens and a visual mock-up.

Built spec-first with AI coding agents (Claude Code); every change goes through review, tests and CI.
