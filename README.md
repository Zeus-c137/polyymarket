# Prediction Market App

A mobile-first Yes/No prediction market. Users read a question, pick a side, and
watch the crowd move the odds.

- **Free polls** count one vote per account; a vote can change until the poll closes.
- **Staked polls** are parimutuel pools: a stake joins the chosen side's pool, and
  after resolution the winning side shares the whole pool minus the platform rake.
- Odds are the pool ratio (implied probability), shown as a red/blue dial with a
  live payout multiplier, pool total and close countdown.
- One balance in UGX powers stakes, deposits and withdrawals.

Built on Vite + React 19 + Express + Drizzle/MySQL + Cloudinary, with an admin
console for creating, publishing, closing, resolving and settling polls.

## Quick Start

```bash
npm install
cp .env.example .env   # fill MYSQL_URL, OPENROUTER_*, PAYMENT_*, ADMIN_*, CLOUDINARY_*
npm run dev            # http://localhost:3000 (Express + Vite middleware, one process)
npm run build          # vite build + esbuild server.ts -> dist/
npm start              # node dist/server.cjs (production)
```

## How It Runs

Single Node process: `dist/server.cjs` serves the API and the built frontend from
the same port. `dist/index.html` alone does nothing without the server behind it.
Boot is self-provisioning — `ensureDatabaseSchema()` creates all tables, seeds
`site_config`, and runs ledger reconciliations, so a fresh empty database is enough.

- Health: `/healthz` (liveness) · `/readyz` (readiness — 503 until DB init finishes, use this for host health checks)
- Uploads: all site images go to Cloudinary (`CLOUDINARY_*` required — no local-disk fallback); the returned `secure_url` is saved in the DB

## Market Model

- Every poll is one question with exactly two outcomes, Yes and No.
- A staked vote is a position: `clientRequestId` is unique per account, so a retried
  submit returns the first position instead of debiting twice, and the debit is
  conditional on the balance inside a row-locked transaction.
- Settlement divides `totalPool - rake` across winning positions, floored to the
  shilling; the dust joins the rake. A replay finds the poll settled and pays nobody.
- A void refunds every open position exactly once.
- Resolution runs alongside direct settlement: propose → confirm → 2-hour challenge
  window → finalize, with direct admin settle available as an override.
- Staked mode is gated by `siteConfig.stakedPollsEnabled` until the betting licence
  and gateway approval exist; free mode needs neither.

## Render Deployment (Web Service, not Static Site)

1. Create a hosted MySQL database (empty) and a Web Service from this repo.
2. Build command: `npm install && npm run build` · Start command: `npm start` · Health check path: `/readyz`.
3. Environment: `NODE_ENV=production`, `MYSQL_URL` (must include db name; add `DB_SSL=true` if the host requires TLS), `APP_URL` + `VITE_APP_URL` (service URL), `ADMIN_PHONE/ADMIN_PASSWORD/ADMIN_USERNAME` (clean values, no commas), `OPENROUTER_*`, `PAYMENT_*` (+ `PAYMENT_WEBHOOK_URL` on the service URL), `CLOUDINARY_*`.
4. After first green deploy, activate admin once: `POST /api/admin/access/activate` (one-shot — later `ADMIN_*` edits are ignored once seeded).

## SmarterASP Deployment (Node.js via IISNode)

1. Locally run `npm install`, then `npm run build` — verify `dist/server.cjs` exists next to `dist/index.html`.
2. Upload the project root layout as-is: `web.config` (root), `package.json`, `.env`, `dist/` (client + `server.cjs`), `node_modules/` (required — the bundle keeps packages external). Do NOT upload `src/`, never commit `.env`.
3. Enable Node.js in the panel, startup file `dist/server.cjs` (Node 20+). `PORT` comes from IIS; locally the server uses 3000.

## Admin

Set `ADMIN_PHONE/ADMIN_PASSWORD/ADMIN_USERNAME` in `.env`, then visit `#/admin/access/activate`.
The admin console manages polls (create, publish, close, resolve, settle, void),
users, transactions, announcements, support chat, gift codes and site configuration.
