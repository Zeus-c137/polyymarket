import crypto from "crypto";
import { ensureDatabaseSchema, ensureUsernameUniqueIndex, getDb, schema } from "../db/index";
import { and, eq, desc, asc, isNull, inArray, ne, or, sql } from "drizzle-orm";
import { UserProfile, ChatMessage, ReferralStat, NotificationItem, SiteConfig } from "../types";
import { sanitizeSiteConfig } from "../utils/themeTokens";
import { normalizePollCategories } from "../utils/pollCategories";
import { canonicalTypeOf, normalizeExternalReference } from "../utils/transactionMeta";
import { diceBearAvatarUrl } from "../utils/avatar";

export class DatabaseOperationError extends Error {
  readonly statusCode = 503;
  readonly operation: string;
  readonly cause: unknown;

  constructor(operation: string, cause?: unknown) {
    super(
      `We couldn't ${operation} because the account database is temporarily unavailable. Please try again shortly.`
    );
    this.name = "DatabaseOperationError";
    this.operation = operation;
    this.cause = cause;
  }
}

class DepositSettlementError extends Error {
  readonly statusCode = 409;
}

class SiteConfigValidationError extends Error {
  readonly statusCode = 400;
}

function rootCause(error: unknown): any {
  // Drizzle wraps the driver error (mysql2 message/code live on `cause`).
  // Walk the chain so logs show the real failure, not the wrapper.
  let current = error as any;
  const seen = new Set<unknown>();
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    if (current.code || current.errno) return current;
    current = current.cause;
  }
  return error as any;
}

function databaseFailure(operation: string, error: unknown): DatabaseOperationError {
  const details = rootCause(error);
  // Duplicate entry is a user error, not a DB failure — surface it directly.
  if (details?.code === "ER_DUP_ENTRY" || details?.errno === 1062) {
    const msg = String(details?.message || "");
    const field = msg.match(/for key '(.+?)'/)?.[1] || "record";
    const err = new Error(`An account with this ${field} already exists.`);
    err.name = "DuplicateEntryError";
    (err as any).statusCode = 409;
    throw err;
  }
  console.error(`[Database] ${operation} failed: ${details?.message || String(error)}`);
  return new DatabaseOperationError(operation, error);
}

// MariaDB reports JSON columns as LONGTEXT, so the mysql2 driver hands back
// raw strings where MySQL 8 would yield parsed values. Normalize at the read
// boundary so the rest of the code can rely on objects/arrays on both.
function parseJsonField<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined) return fallback;
  if (typeof value !== "string") return value as T;
  const text = value.trim();
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

function readJsonRecord(value: unknown): Record<string, any> {
  const parsed = parseJsonField<Record<string, any>>(value, {});
  return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
}

function readJsonStringArray(value: unknown): string[] {
  const parsed = parseJsonField<string[]>(value, []);
  return Array.isArray(parsed) ? parsed.filter((entry) => typeof entry === "string") : [];
}

function requireDatabase(operation: string) {
  const drizzleDb = getDb();
  if (!drizzleDb) throw databaseFailure(operation, new Error("DATABASE_URL or MYSQL_URL is not configured"));
  return drizzleDb;
}

const SCRYPT_KEY_LEN = 64;
const SCRYPT_MAXMEM = 32 * 1024 * 1024;

export function isPasswordHashed(stored: string): boolean {
  return typeof stored === "string" && stored.startsWith("scrypt$");
}

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(plain, salt, SCRYPT_KEY_LEN, { N: 16384, r: 8, p: 1, maxmem: SCRYPT_MAXMEM });
  return `scrypt$16384$8$1$${salt.toString("hex")}:${key.toString("hex")}`;
}

export function verifyPassword(stored: string, supplied: string): { ok: boolean; needsRehash: boolean } {
  if (!stored || typeof supplied !== "string" || supplied.length === 0) return { ok: false, needsRehash: false };
  if (!isPasswordHashed(stored)) {
    const a = Buffer.from(stored, "utf8");
    const b = Buffer.from(supplied, "utf8");
    const ok = a.length === b.length && crypto.timingSafeEqual(a, b);
    return { ok, needsRehash: ok };
  }
  const parts = stored.split("$");
  if (parts.length !== 5) return { ok: false, needsRehash: false };
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const [saltHex, keyHex] = (parts[4] || "").split(":");
  if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p) || !saltHex || !keyHex) {
    return { ok: false, needsRehash: false };
  }
  try {
    const key = Buffer.from(keyHex, "hex");
    const derived = crypto.scryptSync(supplied, Buffer.from(saltHex, "hex"), key.length, {
      N,
      r,
      p,
      maxmem: SCRYPT_MAXMEM
    });
    const ok = derived.length === key.length && crypto.timingSafeEqual(derived, key);
    return { ok, needsRehash: false };
  } catch {
    return { ok: false, needsRehash: false };
  }
}

// Fields that must never leave the server. `emailVerifiedAt` is included so
// an unverified address is not advertised as usable; the address itself is
// already visible to the signed-in owner on their profile screen.
export function publicProfile<T extends { password?: unknown; telegramId?: unknown }>(
  profile: T | null | undefined
): Omit<T, "password" | "telegramId"> | null {
  if (!profile) return null;
  const { password: _dropped, telegramId: _telegramId, ...rest } = profile as T & { telegramId?: unknown };
  return rest;
}

const PLATFORM_TIME_ZONE = "Africa/Nairobi";

export function getPlatformDateKey(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: PLATFORM_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export type TransactionIdPrefix = "DEP" | "WDR" | "RNT" | "ADJ";

// Human-readable internal IDs shared by deposits, withdrawals, and rentals.
// The date uses the platform timezone; the random suffix keeps IDs unique
// without exposing user/account data.
export function createTransactionId(prefix: TransactionIdPrefix, date = new Date()): string {
  const dateKey = getPlatformDateKey(date).replace(/-/g, "");
  const suffix = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `${prefix}-${dateKey}-${suffix}`;
}

function addPlatformDays(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

async function migrateUsernameInviteCodes(drizzleDb: any): Promise<void> {
  const migration = await drizzleDb.transaction(async (tx: any) => {
    const users = await tx
      .select({
        phone: schema.users.phone,
        username: schema.users.username,
        inviteCode: schema.users.inviteCode,
        referredByCode: schema.users.referredByCode
      })
      .from(schema.users);

    const normalizedUsernames = new Map<string, { username: string; phones: string[] }>();
    for (const user of users) {
      const username = String(user.username || "").trim();
      if (!username) {
        throw new Error(
          `Cannot use username invite codes: account ${user.phone} has an empty username. Set a unique username before restarting.`
        );
      }

      const key = username.toLocaleLowerCase("en-US");
      const existing = normalizedUsernames.get(key);
      if (existing) {
        existing.phones.push(user.phone);
      } else {
        normalizedUsernames.set(key, { username, phones: [user.phone] });
      }
    }

    const duplicates = Array.from(normalizedUsernames.values()).filter((entry) => entry.phones.length > 1);
    if (duplicates.length > 0) {
      const details = duplicates.map(({ username, phones }) => `"${username}" (${phones.join(", ")})`).join("; ");
      throw new Error(
        `Cannot migrate invite codes because usernames must be unique (case-insensitive). Resolve these duplicates and restart: ${details}`
      );
    }

    const usernameByOldCode = new Map<string, string>();
    for (const user of users) {
      const oldCode = String(user.inviteCode || "").trim();
      if (oldCode) usernameByOldCode.set(oldCode.toLocaleUpperCase("en-US"), String(user.username).trim());
    }
    for (const user of users) {
      const username = String(user.username).trim();
      const key = username.toLocaleUpperCase("en-US");
      if (!usernameByOldCode.has(key)) usernameByOldCode.set(key, username);
    }

    const referralUpdates = users.flatMap((user: any) => {
      const referredByCode = String(user.referredByCode || "").trim();
      const replacement = usernameByOldCode.get(referredByCode.toLocaleUpperCase("en-US"));
      return replacement && replacement !== referredByCode ? [{ phone: user.phone, referredByCode: replacement }] : [];
    });
    const codeUpdates = users
      .map((user: any) => ({
        phone: user.phone,
        originalUsername: String(user.username || ""),
        username: String(user.username).trim(),
        inviteCode: String(user.inviteCode || "")
      }))
      .filter((user: any) => user.originalUsername !== user.username || user.username !== user.inviteCode);

    if (codeUpdates.length === 0 && referralUpdates.length === 0) {
      return { codeCount: 0, referralCount: 0 };
    }

    for (const update of referralUpdates) {
      await tx
        .update(schema.users)
        .set({ referredByCode: update.referredByCode })
        .where(eq(schema.users.phone, update.phone));
    }

    if (codeUpdates.length > 0) {
      const reservedCodes = new Set(
        users.map((user: any) =>
          String(user.inviteCode || "")
            .trim()
            .toLocaleUpperCase("en-US")
        )
      );
      const temporaryCodes = new Map<string, string>();
      for (const user of users) {
        let code = "";
        do {
          code = `MIG${crypto.randomBytes(12).toString("hex").toUpperCase()}`;
        } while (reservedCodes.has(code));
        reservedCodes.add(code);
        temporaryCodes.set(user.phone, code);
      }

      for (const user of users) {
        await tx
          .update(schema.users)
          .set({ username: String(user.username).trim(), inviteCode: temporaryCodes.get(user.phone) })
          .where(eq(schema.users.phone, user.phone));
      }
      for (const user of users) {
        const username = String(user.username).trim();
        await tx.update(schema.users).set({ inviteCode: username }).where(eq(schema.users.phone, user.phone));
      }
    }

    return { codeCount: codeUpdates.length, referralCount: referralUpdates.length };
  });

  if (migration.codeCount > 0 || migration.referralCount > 0) {
    console.info(
      `[Database] Migrated ${migration.codeCount} invite code(s) and ${migration.referralCount} referral reference(s) to usernames.`
    );
  }
}

// --- DATABASE FUNCTIONS ---

export async function seedDatabaseIfEmpty() {
  await ensureDatabaseSchema();

  const drizzleDb = requireDatabase("initialize the account database");
  await migrateUsernameInviteCodes(drizzleDb);
  await ensureUsernameUniqueIndex();
  await drizzleDb
    .insert(schema.siteConfig)
    .values({
      id: "main",
      configJson: {}
    })
    .onDuplicateKeyUpdate({ set: { id: "main" } });

  // Older releases wrote successful deposit rows but did not update the
  // account balance. Reconcile in SQL, not by loading every user and every
  // transaction into Node. The update is monotonic and therefore safe to run
  // on every restart.
  const reconciliation = (await drizzleDb.execute(sql`
    UPDATE users u
    JOIN (
      SELECT user_id, SUM(amount) AS successful_deposits
      FROM transactions
      WHERE type = 'deposit'
        AND UPPER(status) IN ('SUCCESSFUL', 'COMPLETED')
      GROUP BY user_id
    ) d ON d.user_id = u.phone
    SET u.points = u.points + GREATEST(d.successful_deposits - u.total_deposits, 0),
        u.total_deposits = GREATEST(d.successful_deposits, u.total_deposits)
    WHERE d.successful_deposits > u.total_deposits
  `)) as any;

  // Historical successful rows have already been included in the monotonic
  // reconciliation above. Mark them settled so a later webhook cannot apply
  // the same deposit a second time.
  await drizzleDb.execute(sql`
    UPDATE transactions
    SET balance_applied_at = COALESCE(balance_applied_at, CURRENT_TIMESTAMP)
    WHERE type = 'deposit'
      AND UPPER(status) IN ('SUCCESSFUL', 'COMPLETED')
      AND balance_applied_at IS NULL
  `);

  const affected = Number(reconciliation?.[0]?.affectedRows || 0);
  if (affected > 0) console.warn(`[Database] Reconciled successful deposits for ${affected} account(s).`);

  // One balance. Older releases split money across users.points (withdrawable)
  // and users.recharge_balance (trading capital). Every credit and debit now
  // uses points, so the trading capital is folded in once and the legacy
  // column is left at zero. The WHERE makes the sweep idempotent, so a restart
  // can never credit the same shilling twice.
  const folded = (await drizzleDb.execute(sql`
    UPDATE users
    SET points = points + recharge_balance,
        recharge_balance = 0
    WHERE recharge_balance <> 0
  `)) as any;
  const foldedAccounts = Number(folded?.[0]?.affectedRows || 0);
  if (foldedAccounts > 0) {
    console.warn(`[Database] Folded the trading capital into the one balance for ${foldedAccounts} account(s).`);
  }

  // Auto-create the profile picture for accounts that predate the avatar
  // column. Only fills an empty (or old unavatar) value, so a user's own
  // choice is never overwritten.
  const avatars = (await drizzleDb.execute(sql`
    UPDATE users
    SET avatar_url = CONCAT(
      'https://api.dicebear.com/11.x/gaze-3d/svg?animation=true&seed=',
      LOWER(REPLACE(TRIM(COALESCE(NULLIF(username, ''), phone)), ' ', '-'))
    )
    WHERE avatar_url IS NULL OR avatar_url = '' OR avatar_url LIKE 'https://unavatar.io/%'
  `)) as any;
  const avatarAccounts = Number(avatars?.[0]?.affectedRows || 0);
  if (avatarAccounts > 0) {
    console.warn(`[Database] Created the default avatar for ${avatarAccounts} account(s).`);
  }

  // Older completed withdrawals were recorded in the ledger but did not
  // update users.withdrawn_cash. Rebuild that summary from settled ledger
  // rows, using the net payout when the transaction metadata contains it.
  const withdrawalReconciliation = (await drizzleDb.execute(sql`
    UPDATE users u
    JOIN (
      SELECT user_id,
        SUM(COALESCE(
          CAST(JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.payoutAmount')) AS DECIMAL(30, 2)),
          amount
        )) AS settled_withdrawals
      FROM transactions
      WHERE type = 'withdrawal'
        AND UPPER(status) IN ('SUCCESSFUL', 'COMPLETED')
      GROUP BY user_id
    ) w ON w.user_id = u.phone
    SET u.withdrawn_cash = GREATEST(w.settled_withdrawals, u.withdrawn_cash)
    WHERE w.settled_withdrawals > u.withdrawn_cash
  `)) as any;
  const withdrawalAffected = Number(withdrawalReconciliation?.[0]?.affectedRows || 0);
  if (withdrawalAffected > 0)
    console.warn(`[Database] Reconciled settled withdrawals for ${withdrawalAffected} account(s).`);
}

export async function getUserProfile(phone: string): Promise<UserProfile | null> {
  const drizzleDb = requireDatabase("load your account");
  try {
    const rows = await drizzleDb.select().from(schema.users).where(eq(schema.users.phone, phone)).limit(1);
    if (rows.length > 0) {
      const u = rows[0];
      const user: UserProfile = {
        phone: u.phone,
        telegramId: (u as any).telegramId || null,
        email: (u as any).email || null,
        emailVerifiedAt: (u as any).emailVerifiedAt || null,
        avatarUrl: (u as any).avatarUrl || "",
        username: u.username,
        countryCode: (u as any).countryCode || null,
        password: u.password,
        inviteCode: u.username,
        referredByCode: u.referredByCode || "",
        operator: u.operator || "MTN",
        points: u.points,
        withdrawnCash: u.withdrawnCash,
        totalDeposits: u.totalDeposits,
        aiIncome: u.aiIncome,
        invitesCount: u.invitesCount,
        referralRewardsEarned: u.referralRewardsEarned,
        locked: u.locked,
        usdtAddress: u.usdtAddress || "",
        lastCheckinDate: u.lastCheckinDate || "",
        checkinStreak: u.checkinStreak,
        redeemedGiftCodes: readJsonStringArray(u.redeemedGiftCodes),
        stakedTotal: Number((u as any).stakedTotal || 0),
        winningsTotal: Number((u as any).winningsTotal || 0),
        taxWithheldTotal: Number((u as any).taxWithheldTotal || 0),
        createdAt: u.createdAt
      };
      return user;
    }
  } catch (err) {
    throw databaseFailure("load your account", err);
  }
  return null;
}

export async function getUserProfileByTelegramId(id: string): Promise<UserProfile | null> {
  const drizzleDb = requireDatabase("find your account");
  const rows = await drizzleDb.select().from(schema.users).where(eq(schema.users.telegramId, id)).limit(1);
  return rows[0] ? getUserProfile(rows[0].phone) : null;
}

export async function linkTelegramAccount(
  phone: string,
  id: string
): Promise<"linked" | "already_linked" | "conflict"> {
  const drizzleDb = requireDatabase("link Telegram");
  const current = await drizzleDb
    .select({ telegramId: schema.users.telegramId })
    .from(schema.users)
    .where(eq(schema.users.phone, phone))
    .limit(1);
  if (!current[0]) return "conflict";
  if (current[0].telegramId === id) return "already_linked";
  if (current[0].telegramId) return "conflict";
  try {
    await drizzleDb
      .update(schema.users)
      .set({ telegramId: id })
      .where(and(eq(schema.users.phone, phone), isNull(schema.users.telegramId)));
  } catch (error) {
    const details = rootCause(error);
    if (details?.code === "ER_DUP_ENTRY" || details?.errno === 1062) return "conflict";
    throw databaseFailure("link Telegram", error);
  }
  const linked = await drizzleDb
    .select({ telegramId: schema.users.telegramId })
    .from(schema.users)
    .where(eq(schema.users.phone, phone))
    .limit(1);
  return linked[0]?.telegramId === id ? "linked" : "conflict";
}

export async function registerUserProfile(data: any): Promise<any> {
  const phone = data.phone || "";
  const drizzleDb = requireDatabase("create your account");
  const rawPassword = data.password || data.passwordHash || "";
  const password = rawPassword ? hashPassword(rawPassword) : "";
  const username =
    String(data.username || "")
      .trim()
      .slice(0, 64) || "User_" + phone.slice(-4);
  const referredByCode = String(data.referredByCode || data.inviteCode || "").trim();

  const config = await getSiteConfig();
  const grantRegistrationBonus = data.grantRegistrationBonus !== false;
  const regBonus = grantRegistrationBonus ? Number(config.registrationBonus ?? 0) : 0;
  const inviteBonusAmt =
    config.inviteBonus !== undefined && config.inviteBonus !== null ? Number(config.inviteBonus) : 0;

  const newUser: UserProfile = {
    phone,
    // Optional second identifier. Lowercased here so every later equality
    // lookup is case-insensitive without depending on the column collation.
    email: typeof data.email === "string" && data.email.trim() ? data.email.trim().toLowerCase() : null,
    emailVerifiedAt: null,
    avatarUrl:
      typeof data.avatarUrl === "string" && data.avatarUrl.trim()
        ? data.avatarUrl.trim().slice(0, 512)
        : diceBearAvatarUrl("gaze-3d", String(data.username || data.email || data.phone || "")),
    // Optional Telegram binding (verified server-side from the OIDC id_token
    // before this call). NULL for phone-only registrations; the unique index
    // on telegram_id keeps one Telegram account to one user profile.
    telegramId: typeof data.telegramId === "string" && /^\d+$/.test(data.telegramId) ? data.telegramId : null,
    username,
    // Where the account signed up from. Drives the currency rule, because the
    // stored phone is local digits and cannot be traced back to a country.
    countryCode: typeof data.countryCode === "string" ? data.countryCode.toUpperCase() : null,
    password,
    inviteCode: username,
    referredByCode,
    operator: data.operator || "MTN",
    points: typeof data.points === "number" ? data.points : regBonus > 0 ? regBonus : 0, // The one balance: the registration bonus lands here.
    withdrawnCash: 0,
    totalDeposits: 0,
    aiIncome: 0,
    invitesCount: 0,
    referralRewardsEarned: 0,
    locked: false,
    usdtAddress: "",
    lastCheckinDate: "",
    checkinStreak: 0,
    redeemedGiftCodes: [],
    createdAt: new Date().toISOString()
  };

  // Persist the account before creating any bonus/referral ledger entries.
  // The old order could return a successful registration while the user
  // insert had failed, leaving orphaned transactions and an account that
  // could never log in.
  try {
    await drizzleDb.insert(schema.users).values({
      phone: newUser.phone,
      telegramId: newUser.telegramId || null,
      email: newUser.email || null,
      emailVerifiedAt: newUser.emailVerifiedAt || null,
      avatarUrl: newUser.avatarUrl || "",
      username: newUser.username,
      countryCode: newUser.countryCode || null,
      password: newUser.password || "",
      inviteCode: newUser.inviteCode,
      referredByCode: newUser.referredByCode,
      operator: newUser.operator,
      points: newUser.points,
      withdrawnCash: newUser.withdrawnCash,
      totalDeposits: newUser.totalDeposits,
      aiIncome: newUser.aiIncome,
      invitesCount: newUser.invitesCount,
      referralRewardsEarned: newUser.referralRewardsEarned,
      locked: newUser.locked,
      usdtAddress: newUser.usdtAddress,
      lastCheckinDate: newUser.lastCheckinDate,
      checkinStreak: newUser.checkinStreak,
      redeemedGiftCodes: newUser.redeemedGiftCodes,
      createdAt: newUser.createdAt
    });
  } catch (err) {
    throw databaseFailure("create your account", err);
  }

  // If Registration Bonus configured, record transaction & alert notification for new user
  if (regBonus > 0) {
    await saveTransaction({
      id: "reg_bonus_" + crypto.randomBytes(8).toString("hex"),
      userId: phone,
      type: "registration_bonus",
      amount: regBonus,
      currency: "UGX",
      status: "SUCCESSFUL",
      paymentMethod: "REGISTRATION_BONUS",
      phone: phone,
      itemId: "welcome_bonus",
      mode: "auto",
      timestamp: new Date().toISOString()
    });

    await createNotification(
      phone,
      "Welcome Registration Bonus!",
      `🎉 Welcome to our platform! You received a registration bonus of UGX ${regBonus.toLocaleString()} credited directly to your balance.`,
      "register"
    );
  }

  // Handle Referrer Base Invite Bonus!
  if (newUser.referredByCode) {
    const targetRefCode = newUser.referredByCode.toUpperCase();
    let referrer: UserProfile | null = null;

    referrer = await getUserProfile(newUser.referredByCode);
    if (!referrer) {
      const drizzleDb = getDb();
      if (drizzleDb) {
        const rows = await drizzleDb
          .select()
          .from(schema.users)
          .where(sql`upper(trim(${schema.users.inviteCode})) = ${targetRefCode}`)
          .limit(1);
        if (rows[0]) referrer = await getUserProfile(rows[0].phone);
      }
    }

    if (referrer) {
      referrer.invitesCount = (referrer.invitesCount || 0) + 1;

      if (inviteBonusAmt > 0) {
        referrer.points = (referrer.points || 0) + inviteBonusAmt; // Base Invite Bonus to balance!
        referrer.referralRewardsEarned = (referrer.referralRewardsEarned || 0) + inviteBonusAmt;

        // Record transaction for referrer
        await saveTransaction({
          id: "ref_bonus_" + crypto.randomBytes(8).toString("hex"),
          userId: referrer.phone,
          type: "referral_signup_bonus",
          amount: inviteBonusAmt,
          currency: "UGX",
          status: "SUCCESSFUL",
          paymentMethod: "BASE_INVITE_BONUS",
          phone: referrer.phone,
          itemId: newUser.phone,
          mode: "auto",
          timestamp: new Date().toISOString()
        });

        // Create notification alert for referrer
        await createNotification(
          referrer.phone,
          "New Referral Signup Bonus!",
          `🎉 User ${newUser.phone} registered using your invite code (${newUser.referredByCode})! Base Invite Bonus of UGX ${inviteBonusAmt.toLocaleString()} has been credited to your balance!`,
          "rewards"
        );
      }

      await updateUserProfile(referrer.phone, {
        invitesCount: referrer.invitesCount,
        points: referrer.points,
        referralRewardsEarned: referrer.referralRewardsEarned
      });
    }
  }

  return { success: true, profile: newUser, ...newUser };
}

/**
 * Classify a login identifier.
 *
 * Email is the account's login identifier; a phone number is still accepted so
 * an account created before email existed can sign in. Anything with neither
 * shape is rejected before it reaches the database, so a malformed value can
 * never fall through to a broad LIKE or a multi-column scan.
 */
export function classifyLoginIdentifier(identifier: string): "phone" | "email" | "unsupported" {
  const value = String(identifier || "").trim();
  if (!value) return "unsupported";
  if (/^\+?\d{9,14}$/.test(value)) return "phone";
  return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(value) ? "email" : "unsupported";
}

/**
 * Resolve the account that owns an email address.
 *
 * Used only by the password-reset flow. Returns null for an unknown address, so
 * the caller cannot tell "no such account" from anything else and the reset form
 * cannot be used to enumerate accounts.
 *
 * The address does not have to be verified first. Requiring a verification
 * round-trip would lock out every account that supplied an address at signup,
 * and the code itself is the proof of ownership: it is only ever delivered to
 * the address stored on the account.
 */
export async function findUserByEmail(email: string): Promise<UserProfile | null> {
  const normalized = String(email || "")
    .trim()
    .toLowerCase();
  if (!normalized) return null;
  const drizzleDb = requireDatabase("find your account by email");
  try {
    const rows = await drizzleDb
      .select({ phone: schema.users.phone })
      .from(schema.users)
      .where(eq(schema.users.email, normalized))
      .limit(1);
    return rows[0] ? getUserProfile(rows[0].phone) : null;
  } catch (err) {
    throw databaseFailure("find your account by email", err);
  }
}

/**
 * Record that a user proved control of their email address.
 *
 * Also persists the address itself, which is the path a first-time verification
 * takes for an account created before email existed.
 */
export async function markEmailVerified(phone: string, email: string): Promise<void> {
  const normalized = String(email || "")
    .trim()
    .toLowerCase();
  const drizzleDb = requireDatabase("verify your email");
  try {
    await drizzleDb
      .update(schema.users)
      .set({ email: normalized, emailVerifiedAt: new Date().toISOString() })
      .where(eq(schema.users.phone, phone));
  } catch (err) {
    throw databaseFailure("verify your email", err);
  }
}

/**
 * Replace a password for an account already authenticated by an OTP.
 *
 * The caller passes the account it verified; no phone number arrives from the
 * client at this point.
 */
export async function setPasswordAfterReset(phone: string, newPassword: string): Promise<void> {
  const drizzleDb = requireDatabase("reset your password");
  try {
    await drizzleDb
      .update(schema.users)
      .set({ password: hashPassword(newPassword) })
      .where(eq(schema.users.phone, phone));
  } catch (err) {
    throw databaseFailure("reset your password", err);
  }
}

/**
 * Issue a single-use OTP for an email address.
 *
 * Only a hash of the code is stored, so a database read cannot be turned into
 * working codes. Any unconsumed code already outstanding for the same contact
 * and purpose is deleted in the same transaction: requesting a second code must
 * invalidate the first, otherwise a burst of requests leaves several live codes.
 */
export async function issueOtp(params: {
  contact: string;
  contactType?: "email" | "phone";
  purpose?: string;
  codeHash: string;
  expiresAt: string;
  requestIp?: string;
}): Promise<void> {
  const contact = String(params.contact || "")
    .trim()
    .toLowerCase();
  if (!contact || !params.codeHash) throw new Error("An OTP needs a contact and a code.");

  const drizzleDb = requireDatabase("issue a verification code");
  const purpose = params.purpose || "password_reset";
  const contactType = params.contactType || "email";

  try {
    await drizzleDb.transaction(async (tx: any) => {
      await tx
        .delete(schema.userOtps)
        .where(
          and(
            eq(schema.userOtps.contact, contact),
            eq(schema.userOtps.purpose, purpose),
            isNull(schema.userOtps.consumedAt)
          )
        );

      await tx.insert(schema.userOtps).values({
        id: "otp_" + crypto.randomBytes(12).toString("hex"),
        contact,
        contactType,
        purpose,
        codeHash: params.codeHash,
        expiresAt: params.expiresAt,
        consumedAt: null,
        attempts: 0,
        maxAttempts: 5,
        requestIp: params.requestIp || null,
        createdAt: new Date().toISOString()
      });
    });
  } catch (err) {
    throw databaseFailure("issue a verification code", err);
  }
}

export type OtpCheckResult =
  | { status: "ok" }
  | { status: "no_code" }
  | { status: "expired" }
  | { status: "too_many_attempts" }
  | { status: "mismatch" };

/**
 * Verify a code and consume it on success.
 *
 * Consumption is a conditional UPDATE guarded by `consumed_at IS NULL`, so two
 * simultaneous correct submissions cannot both succeed: exactly one matches. A
 * wrong code increments `attempts`, and once the cap is reached the code is dead
 * even if the user later types it correctly.
 *
 * `no_code`, `expired` and `too_many_attempts` stay distinct here so the server
 * log shows the real reason; the HTTP layer collapses them for the user.
 */
export async function verifyOtp(params: {
  contact: string;
  purpose?: string;
  codeHash: string;
}): Promise<OtpCheckResult> {
  const contact = String(params.contact || "")
    .trim()
    .toLowerCase();
  const purpose = params.purpose || "password_reset";
  if (!contact || !params.codeHash) return { status: "no_code" };

  const drizzleDb = requireDatabase("verify a verification code");

  try {
    return await drizzleDb.transaction(async (tx: any) => {
      const rows = await tx
        .select()
        .from(schema.userOtps)
        .where(
          and(
            eq(schema.userOtps.contact, contact),
            eq(schema.userOtps.purpose, purpose),
            isNull(schema.userOtps.consumedAt)
          )
        )
        .orderBy(desc(schema.userOtps.createdAt))
        .limit(1)
        .for("update");

      const record = rows[0];
      if (!record) return { status: "no_code" } as OtpCheckResult;

      const expiresAt = new Date(record.expiresAt).getTime();
      if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
        // Burn it so a code that arrived late cannot be replayed later.
        await tx
          .update(schema.userOtps)
          .set({ consumedAt: new Date().toISOString() })
          .where(eq(schema.userOtps.id, record.id));
        return { status: "expired" } as OtpCheckResult;
      }

      if (Number(record.attempts) >= Number(record.maxAttempts)) {
        return { status: "too_many_attempts" } as OtpCheckResult;
      }

      const supplied = Buffer.from(params.codeHash, "utf8");
      const expected = Buffer.from(record.codeHash, "utf8");
      const matches = supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);

      if (!matches) {
        await tx
          .update(schema.userOtps)
          .set({ attempts: Number(record.attempts) + 1 })
          .where(eq(schema.userOtps.id, record.id));
        return { status: "mismatch" } as OtpCheckResult;
      }

      const consumed = await tx
        .update(schema.userOtps)
        .set({ consumedAt: new Date().toISOString() })
        .where(and(eq(schema.userOtps.id, record.id), isNull(schema.userOtps.consumedAt)));

      if (Number(consumed?.[0]?.affectedRows || 0) === 0) {
        return { status: "no_code" } as OtpCheckResult;
      }

      return { status: "ok" } as OtpCheckResult;
    });
  } catch (err) {
    throw databaseFailure("verify a verification code", err);
  }
}

/**
 * Codes requested from one IP in a rolling window.
 *
 * This rate limit lives here rather than in generic middleware because the cost
 * being protected is outbound email, which only this path consumes.
 */
export async function countRecentOtpRequests(requestIp: string, sinceIso: string): Promise<number> {
  const drizzleDb = requireDatabase("count verification code requests");
  try {
    const rows = await drizzleDb
      .select({ value: sql<number>`COUNT(*)` })
      .from(schema.userOtps)
      .where(and(eq(schema.userOtps.requestIp, requestIp), sql`${schema.userOtps.createdAt} > ${sinceIso}`));
    return Number(rows[0]?.value || 0);
  } catch (err) {
    // A count failure must not block a legitimate user; degrade to 0 and let
    // the caller decide what that means.
    console.warn("[Database] count verification code requests failed:", err);
    return 0;
  }
}

export async function loginUser(identifier: string, pass: string): Promise<UserProfile | null> {
  const value = String(identifier || "").trim();
  if (!value) return null;

  const kind = classifyLoginIdentifier(value);
  if (kind === "unsupported") return null;

  const user = kind === "email" ? await findUserByEmail(value) : await getUserProfile(value);
  if (!user) return null;
  const { ok, needsRehash } = verifyPassword(user.password || "", pass);
  if (!ok) return null;
  if (user.locked) {
    throw new Error("Account locked. Please contact support.");
  }
  if (needsRehash) {
    try {
      const drizzleDb = getDb();
      if (drizzleDb) {
        await drizzleDb
          .update(schema.users)
          .set({ password: hashPassword(pass) })
          .where(eq(schema.users.phone, user.phone));
      }
    } catch (err) {
      console.warn("[Database] transparent password rehash failed for", value);
    }
  }
  return user;
}

export async function updateUserProfile(
  phone: string,
  updatesOrUsername: any,
  operator?: string,
  customPhone?: string,
  newPassword?: string,
  usdtAddress?: string
): Promise<UserProfile> {
  let updates: Partial<UserProfile> = {};
  if (typeof updatesOrUsername === "object" && updatesOrUsername !== null) {
    updates = updatesOrUsername;
  } else {
    updates = {
      username: updatesOrUsername,
      operator: operator as any,
      usdtAddress: usdtAddress || undefined
    };
    if (newPassword) updates.password = newPassword;
  }

  if (updates.password && !isPasswordHashed(updates.password)) {
    updates.password = hashPassword(updates.password);
  }

  const existing = (await getUserProfile(phone)) || {
    phone,
    username: "",
    password: "",
    inviteCode: "",
    referredByCode: "",
    operator: "MTN",
    points: 0,
    withdrawnCash: 0,
    totalDeposits: 0,
    aiIncome: 0,
    invitesCount: 0,
    referralRewardsEarned: 0,
    locked: false,
    usdtAddress: "",
    lastCheckinDate: "",
    checkinStreak: 0,
    redeemedGiftCodes: [],
    createdAt: new Date().toISOString()
  };

  // Email is editable from the account screen, but an address only counts
  // once it has been verified. Changing it clears the flag, so a verified
  // badge can never sit on an address the user has not proved they own.
  // Saving the same address back keeps whatever flag it already had.
  if (updates.email !== undefined) {
    const requested = updates.email === null ? null : String(updates.email).trim().toLowerCase();
    if (requested !== ((existing as any).email || null)) {
      (updates as any).emailVerifiedAt = null;
    }
    (updates as any).email = requested;
  }

  // The avatar is a saved URL. Blank clears it and the UI falls back to
  // initials; account settings lets the user pick a DiceBear style instead.
  if ((updates as any).avatarUrl !== undefined) {
    const requested = String((updates as any).avatarUrl || "")
      .trim()
      .slice(0, 512);
    if (requested && !/^(https?:\/\/|\/)/i.test(requested)) {
      throw new Error("Enter an image URL that starts with http(s)://");
    }
    (updates as any).avatarUrl = requested;
  }

  const updated: UserProfile = { ...existing, ...updates };
  if (updates.username !== undefined && updates.username !== existing.username) {
    throw new Error("Your username is permanent because it is also your invite code.");
  }
  const drizzleDb = requireDatabase("save your account changes");
  try {
    await drizzleDb
      .update(schema.users)
      .set({
        username: updated.username,
        password: updated.password || "",
        // Only the verified path writes these, so a profile save can never
        // smuggle in an unverified address and present it as usable.
        ...((updated as any).email !== undefined ? { email: (updated as any).email } : {}),
        ...((updated as any).emailVerifiedAt !== undefined
          ? { emailVerifiedAt: (updated as any).emailVerifiedAt }
          : {}),
        avatarUrl: updated.avatarUrl || "",
        operator: updated.operator,
        points: updated.points,
        withdrawnCash: updated.withdrawnCash,
        totalDeposits: updated.totalDeposits,
        aiIncome: updated.aiIncome,
        invitesCount: updated.invitesCount,
        referralRewardsEarned: updated.referralRewardsEarned,
        locked: updated.locked,
        usdtAddress: updated.usdtAddress,
        lastCheckinDate: updated.lastCheckinDate,
        checkinStreak: updated.checkinStreak,
        redeemedGiftCodes: updated.redeemedGiftCodes
      })
      .where(eq(schema.users.phone, phone));
  } catch (err) {
    throw databaseFailure("save your account changes", err);
  }

  return updated;
}

/**
 * Lightweight check-in history: returns only platform-day keys and the total
 * credited amount per day for daily_checkin_bonus ledger rows. Unlike
 * getUserTransactions (which returns every transaction type, including
 * deposit/withdrawal metadata) this stays cheap even for users with long
 * histories, which is exactly what the streak calendar needs.
 */
export async function getCheckinHistory(phone: string): Promise<{ days: string[]; ledger: Record<string, number> }> {
  const days: string[] = [];
  const ledger: Record<string, number> = {};
  const drizzleDb = getDb();
  if (drizzleDb) {
    try {
      const rows: any[] = await drizzleDb
        .select({ timestamp: schema.transactions.timestamp, amount: schema.transactions.amount })
        .from(schema.transactions)
        .where(
          and(
            eq(schema.transactions.userId, phone),
            eq(schema.transactions.type, "daily_checkin_bonus"),
            inArray(schema.transactions.status, ["SUCCESSFUL", "COMPLETED", "successful", "completed"])
          )
        );
      for (const tx of rows) {
        const key = getPlatformDateKey(new Date(new Date(tx.timestamp).getTime()));
        days.push(key);
        ledger[key] = (ledger[key] || 0) + (Number(tx.amount) || 0);
      }
    } catch (err) {
      console.warn("[Database] getCheckinHistory error:", err);
    }
  }
  return { days, ledger };
}

export async function getUserTransactions(phone: string): Promise<any[]> {
  let list: any[] = [];
  const drizzleDb = getDb();
  if (drizzleDb) {
    try {
      list = await drizzleDb.select().from(schema.transactions).where(eq(schema.transactions.userId, phone));
    } catch (err) {
      console.warn("[Database] getUserTransactions error:", err);
    }
  }
  // Admin balance adjustments are audit-only: the ledger row exists for
  // admins, but users must never see it in their history.
  return list
    .filter((tx) => tx.type !== "admin_adjustment")
    .sort((a, b) => {
      const tA = new Date(a.timestamp || a.createdAt || a.date || 0).getTime();
      const tB = new Date(b.timestamp || b.createdAt || b.date || 0).getTime();
      return tB - tA; // Newest first
    });
}

export function getConfiguredWithdrawMode(config: SiteConfig): "automatic" | "manual" {
  // The existing auto-payout switch is the selector. The admin UI keeps the
  // manual switch mutually exclusive with it, so no extra mode field is
  // required.
  return config.allowAutoWithdraw === false ? "manual" : "automatic";
}

export function getMinimumDepositAmount(config: SiteConfig): number {
  const configured = Number(config.minimumDeposit);
  return Number.isFinite(configured) && configured > 0 ? Math.floor(configured) : 20_000;
}

function getConfiguredMaximum(value: unknown, fallback: number): number {
  if (value === undefined || value === null || value === "") return fallback;
  const configured = Number(value);
  if (!Number.isFinite(configured) || configured <= 0) return 0;
  return Math.floor(configured);
}

export function getMaximumDepositAmount(config: SiteConfig): number {
  // A zero value means no maximum. Deposits had no upper bound before this
  // setting existed, so the backwards-compatible default is unlimited.
  return getConfiguredMaximum(config.maximumDeposit, 0);
}

export function getMinimumWithdrawalAmount(config: SiteConfig): number {
  const configured = Number(config.minimumWithdrawal);
  return Number.isFinite(configured) && configured > 0 ? Math.floor(configured) : 0;
}

export function getMaximumWithdrawalAmount(config: SiteConfig): number {
  // Preserve the existing five-million-UGX UI ceiling unless an administrator
  // explicitly changes it. Setting zero clears the ceiling.
  return getConfiguredMaximum(config.maximumWithdrawal, 5_000_000);
}

function usdtLabel(ugxAmount: number, usdtRate?: number): string {
  const rate = Number(usdtRate) > 0 ? Number(usdtRate) : 3700;
  return `≈ $${(Number(ugxAmount) / rate).toFixed(2)} USDT`;
}

export async function requestCashout(
  phone: string,
  amount: number,
  paymentMethodOrTransId?: string,
  mode?: string,
  withdrawPhone?: string,
  operator?: string,
  extraMetadata?: any
): Promise<any> {
  const siteConfig = await getSiteConfig();
  const minimumWithdrawal = getMinimumWithdrawalAmount(siteConfig);
  const maximumWithdrawal = getMaximumWithdrawalAmount(siteConfig);
  if (!Number.isFinite(amount) || amount < minimumWithdrawal) {
    throw new Error(`Minimum withdrawal is UGX ${minimumWithdrawal.toLocaleString()}.`);
  }
  if (maximumWithdrawal > 0 && amount > maximumWithdrawal) {
    throw new Error(`Maximum withdrawal is UGX ${maximumWithdrawal.toLocaleString()}.`);
  }
  const currentWithdrawMode = mode === "automatic" || mode === "manual" ? mode : getConfiguredWithdrawMode(siteConfig);
  const withdrawFeePercent = Number(siteConfig.withdrawFee ?? 0);
  const feeAmount =
    extraMetadata?.feeAmount !== undefined
      ? Number(extraMetadata.feeAmount)
      : Math.max(0, Math.floor(amount * (withdrawFeePercent / 100)));
  const payoutAmount =
    extraMetadata?.payoutAmount !== undefined ? Number(extraMetadata.payoutAmount) : Math.max(0, amount - feeAmount);
  const txId = paymentMethodOrTransId || createTransactionId("WDR");
  const timestamp = new Date().toISOString();
  const paymentMethod = operator || "MTN";
  const metadata = {
    requestedAmount: amount,
    feePercent: withdrawFeePercent,
    feeAmount,
    payoutAmount,
    ...extraMetadata
  };
  const drizzleDb = requireDatabase("record the withdrawal request");

  // Reserve points and create the pending transaction atomically. This keeps
  // the wallet and transaction ledger consistent under retries/concurrency.
  await drizzleDb.transaction(async (tx) => {
    const rows = await tx.select().from(schema.users).where(eq(schema.users.phone, phone)).limit(1).for("update");
    const user = rows[0];
    if (!user) throw new Error("User not found");
    if (Number(user.points || 0) < amount) {
      throw new Error(`Insufficient balance. Available: UGX ${Number(user.points || 0).toLocaleString()}.`);
    }

    await tx
      .update(schema.users)
      .set({ points: sql`${schema.users.points} - ${amount}` })
      .where(eq(schema.users.phone, phone));

    await tx.insert(schema.transactions).values({
      id: txId,
      userId: phone,
      type: "withdrawal",
      amount,
      currency: "UGX",
      status: "PENDING",
      paymentMethod,
      phone: withdrawPhone || phone,
      usdtAddress: operator === "USDT" ? withdrawPhone || "" : "",
      operator: operator || "",
      mode: currentWithdrawMode,
      metadata,
      // Deterministic payout key. A retry of the same withdrawal reuses the same
      // txId, so the unique index on (type, provider_reference) makes a replayed
      // payout impossible to settle twice even if the webhook races itself.
      providerReference: `WR-${txId}`,
      timestamp
    });
  });

  const updatedProfile = await getUserProfile(phone);
  if (!updatedProfile) throw new Error("Withdrawal was recorded, but the account could not be reloaded.");

  const isAutomatic = currentWithdrawMode === "automatic";
  const isUsdt = operator === "USDT";
  const usdtRate = Number(siteConfig.usdtRate) > 0 ? Number(siteConfig.usdtRate) : 3700;
  const requestedLabel = isUsdt
    ? `${usdtLabel(payoutAmount, usdtRate)} (UGX ${amount.toLocaleString()} requested)`
    : `UGX ${amount.toLocaleString()}`;
  await createNotification(
    phone,
    "Withdrawal Submitted",
    isAutomatic
      ? `Your withdrawal request of UGX ${amount.toLocaleString()} (${paymentMethod}) was received and is pending confirmation.`
      : `Your withdrawal request of ${requestedLabel} (${paymentMethod}) was received and is pending approval.`,
    "withdraw"
  );
  return {
    id: txId,
    userId: phone,
    type: "withdrawal",
    amount,
    currency: "UGX",
    status: "PENDING",
    paymentMethod,
    phone: withdrawPhone || phone,
    usdtAddress: operator === "USDT" ? withdrawPhone || "" : "",
    operator: operator || "",
    mode: currentWithdrawMode,
    metadata,
    timestamp,
    profile: updatedProfile
  };
}

export async function getReferreeStatsList(phoneOrCode: string): Promise<ReferralStat[]> {
  const drizzleDb = getDb();
  if (!drizzleDb) return [];

  const userRows = await drizzleDb.select().from(schema.users).where(eq(schema.users.phone, phoneOrCode));
  if (userRows.length === 0) {
    const userRowsCode = await drizzleDb.select().from(schema.users).where(eq(schema.users.inviteCode, phoneOrCode));
    if (userRowsCode.length === 0) return [];
    phoneOrCode = userRowsCode[0].phone;
  }

  const user = (await drizzleDb.select().from(schema.users).where(eq(schema.users.phone, phoneOrCode)))[0];
  const descendants: Array<{ user: typeof user; level: number }> = [];
  let frontier = [user];
  const visited = new Set<string>([user.phone]);
  for (let level = 1; level <= 4; level += 1) {
    const parentReferences = Array.from(
      new Set(frontier.flatMap((parent) => [parent.phone, parent.inviteCode].filter(Boolean) as string[]))
    );
    if (parentReferences.length === 0) break;
    const normalizedReferences = parentReferences.map((reference) => reference.toUpperCase());
    const referenceList = sql.join(
      normalizedReferences.map((reference) => sql`${reference}`),
      sql`, `
    );
    const nextLevelRows = await drizzleDb
      .select()
      .from(schema.users)
      .where(sql`upper(trim(${schema.users.referredByCode})) in (${referenceList})`);
    const nextLevel = nextLevelRows.filter((candidate) => !visited.has(candidate.phone));
    for (const candidate of nextLevel) {
      visited.add(candidate.phone);
      descendants.push({ user: candidate, level });
    }
    frontier = nextLevel;
    if (frontier.length === 0) break;
  }

  // Referral reporting must show income that was actually credited, not a
  // multiple of the referred user's spend. Purchase referral payouts are
  // ledgered with their source user and level; the signup bonus uses the
  // referred user's phone as the legacy itemId.
  const incomeByUser = new Map<string, number>();
  let ledgerTotal = 0;
  const descendantByPhone = new Map(descendants.map((entry) => [entry.user.phone.toUpperCase(), entry]));
  const referralTransactions = await drizzleDb
    .select()
    .from(schema.transactions)
    .where(eq(schema.transactions.userId, user.phone));
  for (const transaction of referralTransactions) {
    const canon = canonicalTypeOf(String(transaction.type), transaction.metadata) as string;
    if (
      !["referral_signup_bonus", "referral_level_income"].includes(canon) ||
      !["SUCCESSFUL", "COMPLETED"].includes(String(transaction.status).toUpperCase())
    )
      continue;
    const metadata = readJsonRecord(transaction.metadata);
    const sourceUserPhone = String(metadata.sourceUserPhone || transaction.itemId || "").trim();
    const source = descendantByPhone.get(sourceUserPhone.toUpperCase());
    if (!source) continue;
    const amount = Number(transaction.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    incomeByUser.set(source.user.phone, (incomeByUser.get(source.user.phone) || 0) + amount);
    ledgerTotal += amount;
  }

  // Older purchase payouts updated referralRewardsEarned but were not written
  // to the transaction ledger. Keep those already-collected funds visible and
  // avoid replacing them with the referred user's full purchase amount.
  const actualReferralIncome = Math.max(0, Number(user.referralRewardsEarned || 0));
  const legacyUnallocated = Math.max(0, actualReferralIncome - ledgerTotal);
  if (legacyUnallocated > 0) {
    const fallbackRecipient = descendants.find((entry) => entry.level === 1) || descendants[0];
    if (fallbackRecipient) {
      incomeByUser.set(
        fallbackRecipient.user.phone,
        (incomeByUser.get(fallbackRecipient.user.phone) || 0) + legacyUnallocated
      );
    }
  }

  const stats: ReferralStat[] = [];
  for (const { user: candidate, level } of descendants) {
    stats.push({
      phone: candidate.phone,
      username: candidate.username || "",
      level,
      joinedDate: candidate.createdAt || "",
      rewardAmount: incomeByUser.get(candidate.phone) || 0,
      activeProductsCount: 0
    });
  }
  return stats;
}

export async function getChatMessages(roomId: string = "global"): Promise<ChatMessage[]> {
  const drizzleDb = getDb();
  if (drizzleDb) {
    try {
      const rows = await drizzleDb
        .select()
        .from(schema.chatMessages)
        .where(eq(schema.chatMessages.roomId, roomId))
        .orderBy(asc(schema.chatMessages.timestamp))
        .limit(500);
      if (rows.length > 0) {
        return rows.map((r) => ({
          id: r.id,
          roomId: r.roomId,
          sender: r.sender,
          senderName: r.senderName,
          text: r.text,
          image: r.image || undefined,
          timestamp: r.timestamp
        }));
      }
    } catch (err) {
      console.warn("[Database] getChatMessages error:", err);
    }
  }
  return [];
}

export async function sendChatMessage(
  roomIdOrMsg: any,
  sender?: string,
  senderName?: string,
  text?: string,
  image?: string
): Promise<ChatMessage> {
  let msg: ChatMessage;
  if (typeof roomIdOrMsg === "object" && roomIdOrMsg !== null) {
    msg = {
      id: "msg_" + crypto.randomBytes(8).toString("hex"),
      roomId: roomIdOrMsg.roomId || "global",
      sender: roomIdOrMsg.sender,
      senderName: roomIdOrMsg.senderName,
      text: roomIdOrMsg.text || "",
      image: roomIdOrMsg.image,
      timestamp: new Date().toISOString()
    };
  } else {
    msg = {
      id: "msg_" + crypto.randomBytes(8).toString("hex"),
      roomId: roomIdOrMsg || "global",
      sender: sender || "",
      senderName: senderName || "",
      text: text || "",
      image,
      timestamp: new Date().toISOString()
    };
  }

  const drizzleDb = getDb();
  if (drizzleDb) {
    try {
      await drizzleDb.insert(schema.chatMessages).values({
        id: msg.id,
        roomId: msg.roomId,
        sender: msg.sender,
        senderName: msg.senderName,
        text: msg.text,
        image: msg.image || null,
        timestamp: msg.timestamp
      });
    } catch (err) {
      console.warn("[Database] sendChatMessage error:", err);
    }
  }

  return msg;
}

export async function fetchSystemDashboardStats() {
  const drizzleDb = requireDatabase("load dashboard statistics");
  try {
    const [userCount, depositTotals, withdrawalTotals] = await Promise.all([
      drizzleDb.select({ count: sql<number>`count(*)` }).from(schema.users),
      drizzleDb
        .select({ total: sql<number>`coalesce(sum(amount), 0)` })
        .from(schema.transactions)
        .where(sql`type = 'deposit' and upper(status) in ('SUCCESSFUL', 'COMPLETED')`),
      drizzleDb
        .select({ total: sql<number>`coalesce(sum(amount), 0)` })
        .from(schema.transactions)
        .where(sql`type = 'withdrawal' and upper(status) in ('SUCCESSFUL', 'COMPLETED')`)
    ]);

    return {
      totalUsers: Number(userCount[0]?.count || 0),
      totalDeposits: Number(depositTotals[0]?.total || 0),
      totalWithdrawals: Number(withdrawalTotals[0]?.total || 0),
      onlineUsers: 0
    };
  } catch (err) {
    throw databaseFailure("load dashboard statistics", err);
  }
}

export async function createNotification(
  phone: string,
  title: string,
  message: string,
  category: string = "system",
  amount?: number,
  metadata?: Record<string, unknown>
) {
  const notif: NotificationItem = {
    id: "notif_" + crypto.randomBytes(8).toString("hex"),
    userId: phone,
    title,
    message,
    category,
    timestamp: new Date().toISOString()
  };
  if (amount !== undefined) notif.amount = amount;
  if (metadata) notif.metadata = metadata;

  const drizzleDb = getDb();
  if (drizzleDb) {
    try {
      await drizzleDb.insert(schema.notifications).values({
        id: notif.id,
        userId: notif.userId,
        title: notif.title,
        message: notif.message,
        category: notif.category,
        amount: notif.amount ?? 0,
        metadata: notif.metadata || null,
        timestamp: notif.timestamp
      });
    } catch (err) {
      console.warn("[Database] createNotification error:", err);
    }
  }
  return notif;
}

export async function getUserNotifications(phone: string): Promise<NotificationItem[]> {
  const drizzleDb = getDb();
  if (drizzleDb) {
    const notifs = await drizzleDb
      .select()
      .from(schema.notifications)
      .where(eq(schema.notifications.userId, phone))
      .orderBy(desc(schema.notifications.timestamp));
    const ancs = await drizzleDb.select().from(schema.announcements).orderBy(desc(schema.announcements.createdAt));

    const directLogs = notifs.map((n) => ({
      id: n.id,
      userId: n.userId,
      title: n.title,
      message: n.message,
      category: n.category,
      amount: n.amount || undefined,
      metadata: n.metadata || undefined,
      timestamp: n.timestamp,
      read: false
    }));

    const announcementsList = ancs.map((anc) => ({
      id: anc.id,
      userId: phone,
      title: anc.title,
      message: anc.message,
      category: anc.category || "news",
      timestamp: anc.createdAt || new Date().toISOString(),
      read: false,
      metadata: {
        tag: anc.tag || "ANNOUNCEMENT",
        imageUrl: anc.imageUrl,
        link: anc.readMoreLink,
        alertUsers: true
      }
    }));

    const combined = [...directLogs, ...announcementsList];
    return combined.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }
  return [];
}

export async function processDeposit(
  phone: string,
  amount: number,
  operator?: string,
  depositPhone?: string
): Promise<UserProfile> {
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Deposit amount must be greater than zero.");
  const siteConfig = await getSiteConfig();
  const minimumDeposit = getMinimumDepositAmount(siteConfig);
  const maximumDeposit = getMaximumDepositAmount(siteConfig);
  if (amount < minimumDeposit) {
    throw new Error(`Minimum deposit is UGX ${minimumDeposit.toLocaleString()}.`);
  }
  if (maximumDeposit > 0 && amount > maximumDeposit) {
    throw new Error(`Maximum deposit is UGX ${maximumDeposit.toLocaleString()}.`);
  }
  const user = await getUserProfile(phone);
  if (!user) throw new Error("The account for this deposit could not be found.");
  const transactionId = createTransactionId("DEP");

  // Direct/legacy deposits still go through the same ledger-first settlement
  // path as gateway webhooks. There is deliberately no read-modify-write of
  // the user row here: concurrent requests must be serialized by MySQL.
  await saveTransaction({
    id: transactionId,
    userId: phone,
    type: "deposit",
    amount,
    currency: "UGX",
    status: "SUCCESSFUL",
    paymentMethod: operator || "MTN",
    phone: depositPhone || phone,
    operator: operator || "",
    mode: "direct",
    timestamp: new Date().toISOString()
  });

  return completeSuccessfulDeposit(phone, amount, depositPhone, operator, transactionId);
}

export async function saveTransaction(
  txOrId: any,
  phone?: string,
  amount?: number,
  type?: string,
  depositPhone?: string,
  operator?: string,
  itemId?: string,
  mode?: string
) {
  let tx: any;
  if (typeof txOrId === "object" && txOrId !== null) {
    tx = txOrId;
    // Canonicalize legacy types on write (full migration, no users: always canonical)
    try {
      const { canonicalTypeOf } = await import("../utils/transactionMeta");
      tx.type = canonicalTypeOf(String(tx.type || "deposit"), tx.metadata) as string;
    } catch {}
  } else {
    let canonType = String(type || "deposit");
    try {
      const { canonicalTypeOf: c } = await import("../utils/transactionMeta");
      canonType = c(canonType, undefined) as string;
      if (!canonType || typeof canonType !== "string") canonType = "deposit";
    } catch {}
    tx = {
      id: txOrId,
      userId: phone || "",
      type: canonType,
      amount: amount || 0,
      currency: "UGX",
      status: "pending",
      paymentMethod: operator || "MTN",
      phone: depositPhone || phone || "",
      itemId: itemId || "",
      mode: mode || "online",
      externalReference: canonType === "deposit" ? normalizeExternalReference(txOrId) : null,
      timestamp: new Date().toISOString()
    };
  }

  const drizzleDb = requireDatabase("save the transaction");
  try {
    await drizzleDb.insert(schema.transactions).values({
      id: tx.id,
      userId: tx.userId,
      type: tx.type,
      amount: tx.amount,
      currency: tx.currency || "UGX",
      status: tx.status || "pending",
      paymentMethod: tx.paymentMethod || "",
      phone: tx.phone || "",
      usdtAddress: tx.usdtAddress || "",
      itemId: tx.itemId || "",
      operator: tx.operator || "",
      mode: tx.mode || "",
      metadata: tx.metadata || null,
      externalReference:
        normalizeExternalReference(tx.externalReference || (tx.type === "deposit" ? tx.id : "")) || null,
      balanceAppliedAt: tx.balanceAppliedAt || null,
      timestamp: tx.timestamp || new Date().toISOString()
    });
  } catch (err) {
    throw databaseFailure("save the transaction", err);
  }
}

export async function getTransaction(txId: string) {
  const drizzleDb = requireDatabase("load the transaction");
  try {
    const rows = await drizzleDb.select().from(schema.transactions).where(eq(schema.transactions.id, txId)).limit(1);
    return rows[0] || null;
  } catch (err) {
    throw databaseFailure("load the transaction", err);
  }
}

export async function getTransactionByExternalReference(reference: string, operator?: string) {
  const normalizedReference = normalizeExternalReference(reference);
  if (!normalizedReference) return null;
  const drizzleDb = requireDatabase("find the external transaction reference");
  try {
    const referenceMatch = or(
      eq(schema.transactions.externalReference, normalizedReference),
      sql`UPPER(TRIM(JSON_UNQUOTE(JSON_EXTRACT(${schema.transactions.metadata}, '$.externalReference')))) = ${normalizedReference}`
    );
    const lookup = operator
      ? or(
          sql`UPPER(${schema.transactions.id}) = ${normalizedReference}`,
          and(sql`UPPER(${schema.transactions.operator}) = ${normalizeExternalReference(operator)}`, referenceMatch)
        )
      : or(sql`UPPER(${schema.transactions.id}) = ${normalizedReference}`, referenceMatch);
    const rows = await drizzleDb.select().from(schema.transactions).where(lookup).limit(1);
    return rows[0] || null;
  } catch (err) {
    throw databaseFailure("find the external transaction reference", err);
  }
}

export async function completeSuccessfulDeposit(
  userIdOrTxId: string,
  amount?: number,
  phone?: string,
  operator?: string,
  transId?: string
): Promise<UserProfile> {
  const transactionId = transId || userIdOrTxId;
  const drizzleDb = requireDatabase("settle the deposit");
  let settled = false;

  try {
    await drizzleDb.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(schema.transactions)
        .where(eq(schema.transactions.id, transactionId))
        .limit(1)
        .for("update");
      const transaction = rows[0];
      if (!transaction)
        throw new DepositSettlementError("Payment transaction was not found. It may not have been recorded yet.");
      if (transaction.type !== "deposit") throw new DepositSettlementError("The transaction is not a deposit.");
      if (String(transaction.status).toUpperCase() === "FAILED")
        throw new DepositSettlementError("This deposit was already rejected.");

      // balanceAppliedAt is the idempotency key. A webhook, status poll, or
      // admin click can safely repeat this function without double-crediting.
      if (!transaction.balanceAppliedAt) {
        const paymentReference = normalizeExternalReference(
          transaction.externalReference || readJsonRecord(transaction.metadata).externalReference || transaction.id
        );
        const paymentOperator = normalizeExternalReference(transaction.operator);
        if (paymentReference) {
          const duplicateReferenceRows = await tx
            .select({ id: schema.transactions.id })
            .from(schema.transactions)
            .where(
              and(
                ne(schema.transactions.id, transaction.id),
                or(
                  sql`UPPER(${schema.transactions.id}) = ${paymentReference}`,
                  and(
                    sql`UPPER(${schema.transactions.operator}) = ${paymentOperator}`,
                    or(
                      eq(schema.transactions.externalReference, paymentReference),
                      sql`UPPER(TRIM(JSON_UNQUOTE(JSON_EXTRACT(${schema.transactions.metadata}, '$.externalReference')))) = ${paymentReference}`
                    )
                  )
                )
              )
            )
            .limit(1);
          if (duplicateReferenceRows.length) {
            throw new DepositSettlementError(
              "This payment reference is attached to another transaction and cannot be credited again."
            );
          }
        }

        const userRows = await tx
          .select()
          .from(schema.users)
          .where(eq(schema.users.phone, transaction.userId))
          .limit(1)
          .for("update");
        const user = userRows[0];
        if (!user) throw new DepositSettlementError("The account for this deposit no longer exists.");

        await tx
          .update(schema.users)
          .set({
            points: sql`${schema.users.points} + ${transaction.amount}`,
            totalDeposits: sql`${schema.users.totalDeposits} + ${transaction.amount}`
          })
          .where(eq(schema.users.phone, user.phone));

        await tx
          .update(schema.transactions)
          .set({
            status: "SUCCESSFUL",
            balanceAppliedAt: new Date().toISOString()
          })
          .where(and(eq(schema.transactions.id, transaction.id), isNull(schema.transactions.balanceAppliedAt)));
        settled = true;
      } else if (String(transaction.status).toUpperCase() !== "SUCCESSFUL") {
        await tx
          .update(schema.transactions)
          .set({ status: "SUCCESSFUL" })
          .where(eq(schema.transactions.id, transaction.id));
        settled = true;
      }
    });
  } catch (err: any) {
    if (err instanceof DatabaseOperationError || err instanceof DepositSettlementError) throw err;
    throw databaseFailure("settle the deposit", err);
  }

  const settledTransaction = await getTransaction(transactionId);
  const settledUser = await getUserProfile(settledTransaction?.userId || userIdOrTxId);
  if (!settledUser) throw new Error("Deposit was settled, but the account could not be reloaded.");
  if (settled && settledTransaction) {
    const settledAmount = Number(settledTransaction.amount);
    const isUsdtDeposit = String((settledTransaction as any).operator || "").toUpperCase() === "USDT";
    const depConfig = isUsdtDeposit ? await getSiteConfig().catch(() => null) : null;
    const depositLabel = isUsdtDeposit
      ? `${usdtLabel(settledAmount, Number((depConfig as any)?.usdtRate) || 3700)} (UGX ${settledAmount.toLocaleString()})`
      : `UGX ${settledAmount.toLocaleString()}`;
    await createNotification(
      settledTransaction.userId,
      "Deposit Successful",
      `Your deposit of ${depositLabel} has been confirmed and credited to your balance. Reference: ${transactionId}.`,
      "deposit",
      settledAmount
    );
    await sendChatMessage({
      roomId: "shared",
      sender: "system",
      senderName: "SYSTEM BROADCAST",
      text: `User ${settledTransaction.userId.slice(0, 4)}*** topped up ${depositLabel}!`
    });
  }
  return settledUser;
}

export async function completeSuccessfulWithdrawal(txId: string): Promise<any> {
  const drizzleDb = requireDatabase("settle the withdrawal");
  let settled = false;
  let userId = "";
  let settledPayoutAmount = 0;

  await drizzleDb.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(schema.transactions)
      .where(eq(schema.transactions.id, txId))
      .limit(1)
      .for("update");
    const transaction = rows[0];
    if (!transaction) throw new Error("Transaction not found.");

    const currentStatus = String(transaction.status || "").toUpperCase();
    userId = transaction.userId;
    if (currentStatus === "SUCCESSFUL" || currentStatus === "COMPLETED") return;
    if (currentStatus === "FAILED" || currentStatus === "REJECTED") {
      throw new Error("This withdrawal was already rejected.");
    }
    if (transaction.type !== "withdrawal") {
      throw new Error("The transaction is not a withdrawal.");
    }

    const metadata = readJsonRecord(transaction.metadata);
    const payoutAmount = Math.max(0, Number(metadata.payoutAmount ?? transaction.amount));
    settledPayoutAmount = payoutAmount;
    const userRows = await tx
      .select()
      .from(schema.users)
      .where(eq(schema.users.phone, transaction.userId))
      .limit(1)
      .for("update");
    if (!userRows[0]) throw new Error("The account for this withdrawal no longer exists.");
    await tx
      .update(schema.users)
      .set({ withdrawnCash: sql`${schema.users.withdrawnCash} + ${payoutAmount}` })
      .where(eq(schema.users.phone, transaction.userId));
    // Record the provider's own payout id if it sent one, but never overwrite
    // the deterministic WR-<txId> anchor: the unique index on
    // (type, provider_reference) dedupes on it, so it must stay stable for the
    // life of the row.
    const providerRef = normalizeExternalReference(
      metadata.providerReference || metadata.provider_reference || metadata.trans_id || ""
    );
    if (providerRef) {
      await tx
        .update(schema.transactions)
        .set({ providerReference: sql`COALESCE(NULLIF(${schema.transactions.providerReference}, ''), ${providerRef})` })
        .where(
          and(
            eq(schema.transactions.id, txId),
            sql`(${schema.transactions.providerReference} IS NULL OR ${schema.transactions.providerReference} = '')`
          )
        );
    }
    await tx.update(schema.transactions).set({ status: "SUCCESSFUL" }).where(eq(schema.transactions.id, txId));
    settled = true;
  });

  const profile = await getUserProfile(userId);
  if (settled && profile) {
    const settledTx = await getTransaction(txId);
    const isUsdtSettle = String((settledTx as any)?.operator || "").toUpperCase() === "USDT";
    const settleConfig = isUsdtSettle ? await getSiteConfig().catch(() => null) : null;
    const settledLabel = isUsdtSettle
      ? `${usdtLabel(settledPayoutAmount, Number((settleConfig as any)?.usdtRate) || 3700)}`
      : `UGX ${settledPayoutAmount.toLocaleString()}`;
    await createNotification(
      userId,
      "Withdrawal Approved",
      `Your withdrawal request has been approved and ${settledLabel} is marked as settled. Reference: ${txId}.`,
      "withdraw",
      settledPayoutAmount
    );
    await sendChatMessage({
      roomId: "shared",
      sender: "system",
      senderName: "SYSTEM BROADCAST",
      text: `User ${userId.slice(0, 4)}*** received ${settledLabel}!`
    });
  }
  return { status: "SUCCESSFUL", profile };
}

export async function completeFailedTransaction(txId: string) {
  const drizzleDb = requireDatabase("reject the transaction");
  let refunded = false;
  let userId = "";
  let transactionAmount = 0;
  let transactionType = "";

  await drizzleDb.transaction(async (dbTx) => {
    const rows = await dbTx
      .select()
      .from(schema.transactions)
      .where(eq(schema.transactions.id, txId))
      .limit(1)
      .for("update");
    const transaction = rows[0];
    if (!transaction) throw new Error("Transaction not found.");

    const currentStatus = String(transaction.status || "").toUpperCase();
    userId = transaction.userId;
    transactionAmount = Number(transaction.amount || 0);
    transactionType = String(transaction.type || "").toLowerCase();
    if (currentStatus === "FAILED" || currentStatus === "REJECTED") return;
    if (currentStatus === "SUCCESSFUL" || currentStatus === "COMPLETED") {
      throw new Error("This transaction was already completed.");
    }

    if (transaction.type === "withdrawal") {
      const metadata =
        transaction.metadata && typeof transaction.metadata === "object"
          ? (transaction.metadata as Record<string, any>)
          : {};
      const refundAmount = Number(metadata.requestedAmount ?? transaction.amount);
      const userRows = await dbTx
        .select()
        .from(schema.users)
        .where(eq(schema.users.phone, transaction.userId))
        .limit(1)
        .for("update");
      if (!userRows[0]) throw new Error("The account for this withdrawal no longer exists.");
      await dbTx
        .update(schema.users)
        .set({ points: sql`${schema.users.points} + ${refundAmount}` })
        .where(eq(schema.users.phone, transaction.userId));
      refunded = true;
    }
    await dbTx.update(schema.transactions).set({ status: "FAILED" }).where(eq(schema.transactions.id, txId));
  });

  if (refunded) {
    await createNotification(
      userId,
      "Withdrawal Failed",
      `Your withdrawal of UGX ${transactionAmount.toLocaleString()} could not be completed. The requested amount has been returned to your balance. Reference: ${txId}.`,
      "withdraw",
      transactionAmount
    );
  } else if (transactionType === "deposit") {
    await createNotification(
      userId,
      "Deposit Failed",
      `Your deposit of UGX ${transactionAmount.toLocaleString()} could not be confirmed. Reference: ${txId}.`,
      "deposit",
      transactionAmount
    );
  }
  return { status: "FAILED" };
}

export async function flushDatabase(): Promise<{ success: boolean; deletedCount: number }> {
  const drizzleDb = getDb();
  if (!drizzleDb) throw new Error("Database not connected");
  const tables = [
    schema.notifications,
    schema.chatMessages,
    schema.transactions,
    schema.giftCodes,
    schema.announcements,
    schema.users
  ];
  let deletedCount = 0;
  for (const table of tables) {
    const rows = await drizzleDb.select().from(table);
    deletedCount += rows.length;
    await drizzleDb.delete(table);
  }
  await seedDatabaseIfEmpty();
  return { success: true, deletedCount };
}

export async function adminGetAllUsers(): Promise<UserProfile[]> {
  let list: UserProfile[] = [];
  const drizzleDb = getDb();
  if (drizzleDb) {
    try {
      const rows = await drizzleDb.select().from(schema.users);
      if (rows.length > 0) {
        list = rows.map((u) => ({
          phone: u.phone,
          username: u.username,
          email: u.email || null,
          avatarUrl: u.avatarUrl || "",
          inviteCode: u.inviteCode,
          referredByCode: u.referredByCode || "",
          operator: u.operator || "MTN",
          points: u.points,
          withdrawnCash: u.withdrawnCash,
          totalDeposits: u.totalDeposits,
          aiIncome: u.aiIncome,
          invitesCount: u.invitesCount,
          referralRewardsEarned: u.referralRewardsEarned,
          locked: u.locked,
          usdtAddress: u.usdtAddress || "",
          lastCheckinDate: u.lastCheckinDate || "",
          checkinStreak: u.checkinStreak,
          redeemedGiftCodes: readJsonStringArray(u.redeemedGiftCodes),
          stakedTotal: Number((u as any).stakedTotal || 0),
          winningsTotal: Number((u as any).winningsTotal || 0),
          taxWithheldTotal: Number((u as any).taxWithheldTotal || 0),
          createdAt: u.createdAt
        }));
      }
    } catch (err) {
      console.warn("[Database] adminGetAllUsers error:", err);
    }
  }

  return list;
}

export async function adminOverridePassword(phone: string, newPass: string) {
  return await updateUserProfile(phone, { password: newPass });
}

export async function adminGetAllTransactions(): Promise<any[]> {
  let list: any[] = [];
  const drizzleDb = getDb();
  if (drizzleDb) {
    try {
      list = await drizzleDb.select().from(schema.transactions);
    } catch (err) {
      console.warn("[Database] adminGetAllTransactions error:", err);
    }
  }
  return list.sort((a, b) => {
    const tA = new Date(a.timestamp || a.createdAt || a.date || 0).getTime();
    const tB = new Date(b.timestamp || b.createdAt || b.date || 0).getTime();
    return tB - tA; // Newest first
  });
}

export async function adminUpdateTransactionStatus(txId: string, status: string) {
  const normalizedStatus = String(status || "").toUpperCase();
  if (!["PENDING", "SUCCESSFUL", "COMPLETED", "FAILED"].includes(normalizedStatus)) {
    throw new Error("Unsupported transaction status.");
  }
  const transaction = await getTransaction(txId);
  if (!transaction) throw new Error("Transaction was not found.");

  const isWithdrawal = transaction.type === "withdrawal";
  const isAutomaticWithdrawal = isWithdrawal && String(transaction.mode || "").toLowerCase() === "automatic";
  if (isAutomaticWithdrawal && normalizedStatus !== "PENDING") {
    throw new Error("This withdrawal is settled only by the payment-provider webhook.");
  }

  if (normalizedStatus === "SUCCESSFUL" || normalizedStatus === "COMPLETED") {
    if (transaction.type === "deposit") {
      await completeSuccessfulDeposit(
        transaction.userId,
        transaction.amount,
        transaction.phone || undefined,
        transaction.operator || undefined,
        transaction.id
      );
      return { status: "SUCCESSFUL" };
    }
    if (isWithdrawal) return await completeSuccessfulWithdrawal(txId);
    throw new Error("Only deposits and withdrawals can be settled from the transaction table.");
  }

  if (normalizedStatus === "FAILED") {
    return await completeFailedTransaction(txId);
  }

  const drizzleDb = requireDatabase("update the transaction status");
  try {
    await drizzleDb.update(schema.transactions).set({ status: "PENDING" }).where(eq(schema.transactions.id, txId));
    return { status: "PENDING" };
  } catch (err) {
    throw databaseFailure("update the transaction status", err);
  }
}

export async function adminCreateGiftCode(
  code: string,
  amount: number,
  maxRedemptions: number = 1,
  expiryDate?: string
) {
  const gift = {
    id: "gift_" + crypto.randomBytes(6).toString("hex"),
    code: code.toUpperCase(),
    amount,
    maxRedemptions,
    currentRedemptions: 0,
    expiryDate: expiryDate || new Date(Date.now() + 30 * 86400000).toISOString(),
    status: "active",
    createdAt: new Date().toISOString()
  };

  const drizzleDb = getDb();
  if (drizzleDb) {
    try {
      await drizzleDb.insert(schema.giftCodes).values({
        id: gift.id,
        code: gift.code,
        amount: gift.amount,
        maxRedemptions: gift.maxRedemptions,
        currentRedemptions: gift.currentRedemptions,
        expiryDate: gift.expiryDate,
        status: gift.status,
        createdAt: gift.createdAt
      });
    } catch (err) {
      console.warn("[Database] adminCreateGiftCode error:", err);
    }
  }
  return gift;
}

export async function adminGetGiftCodes() {
  const drizzleDb = getDb();
  if (!drizzleDb) return [];
  return drizzleDb.select().from(schema.giftCodes).orderBy(desc(schema.giftCodes.createdAt));
}

export async function adminDeleteGiftCode(code: string) {
  const drizzleDb = getDb();
  if (drizzleDb) {
    await drizzleDb.delete(schema.giftCodes).where(eq(schema.giftCodes.code, code.trim().toUpperCase()));
  }
}

/**
 * Count of gift codes the user can still act on: active, unexpired,
 * redemptions left, and not already redeemed by this phone. Drives the
 * profile gift-code pulse dot. Returns 0 when the DB is unreachable.
 */
export async function getAvailableGiftCodeCount(phone: string): Promise<number> {
  const drizzleDb = getDb();
  if (!drizzleDb) return 0;
  try {
    const cleanPhone = String(phone || "").trim();
    const rows = await drizzleDb.select().from(schema.giftCodes);
    const now = Date.now();
    let redeemed: string[] = [];
    if (cleanPhone) {
      const userRows = await drizzleDb.select().from(schema.users).where(eq(schema.users.phone, cleanPhone));
      // MariaDB hands JSON columns back as text — normalize before .map.
      if (userRows.length > 0)
        redeemed = readJsonStringArray(userRows[0].redeemedGiftCodes).map((c) => String(c).trim().toUpperCase());
    }
    return rows.filter((g: any) => {
      if (String(g.status || "").toLowerCase() !== "active") return false;
      const expiry = new Date(g.expiryDate).getTime();
      if (Number.isFinite(expiry) && expiry <= now) return false;
      if (Number(g.currentRedemptions || 0) >= Number(g.maxRedemptions || 1)) return false;
      if (
        redeemed.includes(
          String(g.code || "")
            .trim()
            .toUpperCase()
        )
      )
        return false;
      return true;
    }).length;
  } catch (err) {
    console.warn("[Database] getAvailableGiftCodeCount error:", err);
    return 0;
  }
}

export async function redeemGiftCode(phone: string, code: string) {
  const drizzleDb = getDb();
  if (drizzleDb) {
    const cleanCode = code.trim().toUpperCase();
    const gifts = await drizzleDb.select().from(schema.giftCodes).where(eq(schema.giftCodes.code, cleanCode));
    if (gifts.length === 0) throw new Error("Invalid or expired gift code.");
    const gift = gifts[0];
    const userRows = await drizzleDb.select().from(schema.users).where(eq(schema.users.phone, phone));
    if (userRows.length === 0) throw new Error("User not found");
    const user = userRows[0];
    const redeemed = readJsonStringArray(user.redeemedGiftCodes);
    if (redeemed.includes(cleanCode)) throw new Error("You have already redeemed this code.");

    redeemed.push(cleanCode);
    const newPoints = (user.points || 0) + gift.amount;
    await drizzleDb
      .update(schema.users)
      .set({ points: newPoints, redeemedGiftCodes: redeemed })
      .where(eq(schema.users.phone, phone));

    const newTxId = "tx_" + Date.now();
    await drizzleDb.insert(schema.transactions).values({
      id: newTxId,
      userId: phone,
      type: "gift_code",
      amount: gift.amount,
      status: "SUCCESSFUL",
      currency: "UGX",
      paymentMethod: "GIFT_CODE",
      mode: "auto",
      timestamp: new Date().toISOString()
    });
    return { amount: gift.amount };
  }
  throw new Error("DB not connected");
}

export async function dailyCheckin(phone: string) {
  const user = await getUserProfile(phone);
  if (!user) throw new Error("User not found");

  // Check-ins settle on platform days (Africa/Nairobi = Uganda wall time),
  // exactly like daily yields and the midnight cron — NOT UTC. A new day
  // opens at local midnight, not 24h after the previous claim.
  const today = getPlatformDateKey();
  if (user.lastCheckinDate === today) {
    throw new Error("You have already checked in today.");
  }

  const config = await getSiteConfig();
  const base = config.checkinBaseBonus !== undefined && config.checkinBaseBonus !== null ? config.checkinBaseBonus : 0;
  const inc = config.checkinIncrement !== undefined && config.checkinIncrement !== null ? config.checkinIncrement : 0;
  // A streak is consecutive platform days only: claiming after a missed day
  // restarts at 1 instead of inflating forever. The calendar UI renders this
  // same rule, so previews and payouts can never disagree.
  const yesterday = addPlatformDays(today, -1);
  const previousStreak = Number(user.checkinStreak || 0);
  const streakKept = user.lastCheckinDate === yesterday;
  const currentStreak = streakKept ? previousStreak + 1 : 1;
  const bonus = base + (currentStreak - 1) * inc;

  // Credit directly to balance (points)!
  user.points = (user.points || 0) + bonus;
  user.lastCheckinDate = today;
  user.checkinStreak = currentStreak;
  await updateUserProfile(phone, { points: user.points, lastCheckinDate: today, checkinStreak: user.checkinStreak });

  // Record transaction in history
  await saveTransaction({
    id: "chk_" + crypto.randomBytes(8).toString("hex"),
    userId: phone,
    type: "daily_checkin_bonus",
    amount: bonus,
    currency: "UGX",
    status: "SUCCESSFUL",
    paymentMethod: "CHECKIN",
    phone: phone,
    itemId: `day_${currentStreak}`,
    mode: "auto",
    timestamp: new Date().toISOString()
  });

  // Create notification alert
  await createNotification(
    phone,
    "Daily Check-in Reward",
    `You checked in successfully for Day ${currentStreak} and earned UGX ${bonus.toLocaleString()} credited to your balance!`,
    "checkin"
  );

  return { amount: bonus, bonus, streak: user.checkinStreak, reset: !streakKept && previousStreak > 1 };
}

export async function adminUpdateUserLockStatus(phone: string, locked: boolean) {
  return await updateUserProfile(phone, { locked });
}

// Admin balance adjustment: atomic delta on the one balance (points) with a
// paired audit ledger row. The row is intentionally invisible to the user
// (getUserTransactions filters it out) and sends no notification — it exists
// for admin/support auditing only.
export async function adminAdjustBalance(phone: string, amount: number, reason?: string): Promise<{ balance: number }> {
  if (!Number.isSafeInteger(amount) || amount === 0) {
    throw new Error("Amount must be a non-zero whole number of UGX.");
  }
  const drizzleDb = requireDatabase("adjust the user balance");

  await drizzleDb.transaction(async (tx) => {
    const rows = await tx.select().from(schema.users).where(eq(schema.users.phone, phone)).limit(1).for("update");
    const user = rows[0];
    if (!user) throw new Error("User not found");
    const current = Number(user.points || 0);
    const next = current + amount;
    if (next < 0) {
      throw new Error(`Adjustment would overdraw the balance. Available: UGX ${current.toLocaleString()}.`);
    }

    await tx
      .update(schema.users)
      .set({ points: sql`${schema.users.points} + ${amount}` })
      .where(eq(schema.users.phone, phone));

    await tx.insert(schema.transactions).values({
      id: createTransactionId("ADJ"),
      userId: phone,
      type: "admin_adjustment",
      amount: Math.abs(amount),
      currency: "UGX",
      status: "SUCCESSFUL",
      paymentMethod: "ADMIN",
      phone,
      mode: "admin",
      metadata: {
        direction: amount > 0 ? "credit" : "debit",
        delta: amount,
        balanceBefore: current,
        balanceAfter: next,
        reason: reason || ""
      },
      timestamp: new Date().toISOString()
    });
  });

  const profile = await getUserProfile(phone);
  if (!profile) throw new Error("Balance adjusted, but the account could not be reloaded.");
  return { balance: Number(profile.points || 0) };
}

export async function adminCreateAnnouncement(
  title: string,
  message: string,
  readMoreLink?: string,
  category?: string,
  imageUrl?: string,
  tag?: string
) {
  const anc = {
    id: "anc_" + crypto.randomBytes(6).toString("hex"),
    title,
    message,
    readMoreLink,
    category,
    imageUrl,
    tag,
    createdAt: new Date().toISOString()
  };
  const drizzleDb = getDb();
  if (drizzleDb) {
    await drizzleDb.insert(schema.announcements).values(anc);
  }
  return anc;
}

export async function adminUpdateAnnouncement(
  id: string,
  title: string,
  message: string,
  readMoreLink?: string,
  category?: string,
  imageUrl?: string,
  tag?: string
) {
  const drizzleDb = getDb();
  if (drizzleDb) {
    await drizzleDb
      .update(schema.announcements)
      .set({ title, message, readMoreLink, category, imageUrl, tag })
      .where(eq(schema.announcements.id, id));
  }
}

export async function adminGetAnnouncements() {
  const drizzleDb = getDb();
  if (drizzleDb) {
    return drizzleDb.select().from(schema.announcements).orderBy(desc(schema.announcements.createdAt));
  }
  return [];
}

export async function adminDeleteAnnouncement(id: string) {
  const drizzleDb = getDb();
  if (drizzleDb) {
    await drizzleDb.delete(schema.announcements).where(eq(schema.announcements.id, id));
  }
}

export async function adminGetChatConversations() {
  const drizzleDb = getDb();
  if (drizzleDb) {
    const rows = await drizzleDb.select().from(schema.chatMessages);
    const directMsgs = rows.filter((m) => m.roomId && m.roomId.startsWith("direct_"));
    const convoMap = new Map<
      string,
      { roomId: string; userPhone: string; userName: string; lastMessage: string; lastTimestamp: string }
    >();

    for (const msg of directMsgs) {
      const userPhone = msg.roomId.replace("direct_", "");
      const existing = convoMap.get(msg.roomId);
      if (!existing || new Date(msg.timestamp).getTime() > new Date(existing.lastTimestamp).getTime()) {
        convoMap.set(msg.roomId, {
          roomId: msg.roomId,
          userPhone,
          userName: msg.senderName || userPhone,
          lastMessage: msg.text || (msg.image ? "[Attachment Image]" : ""),
          lastTimestamp: msg.timestamp
        });
      }
    }
    return Array.from(convoMap.values()).sort(
      (a, b) => new Date(b.lastTimestamp).getTime() - new Date(a.lastTimestamp).getTime()
    );
  }
  return [];
}

// Site config is read on every authenticated request (session verification
// needs the admin secret) and again inside most route handlers. It changes
// rarely, so it is cached in-process with a short TTL. updateSiteConfig()
// invalidates the cache so an admin save is visible immediately.
const SITE_CONFIG_CACHE_TTL_MS = 30_000;
let siteConfigCache: { config: SiteConfig; expiresAt: number } | null = null;

export function invalidateSiteConfigCache(): void {
  siteConfigCache = null;
}

/**
 * Count of transactions still awaiting settlement, split by direction. Used by
 * GET /api/admin/queue-stats so a backlog is visible instead of inferred.
 *
 * Uses COUNT(*) so the database aggregates instead of streaming every pending
 * row into the process - this endpoint is polled, and a backlog of thousands of
 * rows must not cost a full table scan per poll.
 */
export async function countPendingWithdrawals(): Promise<number> {
  const drizzleDb = requireDatabase("count pending withdrawals");
  try {
    const rows = await drizzleDb
      .select({ value: sql<number>`COUNT(*)` })
      .from(schema.transactions)
      .where(and(eq(schema.transactions.type, "withdrawal"), eq(schema.transactions.status, "pending")));
    return Number(rows[0]?.value || 0);
  } catch (err) {
    throw databaseFailure("count pending withdrawals", err);
  }
}

export async function countPendingDeposits(): Promise<number> {
  const drizzleDb = requireDatabase("count pending deposits");
  try {
    const rows = await drizzleDb
      .select({ value: sql<number>`COUNT(*)` })
      .from(schema.transactions)
      .where(and(eq(schema.transactions.type, "deposit"), eq(schema.transactions.status, "pending")));
    return Number(rows[0]?.value || 0);
  } catch (err) {
    throw databaseFailure("count pending deposits", err);
  }
}

export async function getSiteConfig(): Promise<SiteConfig> {
  if (siteConfigCache && siteConfigCache.expiresAt > Date.now()) {
    return siteConfigCache.config;
  }

  const drizzleDb = requireDatabase("load site configuration");
  try {
    const rows = await drizzleDb.select().from(schema.siteConfig).where(eq(schema.siteConfig.id, "main")).limit(1);
    let resolved: SiteConfig = {};
    if (rows.length > 0 && rows[0].configJson) {
      const parsed = parseJsonField<Record<string, any>>(rows[0].configJson, {});
      // Drop numeric keys left by a legacy string-spread write so a repaired
      // config never carries char-index garbage alongside real settings.
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const key of Object.keys(parsed)) {
          if (key !== "" && Number.isInteger(Number(key))) delete (parsed as any)[key];
        }
        resolved = parsed as SiteConfig;
      }
    }
    siteConfigCache = { config: resolved, expiresAt: Date.now() + SITE_CONFIG_CACHE_TTL_MS };
    return resolved;
  } catch (err) {
    throw databaseFailure("load site configuration", err);
  }
}

export async function updateSiteConfig(newConfig: Partial<SiteConfig>): Promise<SiteConfig> {
  const drizzleDb = requireDatabase("save site configuration");
  try {
    const rawCurrent = await getSiteConfig().catch(() => ({}));
    // Never spread a raw driver string: on MariaDB the JSON column reads back
    // as text, and spreading it writes char-index garbage ("0","1",... keys).
    const current = rawCurrent && typeof rawCurrent === "object" && !Array.isArray(rawCurrent) ? rawCurrent : {};
    // hut12 tokens — sanitize merged config to heal stale presets
    const mergedRaw = { ...current, ...newConfig } as SiteConfig & Record<string, any>;
    const sanitizedTokens = sanitizeSiteConfig(mergedRaw);
    const updated = { ...mergedRaw, ...sanitizedTokens } as SiteConfig & Record<string, any>;

    if ("adminPass" in newConfig) {
      const incoming = (newConfig as any).adminPass;
      if (typeof incoming === "string" && incoming.length > 0) {
        updated.adminPass = isPasswordHashed(incoming) ? incoming : hashPassword(incoming);
      } else {
        updated.adminPass = (current as any).adminPass || "";
      }
    }

    if (Array.isArray((updated as any).categories)) {
      const seen = new Set<string>();
      (updated as any).categories = (updated as any).categories
        .map((value: unknown) => String(value || "").trim())
        .filter((name: string) => {
          const key = name.toLowerCase();
          if (!name || seen.has(key)) return false;
          seen.add(key);
          return true;
        });
    }

    if ((updated as any).pollCategories !== undefined) {
      (updated as any).pollCategories = normalizePollCategories((updated as any).pollCategories);
    }

    if (
      (updated as any).categoryMeta &&
      typeof (updated as any).categoryMeta === "object" &&
      !Array.isArray((updated as any).categoryMeta)
    ) {
      const clean: Record<string, { description?: string }> = {};
      for (const [key, value] of Object.entries((updated as any).categoryMeta)) {
        const name = String(key).trim();
        if (!name) continue;
        const entry = (value ?? {}) as Record<string, unknown>;
        const description = String(entry.description ?? "")
          .trim()
          .slice(0, 280);
        if (description) {
          clean[name] = { description };
        }
      }
      (updated as any).categoryMeta = clean;
    }

    updated.minimumDeposit = getMinimumDepositAmount(updated);
    updated.maximumDeposit = getMaximumDepositAmount(updated);
    updated.minimumWithdrawal = getMinimumWithdrawalAmount(updated);
    updated.maximumWithdrawal = getMaximumWithdrawalAmount(updated);

    if (updated.maximumDeposit > 0 && updated.maximumDeposit < updated.minimumDeposit) {
      throw new SiteConfigValidationError("Maximum deposit cannot be lower than minimum deposit.");
    }
    if (updated.maximumWithdrawal > 0 && updated.maximumWithdrawal < updated.minimumWithdrawal) {
      throw new SiteConfigValidationError("Maximum withdrawal cannot be lower than minimum withdrawal.");
    }

    await drizzleDb
      .insert(schema.siteConfig)
      .values({ id: "main", configJson: updated })
      .onDuplicateKeyUpdate({ set: { configJson: updated } });
    // Publish the new config to the in-process read cache so the very next
    // request sees the admin's save instead of a stale 30s-old snapshot.
    siteConfigCache = { config: updated, expiresAt: Date.now() + SITE_CONFIG_CACHE_TTL_MS };
    return updated;
  } catch (err) {
    if (err instanceof SiteConfigValidationError) throw err;
    throw databaseFailure("save site configuration", err);
  }
}
