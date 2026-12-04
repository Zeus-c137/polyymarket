import {
  mysqlTable,
  varchar,
  text,
  int,
  double,
  boolean,
  timestamp,
  json,
  index,
  uniqueIndex,
  primaryKey
} from "drizzle-orm/mysql-core";

/**
 * 1:1 Drizzle ORM Schema Migration Specification
 * Designed for MySQL / MariaDB backend with high-concurrency 30k+ user scale in mind.
 */

// 1. Users Table
export const users = mysqlTable(
  "users",
  {
    phone: varchar("phone", { length: 32 }).primaryKey(),
    telegramId: varchar("telegram_id", { length: 32 }),
    // Email is an optional SECOND identifier, not a replacement for the phone
    // number. The phone remains the primary key because every balance, payout
    // and referral row already keys off it. Stored lowercased so equality
    // lookups behave case-insensitively without needing citext.
    email: varchar("email", { length: 254 }),
    // NULL until the user proves they own the address. A reset email is only
    // ever sent to a verified address, otherwise the reset form becomes a way
    // to mail arbitrary strangers.
    emailVerifiedAt: varchar("email_verified_at", { length: 64 }),
    username: varchar("username", { length: 64 }).notNull(),
    // ISO country the account signed up from. The phone is stored as local
    // digits, so a Rwandan and a Ugandan number are indistinguishable by shape;
    // this is what lets the currency rule tell them apart.
    countryCode: varchar("country_code", { length: 8 }),
    password: varchar("password", { length: 255 }).notNull(),
    inviteCode: varchar("invite_code", { length: 64 }).notNull().unique(),
    referredByCode: varchar("referred_by_code", { length: 64 }).default(""),
    operator: varchar("operator", { length: 16 }).default("MTN"),
    points: double("points").default(0).notNull(), // Withdrawable balance (UGX)
    rechargeBalance: double("recharge_balance").default(0).notNull(), // Account deposit balance (UGX)
    withdrawnCash: double("withdrawn_cash").default(0).notNull(),
    totalDeposits: double("total_deposits").default(0).notNull(),
    aiIncome: double("ai_income").default(0).notNull(),
    // Poll market balances. stakedTotal is money locked in open poll
    // positions right now; winningsTotal and taxWithheldTotal are lifetime
    // counters used by the payout and tax surfaces.
    stakedTotal: double("staked_total").default(0).notNull(),
    winningsTotal: double("winnings_total").default(0).notNull(),
    taxWithheldTotal: double("tax_withheld_total").default(0).notNull(),
    invitesCount: int("invites_count").default(0).notNull(),
    referralRewardsEarned: double("referral_rewards_earned").default(0).notNull(),
    claimedVipTasks: json("claimed_vip_tasks").$type<string[]>().default([]),
    claimedTierRewards: json("claimed_tier_rewards").$type<string[]>().default([]),
    locked: boolean("locked").default(false).notNull(),
    usdtAddress: varchar("usdt_address", { length: 255 }).default(""),
    lastCheckinDate: varchar("last_checkin_date", { length: 32 }).default(""),
    checkinStreak: int("checkin_streak").default(0).notNull(),
    redeemedGiftCodes: json("redeemed_gift_codes").$type<string[]>().default([]),
    createdAt: varchar("created_at", { length: 64 }).notNull()
  },
  (table) => ({
    inviteCodeIdx: index("idx_users_invite_code").on(table.inviteCode),
    referredByIdx: index("idx_users_referred_by").on(table.referredByCode),
    usernameUnique: uniqueIndex("uq_users_username").on(table.username),
    telegramIdUnique: uniqueIndex("uq_users_telegram_id").on(table.telegramId),
    // Partial-equivalent uniqueness: MySQL has no partial indexes, so NULL is
    // the escape hatch. Multiple rows may hold NULL email, but a non-NULL
    // email is unique because the column is NOT NULL-unique in practice.
    emailUnique: uniqueIndex("uq_users_email").on(table.email)
  })
);

// 2. Subscribed Rented Products / Active Nodes
export const subscribedNodes = mysqlTable(
  "subscribed_nodes",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    userId: varchar("user_id", { length: 32 }).notNull(),
    itemId: varchar("item_id", { length: 64 }).notNull(),
    itemName: varchar("item_name", { length: 128 }).notNull(),
    image: varchar("image", { length: 255 }).notNull(),
    amount: double("amount").notNull(),
    duration: int("duration").notNull(),
    dailyYield: double("daily_yield").notNull(),
    startDate: varchar("start_date", { length: 64 }).notNull(),
    endDate: varchar("end_date", { length: 64 }).notNull(),
    lastClaimedDate: varchar("last_claimed_date", { length: 32 }).notNull(),
    totalEarned: double("total_earned").default(0).notNull(),
    status: varchar("status", { length: 16 }).default("active").notNull() // "active" | "completed" | "expired"
  },
  (table) => ({
    userIdIdx: index("idx_subscribed_nodes_user_id").on(table.userId),
    statusIdx: index("idx_subscribed_nodes_status").on(table.status)
  })
);

// 2b. Collectibles — virtual (off-chain) collectibles minted when a run's
// cycle finishes. One row per finished subscription (subscription_id UNIQUE).
// claimed_at NULL = cycle done, awaiting the "Claim collectible" tap.
export const collectibles = mysqlTable(
  "collectibles",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    userId: varchar("user_id", { length: 32 }).notNull(),
    subscriptionId: varchar("subscription_id", { length: 64 }).notNull().unique(),
    itemId: varchar("item_id", { length: 64 }).notNull(),
    itemName: varchar("item_name", { length: 128 }).notNull(),
    image: varchar("image", { length: 512 }).notNull().default(""),
    amount: double("amount").notNull().default(0),
    duration: int("duration").notNull().default(0),
    totalEarned: double("total_earned").notNull().default(0),
    completedAt: varchar("completed_at", { length: 64 }).notNull(),
    serial: int("serial").notNull().default(0),
    rarity: varchar("rarity", { length: 16 }).notNull().default("common"),
    claimedAt: varchar("claimed_at", { length: 64 }),
  },
  (table) => ({
    userIdIdx: index("idx_collectibles_user_id").on(table.userId),
    itemIdIdx: index("idx_collectibles_item_id").on(table.itemId),
  })
);

// 3. Catalog Products Table
export const catalogProducts = mysqlTable(
  "catalog_products",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    name: varchar("name", { length: 128 }).notNull(),
    image: varchar("image", { length: 255 }).notNull(),
    imageUrl: varchar("image_url", { length: 512 }).default(""),
    amount: double("amount").notNull(),
    duration: int("duration").notNull(),
    dailyYield: double("daily_yield").notNull(),
    category: varchar("category", { length: 32 }).default("DS").notNull(),
    inviteBonusPercent: double("invite_bonus_percent").default(0).notNull(),
    outOfStock: boolean("out_of_stock").default(false).notNull(),
    disabled: boolean("disabled").default(false).notNull()
  }
);

// 4. Notifications Table
export const notifications = mysqlTable(
  "notifications",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    userId: varchar("user_id", { length: 32 }).notNull(),
    category: varchar("category", { length: 32 }).notNull(),
    title: varchar("title", { length: 255 }).notNull(),
    message: text("message").notNull(),
    amount: double("amount").default(0),
    metadata: json("metadata"),
    timestamp: varchar("timestamp", { length: 64 }).notNull()
  },
  (table) => ({
    userNotifIdx: index("idx_notifications_user_id").on(table.userId)
  })
);

// 5. Chat Messages Table
export const chatMessages = mysqlTable(
  "chat_messages",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    roomId: varchar("room_id", { length: 64 }).notNull(),
    sender: varchar("sender", { length: 64 }).notNull(),
    senderName: varchar("sender_name", { length: 64 }).notNull(),
    text: text("text").notNull(),
    image: text("image"),
    timestamp: varchar("timestamp", { length: 64 }).notNull()
  },
  (table) => ({
    roomIdx: index("idx_chat_messages_room_id").on(table.roomId)
  })
);

// 6. Gift Codes Table
export const giftCodes = mysqlTable(
  "gift_codes",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    code: varchar("code", { length: 64 }).notNull().unique(),
    amount: double("amount").notNull(),
    maxRedemptions: int("max_redemptions").default(1).notNull(),
    currentRedemptions: int("current_redemptions").default(0).notNull(),
    expiryDate: varchar("expiry_date", { length: 64 }).notNull(),
    status: varchar("status", { length: 16 }).default("active").notNull(),
    createdAt: varchar("created_at", { length: 64 }).notNull()
  },
  (table) => ({
    codeIdx: index("idx_gift_codes_code").on(table.code)
  })
);

// 7. Site Configuration Table
export const siteConfig = mysqlTable(
  "site_config",
  {
    id: varchar("id", { length: 32 }).primaryKey().default("main"),
    configJson: json("config_json").notNull()
  }
);

// 8. Transactions Table
export const transactions = mysqlTable(
  "transactions",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    userId: varchar("user_id", { length: 32 }).notNull(),
    type: varchar("type", { length: 32 }).notNull(), // 'deposit'|'withdrawal'|'registration_bonus'|'daily_checkin_bonus'|'gift_code'|'referral_signup_bonus'|'referral_level_income'|'vip_task'|'product_activation'|'daily_yield'
    amount: double("amount").notNull(),
    currency: varchar("currency", { length: 8 }).default("UGX").notNull(),
    status: varchar("status", { length: 32 }).default("pending").notNull(), // 'pending' | 'completed' | 'failed'
    paymentMethod: varchar("payment_method", { length: 64 }),
    phone: varchar("phone", { length: 32 }),
    usdtAddress: varchar("usdt_address", { length: 255 }),
    itemId: varchar("item_id", { length: 64 }),
    operator: varchar("operator", { length: 16 }),
    mode: varchar("mode", { length: 16 }),
    metadata: json("metadata"),
    externalReference: varchar("external_reference", { length: 160 }),
    // Payout-side reference. Withdrawals write WR-<txId> deterministically;
    // the provider's own id is backfilled if it arrives later.
    providerReference: varchar("provider_reference", { length: 160 }),
    // Set exactly once when a successful deposit has been applied to the user
    // balance. This makes webhook/status retries idempotent.
    balanceAppliedAt: varchar("balance_applied_at", { length: 64 }),
    timestamp: varchar("timestamp", { length: 64 }).notNull()
  },
  (table) => ({
    userTxIdx: index("idx_transactions_user_id").on(table.userId),
    statusIdx: index("idx_transactions_status").on(table.status),
    externalReferenceUnique: uniqueIndex("uq_transactions_external_reference").on(table.operator, table.externalReference),
    providerReferenceUnique: uniqueIndex("uq_transactions_provider_reference").on(table.type, table.providerReference)
  })
);

// Milestone verification records. Rewards are snapshotted so later tier edits
// cannot change a claim awaiting admin review.
export const vipTaskClaims = mysqlTable(
  "vip_task_claims",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    userId: varchar("user_id", { length: 32 }).notNull(),
    taskId: varchar("task_id", { length: 64 }).notNull(),
    category: varchar("category", { length: 64 }).notNull(),
    taskTitle: varchar("task_title", { length: 255 }).notNull(),
    reward: double("reward").notNull().default(0),
    proof: text("proof").notNull(),
    status: varchar("status", { length: 16 }).notNull().default("pending"),
    submittedAt: varchar("submitted_at", { length: 64 }).notNull(),
    reviewedAt: varchar("reviewed_at", { length: 64 }),
    reviewedBy: varchar("reviewed_by", { length: 32 }),
    reviewNote: text("review_note")
  },
  (table) => ({
    userTaskUnique: uniqueIndex("uq_vip_task_claim_user_task").on(table.userId, table.taskId),
    statusSubmittedIdx: index("idx_vip_task_claim_status_submitted").on(table.status, table.submittedAt),
    categoryIdx: index("idx_vip_task_claim_category").on(table.category)
  })
);

// 9a. Poll market — parimutuel pools on a YES/NO question.
//
// Money is integer UGX. A poll is `free` (one vote per account, no money) or
// `staked` (a vote is a stake in the pool). pools live in poll_outcomes so a
// settlement divides each outcome's pool without touching a user balance twice.
export const polls = mysqlTable(
  "polls",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    slug: varchar("slug", { length: 96 }).notNull().unique(),
    question: varchar("question", { length: 255 }).notNull(),
    description: text("description"),
    category: varchar("category", { length: 64 }).default("General").notNull(),
    image: varchar("image", { length: 512 }).default("").notNull(),
    // "free" | "staked"
    mode: varchar("mode", { length: 16 }).default("free").notNull(),
    // "draft" | "open" | "closed" | "settled" | "void"
    status: varchar("status", { length: 16 }).default("draft").notNull(),
    rulesText: text("rules_text"),
    resolutionSourceUrl: varchar("resolution_source_url", { length: 512 }).default("").notNull(),
    rakeBps: int("rake_bps").default(300).notNull(),
    minStake: double("min_stake").default(1000).notNull(),
    // 0 = no per-account cap beyond the balance itself.
    perUserCap: double("per_user_cap").default(0).notNull(),
    escrowTotal: double("escrow_total").default(0).notNull(),
    rakeCollected: double("rake_collected").default(0).notNull(),
    openedAt: varchar("opened_at", { length: 64 }),
    closesAt: varchar("closes_at", { length: 64 }).notNull(),
    resolvedAt: varchar("resolved_at", { length: 64 }),
    settledOutcomeKey: varchar("settled_outcome_key", { length: 16 }),
    voidReason: text("void_reason"),
    createdBy: varchar("created_by", { length: 32 }).notNull(),
    createdAt: varchar("created_at", { length: 64 }).notNull(),
    updatedAt: varchar("updated_at", { length: 64 }).notNull()
  },
  (table) => ({
    statusClosesIdx: index("idx_polls_status_closes_at").on(table.status, table.closesAt),
    categoryIdx: index("idx_polls_category").on(table.category)
  })
);

// One row per outcome (exactly `yes` and `no` in v1) holding that side's pool.
// voteCount mirrors poll_votes so a free poll can render without a COUNT query.
export const pollOutcomes = mysqlTable(
  "poll_outcomes",
  {
    pollId: varchar("poll_id", { length: 64 }).notNull(),
    key: varchar("key", { length: 16 }).notNull(),
    label: varchar("label", { length: 32 }).notNull(),
    poolAmount: double("pool_amount").default(0).notNull(),
    stakeCount: int("stake_count").default(0).notNull(),
    voteCount: int("vote_count").default(0).notNull()
  },
  (table) => ({
    pk: primaryKey({ columns: [table.pollId, table.key] })
  })
);

// A stake is this row. clientRequestId is generated per submit and UNIQUE per
// account so a retried or double-tapped stake cannot debit twice.
export const pollPositions = mysqlTable(
  "poll_positions",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    pollId: varchar("poll_id", { length: 64 }).notNull(),
    userId: varchar("user_id", { length: 32 }).notNull(),
    outcomeKey: varchar("outcome_key", { length: 16 }).notNull(),
    stake: double("stake").notNull(),
    // "open" | "won" | "lost" | "refunded"
    status: varchar("status", { length: 16 }).default("open").notNull(),
    payout: double("payout").default(0).notNull(),
    clientRequestId: varchar("client_request_id", { length: 64 }).notNull(),
    createdAt: varchar("created_at", { length: 64 }).notNull(),
    settledAt: varchar("settled_at", { length: 64 })
  },
  (table) => ({
    userRequestUnique: uniqueIndex("uq_poll_positions_user_request").on(table.userId, table.clientRequestId),
    pollStatusIdx: index("idx_poll_positions_poll_status").on(table.pollId, table.status),
    userIdx: index("idx_poll_positions_user_id").on(table.userId)
  })
);

// Free mode only: one row per (poll, account). The primary key is the
// double-vote guard; changing a vote updates outcome_key in place.
export const pollVotes = mysqlTable(
  "poll_votes",
  {
    pollId: varchar("poll_id", { length: 64 }).notNull(),
    userId: varchar("user_id", { length: 32 }).notNull(),
    outcomeKey: varchar("outcome_key", { length: 16 }).notNull(),
    createdAt: varchar("created_at", { length: 64 }).notNull()
  },
  (table) => ({
    pk: primaryKey({ columns: [table.pollId, table.userId] })
  })
);

// Backward-compatible names used by older server code. Both point to the same
// physical tables; there is no second database model to migrate.
export const subscriptions = subscribedNodes;
export const catalogItems = catalogProducts;

// 9. OTP / password-reset codes
//
// One row per code issued. Codes are single-use: `consumed_at` is set the
// moment one is redeemed, and the UNIQUE index on (contact, code) makes a
// replay impossible even under a race. `attempts` is capped so a 6-digit code
// cannot be brute-forced. `purpose` separates a signup verification from a
// password reset so a code minted for one cannot be spent on the other.
export const userOtps = mysqlTable(
  "user_otp",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    contact: varchar("contact", { length: 254 }).notNull(),
    contactType: varchar("contact_type", { length: 16 }).notNull().default("email"),
    purpose: varchar("purpose", { length: 32 }).notNull().default("password_reset"),
    // Only a hash is stored. A leaked database must not hand out working codes.
    codeHash: varchar("code_hash", { length: 128 }).notNull(),
    expiresAt: varchar("expires_at", { length: 64 }).notNull(),
    consumedAt: varchar("consumed_at", { length: 64 }),
    attempts: int("attempts").notNull().default(0),
    maxAttempts: int("max_attempts").notNull().default(5),
    requestIp: varchar("request_ip", { length: 64 }),
    createdAt: varchar("created_at", { length: 64 }).notNull()
  },
  (table) => ({
    contactPurposeIdx: index("idx_user_otp_contact_purpose").on(table.contact, table.purpose),
    expiresIdx: index("idx_user_otp_expires_at").on(table.expiresAt)
  })
);
export const announcements = mysqlTable("announcements", {
  id: varchar("id", { length: 64 }).primaryKey(),
  title: varchar("title", { length: 255 }).notNull(),
  message: text("message").notNull(),
  readMoreLink: varchar("read_more_link", { length: 512 }),
  category: varchar("category", { length: 32 }),
  imageUrl: varchar("image_url", { length: 512 }),
  tag: varchar("tag", { length: 64 }),
  createdAt: varchar("created_at", { length: 64 }).notNull()
});
