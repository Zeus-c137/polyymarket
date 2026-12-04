/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Poll market engine.
 *
 * One module owns every balance mutation a poll can cause:
 *
 *   - a stake (`stakeOnPoll`) debits `users.rechargeBalance` and adds to the
 *     chosen outcome's pool, inside one transaction with row locks,
 *   - a settlement (`settlePoll`) divides the whole pool minus rake across the
 *     winning positions, floored to the shilling,
 *   - a void (`voidPoll`) returns every open stake to `rechargeBalance`.
 *
 * Rules that are easy to break and therefore live here, not in a route:
 *
 *   1. A stake is a conditional debit (`rechargeBalance >= amount`), never a
 *      read-then-write. Two concurrent stakes from one balance debit once.
 *   2. `clientRequestId` is UNIQUE per account, so a retried submit returns
 *      the first position instead of debiting twice.
 *   3. Pool totals are incremented in SQL. `polls.escrow_total` always equals
 *      the sum of open stakes; every settle and void resets it to 0.
 *   4. Settlement flips `status` out of "open" exactly once. A replay finds
 *      the poll settled and credits nobody.
 *   5. Money is whole UGX. Payouts floor, and the sub-shilling dust joins the
 *      rake instead of being invented.
 */

import crypto from "crypto";
import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { getDb, schema } from "../db/index";
import { getSiteConfig } from "./db";
import type {
  PollExposure,
  PollMode,
  PollOutcomeKey,
  PollOutcomeView,
  PollPositionView,
  PollSnapshot,
  PollStatus,
  SiteConfig
} from "../types";

type AppDb = NonNullable<ReturnType<typeof getDb>>;

export const POLL_OUTCOME_KEYS: PollOutcomeKey[] = ["yes", "no"];
const OUTCOME_LABELS: Record<PollOutcomeKey, string> = { yes: "Yes", no: "No" };

const DEFAULT_RAKE_BPS = 300;
const MAX_RAKE_BPS = 2_000;
const DEFAULT_MIN_STAKE = 1_000;
const STAKE_RATE_LIMIT = 30;
const STAKE_RATE_WINDOW_MS = 60_000;

/** A client error carries the HTTP status the route should return. */
export class PollError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "PollError";
    this.statusCode = statusCode;
  }
}

function requirePollDb(): AppDb {
  const db = getDb();
  if (!db) throw new PollError("The poll market is temporarily unavailable.", 503);
  return db;
}

function nowIso(): string {
  return new Date().toISOString();
}

function shillings(value: unknown): number {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.floor(amount);
}

function clampRakeBps(value: unknown): number {
  const bps = Number(value);
  if (!Number.isFinite(bps) || bps < 0) return DEFAULT_RAKE_BPS;
  return Math.min(MAX_RAKE_BPS, Math.floor(bps));
}

function affectedRows(result: any): number {
  const first = Array.isArray(result) ? result[0] : result;
  return Number(first?.affectedRows ?? first?.rowsAffected ?? 0);
}

function normalizeOutcomeKey(value: unknown): PollOutcomeKey {
  const key = String(value || "").trim().toLowerCase();
  if (key === "yes" || key === "no") return key;
  throw new PollError("Choose Yes or No.", 400);
}

function asMode(value: unknown): PollMode {
  return String(value || "") === "staked" ? "staked" : "free";
}

function asStatus(value: unknown): PollStatus {
  const status = String(value || "");
  if (status === "open" || status === "closed" || status === "settled" || status === "void" || status === "draft") {
    return status;
  }
  return "draft";
}

/**
 * A poll whose clock has run out is closed even if no admin tapped "Close".
 * Reads compute this instead of writing on every list request; every money
 * mutation checks the raw status and the clock for itself.
 */
function effectiveStatus(poll: { status: unknown; closesAt: unknown }): PollStatus {
  const status = asStatus(poll.status);
  if (status === "open" && !(Date.parse(String(poll.closesAt || "")) > Date.now())) return "closed";
  return status;
}

function isClosedNow(poll: { closesAt: unknown }): boolean {
  return !(Date.parse(String(poll.closesAt || "")) > Date.now());
}

function slugifyQuestion(question: string): string {
  const base = question
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${base || "poll"}-${crypto.randomBytes(3).toString("hex")}`;
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export function isStakedPollsEnabled(config: SiteConfig | Record<string, any> | null | undefined): boolean {
  return Boolean(config && (config as any).stakedPollsEnabled === true);
}

export function getPollRakeBps(config: SiteConfig | Record<string, any> | null | undefined): number {
  return clampRakeBps((config as any)?.pollRakeBps ?? DEFAULT_RAKE_BPS);
}

export function getPollMinStake(config: SiteConfig | Record<string, any> | null | undefined): number {
  return shillings((config as any)?.pollMinStake) || DEFAULT_MIN_STAKE;
}

export function getPollPerUserCap(config: SiteConfig | Record<string, any> | null | undefined): number {
  return shillings((config as any)?.pollPerUserCap);
}

// ---------------------------------------------------------------------------
// Admission + rate limiting
// ---------------------------------------------------------------------------

// Node is single-threaded, so these counters are only mutated between awaits.
// They bound the money writer path: an unbounded queue would turn a saturated
// DB pool into a pile of timeouts instead of a fast, honest 503.
const ADMISSION = { active: 0, waiting: 0, max: 8, depth: 200, waitMs: 2_000 };
const admissionWaiters: Array<() => void> = [];

async function withAdmissionSlot<T>(work: () => Promise<T>): Promise<T> {
  if (ADMISSION.active >= ADMISSION.max) {
    if (ADMISSION.waiting >= ADMISSION.depth) {
      throw new PollError("The market is busy. Try again in a moment.", 503);
    }
    ADMISSION.waiting += 1;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        ADMISSION.waiting -= 1;
        const index = admissionWaiters.indexOf(release);
        if (index >= 0) admissionWaiters.splice(index, 1);
        reject(new PollError("The market is busy. Try again in a moment.", 503));
      }, ADMISSION.waitMs);
      const release = () => {
        clearTimeout(timer);
        ADMISSION.waiting -= 1;
        resolve();
      };
      admissionWaiters.push(release);
    });
  }

  ADMISSION.active += 1;
  try {
    return await work();
  } finally {
    ADMISSION.active -= 1;
    const next = admissionWaiters.shift();
    if (next) next();
  }
}

const stakeAttempts = new Map<string, number[]>();

function assertStakeRate(phone: string): void {
  const now = Date.now();
  const recent = (stakeAttempts.get(phone) || []).filter((at) => now - at < STAKE_RATE_WINDOW_MS);
  if (recent.length >= STAKE_RATE_LIMIT) {
    throw new PollError("Too many stakes in a minute. Try again shortly.", 429);
  }
  recent.push(now);
  stakeAttempts.set(phone, recent);
  if (stakeAttempts.size > 5_000) {
    for (const [key, times] of stakeAttempts) {
      if (!times.some((at) => now - at < STAKE_RATE_WINDOW_MS)) stakeAttempts.delete(key);
    }
  }
}

// ---------------------------------------------------------------------------
// Live feed (in-process). One process serves the API, so this is the fan-out;
// a second instance would need Redis pub/sub, which is why the app stays single
// boot until that exists.
// ---------------------------------------------------------------------------

type PollListener = (snapshot: PollSnapshot) => void;
const pollListeners = new Map<string, Set<PollListener>>();

export function subscribeToPollFeed(pollId: string, listener: PollListener): () => void {
  const key = String(pollId || "");
  if (!key) return () => {};
  const listeners = pollListeners.get(key) || new Set<PollListener>();
  listeners.add(listener);
  pollListeners.set(key, listeners);
  return () => {
    const current = pollListeners.get(key);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) pollListeners.delete(key);
  };
}

function publishPollFeed(snapshot: PollSnapshot): void {
  const listeners = pollListeners.get(snapshot.id);
  if (!listeners) return;
  for (const listener of listeners) {
    try {
      listener(snapshot);
    } catch {
      // A dead SSE connection must not break the stake or the other listeners.
    }
  }
}

// ---------------------------------------------------------------------------
// Snapshot shaping
// ---------------------------------------------------------------------------

type PollRow = typeof schema.polls.$inferSelect;
type OutcomeRow = typeof schema.pollOutcomes.$inferSelect;
type PositionRow = typeof schema.pollPositions.$inferSelect;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function outcomeViews(poll: PollRow, outcomes: OutcomeRow[]): { views: PollOutcomeView[]; poolTotal: number } {
  const mode = asMode(poll.mode);
  const rakeBps = clampRakeBps(poll.rakeBps);
  const poolTotal = outcomes.reduce((sum, row) => sum + Math.max(0, Number(row.poolAmount || 0)), 0);
  const voteTotal = outcomes.reduce((sum, row) => sum + Math.max(0, Number(row.voteCount || 0)), 0);
  const denominator = mode === "staked" ? poolTotal : voteTotal;

  const views = POLL_OUTCOME_KEYS.map((key) => {
    const row = outcomes.find((entry) => String(entry.key) === key);
    const poolAmount = Math.max(0, Number(row?.poolAmount || 0));
    const voteCount = Math.max(0, Number(row?.voteCount || 0));
    const share = mode === "staked" ? poolAmount : voteCount;
    // An empty poll is honest 50/50, never a made-up 62 %.
    const impliedPct = denominator > 0 ? Math.round((share / denominator) * 100) : 50;
    const multiplier = mode === "staked" && poolAmount > 0
      ? round2(((10_000 - rakeBps) / 10_000) * (poolTotal / poolAmount))
      : 0;
    return {
      key,
      label: OUTCOME_LABELS[key],
      poolAmount,
      stakeCount: Math.max(0, Number(row?.stakeCount || 0)),
      voteCount,
      impliedPct,
      multiplier
    } satisfies PollOutcomeView;
  });

  return { views, poolTotal };
}

function toPositionView(position: PositionRow, poll: PollRow): PollPositionView {
  return {
    id: position.id,
    pollId: position.pollId,
    outcomeKey: normalizeOutcomeKey(position.outcomeKey),
    stake: Number(position.stake || 0),
    status: (["open", "won", "lost", "refunded"].includes(String(position.status))
      ? String(position.status)
      : "open") as PollPositionView["status"],
    payout: Number(position.payout || 0),
    createdAt: position.createdAt,
    settledAt: position.settledAt || null,
    poll: {
      question: poll.question,
      slug: poll.slug,
      mode: asMode(poll.mode),
      status: effectiveStatus(poll),
      closesAt: poll.closesAt,
      settledOutcomeKey: poll.settledOutcomeKey ? normalizeOutcomeKey(poll.settledOutcomeKey) : null
    }
  };
}

function buildSnapshot(
  poll: PollRow,
  outcomes: OutcomeRow[],
  extras: {
    myVote?: PollOutcomeKey | null;
    myPositions?: PollPositionView[];
    myStake?: number;
  } = {}
): PollSnapshot {
  const { views, poolTotal } = outcomeViews(poll, outcomes);
  return {
    id: poll.id,
    slug: poll.slug,
    question: poll.question,
    description: poll.description || "",
    category: poll.category || "General",
    image: poll.image || "",
    mode: asMode(poll.mode),
    status: effectiveStatus(poll),
    rulesText: poll.rulesText || "",
    resolutionSourceUrl: poll.resolutionSourceUrl || "",
    rakeBps: clampRakeBps(poll.rakeBps),
    minStake: shillings(poll.minStake),
    perUserCap: shillings(poll.perUserCap),
    escrowTotal: Number(poll.escrowTotal || 0),
    poolTotal,
    openedAt: poll.openedAt || null,
    closesAt: poll.closesAt,
    resolvedAt: poll.resolvedAt || null,
    settledOutcomeKey: poll.settledOutcomeKey ? normalizeOutcomeKey(poll.settledOutcomeKey) : null,
    voidReason: poll.voidReason || null,
    outcomes: views,
    myVote: extras.myVote ?? null,
    myStake: extras.myStake ?? 0,
    myPositions: extras.myPositions || [],
    serverTime: nowIso()
  };
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

async function findPoll(db: AppDb, identifier: string): Promise<PollRow | null> {
  const key = String(identifier || "").trim();
  if (!key) return null;
  const rows = await db
    .select()
    .from(schema.polls)
    .where(or(eq(schema.polls.id, key), eq(schema.polls.slug, key)))
    .limit(1);
  return rows[0] || null;
}

async function loadAccountPollState(db: AppDb, pollId: string, phone?: string | null) {
  if (!phone) return { myVote: null as PollOutcomeKey | null, myPositions: [] as PollPositionView[], myStake: 0 };
  const [positions, votes, pollRows] = await Promise.all([
    db.select().from(schema.pollPositions)
      .where(and(eq(schema.pollPositions.pollId, pollId), eq(schema.pollPositions.userId, phone)))
      .orderBy(desc(schema.pollPositions.createdAt))
      .limit(50),
    db.select().from(schema.pollVotes)
      .where(and(eq(schema.pollVotes.pollId, pollId), eq(schema.pollVotes.userId, phone)))
      .limit(1),
    db.select().from(schema.polls).where(eq(schema.polls.id, pollId)).limit(1)
  ]);
  const pollRow = pollRows[0];
  const myPositions = pollRow ? positions.map((position) => toPositionView(position, pollRow)) : [];
  const myStake = positions
    .filter((position) => String(position.status) === "open")
    .reduce((sum, position) => sum + Number(position.stake || 0), 0);
  return {
    myVote: votes[0] ? normalizeOutcomeKey(votes[0].outcomeKey) : null,
    myPositions,
    myStake
  };
}

export async function getPollSnapshot(identifier: string, phone?: string | null): Promise<PollSnapshot | null> {
  const db = requirePollDb();
  const poll = await findPoll(db, identifier);
  if (!poll) return null;
  const outcomes = await db.select().from(schema.pollOutcomes).where(eq(schema.pollOutcomes.pollId, poll.id));
  const account = await loadAccountPollState(db, poll.id, phone);
  return buildSnapshot(poll, outcomes, account);
}

export async function listPolls(options: {
  status?: "open" | "closed" | "all" | "draft";
  limit?: number;
  phone?: string | null;
} = {}): Promise<PollSnapshot[]> {
  const db = requirePollDb();
  const requested = options.status || "open";
  const limit = Math.min(Math.max(Number(options.limit) || 50, 1), 200);

  const statusFilter = requested === "all"
    ? undefined
    : requested === "open"
      ? inArray(schema.polls.status, ["open"])
      : inArray(schema.polls.status, [requested]);

  const polls = await db
    .select()
    .from(schema.polls)
    .where(statusFilter as any)
    .orderBy(desc(schema.polls.createdAt))
    .limit(limit);

  if (polls.length === 0) return [];

  const outcomes = await db
    .select()
    .from(schema.pollOutcomes)
    .where(inArray(schema.pollOutcomes.pollId, polls.map((poll) => poll.id)));

  let positionsByPoll = new Map<string, PositionRow[]>();
  if (options.phone) {
    const positions = await db
      .select()
      .from(schema.pollPositions)
      .where(and(
        eq(schema.pollPositions.userId, options.phone),
        inArray(schema.pollPositions.pollId, polls.map((poll) => poll.id))
      ));
    positionsByPoll = positions.reduce((map, position) => {
      const list = map.get(position.pollId) || [];
      list.push(position);
      map.set(position.pollId, list);
      return map;
    }, new Map<string, PositionRow[]>());
  }

  const snapshots = polls.map((poll) => {
    const mine = positionsByPoll.get(poll.id) || [];
    return buildSnapshot(poll, outcomes.filter((outcome) => outcome.pollId === poll.id), {
      myPositions: mine.map((position) => toPositionView(position, poll)),
      myStake: mine
        .filter((position) => String(position.status) === "open")
        .reduce((sum, position) => sum + Number(position.stake || 0), 0)
    });
  });

  return requested === "open"
    ? snapshots.filter((snapshot) => snapshot.status === "open")
    : snapshots;
}

export async function getMyPollPositions(phone: string): Promise<PollPositionView[]> {
  const db = requirePollDb();
  const rows = await db
    .select({ position: schema.pollPositions, poll: schema.polls })
    .from(schema.pollPositions)
    .innerJoin(schema.polls, eq(schema.pollPositions.pollId, schema.polls.id))
    .where(eq(schema.pollPositions.userId, phone))
    .orderBy(desc(schema.pollPositions.createdAt))
    .limit(200);
  return rows.map((row) => toPositionView(row.position, row.poll));
}

// ---------------------------------------------------------------------------
// Staking
// ---------------------------------------------------------------------------

export async function stakeOnPoll(input: {
  phone: string;
  pollId: string;
  outcomeKey: unknown;
  amount: unknown;
  clientRequestId: string;
}): Promise<PollSnapshot> {
  const phone = String(input.phone || "");
  if (!phone) throw new PollError("Sign in again.", 401);
  const clientRequestId = String(input.clientRequestId || "").trim().slice(0, 64);
  if (!clientRequestId) throw new PollError("A client request id is required.", 400);
  const outcomeKey = normalizeOutcomeKey(input.outcomeKey);
  const stake = shillings(input.amount);
  if (stake <= 0) throw new PollError("Enter a stake in whole shillings.", 400);

  const config = await getSiteConfig().catch(() => ({} as SiteConfig));
  // The money branch is an explicit switch until the licence exists. The free
  // vote path never reaches this function.
  if (!isStakedPollsEnabled(config)) {
    throw new PollError("Staked polls are not enabled yet.", 403);
  }

  assertStakeRate(phone);

  const db = requirePollDb();
  const positionId = `pp_${crypto.randomBytes(8).toString("hex")}`;
  const createdAt = nowIso();
  let replayed = false;

  await withAdmissionSlot(() => db.transaction(async (tx) => {
    const existing = await tx
      .select()
      .from(schema.pollPositions)
      .where(and(
        eq(schema.pollPositions.userId, phone),
        eq(schema.pollPositions.clientRequestId, clientRequestId)
      ))
      .limit(1);
    if (existing[0]) {
      // A retry of a request that already committed. Return it, do not debit.
      replayed = true;
      return;
    }

    const pollRows = await tx
      .select()
      .from(schema.polls)
      .where(eq(schema.polls.id, String(input.pollId || "")))
      .limit(1)
      .for("update");
    const poll = pollRows[0];
    if (!poll) throw new PollError("This poll does not exist.", 404);
    if (asMode(poll.mode) !== "staked") throw new PollError("This poll does not take stakes.", 409);
    if (asStatus(poll.status) !== "open") throw new PollError("This poll is closed.", 409);
    if (isClosedNow(poll)) throw new PollError("This poll closed already.", 409);

    const minStake = Math.max(shillings(poll.minStake), getPollMinStake(config));
    if (stake < minStake) {
      throw new PollError(`Minimum stake is UGX ${minStake.toLocaleString()}.`, 400);
    }

    const perUserCap = shillings(poll.perUserCap) || getPollPerUserCap(config);
    if (perUserCap > 0) {
      const mine = await tx
        .select({ value: sql<number>`COALESCE(SUM(${schema.pollPositions.stake}), 0)` })
        .from(schema.pollPositions)
        .where(and(
          eq(schema.pollPositions.pollId, poll.id),
          eq(schema.pollPositions.userId, phone),
          eq(schema.pollPositions.status, "open")
        ));
      if (Number(mine[0]?.value || 0) + stake > perUserCap) {
        throw new PollError(`You can stake at most UGX ${perUserCap.toLocaleString()} on this poll.`, 400);
      }
    }

    // Conditional debit: the balance must cover this stake at the moment the
    // UPDATE runs, not when the request started.
    const debit = await tx
      .update(schema.users)
      .set({
        rechargeBalance: sql`${schema.users.rechargeBalance} - ${stake}`,
        stakedTotal: sql`${schema.users.stakedTotal} + ${stake}`
      })
      .where(and(
        eq(schema.users.phone, phone),
        sql`${schema.users.rechargeBalance} >= ${stake}`
      ));
    if (affectedRows(debit) === 0) {
      throw new PollError("Your trading balance does not cover this stake.", 400);
    }

    await tx.insert(schema.pollPositions).values({
      id: positionId,
      pollId: poll.id,
      userId: phone,
      outcomeKey,
      stake,
      status: "open",
      payout: 0,
      clientRequestId,
      createdAt
    });

    await tx
      .update(schema.pollOutcomes)
      .set({
        poolAmount: sql`${schema.pollOutcomes.poolAmount} + ${stake}`,
        stakeCount: sql`${schema.pollOutcomes.stakeCount} + 1`
      })
      .where(and(
        eq(schema.pollOutcomes.pollId, poll.id),
        eq(schema.pollOutcomes.key, outcomeKey)
      ));

    await tx
      .update(schema.polls)
      .set({
        escrowTotal: sql`${schema.polls.escrowTotal} + ${stake}`,
        updatedAt: createdAt
      })
      .where(eq(schema.polls.id, poll.id));

    await tx.insert(schema.transactions).values({
      id: `PST-${crypto.randomBytes(6).toString("hex").toUpperCase()}`,
      userId: phone,
      type: "poll_stake",
      amount: stake,
      currency: "UGX",
      status: "SUCCESSFUL",
      mode: "poll",
      metadata: { pollId: poll.id, outcomeKey, positionId },
      timestamp: createdAt
    });
  }));

  const snapshot = await getPollSnapshot(String(input.pollId), phone);
  if (!snapshot) throw new PollError("The stake was recorded, but the poll could not be reloaded.", 500);
  // Only a fresh stake moves the pool; a replay changes nothing to broadcast.
  if (!replayed) publishPollFeed(snapshot);
  return snapshot;
}

// ---------------------------------------------------------------------------
// Free votes
// ---------------------------------------------------------------------------

export async function castFreeVote(input: {
  phone: string;
  pollId: string;
  outcomeKey: unknown;
}): Promise<PollSnapshot> {
  const phone = String(input.phone || "");
  if (!phone) throw new PollError("Sign in again.", 401);
  const outcomeKey = normalizeOutcomeKey(input.outcomeKey);
  const db = requirePollDb();

  await db.transaction(async (tx) => {
    const pollRows = await tx
      .select()
      .from(schema.polls)
      .where(eq(schema.polls.id, String(input.pollId || "")))
      .limit(1)
      .for("update");
    const poll = pollRows[0];
    if (!poll) throw new PollError("This poll does not exist.", 404);
    if (asMode(poll.mode) !== "free") throw new PollError("This poll takes stakes, not votes.", 409);
    if (asStatus(poll.status) !== "open" || isClosedNow(poll)) throw new PollError("This poll is closed.", 409);

    const existing = await tx
      .select()
      .from(schema.pollVotes)
      .where(and(eq(schema.pollVotes.pollId, poll.id), eq(schema.pollVotes.userId, phone)))
      .limit(1)
      .for("update");
    const previousKey = existing[0] ? normalizeOutcomeKey(existing[0].outcomeKey) : null;
    if (previousKey === outcomeKey) return;

    if (previousKey) {
      await tx
        .update(schema.pollVotes)
        .set({ outcomeKey })
        .where(and(eq(schema.pollVotes.pollId, poll.id), eq(schema.pollVotes.userId, phone)));
      await tx
        .update(schema.pollOutcomes)
        .set({ voteCount: sql`GREATEST(${schema.pollOutcomes.voteCount} - 1, 0)` })
        .where(and(eq(schema.pollOutcomes.pollId, poll.id), eq(schema.pollOutcomes.key, previousKey)));
    } else {
      await tx.insert(schema.pollVotes).values({
        pollId: poll.id,
        userId: phone,
        outcomeKey,
        createdAt: nowIso()
      });
    }

    await tx
      .update(schema.pollOutcomes)
      .set({ voteCount: sql`${schema.pollOutcomes.voteCount} + 1` })
      .where(and(eq(schema.pollOutcomes.pollId, poll.id), eq(schema.pollOutcomes.key, outcomeKey)));
    await tx
      .update(schema.polls)
      .set({ updatedAt: nowIso() })
      .where(eq(schema.polls.id, poll.id));
  });

  const snapshot = await getPollSnapshot(String(input.pollId), phone);
  if (!snapshot) throw new PollError("The vote was recorded, but the poll could not be reloaded.", 500);
  publishPollFeed(snapshot);
  return snapshot;
}

export async function clearFreeVote(input: { phone: string; pollId: string }): Promise<PollSnapshot> {
  const phone = String(input.phone || "");
  if (!phone) throw new PollError("Sign in again.", 401);
  const db = requirePollDb();

  await db.transaction(async (tx) => {
    const pollRows = await tx
      .select()
      .from(schema.polls)
      .where(eq(schema.polls.id, String(input.pollId || "")))
      .limit(1)
      .for("update");
    const poll = pollRows[0];
    if (!poll) throw new PollError("This poll does not exist.", 404);
    if (asStatus(poll.status) !== "open" || isClosedNow(poll)) throw new PollError("This poll is closed.", 409);

    const existing = await tx
      .select()
      .from(schema.pollVotes)
      .where(and(eq(schema.pollVotes.pollId, poll.id), eq(schema.pollVotes.userId, phone)))
      .limit(1)
      .for("update");
    if (!existing[0]) return;
    const previousKey = normalizeOutcomeKey(existing[0].outcomeKey);

    await tx
      .delete(schema.pollVotes)
      .where(and(eq(schema.pollVotes.pollId, poll.id), eq(schema.pollVotes.userId, phone)));
    await tx
      .update(schema.pollOutcomes)
      .set({ voteCount: sql`GREATEST(${schema.pollOutcomes.voteCount} - 1, 0)` })
      .where(and(eq(schema.pollOutcomes.pollId, poll.id), eq(schema.pollOutcomes.key, previousKey)));
  });

  const snapshot = await getPollSnapshot(String(input.pollId), phone);
  if (!snapshot) throw new PollError("The vote was cleared, but the poll could not be reloaded.", 500);
  publishPollFeed(snapshot);
  return snapshot;
}

// ---------------------------------------------------------------------------
// Admin lifecycle
// ---------------------------------------------------------------------------

export async function createPoll(input: {
  createdBy: string;
  question: unknown;
  description?: unknown;
  category?: unknown;
  mode?: unknown;
  closesAt?: unknown;
  rakeBps?: unknown;
  minStake?: unknown;
  perUserCap?: unknown;
  rulesText?: unknown;
  resolutionSourceUrl?: unknown;
  image?: unknown;
}): Promise<PollSnapshot> {
  const db = requirePollDb();
  const question = String(input.question || "").trim();
  if (question.length < 4) throw new PollError("Write the question (at least 4 characters).", 400);
  if (question.length > 255) throw new PollError("Keep the question under 255 characters.", 400);

  const mode = "staked" === String(input.mode || "") ? "staked" : "free";
  const closesAt = String(input.closesAt || "").trim();
  const closesAtMs = Date.parse(closesAt);
  if (!Number.isFinite(closesAtMs)) throw new PollError("Choose when the poll closes.", 400);
  if (closesAtMs <= Date.now()) throw new PollError("The close time has to be in the future.", 400);

  const config = await getSiteConfig().catch(() => ({} as SiteConfig));
  const now = nowIso();
  const id = `poll_${crypto.randomBytes(8).toString("hex")}`;

  await db.transaction(async (tx) => {
    await tx.insert(schema.polls).values({
      id,
      slug: slugifyQuestion(question),
      question,
      description: String(input.description || "").trim().slice(0, 2_000),
      category: String(input.category || "General").trim().slice(0, 64) || "General",
      image: String(input.image || "").trim().slice(0, 512),
      mode,
      status: "draft",
      rulesText: String(input.rulesText || "").trim().slice(0, 5_000),
      resolutionSourceUrl: String(input.resolutionSourceUrl || "").trim().slice(0, 512),
      closesAt,
      rakeBps: clampRakeBps(input.rakeBps ?? getPollRakeBps(config)),
      minStake: shillings(input.minStake) || getPollMinStake(config),
      perUserCap: shillings(input.perUserCap) || getPollPerUserCap(config),
      createdBy: String(input.createdBy || "").slice(0, 32),
      createdAt: now,
      updatedAt: now
    });
    await tx.insert(schema.pollOutcomes).values(
      POLL_OUTCOME_KEYS.map((key) => ({
        pollId: id,
        key,
        label: OUTCOME_LABELS[key],
        poolAmount: 0,
        stakeCount: 0,
        voteCount: 0
      }))
    );
  });

  const snapshot = await getPollSnapshot(id);
  if (!snapshot) throw new PollError("The poll was created, but it could not be reloaded.", 500);
  return snapshot;
}

export async function updateDraftPoll(pollId: string, patch: {
  question?: unknown;
  description?: unknown;
  category?: unknown;
  mode?: unknown;
  closesAt?: unknown;
  rakeBps?: unknown;
  minStake?: unknown;
  perUserCap?: unknown;
  rulesText?: unknown;
  resolutionSourceUrl?: unknown;
}): Promise<PollSnapshot> {
  const db = requirePollDb();
  const rows = await db.select().from(schema.polls).where(eq(schema.polls.id, String(pollId || ""))).limit(1);
  const poll = rows[0];
  if (!poll) throw new PollError("This poll does not exist.", 404);
  if (asStatus(poll.status) !== "draft") {
    throw new PollError("Only a draft poll can be edited. Close or publish it instead.", 409);
  }

  const update: Record<string, unknown> = { updatedAt: nowIso() };
  if (patch.question !== undefined) {
    const question = String(patch.question || "").trim();
    if (question.length < 4) throw new PollError("Write the question (at least 4 characters).", 400);
    update.question = question.slice(0, 255);
    update.slug = slugifyQuestion(question);
  }
  if (patch.description !== undefined) update.description = String(patch.description || "").trim().slice(0, 2_000);
  if (patch.category !== undefined) update.category = String(patch.category || "General").trim().slice(0, 64) || "General";
  if (patch.mode !== undefined) update.mode = String(patch.mode) === "staked" ? "staked" : "free";
  if (patch.closesAt !== undefined) {
    const closesAt = String(patch.closesAt || "").trim();
    const closesAtMs = Date.parse(closesAt);
    if (!Number.isFinite(closesAtMs) || closesAtMs <= Date.now()) {
      throw new PollError("The close time has to be in the future.", 400);
    }
    update.closesAt = closesAt;
  }
  if (patch.rakeBps !== undefined) update.rakeBps = clampRakeBps(patch.rakeBps);
  if (patch.minStake !== undefined) update.minStake = shillings(patch.minStake) || DEFAULT_MIN_STAKE;
  if (patch.perUserCap !== undefined) update.perUserCap = shillings(patch.perUserCap);
  if (patch.rulesText !== undefined) update.rulesText = String(patch.rulesText || "").trim().slice(0, 5_000);
  if (patch.resolutionSourceUrl !== undefined) {
    update.resolutionSourceUrl = String(patch.resolutionSourceUrl || "").trim().slice(0, 512);
  }

  await db.update(schema.polls).set(update as any).where(eq(schema.polls.id, poll.id));
  const snapshot = await getPollSnapshot(poll.id);
  if (!snapshot) throw new PollError("The poll was saved, but it could not be reloaded.", 500);
  return snapshot;
}

export async function publishPoll(pollId: string): Promise<PollSnapshot> {
  const db = requirePollDb();
  await db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(schema.polls)
      .where(eq(schema.polls.id, String(pollId || "")))
      .limit(1)
      .for("update");
    const poll = rows[0];
    if (!poll) throw new PollError("This poll does not exist.", 404);
    if (asStatus(poll.status) === "settled" || asStatus(poll.status) === "void") {
      throw new PollError("This poll is finished and cannot be published again.", 409);
    }
    if (!(Date.parse(poll.closesAt) > Date.now())) {
      throw new PollError("Move the close time into the future before publishing.", 409);
    }
    const now = nowIso();
    await tx
      .update(schema.polls)
      .set({ status: "open", openedAt: poll.openedAt || now, updatedAt: now })
      .where(eq(schema.polls.id, poll.id));
  });
  const snapshot = await getPollSnapshot(pollId);
  if (!snapshot) throw new PollError("The poll was published, but it could not be reloaded.", 500);
  publishPollFeed(snapshot);
  return snapshot;
}

export async function closePoll(pollId: string): Promise<PollSnapshot> {
  const db = requirePollDb();
  await db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(schema.polls)
      .where(eq(schema.polls.id, String(pollId || "")))
      .limit(1)
      .for("update");
    const poll = rows[0];
    if (!poll) throw new PollError("This poll does not exist.", 404);
    const status = asStatus(poll.status);
    if (status === "settled" || status === "void") throw new PollError("This poll is already finished.", 409);
    if (status === "draft") throw new PollError("Publish the poll before closing it.", 409);
    if (status === "closed") return;
    await tx
      .update(schema.polls)
      .set({ status: "closed", updatedAt: nowIso() })
      .where(eq(schema.polls.id, poll.id));
  });
  const snapshot = await getPollSnapshot(pollId);
  if (!snapshot) throw new PollError("The poll was closed, but it could not be reloaded.", 500);
  publishPollFeed(snapshot);
  return snapshot;
}

export async function settlePoll(input: {
  pollId: string;
  outcomeKey: unknown;
  settledBy: string;
}): Promise<PollSnapshot> {
  const outcomeKey = normalizeOutcomeKey(input.outcomeKey);
  const db = requirePollDb();

  await withAdmissionSlot(() => db.transaction(async (tx) => {
    const pollRows = await tx
      .select()
      .from(schema.polls)
      .where(eq(schema.polls.id, String(input.pollId || "")))
      .limit(1)
      .for("update");
    const poll = pollRows[0];
    if (!poll) throw new PollError("This poll does not exist.", 404);
    const status = asStatus(poll.status);
    if (status === "settled") throw new PollError("This poll is already settled.", 409);
    if (status === "void") throw new PollError("A voided poll cannot be settled.", 409);
    if (status === "draft") throw new PollError("Publish the poll before settling it.", 409);
    if (!isClosedNow(poll) && status === "open") {
      // Settling a live poll would price a pool users can still move.
      throw new PollError("Close the poll before settling it.", 409);
    }

    const outcomeRows = await tx
      .select()
      .from(schema.pollOutcomes)
      .where(eq(schema.pollOutcomes.pollId, poll.id));
    const totalPool = outcomeRows.reduce((sum, row) => sum + Math.max(0, Number(row.poolAmount || 0)), 0);
    const rakeBps = clampRakeBps(poll.rakeBps);
    const rake = Math.floor((totalPool * rakeBps) / 10_000);
    const netPool = Math.max(0, totalPool - rake);
    const winningPool = Math.max(0, Number(outcomeRows.find((row) => String(row.key) === outcomeKey)?.poolAmount || 0));

    const openPositions = await tx
      .select()
      .from(schema.pollPositions)
      .where(and(
        eq(schema.pollPositions.pollId, poll.id),
        eq(schema.pollPositions.status, "open")
      ))
      .for("update");

    const settledAt = nowIso();
    const winnerPayouts = new Map<string, number>();
    let paidTotal = 0;

    if (winningPool > 0) {
      for (const position of openPositions) {
        if (String(position.outcomeKey) !== outcomeKey) continue;
        const payout = Math.floor((Number(position.stake || 0) * netPool) / winningPool);
        winnerPayouts.set(position.id, payout);
        paidTotal += payout;
      }
    }

    // Flooring leaves sub-shilling dust per winning position. It joins the rake
    // instead of being invented, so the ledger always balances.
    const dust = Math.max(0, netPool - paidTotal);
    const rakeTotal = rake + dust;

    const loserIds = openPositions
      .filter((position) => String(position.outcomeKey) !== outcomeKey)
      .map((position) => position.id);

    for (const position of openPositions) {
      const payout = winnerPayouts.get(position.id) || 0;
      await tx
        .update(schema.pollPositions)
        .set({
          status: String(position.outcomeKey) === outcomeKey ? "won" : "lost",
          payout,
          settledAt
        })
        .where(eq(schema.pollPositions.id, position.id));
    }

    // Losers are already recorded above; the bulk write is a belt-and-braces
    // sweep in case a concurrent reader inserted while we walked the list.
    if (loserIds.length > 0) {
      await tx
        .update(schema.pollPositions)
        .set({ status: "lost", payout: 0, settledAt })
        .where(and(
          inArray(schema.pollPositions.id, loserIds),
          eq(schema.pollPositions.status, "open")
        ));
    }

    // One update per account: the payout lands in withdrawable points, the
    // settled stake leaves `stakedTotal` (a loser's stake leaves too, it just
    // does not come back), and the pool can never read as still locked.
    const stakeByUser = new Map<string, number>();
    const payoutByUser = new Map<string, number>();
    for (const position of openPositions) {
      const stake = Number(position.stake || 0);
      stakeByUser.set(position.userId, (stakeByUser.get(position.userId) || 0) + stake);
      const payout = winnerPayouts.get(position.id) || 0;
      if (payout > 0) {
        payoutByUser.set(position.userId, (payoutByUser.get(position.userId) || 0) + payout);
      }
    }
    for (const [phone, staked] of stakeByUser) {
      const payout = payoutByUser.get(phone) || 0;
      await tx
        .update(schema.users)
        .set({
          points: sql`${schema.users.points} + ${payout}`,
          winningsTotal: sql`${schema.users.winningsTotal} + ${payout}`,
          stakedTotal: sql`GREATEST(${schema.users.stakedTotal} - ${staked}, 0)`
        })
        .where(eq(schema.users.phone, phone));
    }

    for (const position of openPositions) {
      const payout = winnerPayouts.get(position.id) || 0;
      if (payout <= 0) continue;
      await tx.insert(schema.transactions).values({
        id: `PPY-${crypto.randomBytes(6).toString("hex").toUpperCase()}`,
        userId: position.userId,
        type: "poll_payout",
        amount: payout,
        currency: "UGX",
        status: "SUCCESSFUL",
        mode: "poll",
        metadata: { pollId: poll.id, outcomeKey, positionId: position.id },
        timestamp: settledAt
      });
    }

    await tx
      .update(schema.polls)
      .set({
        status: "settled",
        settledOutcomeKey: outcomeKey,
        resolvedAt: settledAt,
        escrowTotal: 0,
        rakeCollected: sql`${schema.polls.rakeCollected} + ${rakeTotal}`,
        updatedAt: settledAt
      })
      .where(eq(schema.polls.id, poll.id));
  }));

  const snapshot = await getPollSnapshot(input.pollId);
  if (!snapshot) throw new PollError("The poll was settled, but it could not be reloaded.", 500);
  publishPollFeed(snapshot);
  return snapshot;
}

export async function voidPoll(input: {
  pollId: string;
  reason: unknown;
  voidedBy: string;
}): Promise<PollSnapshot> {
  const reason = String(input.reason || "").trim().slice(0, 500) || "Voided by an administrator.";
  const db = requirePollDb();

  await withAdmissionSlot(() => db.transaction(async (tx) => {
    const pollRows = await tx
      .select()
      .from(schema.polls)
      .where(eq(schema.polls.id, String(input.pollId || "")))
      .limit(1)
      .for("update");
    const poll = pollRows[0];
    if (!poll) throw new PollError("This poll does not exist.", 404);
    const status = asStatus(poll.status);
    if (status === "settled") throw new PollError("A settled poll cannot be voided.", 409);
    if (status === "void") throw new PollError("This poll is already void.", 409);

    const openPositions = await tx
      .select()
      .from(schema.pollPositions)
      .where(and(
        eq(schema.pollPositions.pollId, poll.id),
        eq(schema.pollPositions.status, "open")
      ))
      .for("update");

    const refundByUser = new Map<string, number>();
    for (const position of openPositions) {
      const stake = Number(position.stake || 0);
      refundByUser.set(position.userId, (refundByUser.get(position.userId) || 0) + stake);
    }

    const voidedAt = nowIso();
    for (const position of openPositions) {
      await tx
        .update(schema.pollPositions)
        .set({ status: "refunded", payout: 0, settledAt: voidedAt })
        .where(eq(schema.pollPositions.id, position.id));
    }

    for (const [phone, refund] of refundByUser) {
      if (refund <= 0) continue;
      await tx
        .update(schema.users)
        .set({
          rechargeBalance: sql`${schema.users.rechargeBalance} + ${refund}`,
          stakedTotal: sql`GREATEST(${schema.users.stakedTotal} - ${refund}, 0)`
        })
        .where(eq(schema.users.phone, phone));
      await tx.insert(schema.transactions).values({
        id: `PRF-${crypto.randomBytes(6).toString("hex").toUpperCase()}`,
        userId: phone,
        type: "poll_refund",
        amount: refund,
        currency: "UGX",
        status: "SUCCESSFUL",
        mode: "poll",
        metadata: { pollId: poll.id, reason },
        timestamp: voidedAt
      });
    }

    // Zero the pools so a voided poll cannot be read as if it still held money.
    await tx
      .update(schema.pollOutcomes)
      .set({ poolAmount: 0, stakeCount: 0 })
      .where(eq(schema.pollOutcomes.pollId, poll.id));

    await tx
      .update(schema.polls)
      .set({
        status: "void",
        voidReason: reason,
        resolvedAt: voidedAt,
        escrowTotal: 0,
        updatedAt: voidedAt
      })
      .where(eq(schema.polls.id, poll.id));
  }));

  const snapshot = await getPollSnapshot(input.pollId);
  if (!snapshot) throw new PollError("The poll was voided, but it could not be reloaded.", 500);
  publishPollFeed(snapshot);
  return snapshot;
}

// ---------------------------------------------------------------------------
// Proof surfaces
// ---------------------------------------------------------------------------

export async function getPollLedger(identifier: string): Promise<{
  poll: PollSnapshot;
  openStake: number;
  escrowTotal: number;
  settledPayouts: number;
  rakeCollected: number;
  positionCounts: Record<string, number>;
  conserved: boolean;
} | null> {
  const db = requirePollDb();
  const poll = await findPoll(db, identifier);
  if (!poll) return null;
  const snapshot = await getPollSnapshot(poll.id);
  if (!snapshot) return null;

  const positions = await db
    .select()
    .from(schema.pollPositions)
    .where(eq(schema.pollPositions.pollId, poll.id));

  const positionCounts: Record<string, number> = {};
  let openStake = 0;
  let settledPayouts = 0;
  for (const position of positions) {
    const status = String(position.status || "open");
    positionCounts[status] = (positionCounts[status] || 0) + 1;
    if (status === "open") openStake += Number(position.stake || 0);
    if (status === "won") settledPayouts += Number(position.payout || 0);
  }

  return {
    poll: snapshot,
    openStake,
    escrowTotal: Number(poll.escrowTotal || 0),
    settledPayouts,
    rakeCollected: Number(poll.rakeCollected || 0),
    positionCounts,
    // The escrow an admin sees is the sum of open stakes, to the shilling.
    conserved: openStake === Number(poll.escrowTotal || 0)
  };
}

export async function getPollExposure(): Promise<PollExposure[]> {
  const db = requirePollDb();
  const rows = await db
    .select()
    .from(schema.polls)
    .where(and(
      eq(schema.polls.mode, "staked"),
      inArray(schema.polls.status, ["open", "closed"])
    ))
    .orderBy(desc(schema.polls.escrowTotal))
    .limit(50);

  if (rows.length === 0) return [];

  const positions = await db
    .select()
    .from(schema.pollPositions)
    .where(and(
      inArray(schema.pollPositions.pollId, rows.map((poll) => poll.id)),
      eq(schema.pollPositions.status, "open")
    ));

  const byPoll = new Map<string, PositionRow[]>();
  for (const position of positions) {
    const list = byPoll.get(position.pollId) || [];
    list.push(position);
    byPoll.set(position.pollId, list);
  }

  return rows.map((poll) => {
    const list = (byPoll.get(poll.id) || []).slice().sort((a, b) => Number(b.stake) - Number(a.stake));
    const escrow = list.reduce((sum, position) => sum + Number(position.stake || 0), 0);
    const largest = list.length > 0 ? Number(list[0].stake || 0) : 0;
    const topThree = list.slice(0, 3).reduce((sum, position) => sum + Number(position.stake || 0), 0);
    const yesPool = list
      .filter((position) => String(position.outcomeKey) === "yes")
      .reduce((sum, position) => sum + Number(position.stake || 0), 0);
    const noPool = escrow - yesPool;
    const rakeBps = clampRakeBps(poll.rakeBps);
    const net = escrow - Math.floor((escrow * rakeBps) / 10_000);
    return {
      id: poll.id,
      slug: poll.slug,
      question: poll.question,
      escrowTotal: escrow,
      closesAt: poll.closesAt,
      largestPosition: largest,
      topThreeShare: escrow > 0 ? round2(topThree / escrow) : 0,
      payoutIfYes: yesPool > 0 ? Math.floor(net / yesPool) : 0,
      payoutIfNo: noPool > 0 ? Math.floor(net / noPool) : 0,
      // One account holding most of one side means the "crowd" is one person.
      concentrationWarning: escrow > 0 && largest / escrow > 0.5
    } satisfies PollExposure;
  });
}

