# Codebase & Agent Work Report

**Project:** `polyymarket` → Poll Market pivot
**Scanned:** 2026-12-07
**Branch:** `poll-market` @ `6fb5ffe` **plus uncommitted work in the current worktree**
**Verification at scan time:** `npm run lint` (tsc) green · `npm run build` green · no automated tests · no live MySQL check

> This report reconstructs what was going on from the two planning documents in
> `.agents/primeflow/plans/`, the git history, and the actual working tree. It
> separates what is **committed** from what is **uncommitted work in progress**,
> because most of the pivot lives in the second bucket.

---

## 1. Summary

The repo is mid-pivot from a mobile-money "rent a trading bot, earn daily yield" product into a **parimutuel Yes/No poll market** (Polymarket-style, but a simple pooled model rather than an order book). The pivot has a detailed build spec of record: `.agents/primeflow/plans/2026-12-03_poll-market-design.md`, preceded by an architecture scan in `2026-12-03_polyymarket-pivot-scan.md`.

At scan time:

- **Committed:** exactly one pivot commit, `6fb5ffe` "Add the poll market engine; make Markets the poll surface" on branch `poll-market`, one commit ahead of `main`/`dev`.
- **Uncommitted:** 34 modified tracked files, 1 deleted file, 16 untracked files (including the new admin UI tree and two scratch nav-harness files).
- The poll money engine (stake, settle, void, ledger, exposure) is real and concurrency-conscious.
- The admin console has been split into new files and a full poll admin surface (list, editor, detail, analytics, settings, resolution panel).
- The app shell has been reduced to **Markets / Positions / Profile**, the balance unified to one `points` purse, auth moved to email-first, and the theme rebranded from lime to blue.
- What is **not** done: CI, tests, payment ingress/job queue, tax/responsible-gaming, legacy deletion, brand sweep, a client-side SSE hook, and a few trust guards.

So: the product-facing pivot is largely built; the compliance, operational hardening and cleanup tail is mostly untouched.

---

## 2. Repo and branch state

| Item | State |
|---|---|
| Remote | `origin` = `https://github.com/Zeus-c137/polyymarket.git` (from the scan doc) |
| Branches | `main`, `dev` → `0abd546` ("genesi", 2026-11-30); `poll-market` → `6fb5ffe` (2026-12-04 03:44 +0300) — **current** |
| HEAD vs main | 1 commit ahead |
| Stashes / tags | none |
| Tracked changes | 34 files, +2,016 / −2,594 lines |
| Untracked | `skills-lock.json`, `src/components/admin/**` (13 files), `src/components/polls/**` (2 files), `src/test-nav.tsx`, `test-nav.html` |
| Deleted | `src/components/AdminMarketsTab.tsx` (576 lines, replaced by the admin split) |
| Most recent file edits | 2026-12-07 15:40 on `src/components/admin/AdminSidebarNav.tsx`; 15:39 `src/test-nav.tsx`; 15:19 `AdminView.tsx`; 14:46 `AdminOverview.tsx` |

The timestamps suggest the last agent session (today) was working on the admin sidebar/navigation and its preview harness; everything else was last touched 2026-12-04/05.

**Important:** `main` and `dev` do not contain any of the poll work. The pivot exists only on `poll-market` + the working tree.

---

## 3. What the product is now

**Old product (still present in code):** users deposit, "rent" trading bots/subscriptions from a catalogue, receive daily yield, collect NFTs, climb VIP tasks, and withdraw. Two balances existed: `points` (withdrawable) and `rechargeBalance` (trading capital).

**New product (the pivot):**

- Yes/No polls on news/events, with two modes on the same object:
  - `free` — one vote per account, changeable before close, no money.
  - `staked` — parimutuel pooling: stake UGX on Yes or No; the winning side splits the whole pool minus rake.
- Live implied probability, pool total, payout multiplier, and "your stake moves it" preview are the hero surface.
- **One balance:** `points` is the only purse. `rechargeBalance` is a legacy column folded to zero at boot.
- Whole-UGX integer money; payouts floored; sub-shilling dust joins the rake.
- Resolution runs *alongside* direct admin settlement: propose → confirm → 2-hour challenge window → finalize; a direct settle remains an override and cancels any active resolution.
- `staked` mode sits behind `siteConfig.stakedPollsEnabled` until a betting licence exists (Uganda NGRB context in the plan).

The plan's locked decisions (L1–L11) and the full rationale are in the design doc; the short version is in Appendix B.

---

## 4. Architecture snapshot

Single Node process: Express 4 serves the API and the built Vite/React frontend from one port.

| Piece | Current size | Role |
|---|---|---|
| `server.ts` | 3,992 lines | All HTTP routes, auth/session, admin middleware, cron, provider plumbing |
| `src/server/db.ts` | 3,770 lines | Legacy DB operations and money mutations |
| `src/server/polls.ts` | 1,704 lines | Poll engine: stake, vote, settle, void, resolution lifecycle, books, exposure |
| `src/db/schema.ts` | ~400 lines | Drizzle MySQL schema |
| `src/db/index.ts` | ~590 lines | Pool + self-provisioning DDL (`ensureDatabaseSchema`) |
| `src/components/AdminView.tsx` | 5,386 lines | Admin console shell (being split) |
| `src/components/MarketsView.tsx` | 1,143 lines | User-facing poll list/detail/positions |
| `src/App.tsx` | 1,049 lines | Tab state, shell, header, dock |
| `src/` total | 38,077 lines across 110 TS/TSX files | React 19 + Tailwind 4 frontend |

Stack: React 19, Vite 6, Tailwind 4, Drizzle + mysql2, Express 4, Cloudinary, node-cron, PWA via `vite-plugin-pwa`, plus `@ui-sdk/core` / `@ui-sdk/react` (new, working tree only).

There is **no test runner, no CI config (`.github` absent), no `express-rate-limit`, no Redis, no job queue**.

---

## 5. What is committed (`6fb5ffe`)

One large commit, 12 files, +3,407/−89:

- New `src/server/polls.ts` (1,251 lines at commit time) with the parimutuel stake/settle/void core.
- Poll tables in `src/db/schema.ts` and boot DDL in `src/db/index.ts`.
- Poll types in `src/types.ts`, transaction metadata helpers.
- Poll API routes in `server.ts` (public stake/vote/list/detail/stream, admin CRUD/settle/void/exposure).
- New `MarketsView.tsx` (862 lines) and `AdminMarketsTab.tsx` (576 lines).
- `App.tsx` wiring and `TransactionHistoryView` adjustment.
- `src/server/db.ts` changes (poll ledger categories).

This commit is the foundation; everything below is on top of it and **not committed**.

---

## 6. Uncommitted work in the worktree

### 6.1 Poll engine backend (`src/server/polls.ts` +465/−12, `server.ts` +186/−53)

- **Resolution lifecycle** added to the engine: `createResolution`, `confirmResolution`, `finalizeResolution`, `challengeResolution`, `cancelResolution`, `listPollResolutions`. 2-hour challenge window; finalize calls `settlePoll` and stamps the resolution id on the poll.
- **Direct settlement override:** a direct settle cancels any active resolution; a void also cancels them.
- **Settlement math** (in `settlePoll`): total pool from outcome rows, rake = `floor(pool × rakeBps / 10_000)`, net pool split across winners by stake, payouts floored, dust added to rake. Row locks on the poll and open positions; `status` flips out of `open` exactly once; escrow reset to 0.
- **Void** refunds every open position to `points`, writes `poll_refund` ledger rows, zeroes pools, cancels resolutions.
- **Books and exposure for admins:** `getPollBooks` (rake, open escrow, paid out, voters, masked positions) and `getPollExposure` (largest position, top-3 share, payout-if-each-side, concentration warning).
- **Stake response now returns the authoritative balance** so the client updates without a refetch.
- Poll image upload kind (`poll`, 4 MB) added to `/api/admin/upload`.
- `stakedPollsEnabled` and `pollCategories` exposed in `/api/config/site`.
- Public SSE endpoint `GET /api/polls/:id/stream` (snapshot on connect, one message per stake/vote, 15 s heartbeat).

### 6.2 Data layer (`src/db/schema.ts`, `src/db/index.ts`)

- New `poll_resolutions` table and `polls.resolution_id` column (schema + DDL + idempotent `ALTER` guarded by MySQL error 1060).
- Existing poll tables carry `poll_outcomes` (pool, stake count, vote count), `poll_positions` (unique user + request id), `poll_votes`.
- User poll counters `staked_total`, `winnings_total`, `tax_withheld_total` are added by an idempotent loop at boot.

### 6.3 Single-balance migration (`src/server/db.ts` +45/−43, plus copy changes)

- Boot fold: `UPDATE users SET points = points + recharge_balance, recharge_balance = 0 WHERE recharge_balance <> 0` (idempotent).
- Deposit settlement, item purchase, admin adjustments and profile reads now all use `points`.
- `classifyLoginIdentifier` accepts email or phone; `loginUser` looks up by email or phone.
- All user-facing "withdrawable balance"/"trading capital" copy changed to "balance" across Profile, Deposit, Withdraw, Catalog, Income, Guide, Alerts, Gift codes, VIP tasks, copilot prompt, etc.
- `rechargeBalance` remains only as: schema legacy comment, boot DDL, the one-time fold, and a backwards-compatible admin target alias.

### 6.4 Auth email-first (`server.ts`, `AuthView.tsx`)

- `/api/auth/register` now requires a valid email; phone is optional and only validated if given.
- Email-only accounts get an internal non-dialable key: `acct_<timestamp36><random>` (the plan said `em_` + 20 hex; implementation differs).
- `/api/auth/login` accepts `{ email, password }` or `{ phone, password }`; email login uses `findUserByEmail`; the same generic error is returned for unknown email and wrong password.
- `AuthView`: signup and login forms now show email (login: "Email or phone"), no phone field; Telegram unlink copy updated.
- Session cookie helper adds `Secure` when the request is HTTPS (direct or `x-forwarded-proto`), used on login, Telegram login and logout.

### 6.5 Navigation and markets UX (`App.tsx`, `AppHeader.tsx`, `CapitalChip.tsx`, `MarketsView.tsx`, `DashboardView.tsx`)

- Bottom dock is now exactly **Markets / Positions / Profile** (solid `--theme-bg`, no raised centre button, no blur).
- `DashboardView` reduced from 637 lines to a 30-line wrapper that renders `MarketsView` in `markets` view (the old home blocks are gone from Home).
- Header: balance + eye toggle (hide/show) + "+" deposit, streak, alerts; chat icon removed. Balance chip is the single `points` value.
- `MarketsView` (+782/−501): category filter pills, card redesign with avatar/odds dial/pool-or-votes, poll detail with dial, compact Yes/No controls, staked amount sheet (multiplier, payout-if-closed-now, quick chips, add-funds link, in-flight submit), positions tab with open/settled filters, summary tiles and P&L.
- SSE: **server endpoint exists, client does not use it.** There is no `EventSource` in `src/`; `live` state never becomes true and the list polls every 20 s. The file header claims SSE, so this is a half-finished item.

### 6.6 Admin app split (`AdminView.tsx` −444/+114, new `src/components/admin/**`)

- `AdminView` now delegates navigation to `AdminSidebarNav` (ui-sdk `NavigationMenu`) and the overview to `AdminOverview`.
- Hash routing inside admin: `#/admin/polls`, `/polls/new`, `/polls/<id>`, `/polls/<id>/edit`, `/polls/analytics`, `/polls/settings`.
- New poll admin pages:
  - `AdminPollsPage` — list with drafts/live/finished filters.
  - `AdminPollEditor` — create/edit draft: question, category, close time, context, mode, image, min stake, rake, per-user cap, rules, resolution source.
  - `AdminPollDetail` — poll summary, publish/close, direct settle Yes/No, void with reason, books, resolution panel.
  - `AdminPollAnalytics` — volume, settled split, rake, escrow at risk, concentration.
  - `AdminPollSettings` — staked-polls switch, category management, poll defaults.
  - `ResolutionPanel` — propose/confirm/challenge/finalize/cancel UI.
  - `pollApi.ts` / `pollTypes.ts` / `nav.ts` / `Breadcrumbs.tsx` — shared plumbing.
- `AdminMarketsTab.tsx` deleted; the poll surface now lives in this tree.

### 6.7 Theme rebrand (`themeTokens.ts`, `ThemeContext.tsx`, `index.css`, FX components)

- Lime "Operator" palette replaced by blue **Daylight Blue** / **Midnight Blue** presets.
- Theme mode is derived from the preset (`hut12-dark` = dark) rather than a separate stored `themeMode`, to stop the two disagreeing.
- New Yes/No outcome tokens: Yes = blue, No = red (theme-independent by design).
- `Burst` / `CoinFlight` / rarity badges moved off lime to theme blue.

### 6.8 New dependencies and scratch files

- `package.json`: `@ui-sdk/core` and `@ui-sdk/react` `^0.1.0-beta.24`; `skills-lock.json` records the installed `ui-sdk` skill (source `vercel-labs/ui`).
- `src/test-nav.tsx` + `test-nav.html`: a small Vite harness that renders `AdminSidebarNav` in isolation, with an error collector. This is scratch tooling left in the tree, not app code.

---

## 7. How far the agents got vs. the plan's steps

Status legend: **Done** = implemented and visible in the tree · **Partial** = meaningful pieces exist, plan gate not met · **Not started**.

| Step | Plan | Status | Evidence / what remains |
|---|---|---|---|
| 0 | Green gate in CI | **Not started** | `tsc`/build pass locally, but no `.github`, no CI |
| 1 | Email + password auth | **Mostly done** | Register/login email-first, phone optional, `Secure` cookie, phone login fallback. Not verified: legacy phone-account "attach an email" prompt; internal key is `acct_` not `em_` |
| 2 | Session/transport hardening | **Partial** | `Secure` cookie, pool timeouts/queue limit present. No reconnecting banner; no external probe config in repo; no login rate limit |
| 3 | Payment ingress (verified webhook, `payment_events`, job queue) | **Not started** | No `payment_events`, no `job_queue`; webhook remains an accepted risk |
| 4 | Schema + migration helper + boot lock | **Partial** | Poll/resolution tables and idempotent column ALTERs exist. No `GET_LOCK` boot advisory lock; helper is ad-hoc loops |
| 5 | Poll service + stake | **Done** | Conditional debit, unique `clientRequestId`, escrow/pool updates, ledger row, admission slot |
| 6 | Settlement + invariant tests | **Partial** | Settle/void/ledger/conservation read done. No vitest suite; no automated invariant test |
| 7 | API surface + rate limits | **Partial** | Full route set with sessions and `clientRequestId`. Rate limiting is an in-memory stake limiter only; no `express-rate-limit` |
| 8 | Admin Markets tab + legacy freeze | **Partial** | Rich admin surface built. Legacy yield purchase routes are still live (`/api/items/subscribe`, `/api/subscriptions/claim`) and still reachable from `CatalogView`/`IncomeView`. No insider-position guard on settlement |
| 9 | Free-mode launch | **Done** | Vote, change vote, clear vote; unique `(poll, user)`; honest 50/50 empty state |
| 10 | Live odds via SSE | **Partial** | Server SSE + in-process hub exist; no client `EventSource` hook, 20 s polling only |
| 11 | Staked UI | **Done** | Stake sheet, multiplier/payout preview, max-loss copy, disabled while in flight, balance sync, positions view |
| 12 | Trust surfaces | **Partial** | Poll ledger route and admin resolution panel exist. No public proof-of-pool page or public resolution receipt; no poll-settled alerts |
| 13 | Staked-mode gate | **Done** | `stakedPollsEnabled`; server returns 403; UI hides/annotates the money branch |
| 14 | Tax + responsible gaming | **Not started** | No WHT, limits, age gate, cool-off or self-exclusion |
| 15 | Legacy deletion | **Not started** | Yield routes/module/tables still present; no wind-down flag |
| 16 | Brand + repo sweep | **Not started** | Package still `react-example`; `index.html` still "Polyyma" with old copy; README still "Polyymarket"; `process_db.cjs`, `milestone_import.json`, `metadata.json`, `web.config` still present |

---

## 8. Verification at scan time

| Check | Result |
|---|---|
| `npm run lint` (`tsc --noEmit`) | **Pass** (no output) |
| `npm run build` (Vite + esbuild server) | **Pass** in ~1m4s; PWA precache 11 entries / 2,353 KiB; `dist/server.cjs` 381 KB |
| Build warning | Main `index` chunk 1,187 kB (> 650 kB advisory) |
| Automated tests | **None** (no vitest; three files carry "untested" TODO headers) |
| Runtime/DB check | **Not performed** — no live MySQL or payment provider exercised in this environment |

---

## 9. Gaps, risks and loose ends

Ranked roughly by how much they matter before shipping:

1. **All of it is uncommitted.** A single accident loses the entire post-`6fb5ffe` pivot UI/backend work. Commit in reviewable slices.
2. **No tests and no CI.** The settlement math is the kind of code that needs a random-sequence invariant test before real money touches it (plan Step 6). None exists.
3. **No durable queue or payment ingress.** A slow settlement still blocks the provider webhook path; a crash mid-settlement has no replay mechanism. `payment_events`/`job_queue` are absent.
4. **SSE is server-only.** The client never subscribes (`live` is always false). Either wire an `EventSource` hook with polling fallback or drop the claim from the UI/comment.
5. **Settlement lacks the insider guard.** An admin holding a position can settle that poll. The plan's Step 8 exit gate explicitly forbids this. Resolution challenge is also admin-only (users cannot appeal).
6. **Legacy product still runnable.** `/api/items/subscribe` and `/api/subscriptions/claim` are live, and `CatalogView`/`IncomeView`/`VipTasksPage`/`ChatView` remain mounted in `App.tsx` even though the dock hides them. The "legacy freeze" half of Step 8 was not done.
7. **Stale brand and marketing.** Four names coexist: `polyymarket` (README/folder), `Polyyma` (`index.html`), `react-example` (package), `poll market` (plan). SEO copy still sells daily returns from rented strategies, which contradicts the poll pivot.
8. **Auth is only half-hardened.** `Secure` cookie and email-first login landed, but there is no login rate limit, no cookie rotation beyond re-issue on login, and no "attach an email" flow verified for legacy phone accounts.
9. **Formatting drift.** Several files have mis-indented blocks from multi-agent edits (`types.ts`, `db/index.ts`, `App.tsx`, `ThemeContext.tsx`, `MarketsView.tsx`). No formatter is configured; run one before commit.
10. **Resolution finalize is not one transaction:** `finalizeResolution` calls `settlePoll` and then updates the resolution row separately. The code documents this ("a failed bookkeeping update must not roll money back"), but a crash between the two leaves a settled poll with a resolution not marked finalized.
11. **Leftover scratch files:** `src/test-nav.tsx`, `test-nav.html`, plus `process_db.cjs`, `milestone_import.json`, `metadata.json` (the design doc marks the latter three "delete now").
12. **Single boot only.** No advisory lock, no supervisor/probe configuration in-repo, no second-instance safety. That is intentional per L7, but it means one stuck process is a full outage.

Things that are genuinely solid:

- Stake, settle and void are transactional with `SELECT … FOR UPDATE` and conditional debits; a replay pays nobody twice.
- `clientRequestId` is unique per account, so double-tap/retry is safe.
- Escrow is re-derived from open positions for the admin exposure/books and the public ledger route has a conservation flag.
- The admin global middleware protects all `/api/admin/*` routes (except login/activate), including the poll GETs.
- Poll settle/void refuse wrong states (draft, already settled, void, still-open-with-time-left).
- The single-balance fold is idempotent.

---

## 10. Suggested next actions

1. **Commit the work in slices** (single balance → auth → markets UI → admin split → resolutions), then tag/backup.
2. **Run a formatter** over the touched files before committing.
3. **Write the settlement invariant test** (plan Step 6): random stake sequences, integer money, `sum(winners) + rake == totalPool`, replay is a no-op.
4. **Wire the SSE client** or delete the dead `live` state and correct the comments.
5. **Add the insider-settlement guard** and decide whether resolution challenge should be user-facing.
6. **Freeze or remove the legacy yield surfaces** (`legacyYieldEnabled=false`, `410` on purchase) while honouring existing subscriptions to expiry.
7. **Brand sweep** (package name, `index.html` metadata/copy, README, storage key, delete the four dead artifacts) once the product name is chosen.
8. **Then** the operational steps: CI, payment ingress/job queue, rate limits, tax/responsible gaming.

---

## Appendix A — new files in the worktree

```
src/components/admin/AdminOverview.tsx
src/components/admin/AdminSidebarNav.tsx
src/components/admin/polls/AdminMarkets.tsx        (hash router for /polls/*)
src/components/admin/polls/AdminPollAnalytics.tsx
src/components/admin/polls/AdminPollDetail.tsx
src/components/admin/polls/AdminPollEditor.tsx
src/components/admin/polls/AdminPollSettings.tsx
src/components/admin/polls/AdminPollsPage.tsx
src/components/admin/polls/Breadcrumbs.tsx
src/components/admin/polls/ResolutionPanel.tsx
src/components/admin/polls/nav.ts
src/components/admin/polls/pollApi.ts
src/components/admin/polls/pollTypes.ts
src/components/polls/OddsDial.tsx
src/components/polls/PollAvatar.tsx
skills-lock.json
src/test-nav.tsx        (scratch harness)
test-nav.html           (scratch harness)
```

Largest tracked changes: `MarketsView.tsx` (+782/−501), `DashboardView.tsx` (+14/−623), `AdminMarketsTab.tsx` (deleted), `AdminView.tsx` (+114/−444), `src/server/polls.ts` (+465/−12), `server.ts` (+186/−53), `App.tsx` (+45/−89).

## Appendix B — locked product decisions (from the design doc)

- **L1** Parimutuel pools, not fixed odds or an order book.
- **L2** One poll object with `free` and `staked` modes.
- **L3** Live odds are the hero surface.
- **L4** Email + password is the credential; phone is an optional payout number.
- **L5** One balance (`points`); `rechargeBalance` is legacy folded to zero.
- **L6** Integer UGX, floored payouts, dust to rake (default 300 bps = 3%).
- **L7** Single always-on process; MySQL is truth; Redis optional and never truth.
- **L8** Free mode launches first; staked mode behind `stakedPollsEnabled` until licensed.
- **L9** 24-hour / same-day polls only.
- **L10** Resolution alongside direct settlement, with a 2-hour challenge window.
- **L11** Legacy is deleted, not layered over.

## Appendix C — sources used for this report

- `.agents/primeflow/plans/2026-12-03_polyymarket-pivot-scan.md`
- `.agents/primeflow/plans/2026-12-03_poll-market-design.md`
- `git log`, `git status`, `git diff HEAD`, `git ls-files --others`
- Direct reads of `server.ts`, `src/server/polls.ts`, `src/server/db.ts`, `src/db/{schema,index}.ts`, `src/App.tsx`, `src/components/{MarketsView,DashboardView,AdminView,AuthView,AppHeader}.tsx`, `src/components/admin/**`, `src/components/polls/**`
- `npm run lint` and `npm run build` executed in this worktree on 2026-12-07
