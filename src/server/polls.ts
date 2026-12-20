/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Poll market engine.
 *
 * One module owns every balance mutation a poll can cause:
 *
 *   - a stake (`stakeOnPoll`) debits `users.points` and adds to the
 *     chosen outcome's pool, inside one transaction with row locks,
 *   - a settlement (`settlePoll`) divides the whole pool minus rake across the
 *     winning positions, floored to the shilling,
 *   - a void (`voidPoll`) returns every open stake to `points`.
 *
 * Rules that are easy to break and therefore live here, not in a route:
 *
 *   1. A stake is a conditional debit (`points >= amount`), never a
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
import { and, desc, eq, inArray, ne, or, sql } from "drizzle-orm";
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
  const key = String(value || "")
    .trim()
    .toLowerCase();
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

// ---------------------------------------------------------------------------
// Settlement math (pure)
// ---------------------------------------------------------------------------

export interface SettlementComputation {
  totalPool: number;
  rake: number;
  /** Sub-shilling remainder from flooring each payout; it joins the rake. */
  dust: number;
  rakeTotal: number;
  netPool: number;
  winningPool: number;
  paidTotal: number;
  /** positionId -> payout. Losers are absent, never zero entries. */
  winnerPayouts: Map<string, number>;
}

/**
 * Divide a parimutuel pool. Kept pure and exported so the invariant test can
 * drive it with random stake sequences: every shilling is either paid to a
 * winner or kept as rake, never both and never neither.
 *
 * `alreadySettled` models a replay: the caller's row lock has already seen a
 * settled poll, so nothing is priced and nobody is paid twice.
 */
export function computeSettlement(input: {
  outcomePools: Partial<Record<PollOutcomeKey, number>>;
  positions: Array<{ id: string; outcomeKey: string; stake: number }>;
  outcomeKey: PollOutcomeKey;
  rakeBps: number;
  alreadySettled?: boolean;
}): SettlementComputation {
  const totalPool = POLL_OUTCOME_KEYS.reduce(
    (sum, key) => sum + Math.max(0, Math.floor(Number(input.outcomePools[key] || 0))),
    0
  );

  if (input.alreadySettled) {
    return {
      totalPool,
      rake: 0,
      dust: 0,
      rakeTotal: 0,
      netPool: totalPool,
      winningPool: 0,
      paidTotal: 0,
      winnerPayouts: new Map()
    };
  }

  const rake = Math.floor((totalPool * clampRakeBps(input.rakeBps)) / 10_000);
  const netPool = Math.max(0, totalPool - rake);
  const winningPool = Math.max(0, Math.floor(Number(input.outcomePools[input.outcomeKey] || 0)));

  const winnerPayouts = new Map<string, number>();
  let paidTotal = 0;
  if (winningPool > 0) {
    for (const position of input.positions) {
      if (String(position.outcomeKey) !== input.outcomeKey) continue;
      const stake = Math.max(0, Math.floor(Number(position.stake) || 0));
      const payout = Math.floor((stake * netPool) / winningPool);
      winnerPayouts.set(position.id, payout);
      paidTotal += payout;
    }
  }

  // Flooring leaves sub-shilling dust per winner. It joins the rake instead of
  // being invented, so paid + rake always equals the pool to the shilling.
  const dust = Math.max(0, netPool - paidTotal);
  return {
    totalPool,
    rake,
    dust,
    rakeTotal: rake + dust,
    netPool,
    winningPool,
    paidTotal,
    winnerPayouts
  };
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
    const multiplier =
      mode === "staked" && poolAmount > 0 ? round2(((10_000 - rakeBps) / 10_000) * (poolTotal / poolAmount)) : 0;
    return {
      key,
      label: OUTCOME_LABELS[key],
      description: String(row?.description || ""),
      shortLabel: String(row?.shortLabel || ""),
      color: String(row?.color || ""),
      iconUrl: String(row?.iconUrl || ""),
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
    subcategory: poll.subcategory || "",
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
    db
      .select()
      .from(schema.pollPositions)
      .where(and(eq(schema.pollPositions.pollId, pollId), eq(schema.pollPositions.userId, phone)))
      .orderBy(desc(schema.pollPositions.createdAt))
      .limit(50),
    db
      .select()
      .from(schema.pollVotes)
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
  const snapshot = buildSnapshot(poll, outcomes, account);

  // Read-only receipt: the last resolution, without the admin identities. A
  // user can see what was decided, when, and why it was challenged.
  const [resolution] = await db
    .select()
    .from(schema.pollResolutions)
    .where(eq(schema.pollResolutions.pollId, poll.id))
    .orderBy(desc(schema.pollResolutions.createdAt))
    .limit(1);
  if (resolution) {
    const proposed = String(resolution.proposedOutcomeKey || "");
    snapshot.resolution = {
      outcomeKey: proposed === "no" ? "no" : "yes",
      status: String(resolution.status || ""),
      note: resolution.note || null,
      proposedAt: resolution.createdAt || null,
      confirmedAt: resolution.confirmedAt || null,
      finalizedAt: resolution.finalizedAt || null,
      challenged: Boolean(resolution.challengedBy)
    };
  } else {
    snapshot.resolution = null;
  }

  return snapshot;
}

export async function listPolls(
  options: {
    status?: "open" | "closed" | "all" | "draft";
    limit?: number;
    phone?: string | null;
  } = {}
): Promise<PollSnapshot[]> {
  const db = requirePollDb();
  const requested = options.status || "open";
  const limit = Math.min(Math.max(Number(options.limit) || 50, 1), 200);

  const statusFilter =
    requested === "all"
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
    .where(
      inArray(
        schema.pollOutcomes.pollId,
        polls.map((poll) => poll.id)
      )
    );

  let positionsByPoll = new Map<string, PositionRow[]>();
  if (options.phone) {
    const positions = await db
      .select()
      .from(schema.pollPositions)
      .where(
        and(
          eq(schema.pollPositions.userId, options.phone),
          inArray(
            schema.pollPositions.pollId,
            polls.map((poll) => poll.id)
          )
        )
      );
    positionsByPoll = positions.reduce((map, position) => {
      const list = map.get(position.pollId) || [];
      list.push(position);
      map.set(position.pollId, list);
      return map;
    }, new Map<string, PositionRow[]>());
  }

  const snapshots = polls.map((poll) => {
    const mine = positionsByPoll.get(poll.id) || [];
    return buildSnapshot(
      poll,
      outcomes.filter((outcome) => outcome.pollId === poll.id),
      {
        myPositions: mine.map((position) => toPositionView(position, poll)),
        myStake: mine
          .filter((position) => String(position.status) === "open")
          .reduce((sum, position) => sum + Number(position.stake || 0), 0)
      }
    );
  });

  return requested === "open" ? snapshots.filter((snapshot) => snapshot.status === "open") : snapshots;
}

export interface GalleryPollImage {
  image: string;
  category: string;
  question: string;
  status: string;
  closesAt: string | null;
  yesPct: number;
  noPct: number;
  yesLabel: string;
  noLabel: string;
  yesColor: string;
  noColor: string;
  volume: number;
  volumeUnit: "UGX" | "votes";
}

/**
 * Landing-page gallery material: the artwork, category and Yes/No split of
 * published polls. Nothing here identifies a poll, an outcome or an account,
 * so it is safe to serve without a session. Drafts are excluded; open and
 * finished polls both qualify.
 */
export async function listGalleryPollImages(limit = 60): Promise<GalleryPollImage[]> {
  const db = requirePollDb();
  const rows = await db
    .select({
      id: schema.polls.id,
      image: schema.polls.image,
      category: schema.polls.category,
      question: schema.polls.question,
      status: schema.polls.status,
      closesAt: schema.polls.closesAt,
      mode: schema.polls.mode
    })
    .from(schema.polls)
    .where(and(ne(schema.polls.status, "draft"), ne(schema.polls.image, "")))
    .orderBy(desc(schema.polls.createdAt))
    .limit(Math.min(Math.max(Number(limit) || 60, 1), 120));

  if (rows.length === 0) return [];

  const outcomes = await db
    .select({
      pollId: schema.pollOutcomes.pollId,
      key: schema.pollOutcomes.key,
      poolAmount: schema.pollOutcomes.poolAmount,
      voteCount: schema.pollOutcomes.voteCount,
      label: schema.pollOutcomes.label,
      shortLabel: schema.pollOutcomes.shortLabel,
      color: schema.pollOutcomes.color
    })
    .from(schema.pollOutcomes)
    .where(
      inArray(
        schema.pollOutcomes.pollId,
        rows.map((row) => row.id)
      )
    );

  const seen = new Set<string>();
  const items: GalleryPollImage[] = [];
  // Date values can arrive as a Date or a driver-formatted string; the client
  // parses this with Date.parse, so hand it one unambiguous ISO string.
  const toIso = (value: unknown): string | null => {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(String(value));
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  };
  for (const row of rows) {
    const image = String(row.image || "").trim();
    if (!image || seen.has(image)) continue;
    seen.add(image);

    const mine = outcomes.filter((outcome) => outcome.pollId === row.id);
    const staked = String(row.mode || "free") === "staked";
    const shareOf = (outcome: (typeof mine)[number]) =>
      Math.max(0, Number(staked ? outcome.poolAmount : outcome.voteCount) || 0);
    const total = mine.reduce((sum, outcome) => sum + shareOf(outcome), 0);
    const yesOutcome = mine.find((outcome) => String(outcome.key) === "yes");
    const noOutcome = mine.find((outcome) => String(outcome.key) === "no");
    const yesShare = yesOutcome ? shareOf(yesOutcome) : 0;
    // Same reading as the Markets cards: an empty poll is an honest 50/50.
    const yesPct = total > 0 ? Math.round((yesShare / total) * 100) : 50;

    items.push({
      image,
      category: String(row.category || "General").trim() || "General",
      question: String(row.question || "").trim(),
      status: String(row.status || "open"),
      closesAt: toIso(row.closesAt),
      yesPct,
      noPct: 100 - yesPct,
      yesLabel: String(yesOutcome?.shortLabel || yesOutcome?.label || "Yes"),
      noLabel: String(noOutcome?.shortLabel || noOutcome?.label || "No"),
      yesColor: String(yesOutcome?.color || ""),
      noColor: String(noOutcome?.color || ""),
      volume: total,
      volumeUnit: staked ? "UGX" : "votes"
    });
  }
  return items;
}

function positionPollView(poll: PollRow, outcomes: OutcomeRow[]): PollPositionView["poll"] {
  const { views, poolTotal } = outcomeViews(poll, outcomes);
  const yes = views.find((entry) => entry.key === "yes");
  const no = views.find((entry) => entry.key === "no");
  const rake = clampRakeBps(poll.rakeBps);
  const multiplierFor = (poolAmount: number) =>
    poolAmount > 0 ? round2(((10_000 - rake) / 10_000) * (poolTotal / poolAmount)) : 0;
  return {
    question: poll.question,
    slug: poll.slug,
    mode: asMode(poll.mode),
    status: effectiveStatus(poll),
    closesAt: poll.closesAt,
    settledOutcomeKey: poll.settledOutcomeKey ? normalizeOutcomeKey(poll.settledOutcomeKey) : null,
    image: poll.image || "",
    category: poll.category || "General",
    subcategory: poll.subcategory || "",
    poolTotal,
    yesPct: yes?.impliedPct ?? 50,
    noPct: no?.impliedPct ?? 50,
    yesMultiplier: multiplierFor(Number(yes?.poolAmount || 0)),
    noMultiplier: multiplierFor(Number(no?.poolAmount || 0))
  };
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
  if (rows.length === 0) return [];

  const pollIds = Array.from(new Set(rows.map((row) => row.poll.id)));
  const outcomes = await db.select().from(schema.pollOutcomes).where(inArray(schema.pollOutcomes.pollId, pollIds));
  const byPoll = new Map<string, OutcomeRow[]>();
  for (const outcome of outcomes) {
    const list = byPoll.get(outcome.pollId) || [];
    list.push(outcome);
    byPoll.set(outcome.pollId, list);
  }

  return rows.map((row) => ({
    ...toPositionView(row.position, row.poll),
    poll: positionPollView(row.poll, byPoll.get(row.poll.id) || [])
  }));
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
  const clientRequestId = String(input.clientRequestId || "")
    .trim()
    .slice(0, 64);
  if (!clientRequestId) throw new PollError("A client request id is required.", 400);
  const outcomeKey = normalizeOutcomeKey(input.outcomeKey);
  const stake = shillings(input.amount);
  if (stake <= 0) throw new PollError("Enter a stake in whole shillings.", 400);

  const config = await getSiteConfig().catch(() => ({}) as SiteConfig);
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

  await withAdmissionSlot(() =>
    db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(schema.pollPositions)
        .where(and(eq(schema.pollPositions.userId, phone), eq(schema.pollPositions.clientRequestId, clientRequestId)))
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
          .where(
            and(
              eq(schema.pollPositions.pollId, poll.id),
              eq(schema.pollPositions.userId, phone),
              eq(schema.pollPositions.status, "open")
            )
          );
        if (Number(mine[0]?.value || 0) + stake > perUserCap) {
          throw new PollError(`You can stake at most UGX ${perUserCap.toLocaleString()} on this poll.`, 400);
        }
      }

      // Conditional debit: the balance must cover this stake at the moment the
      // UPDATE runs, not when the request started.
      const debit = await tx
        .update(schema.users)
        .set({
          points: sql`${schema.users.points} - ${stake}`,
          stakedTotal: sql`${schema.users.stakedTotal} + ${stake}`
        })
        .where(and(eq(schema.users.phone, phone), sql`${schema.users.points} >= ${stake}`));
      if (affectedRows(debit) === 0) {
        throw new PollError("Your balance does not cover this stake.", 400);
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
        .where(and(eq(schema.pollOutcomes.pollId, poll.id), eq(schema.pollOutcomes.key, outcomeKey)));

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
    })
  );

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
    await tx.update(schema.polls).set({ updatedAt: nowIso() }).where(eq(schema.polls.id, poll.id));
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
  subcategory?: unknown;
  image?: unknown;
  mode?: unknown;
  closesAt?: unknown;
  rakeBps?: unknown;
  minStake?: unknown;
  perUserCap?: unknown;
  rulesText?: unknown;
  resolutionSourceUrl?: unknown;
  yesDescription?: unknown;
  noDescription?: unknown;
  yesShortLabel?: unknown;
  noShortLabel?: unknown;
  yesColor?: unknown;
  noColor?: unknown;
  yesIconUrl?: unknown;
  noIconUrl?: unknown;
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

  const config = await getSiteConfig().catch(() => ({}) as SiteConfig);
  const now = nowIso();
  const id = `poll_${crypto.randomBytes(8).toString("hex")}`;
  const minStake = shillings(input.minStake) || getPollMinStake(config);
  const perUserCap = shillings(input.perUserCap) || getPollPerUserCap(config);
  if (perUserCap > 0 && perUserCap < minStake) {
    throw new PollError("The per-account cap has to be at least the minimum stake. Set it to 0 for no cap.", 400);
  }

  await db.transaction(async (tx) => {
    await tx.insert(schema.polls).values({
      id,
      slug: slugifyQuestion(question),
      question,
      description: String(input.description || "")
        .trim()
        .slice(0, 2_000),
      category:
        String(input.category || "General")
          .trim()
          .slice(0, 64) || "General",
      subcategory: String(input.subcategory || "")
        .trim()
        .slice(0, 64),
      image: String(input.image || "")
        .trim()
        .slice(0, 512),
      mode,
      status: "draft",
      rulesText: String(input.rulesText || "")
        .trim()
        .slice(0, 5_000),
      resolutionSourceUrl: String(input.resolutionSourceUrl || "")
        .trim()
        .slice(0, 512),
      closesAt,
      rakeBps: clampRakeBps(input.rakeBps ?? getPollRakeBps(config)),
      minStake,
      perUserCap,
      createdBy: String(input.createdBy || "").slice(0, 32),
      createdAt: now,
      updatedAt: now
    });
    await tx.insert(schema.pollOutcomes).values(
      POLL_OUTCOME_KEYS.map((key) => ({
        pollId: id,
        key,
        label: OUTCOME_LABELS[key],
        description:
          String((key === "yes" ? input.yesDescription : input.noDescription) || "")
            .trim()
            .slice(0, 255) || null,
        shortLabel:
          String((key === "yes" ? input.yesShortLabel : input.noShortLabel) || "")
            .trim()
            .slice(0, 16) || null,
        color:
          String((key === "yes" ? input.yesColor : input.noColor) || "")
            .trim()
            .slice(0, 16) || null,
        iconUrl:
          String((key === "yes" ? input.yesIconUrl : input.noIconUrl) || "")
            .trim()
            .slice(0, 512) || null,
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

export async function updateDraftPoll(
  pollId: string,
  patch: {
    question?: unknown;
    description?: unknown;
    category?: unknown;
    subcategory?: unknown;
    image?: unknown;
    mode?: unknown;
    closesAt?: unknown;
    rakeBps?: unknown;
    minStake?: unknown;
    perUserCap?: unknown;
    rulesText?: unknown;
    resolutionSourceUrl?: unknown;
    yesDescription?: unknown;
    noDescription?: unknown;
    yesShortLabel?: unknown;
    noShortLabel?: unknown;
    yesColor?: unknown;
    noColor?: unknown;
    yesIconUrl?: unknown;
    noIconUrl?: unknown;
  }
): Promise<PollSnapshot> {
  const db = requirePollDb();
  const rows = await db
    .select()
    .from(schema.polls)
    .where(eq(schema.polls.id, String(pollId || "")))
    .limit(1);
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
  if (patch.description !== undefined)
    update.description = String(patch.description || "")
      .trim()
      .slice(0, 2_000);
  if (patch.image !== undefined)
    update.image = String(patch.image || "")
      .trim()
      .slice(0, 512);
  if (patch.category !== undefined)
    update.category =
      String(patch.category || "General")
        .trim()
        .slice(0, 64) || "General";
  if (patch.subcategory !== undefined)
    update.subcategory = String(patch.subcategory || "")
      .trim()
      .slice(0, 64);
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
  const nextMinStake = patch.minStake !== undefined ? shillings(update.minStake) : shillings(poll.minStake);
  const nextPerUserCap = patch.perUserCap !== undefined ? shillings(update.perUserCap) : shillings(poll.perUserCap);
  if (nextPerUserCap > 0 && nextPerUserCap < nextMinStake) {
    throw new PollError("The per-account cap has to be at least the minimum stake. Set it to 0 for no cap.", 400);
  }
  if (patch.rulesText !== undefined)
    update.rulesText = String(patch.rulesText || "")
      .trim()
      .slice(0, 5_000);
  if (patch.resolutionSourceUrl !== undefined) {
    update.resolutionSourceUrl = String(patch.resolutionSourceUrl || "")
      .trim()
      .slice(0, 512);
  }

  await db
    .update(schema.polls)
    .set(update as any)
    .where(eq(schema.polls.id, poll.id));

  // Outcome presentation lives on its own rows, so it is saved beside the poll.
  const patchFields = patch as Record<string, unknown>;
  for (const key of POLL_OUTCOME_KEYS) {
    const side = key === "yes" ? "yes" : "no";
    const next: Record<string, unknown> = {};
    if (patchFields[`${side}Description`] !== undefined) {
      next.description =
        String(patchFields[`${side}Description`] || "")
          .trim()
          .slice(0, 255) || null;
    }
    if (patchFields[`${side}ShortLabel`] !== undefined) {
      next.shortLabel =
        String(patchFields[`${side}ShortLabel`] || "")
          .trim()
          .slice(0, 16) || null;
    }
    if (patchFields[`${side}Color`] !== undefined) {
      next.color =
        String(patchFields[`${side}Color`] || "")
          .trim()
          .slice(0, 16) || null;
    }
    if (patchFields[`${side}IconUrl`] !== undefined) {
      next.iconUrl =
        String(patchFields[`${side}IconUrl`] || "")
          .trim()
          .slice(0, 512) || null;
    }
    if (Object.keys(next).length === 0) continue;
    await db
      .update(schema.pollOutcomes)
      .set(next as any)
      .where(and(eq(schema.pollOutcomes.pollId, poll.id), eq(schema.pollOutcomes.key, key)));
  }
  const snapshot = await getPollSnapshot(poll.id);
  if (!snapshot) throw new PollError("The poll was saved, but it could not be reloaded.", 500);
  return snapshot;
}

/**
 * Reopens a finished poll as a fresh draft.
 *
 * A settled or void poll keeps its positions, payouts and pool forever, so
 * "reopen" never mutates the old poll: it clones the setup into a new draft
 * with empty pools. The admin edits it and publishes like any other draft.
 */
export async function reopenPollAsDraft(input: { pollId: string; createdBy: string }): Promise<PollSnapshot> {
  const db = requirePollDb();
  const id = `poll_${crypto.randomBytes(8).toString("hex")}`;
  const now = nowIso();
  // The source close time is in the past for a finished poll; seed tomorrow so
  // the draft is publishable as soon as the admin is happy with it.
  const closesAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  await db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(schema.polls)
      .where(eq(schema.polls.id, String(input.pollId || "")))
      .limit(1)
      .for("update");
    const source = rows[0];
    if (!source) throw new PollError("This poll does not exist.", 404);
    if (asStatus(source.status) === "draft") {
      throw new PollError("This poll is already a draft. Edit it instead.", 409);
    }
    const outcomes = await tx
      .select()
      .from(schema.pollOutcomes)
      .where(eq(schema.pollOutcomes.pollId, source.id));

    await tx.insert(schema.polls).values({
      id,
      slug: slugifyQuestion(source.question),
      question: source.question,
      description: source.description || "",
      category: source.category,
      subcategory: source.subcategory,
      image: source.image,
      mode: source.mode,
      status: "draft",
      rulesText: source.rulesText || "",
      resolutionSourceUrl: source.resolutionSourceUrl,
      closesAt,
      rakeBps: source.rakeBps,
      minStake: source.minStake,
      perUserCap: source.perUserCap,
      createdBy: String(input.createdBy || source.createdBy).slice(0, 32),
      createdAt: now,
      updatedAt: now
    });
    await tx.insert(schema.pollOutcomes).values(
      POLL_OUTCOME_KEYS.map((key) => {
        const outcome = outcomes.find((row) => row.key === key);
        return {
          pollId: id,
          key,
          label: outcome?.label || OUTCOME_LABELS[key],
          description: outcome?.description || null,
          shortLabel: outcome?.shortLabel || null,
          color: outcome?.color || null,
          iconUrl: outcome?.iconUrl || null,
          poolAmount: 0,
          stakeCount: 0,
          voteCount: 0
        };
      })
    );
  });

  const snapshot = await getPollSnapshot(id);
  if (!snapshot) throw new PollError("The poll was reopened, but it could not be reloaded.", 500);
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
    await tx.update(schema.polls).set({ status: "closed", updatedAt: nowIso() }).where(eq(schema.polls.id, poll.id));
  });
  const snapshot = await getPollSnapshot(pollId);
  if (!snapshot) throw new PollError("The poll was closed, but it could not be reloaded.", 500);
  publishPollFeed(snapshot);
  return snapshot;
}

const RESOLUTION_CHALLENGE_MS = 2 * 60 * 60 * 1000;
const RESOLUTION_PREFIX = "PRZ";

type ResolutionRow = typeof schema.pollResolutions.$inferSelect;

async function activeResolutionForPoll(
  tx: Parameters<Parameters<AppDb["transaction"]>[0]>[0],
  pollId: string
): Promise<ResolutionRow | undefined> {
  const rows = await tx
    .select()
    .from(schema.pollResolutions)
    .where(
      and(
        eq(schema.pollResolutions.pollId, pollId),
        inArray(schema.pollResolutions.status, ["proposed", "confirmed", "challenged"])
      )
    )
    .limit(1);
  return rows[0];
}

function resolutionFailure(message: string, statusCode = 409): PollError {
  return new PollError(message, statusCode);
}

export async function createResolution(input: {
  pollId: string;
  adminPhone: string;
  outcomeKey: unknown;
  note?: unknown;
  bond?: unknown;
}): Promise<ResolutionRow> {
  const outcomeKey = normalizeOutcomeKey(input.outcomeKey);
  const db = requirePollDb();
  const now = nowIso();

  return db.transaction(async (tx) => {
    const [poll] = await tx
      .select()
      .from(schema.polls)
      .where(eq(schema.polls.id, String(input.pollId || "")))
      .limit(1)
      .for("update");
    if (!poll) throw new PollError("This poll does not exist.", 404);
    const status = asStatus(poll.status);
    if (status !== "open" && status !== "closed") {
      throw resolutionFailure("A resolution can only be proposed while a poll is open or closed.");
    }

    const outcomeRows = await tx.select().from(schema.pollOutcomes).where(eq(schema.pollOutcomes.pollId, poll.id));
    if (!outcomeRows.some((row) => String(row.key) === outcomeKey)) {
      throw new PollError("That outcome does not exist on this poll.", 400);
    }

    const active = await activeResolutionForPoll(tx, poll.id);
    if (active) throw resolutionFailure("This poll already has an active resolution.");

    const row: ResolutionRow = {
      id: `${RESOLUTION_PREFIX}-${crypto.randomBytes(9).toString("hex")}`,
      pollId: poll.id,
      proposedOutcomeKey: outcomeKey,
      note: String(input.note || "").slice(0, 1000) || null,
      bond: Math.max(0, Number(input.bond) || 0),
      status: "proposed",
      proposedBy: input.adminPhone,
      confirmedBy: null,
      confirmedAt: null,
      challengeDeadline: null,
      finalizedBy: null,
      finalizedAt: null,
      challengedBy: null,
      challengeNote: null,
      cancelledAt: null,
      createdAt: now,
      updatedAt: now
    };
    await tx.insert(schema.pollResolutions).values(row);
    return row;
  });
}

export async function confirmResolution(input: { resolutionId: string; adminPhone: string }): Promise<ResolutionRow> {
  const db = requirePollDb();
  const now = nowIso();
  return db.transaction(async (tx) => {
    const [resolution] = await tx
      .select()
      .from(schema.pollResolutions)
      .where(eq(schema.pollResolutions.id, String(input.resolutionId || "")))
      .limit(1)
      .for("update");
    if (!resolution) throw new PollError("This resolution does not exist.", 404);
    if (resolution.status === "confirmed" || resolution.status === "challenged") return resolution;
    if (resolution.status !== "proposed") {
      throw resolutionFailure("Only a proposed resolution can be confirmed.");
    }

    await tx
      .update(schema.pollResolutions)
      .set({
        status: "confirmed",
        confirmedBy: input.adminPhone,
        confirmedAt: now,
        challengeDeadline: new Date(Date.now() + RESOLUTION_CHALLENGE_MS).toISOString(),
        updatedAt: now
      })
      .where(eq(schema.pollResolutions.id, resolution.id));
    const [updated] = await tx
      .select()
      .from(schema.pollResolutions)
      .where(eq(schema.pollResolutions.id, resolution.id))
      .limit(1);
    return updated || resolution;
  });
}

export async function finalizeResolution(input: { resolutionId: string; adminPhone: string }): Promise<ResolutionRow> {
  const db = requirePollDb();
  const now = nowIso();

  const [resolution] = await db
    .select()
    .from(schema.pollResolutions)
    .where(eq(schema.pollResolutions.id, String(input.resolutionId || "")))
    .limit(1);
  if (!resolution) throw new PollError("This resolution does not exist.", 404);
  if (resolution.status === "finalized") return resolution;
  if (resolution.status !== "confirmed") {
    throw resolutionFailure("Only a confirmed resolution can be finalized.");
  }
  if (!resolution.challengeDeadline || Date.parse(resolution.challengeDeadline) > Date.now()) {
    throw resolutionFailure("The challenge window is still open.");
  }

  await settlePoll({
    pollId: resolution.pollId,
    outcomeKey: resolution.proposedOutcomeKey,
    settledBy: input.adminPhone,
    resolutionId: resolution.id
  });

  await db
    .update(schema.pollResolutions)
    .set({
      status: "finalized",
      finalizedBy: input.adminPhone,
      finalizedAt: now,
      updatedAt: now
    })
    .where(eq(schema.pollResolutions.id, resolution.id));
  const [updated] = await db
    .select()
    .from(schema.pollResolutions)
    .where(eq(schema.pollResolutions.id, resolution.id))
    .limit(1);
  if (!updated) {
    // The settlement is already live; keep it. A failed bookkeeping update
    // must not roll money back after the fact.
    console.error(`Resolution ${resolution.id} settled but was not marked finalized`);
  }
  return updated || { ...resolution, status: "finalized", finalizedBy: input.adminPhone, finalizedAt: now };
}

export async function challengeResolution(input: {
  resolutionId: string;
  adminPhone: string;
  note?: unknown;
}): Promise<ResolutionRow> {
  const db = requirePollDb();
  const now = nowIso();
  return db.transaction(async (tx) => {
    const [resolution] = await tx
      .select()
      .from(schema.pollResolutions)
      .where(eq(schema.pollResolutions.id, String(input.resolutionId || "")))
      .limit(1)
      .for("update");
    if (!resolution) throw new PollError("This resolution does not exist.", 404);
    if (resolution.status === "challenged") return resolution;
    if (resolution.status !== "confirmed") {
      throw resolutionFailure("Only a confirmed resolution can be challenged.");
    }
    if (!resolution.challengeDeadline || Date.parse(resolution.challengeDeadline) <= Date.now()) {
      throw resolutionFailure("The challenge window has closed.");
    }
    await tx
      .update(schema.pollResolutions)
      .set({
        status: "challenged",
        challengedBy: input.adminPhone,
        challengeNote: String(input.note || "").slice(0, 1000) || null,
        updatedAt: now
      })
      .where(eq(schema.pollResolutions.id, resolution.id));
    const [updated] = await tx
      .select()
      .from(schema.pollResolutions)
      .where(eq(schema.pollResolutions.id, resolution.id))
      .limit(1);
    return updated || resolution;
  });
}

export async function cancelResolution(input: { resolutionId: string; adminPhone: string }): Promise<ResolutionRow> {
  const db = requirePollDb();
  const now = nowIso();
  return db.transaction(async (tx) => {
    const [resolution] = await tx
      .select()
      .from(schema.pollResolutions)
      .where(eq(schema.pollResolutions.id, String(input.resolutionId || "")))
      .limit(1)
      .for("update");
    if (!resolution) throw new PollError("This resolution does not exist.", 404);
    if (resolution.status === "cancelled") return resolution;
    if (resolution.status === "finalized") throw resolutionFailure("A finalized resolution cannot be cancelled.");
    await tx
      .update(schema.pollResolutions)
      .set({ status: "cancelled", cancelledAt: now, updatedAt: now })
      .where(eq(schema.pollResolutions.id, resolution.id));
    const [updated] = await tx
      .select()
      .from(schema.pollResolutions)
      .where(eq(schema.pollResolutions.id, resolution.id))
      .limit(1);
    return updated || resolution;
  });
}

export async function listPollResolutions(pollId: string): Promise<ResolutionRow[]> {
  const db = requirePollDb();
  return db
    .select()
    .from(schema.pollResolutions)
    .where(eq(schema.pollResolutions.pollId, String(pollId || "")))
    .orderBy(desc(schema.pollResolutions.createdAt));
}

export async function settlePoll(input: {
  pollId: string;
  outcomeKey: unknown;
  settledBy: string;
  resolutionId?: string;
}): Promise<PollSnapshot> {
  const outcomeKey = normalizeOutcomeKey(input.outcomeKey);
  const db = requirePollDb();

  await withAdmissionSlot(() =>
    db.transaction(async (tx) => {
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

      // An admin who can win (or lose) money on this poll must not be the one who
      // decides the outcome. The resolution path funnels through here too, so a
      // finalize by a conflicted admin is blocked as well.
      const insider = await tx
        .select({ id: schema.pollPositions.id })
        .from(schema.pollPositions)
        .where(
          and(
            eq(schema.pollPositions.pollId, poll.id),
            eq(schema.pollPositions.userId, String(input.settledBy || "")),
            eq(schema.pollPositions.status, "open")
          )
        )
        .limit(1);
      if (insider.length > 0) {
        throw new PollError("An account holding a position on this poll cannot settle it.", 403);
      }

      const outcomeRows = await tx.select().from(schema.pollOutcomes).where(eq(schema.pollOutcomes.pollId, poll.id));

      const openPositions = await tx
        .select()
        .from(schema.pollPositions)
        .where(and(eq(schema.pollPositions.pollId, poll.id), eq(schema.pollPositions.status, "open")))
        .for("update");

      const settlement = computeSettlement({
        outcomePools: {
          yes: Number(outcomeRows.find((row) => String(row.key) === "yes")?.poolAmount || 0),
          no: Number(outcomeRows.find((row) => String(row.key) === "no")?.poolAmount || 0)
        },
        positions: openPositions.map((position) => ({
          id: position.id,
          outcomeKey: String(position.outcomeKey),
          stake: Number(position.stake || 0)
        })),
        outcomeKey,
        rakeBps: clampRakeBps(poll.rakeBps)
      });
      const { winnerPayouts, rakeTotal } = settlement;

      const settledAt = nowIso();
      if (!input.resolutionId) {
        // A direct settlement is an override. It still wins, but it must not
        // leave a confirmed resolution waiting to finalize against a settled poll.
        await tx
          .update(schema.pollResolutions)
          .set({ status: "cancelled", cancelledAt: settledAt, updatedAt: settledAt })
          .where(
            and(
              eq(schema.pollResolutions.pollId, poll.id),
              inArray(schema.pollResolutions.status, ["proposed", "confirmed", "challenged"])
            )
          );
      }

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
          .where(and(inArray(schema.pollPositions.id, loserIds), eq(schema.pollPositions.status, "open")));
      }

      // One update per account: the payout lands in balance, the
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
          metadata: { pollId: poll.id, outcomeKey, positionId: position.id, resolutionId: input.resolutionId || null },
          timestamp: settledAt
        });
      }

      await tx
        .update(schema.polls)
        .set({
          status: "settled",
          settledOutcomeKey: outcomeKey,
          resolutionId: input.resolutionId || null,
          resolvedAt: settledAt,
          escrowTotal: 0,
          rakeCollected: sql`${schema.polls.rakeCollected} + ${rakeTotal}`,
          updatedAt: settledAt
        })
        .where(eq(schema.polls.id, poll.id));
    })
  );

  const snapshot = await getPollSnapshot(input.pollId);
  if (!snapshot) throw new PollError("The poll was settled, but it could not be reloaded.", 500);
  publishPollFeed(snapshot);
  return snapshot;
}

export async function voidPoll(input: { pollId: string; reason: unknown; voidedBy: string }): Promise<PollSnapshot> {
  const reason =
    String(input.reason || "")
      .trim()
      .slice(0, 500) || "Voided by an administrator.";
  const db = requirePollDb();

  await withAdmissionSlot(() =>
    db.transaction(async (tx) => {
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
        .where(and(eq(schema.pollPositions.pollId, poll.id), eq(schema.pollPositions.status, "open")))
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
            points: sql`${schema.users.points} + ${refund}`,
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
        .update(schema.pollResolutions)
        .set({ status: "cancelled", cancelledAt: voidedAt, updatedAt: voidedAt })
        .where(
          and(
            eq(schema.pollResolutions.pollId, poll.id),
            inArray(schema.pollResolutions.status, ["proposed", "confirmed", "challenged"])
          )
        );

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
    })
  );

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

  const positions = await db.select().from(schema.pollPositions).where(eq(schema.pollPositions.pollId, poll.id));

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

export interface PollBookPosition {
  /** Masked account id — enough to tell voters apart, not enough to identify them. */
  user: string;
  side: string;
  stake: number;
  status: string;
  payout: number;
}

export interface PollBook {
  id: string;
  question: string;
  status: string;
  poolTotal: number;
  yesPool: number;
  noPool: number;
  rakeBps: number;
  rakeCollected: number;
  voters: number;
  positions: PollBookPosition[];
}

export interface PollBooks {
  summary: {
    /** Rake kept on settled staked polls — the system's revenue. */
    rakeCollected: number;
    /** Stakes still held in open/closed pools. */
    openEscrow: number;
    /** Winnings already paid out. */
    paidOut: number;
    voters: number;
    openPositions: number;
    settledPolls: number;
  };
  polls: PollBook[];
}

function maskAccount(id: string): string {
  const value = String(id || "");
  if (value.length <= 5) return value;
  return `${value.slice(0, 4)}•••${value.slice(-2)}`;
}

/**
 * The books: what the system earned, what is still at risk, and who staked
 * what. Read-only, admin-only; free polls never touch money and stay out.
 */
export async function getPollBooks(): Promise<PollBooks> {
  const db = requirePollDb();
  const polls = await db
    .select()
    .from(schema.polls)
    .where(eq(schema.polls.mode, "staked"))
    .orderBy(desc(schema.polls.createdAt))
    .limit(100);

  if (polls.length === 0) {
    return {
      summary: { rakeCollected: 0, openEscrow: 0, paidOut: 0, voters: 0, openPositions: 0, settledPolls: 0 },
      polls: []
    };
  }

  const positions = await db
    .select()
    .from(schema.pollPositions)
    .where(
      inArray(
        schema.pollPositions.pollId,
        polls.map((poll) => poll.id)
      )
    );

  const byPoll = new Map<string, typeof positions>();
  for (const position of positions) {
    const list = byPoll.get(position.pollId) || [];
    list.push(position);
    byPoll.set(position.pollId, list);
  }

  const summary = { rakeCollected: 0, openEscrow: 0, paidOut: 0, voters: 0, openPositions: 0, settledPolls: 0 };
  const voterSet = new Set<string>();

  const books = polls.map((poll) => {
    const list = (byPoll.get(poll.id) || []).slice().sort((a, b) => Number(b.stake) - Number(a.stake));
    const yesPool = list
      .filter((position) => String(position.outcomeKey) === "yes")
      .reduce((sum, position) => sum + Number(position.stake || 0), 0);
    const poolTotal = list.reduce((sum, position) => sum + Number(position.stake || 0), 0);

    for (const position of list) {
      voterSet.add(position.userId);
      if (String(position.status) === "open") {
        summary.openEscrow += Number(position.stake || 0);
        summary.openPositions += 1;
      }
      if (String(position.status) === "won") summary.paidOut += Number(position.payout || 0);
    }
    if (String(poll.status) === "settled") {
      summary.rakeCollected += Number(poll.rakeCollected || 0);
      summary.settledPolls += 1;
    }

    return {
      id: poll.id,
      question: poll.question,
      status: poll.status,
      poolTotal,
      yesPool,
      noPool: poolTotal - yesPool,
      rakeBps: clampRakeBps(poll.rakeBps),
      rakeCollected: Number(poll.rakeCollected || 0),
      voters: new Set(list.map((position) => position.userId)).size,
      positions: list.map((position) => ({
        user: maskAccount(position.userId),
        side: String(position.outcomeKey) === "yes" ? "yes" : "no",
        stake: Number(position.stake || 0),
        status: String(position.status),
        payout: Number(position.payout || 0)
      }))
    } satisfies PollBook;
  });

  summary.voters = voterSet.size;
  return { summary, polls: books };
}

export interface AdminPollPositionRow {
  id: string;
  user: string;
  side: string;
  stake: number;
  status: string;
  payout: number;
  createdAt: string;
  settledAt?: string | null;
}

export interface AdminPollPositionPage {
  positions: AdminPollPositionRow[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  summary: {
    usersStaked: number;
    amountStaked: number;
    amountPaidOut: number;
    amountRaked: number;
    openPositions: number;
  };
}

/**
 * One poll's positions, paginated in SQL. The detail page used to read them out
 * of the global books map, which only covers the newest 100 staked polls and
 * silently dropped older stakes. Querying by poll id has no such window.
 */
export async function getPollPositionPage(input: {
  pollId: string;
  page?: number;
  pageSize?: number;
}): Promise<AdminPollPositionPage> {
  const db = requirePollDb();
  const pollId = String(input.pollId || "");
  const pageSize = Math.min(Math.max(Math.floor(Number(input.pageSize) || 10), 1), 100);
  const requestedPage = Math.max(Math.floor(Number(input.page) || 1), 1);

  const [pollRows, summaryRows, totalRows] = await Promise.all([
    db.select().from(schema.polls).where(eq(schema.polls.id, pollId)).limit(1),
    db
      .select({
        usersStaked: sql<number>`COUNT(DISTINCT ${schema.pollPositions.userId})`,
        amountStaked: sql<number>`COALESCE(SUM(${schema.pollPositions.stake}), 0)`,
        amountPaidOut: sql<number>`COALESCE(SUM(CASE WHEN ${schema.pollPositions.status} = 'won' THEN ${schema.pollPositions.payout} ELSE 0 END), 0)`,
        openPositions: sql<number>`COALESCE(SUM(CASE WHEN ${schema.pollPositions.status} = 'open' THEN 1 ELSE 0 END), 0)`
      })
      .from(schema.pollPositions)
      .where(eq(schema.pollPositions.pollId, pollId)),
    db
      .select({ count: sql<number>`COUNT(*)` })
      .from(schema.pollPositions)
      .where(eq(schema.pollPositions.pollId, pollId))
  ]);

  const poll = pollRows[0];
  if (!poll) throw new PollError("This poll does not exist.", 404);

  const total = Number(totalRows[0]?.count || 0);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requestedPage, pageCount);

  const rows = await db
    .select()
    .from(schema.pollPositions)
    .where(eq(schema.pollPositions.pollId, pollId))
    .orderBy(desc(schema.pollPositions.createdAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return {
    positions: rows.map((position) => ({
      id: position.id,
      user: maskAccount(position.userId),
      side: String(position.outcomeKey) === "yes" ? "yes" : "no",
      stake: Number(position.stake || 0),
      status: String(position.status || "open"),
      payout: Number(position.payout || 0),
      createdAt: position.createdAt,
      settledAt: position.settledAt || null
    })),
    total,
    page,
    pageSize,
    pageCount,
    summary: {
      usersStaked: Number(summaryRows[0]?.usersStaked || 0),
      amountStaked: Number(summaryRows[0]?.amountStaked || 0),
      amountPaidOut: Number(summaryRows[0]?.amountPaidOut || 0),
      amountRaked: Number(poll.rakeCollected || 0),
      openPositions: Number(summaryRows[0]?.openPositions || 0)
    }
  };
}

export async function getPollExposure(): Promise<PollExposure[]> {
  const db = requirePollDb();
  const rows = await db
    .select()
    .from(schema.polls)
    .where(and(eq(schema.polls.mode, "staked"), inArray(schema.polls.status, ["open", "closed"])))
    .orderBy(desc(schema.polls.escrowTotal))
    .limit(50);

  if (rows.length === 0) return [];

  const positions = await db
    .select()
    .from(schema.pollPositions)
    .where(
      and(
        inArray(
          schema.pollPositions.pollId,
          rows.map((poll) => poll.id)
        ),
        eq(schema.pollPositions.status, "open")
      )
    );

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
