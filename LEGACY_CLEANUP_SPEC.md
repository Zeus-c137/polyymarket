# Legacy Cleanup Spec

**Status:** Draft · **Date:** 2026-12-16 · **Base:** `7e9f379` (Markets polish and admin cleanup)
plus uncommitted MarketsView polish (3 files)

**Context.** The pivot from the old "rent a trading bot, earn daily yield" product to the
parimutuel Yes/No poll market is largely shipped. Most of the old stack (catalog, subscriptions,
collectibles, VIP tasks, chat UI) is already deleted. What remains is a tail of orphaned server
routes, a legacy money column, dead frontend modules, and repository artifacts. This spec closes
that tail so the codebase contains one product, not two.

**Design of record:** `.agents/primeflow/plans/2026-12-03_poll-market-design.md` (decision **L11:
legacy is deleted, not layered over**).

---

## 1. Goals and non-goals

**Goals**

1. No dead or legacy product code reachable at runtime.
2. One money column per concept (`points`), one product vocabulary.
3. Historical data is retired deliberately (backed up, audited, then dropped) - never by accident.
4. `npm run lint`, `npm run build` and `npm test` stay green after every phase.

**Non-goals**

- New features, redesigns, or poll-engine changes.
- Rewriting historical transaction rows (they stay readable).
- Deleting deployment tooling that is still in use (`web.config` if IIS is still a target).
- Brand naming: the product name is a marketing decision, not a code-cleanup one.

**Definition of done**

- `rg "rechargeBalance|recharge_balance|chat_messages|sendChatMessage|getChatMessages" src server.ts`
  returns nothing (after Phase 6).
- No route under `/api/chat`, `/api/admin/chat` remains.
- Every frontend file under `src/` is reachable from an entry point or is an explicit test.
- DB audit queries (Section 5) return clean results.
- Checks green, and the cleanup is committed as small, revertable commits.

---

## 2. Current state - verified inventory

Verified against the working tree on 2026-12-16, not carried over from
`AGENT_WORK_REPORT.md` (several items in that report are already done: package is now
`prediction-market-app`, `index.html` metadata is templated from Site Config, README is
poll-first, and `metadata.json` / `milestone_import.json` / `process_db.cjs` are gone).

| # | Item | Where | Disposition |
|---|------|-------|-------------|
| A | Chat backend stack | `server.ts`, `src/server/db.ts`, `src/db/schema.ts`, `src/db/index.ts`, `src/types.ts` | **Delete - done** |
| B | `users.recharge_balance` column | `src/db/schema.ts`, `src/db/index.ts`, `src/server/db.ts`, `server.ts` | **Retired - done** |
| C | Dead frontend modules | `src/components/`, `src/features/checkin/` | **Deleted - done** |
| D | Historical tx-type normalization | `src/db/index.ts`, `src/utils/transactionMeta.ts` | **Boot migration removed; display mapping kept** |
| E | Gift codes | server routes, admin tab, ProfileView, schema | **Keep (decided)** |
| F | Boot-shell storage keys | `src/App.tsx` | **Keep until migration window closes** |
| G | Repo / deployment artifacts | `web.config`, `AGENT_WORK_REPORT.md`, `.gitignore`, `package.json` | **Done** |
| H | Notifications | `server.ts`, `src/server/db.ts`, schema | **Not legacy - keep** |

---

## 3. Work items

### A. Delete the orphaned chat backend

The chat UI was deleted in `7e9f379`, but the server half is still live.

- **Routes** in `server.ts`: `GET /api/chat/room/:roomId`, `POST /api/chat/send`,
  `GET /api/admin/chat/conversations`; imports `getChatMessages`, `sendChatMessage`,
  `adminGetChatConversations`.
- **DB layer** in `src/server/db.ts`: `getChatMessages`, `sendChatMessage`,
  `adminGetChatConversations`, the `chat_messages` entry in the wipe/delete list, and the
  row-count usage.
- **Internal broadcasts**: deposit and withdrawal settlement call `sendChatMessage(...)`
  with `sender: "system"` to post "SYSTEM BROADCAST" lines into the shared room. These are
  chat-product behavior, not notifications - the user-facing `createNotification` calls next
  to them stay.
- **Schema**: `chatMessages` table in `src/db/schema.ts` plus its `CREATE TABLE` in
  `src/db/index.ts`; `ChatMessage` type in `src/types.ts`.
- **Database**: the `chat_messages` table itself (Phase 6).

**Acceptance:** no chat route remains; deposit and withdrawal settlement still create their
notifications; no `sendChatMessage` call remains; checks green.

### B. Retire `users.recharge_balance`

`points` is the only purse now. `recharge_balance` survives as: a schema comment, the boot
DDL, an idempotent boot fold (`points = points + recharge_balance`, then zero it), and an admin
API alias that accepts `target: "rechargeBalance"` as another name for `points`.

Deliberate order:

1. **Stop accepting the alias** in the admin adjustment route; update any admin client that
   sends it. Keep the fold.
2. **Verify the fold is complete** (audit query in Section 5). Keep the fold for one more
   release as a safety net.
3. **Remove the fold, DDL and schema column**, then drop the column with an explicit
   migration. `ensureDatabaseSchema` only creates/alters - it never drops - so the column
   persists in existing databases until a migration runs.

**Rollback:** the fold is idempotent and safe to re-run; take a DB backup before the drop.

### C. Delete dead frontend modules

Verified unreferenced by static or dynamic import (re-verify before deleting):

- `src/components/GiftCodeSheet.tsx` - superseded by the inline redeem sheet in `ProfileView`.
- `src/components/fx/Burst.tsx`, `CheckinIsland.tsx`, `CoinFlight.tsx`, `WeekProgress.tsx`,
  `targets.ts`
- `src/features/checkin/playCheckin.ts`, `scenario.ts`

**Not dead:** `src/components/UpdateBanner.tsx` is imported by `src/main.tsx` - keep.

**Acceptance:** each file is confirmed unimported, deleted, and the build still passes.

### D. Historical transaction vocabulary

`src/db/index.ts` runs an idempotent `UPDATE transactions SET type = CASE ...` that maps old
names (`voucher`, `gpu`, `subscription`, `yield`, `daily accumulation`, ...) to canonical ones.
`src/utils/transactionMeta.ts` still knows legacy names so historical rows render.

**Disposition:** keep both until a data audit shows no legacy rows. Then trim the legacy
branches in one commit. Do not delete the normalization while old databases may still run it.

### E. Gift codes - product decision required

This feature is still live end to end: `ProfileView` redeem sheet, `/api/user/gift_codes/available/:phone`,
`/api/user/redeem_gift_code`, the admin `/api/admin/gift_codes` routes, the admin "giftcodes"
tab, `gift_codes` table, and `users.redeemed_gift_codes`.

- **Option 1 - keep (default recommendation):** it is a generic promo/credit mechanism that
  fits the poll product; only delete the dead `GiftCodeSheet.tsx` (item C).
- **Option 2 - retire:** remove the routes, the admin tab, the ProfileView block, the schema
  columns and the table. Requires a ledger audit of past redemptions first.

This needs a product answer; the spec does not assume one.

### F. Boot-shell storage keys

`src/App.tsx` cleans up old `localStorage` keys (`Polyyma_boot_shell`,
`polyymarket_boot_shell`). Keep until the migration window for existing users closes, then
trim to the current key.

### G. Repo and deployment artifacts

- `web.config` - IIS/iisnode deployment config. Keep only if IIS is still a deployment target;
  otherwise delete and document the real deployment in the README.
- `AGENT_WORK_REPORT.md` - a session artifact, not product documentation. Move to `docs/` or
  delete before release.
- `.gitignore` - `.Polyyma/scratch/` references the old brand; rename or remove.
- `package.json` - the `clean` script uses POSIX `rm -rf` and targets a stale `server.js`;
  replace with a cross-platform script or drop it.

### H. Notifications - keep

`/api/profile/notifications/:phone`, the `notifications` table and its DB helpers are a live
feature of the current product. Not part of this cleanup.

---

## 4. Execution order

| Phase | Work | Exit criteria |
|-------|------|---------------|
| 0 | Commit the current MarketsView polish; run `lint`, `build`, `test`; take a DB backup | Clean tree, green baseline, backup exists |
| 1 | Item A - delete chat code (keep table) | Checks green, no chat routes |
| 2 | Item C - delete dead frontend modules | Checks green |
| 3 | Item B step 1 - drop the `rechargeBalance` admin alias | Admin adjustment still works with `points` |
| 4 | Item G - repo artifacts, `clean` script, `.gitignore` | No stale brand/deploy artifacts |
| 5 | Item E - apply the gift-code decision | Decided scope is removed or explicitly kept |
| 6 | Data retirement: run audits, then drop `chat_messages` (and `recharge_balance`, gift-code tables if retired) | Audit queries clean; backups retained |

Each phase is its own commit (or a short series), so any phase can be reverted alone.

---

## 5. Data audit queries (run before any drop)

```sql
-- recharge_balance must be fully folded before the column is dropped
SELECT COUNT(*) AS remaining FROM users WHERE recharge_balance <> 0;

-- how much chat history exists, and since when
SELECT COUNT(*) AS messages, MIN(timestamp) AS first, MAX(timestamp) AS last
FROM chat_messages;

-- any legacy transaction type left un-normalized
SELECT type, COUNT(*) FROM transactions
WHERE type IN ('voucher','gpu','gpu_activation','subscription','yield','daily','daily accumulation','vip_task','product_activation','daily_yield')
GROUP BY type;

-- gift code redemption volume, if retiring the feature
SELECT COUNT(*) AS redeems FROM users WHERE JSON_LENGTH(redeemed_gift_codes) > 0;
```

---

## 6. Risks and rollback

| Risk | Mitigation |
|------|------------|
| Dropping `chat_messages` loses history | Backup first; drop only in Phase 6 |
| Dropping `recharge_balance` loses money if the fold did not run | Audit query must return 0; fold is idempotent; backup |
| Removing the admin alias breaks external admin tooling | Announce/update first; alias is same-money, so failure is loud, not silent |
| Retiring gift codes strands redemptions | Ledger audit before removal; keep option 1 if unclear |
| Historical tx types become unreadable | Keep the display mapping until the audit is clean |
| Deleting a "dead" component that is used | Re-check imports and run the build after each deletion |

---

## 7. Decisions (2026-12-16)

1. **Gift codes: keep** as a promo mechanism. Only the dead `GiftCodeSheet.tsx` is deleted.
2. **Deployment: not IIS.** `web.config` is deleted; deployment is `node dist/server.cjs`.
3. **Retention: remove user chat and legacy transactions** from the dev database.
   The site is not live, so no production snapshot is required.
4. **Brand: no final name.** The brand is set by the admin in Site Config, so code and
   repo artifacts stay brand-neutral; no new brand name is introduced.
5. **Database: development only.** All drops and deletes run against the dev DB.

Consequence for the phases: Phase 0 needs no DB backup, and Phase 6 can run immediately
after the code phases instead of waiting for a retention window.

---

## 8. Progress log

**2026-12-16 - executed against the dev DB**

- **A (chat):** removed `/api/chat/room/:roomId`, `/api/chat/send`,
  `/api/admin/chat/conversations`, the admin Support Desk tab and its sidebar entry,
  `AdminChatDesk.tsx`, `utils/chat.ts`, `getChatMessages` / `sendChatMessage` /
  `adminGetChatConversations`, the SYSTEM BROADCAST calls in deposit/withdrawal settlement,
  the `chat_messages` schema + DDL, and the `ChatMessage` type. `chat_messages` dropped
  from the dev DB (5 rows).
- **B (`recharge_balance`):** removed the admin alias, the boot fold, the DDL and the schema
  column. Audit showed 0 accounts with a non-zero balance; column dropped from the dev DB.
- **C (dead files):** deleted `GiftCodeSheet.tsx` (superseded by ProfileView's inline sheet).
  The `fx/*` and `checkin/*` files first flagged as dead are actually imported by
  `CheckinHost` - kept. A follow-up scan shows no unreferenced files left.
- **D (transactions):** dev DB contains only canonical types
  (`deposit`, `daily_checkin_bonus`, `poll_stake`, `poll_payout`); no legacy rows to delete.
  The boot-time type-normalization UPDATE was removed, and the retired product types
  (`vip_task`, `product_activation`, `daily_yield`) plus their aliases, labels, icons and
  filters were trimmed from `transactionMeta.ts`.
- **E (gift codes):** kept, per decision.
- **G (artifacts):** deleted `web.config` (IIS is not the target); `clean` script is now
  cross-platform and no longer targets a stale `server.js`; removed the old-brand
  `.Polyyma/scratch/` ignore entry. `AGENT_WORK_REPORT.md` is left in place for reference.
- **Verification:** `npm run lint`, `npm run build` and `npm test` all green.
- **Untouched:** the uncommitted MarketsView / PredictionOption / index.css polish from the
  previous session is still in the working tree, unmodified by this cleanup.
