/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Markets — the poll product's hero surface.
 *
 * A poll card is priced by its own pool: an image avatar, the question, a
 * red/blue odds dial, the pool or vote count, and the time left. Free polls
 * show the vote share and never mention money. An empty poll reads 50/50.
 *
 * Live odds arrive over SSE and fall back to a 20 s poll, so a dead proxy
 * degrades instead of freezing.
 */

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { Check, ChevronLeft, ChevronRight, Clock, Coins, ExternalLink, RefreshCw, TrendingUp, Trophy, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { useCurrency } from "../currency";
import type { PollOutcomeKey, PollPositionView, PollSnapshot, UserProfile } from "../types";
import OddsDial from "./polls/OddsDial";
import PollAvatar from "./polls/PollAvatar";
import PredictionOption from "./polls/PredictionOption";
import { BrandLogo } from "./BrandLogo";
import { CountdownFlow } from "./fx/MoneyFlow";
import { normalizePollCategories } from "../utils/pollCategories";

interface MarketsViewProps {
  userProfile: UserProfile;
  siteConfig?: any;
  initialView?: "markets" | "positions";
  onViewChange?: (view: "markets" | "positions") => void;
  onNavigateToDeposit?: () => void;
  /** Authoritative balance after a stake, returned by the server in the same transaction. */
  onBalanceChange?: (balance: number) => void;
}

function newClientRequestId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
  } catch {
    // fall through
  }
  return `poll-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** A parimutuel multiplier is meaningless with an empty side, so show a dash. */
function multiplierLabel(multiplier?: number): string {
  return multiplier && multiplier > 0 ? `×${multiplier.toFixed(2)}` : "—";
}

/** The market's category rail, shared by the list and the poll detail. */
function CategoryTabs({
  items,
  active,
  onSelect
}: {
  items: Array<{ name: string; icon?: string }>;
  active: string;
  onSelect: (name: string) => void;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <div className="flex gap-3 overflow-x-auto border-b border-[var(--theme-card-border)] pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [mask-image:linear-gradient(to_right,transparent,black_14px,black_calc(100%_-_14px),transparent)]">
      {[{ name: "All", icon: "" }, ...items].map((item) => {
        const isActive = active === item.name;
        return (
          <button
            key={item.name}
            type="button"
            onClick={() => onSelect(item.name)}
            aria-pressed={isActive}
            className={`relative flex shrink-0 items-center gap-1 px-1 pb-1.5 text-[11px] font-bold transition-colors duration-300 ${
              isActive ? "text-[var(--theme-text)]" : "text-[var(--theme-text-muted)]"
            }`}
          >
            {item.icon ? <img src={item.icon} alt="" className="h-3 w-3 object-contain" /> : null}
            {item.name}
            {isActive && (
              <motion.span
                layoutId="category-tab-underline"
                className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-[var(--theme-text)]"
                transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 40 }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

function SubcategoryTabs({
  items,
  active,
  onSelect
}: {
  items: Array<{ name: string; icon?: string }>;
  active: string;
  onSelect: (name: string) => void;
}) {
  const reduceMotion = useReducedMotion();
  if (items.length === 0) return null;
  return (
    <div className="flex gap-1.5 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [mask-image:linear-gradient(to_right,transparent,black_14px,black_calc(100%_-_14px),transparent)]">
      {[{ name: "All", icon: "" }, ...items].map((item) => {
        const isActive = active === item.name;
        return (
          <button
            key={item.name}
            type="button"
            onClick={() => onSelect(item.name)}
            aria-pressed={isActive}
            className={`relative flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-bold transition-colors duration-300 ${
              isActive
                ? "border-transparent text-[var(--theme-text)]"
                : "border-[var(--theme-card-border)] text-[var(--theme-text-muted)]"
            }`}
          >
            {isActive && (
              <motion.span
                layoutId="subcategory-tab-pill"
                className="absolute inset-0 rounded-full bg-[var(--theme-text)]/10"
                transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 40 }}
              />
            )}
            <span className="relative flex items-center gap-1">
              {item.icon ? <img src={item.icon} alt="" className="h-2.5 w-2.5 object-contain" /> : null}
              {item.name}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function statusTone(status: PollPositionView["status"]): string {
  if (status === "won") return "text-emerald-600";
  if (status === "lost") return "text-[var(--theme-no)]";
  if (status === "refunded") return "text-amber-600";
  return "text-[var(--theme-primary)]";
}

function statusLabel(status: PollPositionView["status"]): string {
  if (status === "won") return "Won";
  if (status === "lost") return "Lost";
  if (status === "refunded") return "Refunded";
  return "Open";
}

function sideClass(outcomeKey: PollOutcomeKey): string {
  return outcomeKey === "yes"
    ? "border-[var(--theme-yes-border)] bg-[var(--theme-yes-soft)] text-[var(--theme-yes)]"
    : "border-[var(--theme-no-border)] bg-[var(--theme-no-soft)] text-[var(--theme-no)]";
}

async function readJson<T>(response: Response): Promise<T> {
  const text = await response.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(`The server returned an invalid response (HTTP ${response.status}).`);
  }
  if (!response.ok) throw new Error(body?.error || body?.message || `Request failed (HTTP ${response.status}).`);
  return body as T;
}

function PollCard({
  poll,
  now,
  formatCompact,
  onOpen
}: {
  poll: PollSnapshot;
  now: number;
  formatCompact: (amount: number) => string;
  onOpen: (poll: PollSnapshot) => void;
}) {
  const yes = poll.outcomes.find((outcome) => outcome.key === "yes");
  const no = poll.outcomes.find((outcome) => outcome.key === "no");
  const yesPct = yes?.impliedPct ?? 50;
  const noPct = no?.impliedPct ?? 50;
  const isFree = poll.mode === "free";
  const votes = poll.outcomes.reduce((sum, outcome) => sum + outcome.voteCount, 0);
  const yesTone = yes?.color || "var(--theme-yes)";
  const noTone = no?.color || "var(--theme-no)";
  const yesName = yes?.shortLabel || yes?.label || "Yes";
  const noName = no?.shortLabel || no?.label || "No";

  // One chip per side, never one per stake.
  const openPositions = (poll.myPositions || []).filter((position) => position.status === "open");
  const yesStake = openPositions
    .filter((position) => position.outcomeKey === "yes")
    .reduce((sum, position) => sum + position.stake, 0);
  const noStake = openPositions
    .filter((position) => position.outcomeKey === "no")
    .reduce((sum, position) => sum + position.stake, 0);

  const remaining = Date.parse(String(poll.closesAt || "")) - now;
  const closed = Number.isFinite(remaining) && remaining <= 0;
  const urgent = Number.isFinite(remaining) && remaining > 0 && remaining < 60 * 60 * 1000;

  return (
    <button
      type="button"
      onClick={() => onOpen(poll)}
      className="w-full rounded-[20px] bg-[var(--theme-card-bg)]/55 p-3 text-left transition-transform duration-100 active:scale-[0.98]"
    >
      <div className="flex items-start gap-3">
        <PollAvatar image={poll.image} question={poll.question} size="4rem" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2 text-[9.5px] font-semibold text-[var(--theme-text-muted)]">
            <span className="truncate">
              {poll.category}
              {poll.subcategory ? ` · ${poll.subcategory}` : ""}
            </span>
            <span className={`flex shrink-0 items-center gap-1 ${closed ? "" : urgent ? "text-amber-500" : ""}`}>
              <Clock className="h-3 w-3" />
              {closed ? "Closed" : <CountdownFlow closesAt={poll.closesAt} now={now} />}
            </span>
          </div>

          <p className="mt-1 line-clamp-2 text-[13.5px] font-bold leading-[1.35] text-[var(--theme-text)]">
            {poll.question}
          </p>
        </div>
      </div>

      {/* Full-width YES/NO row: both sides anchor to the card edges. */}
      <div className="mt-2 flex items-center justify-between gap-2">
        <p className="flex min-w-0 items-baseline gap-1.5">
          <span className="text-[9px] font-black uppercase tracking-wider" style={{ color: yesTone }}>
            {yesName}
          </span>
          <span className="font-grotesk text-[22px] font-black leading-none tabular-nums" style={{ color: yesTone }}>
            {yesPct}%
          </span>
        </p>
        <p className="flex min-w-0 items-baseline justify-end gap-1.5">
          <span className="text-[9px] font-black uppercase tracking-wider" style={{ color: noTone }}>
            {noName}
          </span>
          <span className="font-grotesk text-[22px] font-black leading-none tabular-nums" style={{ color: noTone }}>
            {noPct}%
          </span>
        </p>
      </div>

      {/* Full-width YES/NO progress bar: starts at the card edge, not the avatar. */}
      <div className="mt-2.5 flex h-2 gap-[3px] overflow-hidden rounded-full bg-[var(--theme-bg)]">
        <span
          className="h-full rounded-full bg-[var(--theme-yes-fill)] transition-[width] duration-500"
          style={{ width: `${yesPct}%` }}
        />
        <span className="h-full flex-1 rounded-full bg-[var(--theme-no-fill)]" />
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2 text-[9.5px] font-semibold text-[var(--theme-text-muted)]">
        <span className="shrink-0">
          {isFree ? (
            `${votes} votes`
          ) : (
            <>
              <span className="font-grotesk">{formatCompact(poll.poolTotal)}</span> vol
            </>
          )}
        </span>
        <div className="flex min-w-0 items-center justify-end gap-1">
          {yesStake > 0 && (
            <span
              className="shrink-0 rounded-full border px-1.5 py-0.5 text-[8.5px] font-black"
              style={{ borderColor: yesTone, color: yesTone }}
            >
              {yesName} <span className="font-grotesk">{formatCompact(yesStake)}</span>
            </span>
          )}
          {noStake > 0 && (
            <span
              className="shrink-0 rounded-full border px-1.5 py-0.5 text-[8.5px] font-black"
              style={{ borderColor: noTone, color: noTone }}
            >
              {noName} <span className="font-grotesk">{formatCompact(noStake)}</span>
            </span>
          )}
          {isFree && poll.myVote && yesStake === 0 && noStake === 0 && (
            <span className="shrink-0 rounded-full border border-[var(--theme-card-border)] px-1.5 py-0.5 text-[8.5px] font-black text-[var(--theme-text-muted)]">
              Voted {poll.myVote === "yes" ? yesName : noName}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}

function PositionCard({
  position,
  now,
  formatCurrency,
  onOpen
}: {
  position: PollPositionView;
  now: number;
  formatCurrency: (amount: number) => string;
  onOpen: (position: PollPositionView) => void;
}) {
  const poll = position.poll;
  const isOpen = position.status === "open";
  const odds = position.outcomeKey === "yes" ? (poll.yesMultiplier ?? 0) : (poll.noMultiplier ?? 0);
  const potential = isOpen ? Math.floor(position.stake * odds) : 0;
  const closingSoon = isOpen && Date.parse(String(poll.closesAt || "")) - now < 60 * 60 * 1000;

  return (
    <button
      type="button"
      onClick={() => onOpen(position)}
      className="w-full rounded-[20px] bg-[var(--theme-card-bg)]/55 p-3 text-left transition-transform duration-100 active:scale-[0.98]"
    >
      <div className="flex items-start gap-2.5">
        <PollAvatar image={poll.image} question={poll.question} size="2.5rem" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="line-clamp-2 min-w-0 text-[12.5px] font-bold leading-[1.35] text-[var(--theme-text)]">
              {poll.question}
            </p>
            <span
              className={`mt-0.5 shrink-0 rounded-full border px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider ${
                isOpen ? "border-[var(--theme-primary)]/30 text-[var(--theme-primary)]" : statusTone(position.status)
              }`}
            >
              {statusLabel(position.status)}
            </span>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <OddsDial yesPct={poll.yesPct ?? 50} noPct={poll.noPct ?? 50} size={44} compact status={poll.status} />
            <div className="min-w-0 flex-1 text-[9.5px] leading-snug text-[var(--theme-text-muted)]">
              <p className="truncate font-semibold text-[var(--theme-text)]">{poll.category}</p>
              <p className="truncate">
                {poll.status === "open" ? (
                  <>
                    Closes <CountdownFlow closesAt={poll.closesAt} now={now} />
                  </>
                ) : poll.status === "void" ? (
                  "Voided"
                ) : (
                  "Settled"
                )}
              </p>
            </div>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[9.5px] font-semibold text-[var(--theme-text-muted)]">
            <span
              className={`rounded-full border px-1.5 py-0.5 text-[8px] font-black uppercase ${sideClass(position.outcomeKey)}`}
            >
              {position.outcomeKey === "yes" ? "Yes" : "No"}
            </span>
            <span>{formatCurrency(position.stake)} staked</span>
          </div>
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 border-t border-dashed border-[var(--theme-card-border)] pt-2 text-[9.5px] font-semibold text-[var(--theme-text-muted)]">
        {isOpen ? (
          <>
            <span className="truncate">Payout if won: {formatCurrency(potential)}</span>
            <span className={`flex shrink-0 items-center gap-1 ${closingSoon ? "text-amber-500" : ""}`}>
              <Clock className="h-3 w-3" />
              <CountdownFlow closesAt={poll.closesAt} now={now} />
            </span>
          </>
        ) : (
          <>
            <span className={`font-black ${statusTone(position.status)}`}>
              {position.status === "won"
                ? `+${formatCurrency(position.payout)}`
                : position.status === "lost"
                  ? "Lost"
                  : "Refunded"}
            </span>
            <span className="shrink-0">
              {position.settledAt ? new Date(position.settledAt).toLocaleDateString() : ""}
            </span>
          </>
        )}
      </div>
    </button>
  );
}

export default function MarketsView({
  userProfile,
  siteConfig,
  initialView = "markets",
  onViewChange,
  onNavigateToDeposit,
  onBalanceChange
}: MarketsViewProps) {
  const { formatCurrency, formatCompact } = useCurrency();
  const [view, setView] = useState<"markets" | "positions">(initialView);
  const [positionsTab, setPositionsTab] = useState<"open" | "settled">("open");
  const [polls, setPolls] = useState<PollSnapshot[]>([]);
  const [positions, setPositions] = useState<PollPositionView[]>([]);
  const [loading, setLoading] = useState(true);
  const [positionsLoading, setPositionsLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<PollSnapshot | null>(null);
  const [stakeAmount, setStakeAmount] = useState("");
  const [stakeSheetOpen, setStakeSheetOpen] = useState(false);
  // Set when a poll is opened from one ticket, so the settled banner speaks
  // for that bet instead of netting every bet on the poll.
  const [focusedPositionId, setFocusedPositionId] = useState<string | null>(null);
  const [stakeSheetOutcome, setStakeSheetOutcome] = useState<PollOutcomeKey>("yes");
  const [stakeError, setStakeError] = useState("");
  // The deliberate completion step: a successful stake keeps the sheet open
  // with a receipt until the user dismisses it.
  const [stakeReceipt, setStakeReceipt] = useState<{
    amount: number;
    outcomeKey: PollOutcomeKey;
    balance?: number;
    payoutPreview: number;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [activeCategory, setActiveCategory] = useState("All");
  const [activeSubcategory, setActiveSubcategory] = useState("All");

  const categoryTree = useMemo(() => normalizePollCategories(siteConfig?.pollCategories), [siteConfig?.pollCategories]);
  const categories = useMemo(() => {
    const configured = categoryTree.map((entry) => entry.name);
    const fromPolls = polls.map((poll) => poll.category).filter((value): value is string => Boolean(value));
    return Array.from(new Set([...configured, ...fromPolls]));
  }, [categoryTree, polls]);

  const categoryItems = useMemo(
    () =>
      categories.map((name) => ({
        name,
        icon: categoryTree.find((entry) => entry.name.toLowerCase() === name.toLowerCase())?.icon || ""
      })),
    [categories, categoryTree]
  );

  const subcategories = useMemo(
    () =>
      categoryTree
        .find((entry) => entry.name.toLowerCase() === activeCategory.toLowerCase())
        ?.children.map((child) => ({ name: child.name, icon: child.icon })) || [],
    [categoryTree, activeCategory]
  );

  const visiblePolls = useMemo(() => {
    let list = activeCategory === "All" ? polls : polls.filter((poll) => poll.category === activeCategory);
    if (activeSubcategory !== "All") {
      list = list.filter((poll) => (poll.subcategory || "") === activeSubcategory);
    }
    return list;
  }, [polls, activeCategory, activeSubcategory]);

  useEffect(() => {
    if (activeCategory !== "All" && !categories.includes(activeCategory)) setActiveCategory("All");
  }, [categories, activeCategory]);

  useEffect(() => {
    setActiveSubcategory("All");
  }, [activeCategory]);

  const balance = Number(userProfile?.points || 0);
  const stakedPollsEnabled = Boolean(siteConfig?.stakedPollsEnabled);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!stakeSheetOpen || submitting) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setStakeSheetOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stakeSheetOpen, submitting]);

  const loadPolls = useCallback(async (silent = false) => {
    try {
      const data = await readJson<{ polls: PollSnapshot[] }>(
        await fetch("/api/polls?status=open", { credentials: "same-origin" })
      );
      setPolls(Array.isArray(data.polls) ? data.polls : []);
      setError("");
    } catch (err: any) {
      if (!silent) setError(err?.message || "Markets could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadPositions = useCallback(async (silent = false) => {
    if (!silent) setPositionsLoading(true);
    try {
      const data = await readJson<{ positions: PollPositionView[] }>(
        await fetch("/api/polls/mine", { credentials: "same-origin" })
      );
      setPositions(Array.isArray(data.positions) ? data.positions : []);
    } catch (err: any) {
      setError(err?.message || "Your positions could not be loaded.");
    } finally {
      if (!silent) setPositionsLoading(false);
    }
  }, []);

  useEffect(() => {
    setView(initialView);
  }, [initialView]);

  useEffect(() => {
    void loadPolls();
    void loadPositions();
  }, [loadPolls, loadPositions]);

  useEffect(() => {
    const timer = setInterval(() => void loadPolls(true), 20_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void loadPolls(true);
        void loadPositions(true);
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [loadPolls, loadPositions]);

  // Live odds for the poll that is open. The server pushes a snapshot on
  // connect and one per stake/vote. EventSource reconnects by itself, so a dead
  // proxy degrades to the 20 s list poll instead of freezing the sheet.
  useEffect(() => {
    const pollId = selected?.id;
    if (!pollId || typeof EventSource === "undefined") {
      return;
    }
    const source = new EventSource(`/api/polls/${encodeURIComponent(pollId)}/stream`);
    source.onmessage = (event) => {
      try {
        const next = JSON.parse(event.data) as PollSnapshot;
        if (!next || next.id !== pollId) return;
        setSelected((current) => (current && current.id === pollId ? next : current));
        setPolls((current) => current.map((poll) => (poll.id === pollId ? next : poll)));
      } catch {
        // A malformed frame is ignored; the next snapshot replaces it.
      }
    };
    return () => {
      source.close();
    };
  }, [selected?.id]);

  const switchView = (next: "markets" | "positions") => {
    setView(next);
    onViewChange?.(next);
    if (next === "positions") void loadPositions(true);
    else void loadPolls(true);
  };

  const openDetail = (poll: PollSnapshot) => {
    setFocusedPositionId(null);
    setSelected(poll);
    setStakeAmount("");
    setStakeError("");
  };

  const openPosition = (position: PollPositionView) => {
    setFocusedPositionId(position.id);
    void (async () => {
      try {
        const data = await readJson<{ poll: PollSnapshot }>(
          await fetch(`/api/polls/${encodeURIComponent(position.pollId)}`, { credentials: "same-origin" })
        );
        setSelected(data.poll);
        setStakeAmount("");
        setStakeError("");
      } catch (err: any) {
        toast.error(err?.message || "This poll could not be opened.");
      }
    })();
  };

  const closeDetail = () => {
    setFocusedPositionId(null);
    setSelected(null);
    setStakeAmount("");
    setStakeError("");
    setStakeSheetOpen(false);
    void loadPolls(true);
    void loadPositions(true);
  };

  const showPositions = () => {
    setFocusedPositionId(null);
    setSelected(null);
    onViewChange?.("positions");
    switchView("positions");
  };

  const submitVote = async (outcomeKey: PollOutcomeKey) => {
    if (!selected || submitting) return;
    setSubmitting(true);
    try {
      const data = await readJson<{ poll: PollSnapshot }>(
        await fetch(`/api/polls/${encodeURIComponent(selected.id)}/vote`, {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ outcomeKey })
        })
      );
      setSelected(data.poll);
      toast.success("Vote counted.");
    } catch (err: any) {
      toast.error(err?.message || "Your vote was not saved.");
    } finally {
      setSubmitting(false);
    }
  };

  const clearVote = async () => {
    if (!selected || submitting) return;
    setSubmitting(true);
    try {
      const data = await readJson<{ poll: PollSnapshot }>(
        await fetch(`/api/polls/${encodeURIComponent(selected.id)}/vote`, {
          method: "DELETE",
          credentials: "same-origin"
        })
      );
      setSelected(data.poll);
      toast.success("Vote removed.");
    } catch (err: any) {
      toast.error(err?.message || "Your vote was not cleared.");
    } finally {
      setSubmitting(false);
    }
  };

  const openStakeSheet = (outcomeKey: PollOutcomeKey) => {
    if (!selected || selected.status !== "open" || selected.mode === "free") return;
    setStakeSheetOutcome(outcomeKey);
    setStakeAmount("");
    setStakeError("");
    setStakeReceipt(null);
    setStakeSheetOpen(true);
  };

  const closeStakeSheet = () => {
    if (submitting) return;
    setStakeSheetOpen(false);
    setStakeError("");
    setStakeReceipt(null);
  };

  const placeStake = async (outcomeKey: PollOutcomeKey, amount: number) => {
    if (!selected || submitting) return;
    const safeAmount = Math.floor(Number(amount));
    if (!Number.isFinite(safeAmount) || safeAmount <= 0) {
      setStakeError("Enter a stake in whole shillings.");
      return;
    }
    if (safeAmount > balance) {
      setStakeError("Your balance does not cover this stake.");
      return;
    }
    setSubmitting(true);
    setStakeError("");
    try {
      const data = await readJson<{ poll: PollSnapshot; balance?: number }>(
        await fetch(`/api/polls/${encodeURIComponent(selected.id)}/stake`, {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ outcomeKey, amount: safeAmount, clientRequestId: newClientRequestId() })
        })
      );
      setSelected(data.poll);
      if (typeof data.balance === "number") onBalanceChange?.(data.balance);
      setStakeReceipt({
        amount: safeAmount,
        outcomeKey,
        balance: data.balance,
        payoutPreview: sheetPreview.payout
      });
      setStakeAmount("");
      setStakeError("");
      void loadPositions(true);
    } catch (err: any) {
      const message = err?.message || "The stake was not placed.";
      // Cap violations are a limit, not a form error: surface them as a toast.
      if (/at most/i.test(message)) toast.error(message);
      else setStakeError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const chooseOutcome = (outcomeKey: PollOutcomeKey) => {
    if (!selected || selected.status !== "open") return;
    if (selected.mode === "free") {
      if (selected.myVote === outcomeKey) void clearVote();
      else void submitVote(outcomeKey);
      return;
    }
    openStakeSheet(outcomeKey);
  };

  const sheetOutcome = useMemo(
    () => selected?.outcomes.find((outcome) => outcome.key === stakeSheetOutcome) || selected?.outcomes[0] || null,
    [selected, stakeSheetOutcome]
  );

  const sheetPreview = useMemo(() => {
    if (!selected || !sheetOutcome) return { payout: 0, multiplier: 0 };
    const amount = Math.floor(Number(stakeAmount));
    if (!Number.isFinite(amount) || amount <= 0 || sheetOutcome.multiplier <= 0) {
      return { payout: 0, multiplier: sheetOutcome.multiplier };
    }
    return {
      payout: Math.floor(amount * sheetOutcome.multiplier),
      multiplier: sheetOutcome.multiplier
    };
  }, [selected, sheetOutcome, stakeAmount]);

  const myOpenPositions = useMemo(() => positions.filter((position) => position.status === "open"), [positions]);
  const settledPositions = useMemo(() => positions.filter((position) => position.status !== "open"), [positions]);
  const totalOpenStake = useMemo(
    () => myOpenPositions.reduce((sum, position) => sum + position.stake, 0),
    [myOpenPositions]
  );
  const realized = useMemo(
    () =>
      positions.reduce((sum, position) => {
        if (position.status === "won") return sum + position.payout - position.stake;
        if (position.status === "lost") return sum - position.stake;
        return sum;
      }, 0),
    [positions]
  );

  const detail = selected;
  const yes = detail?.outcomes.find((outcome) => outcome.key === "yes");
  const no = detail?.outcomes.find((outcome) => outcome.key === "no");
  const yesPct = yes?.impliedPct ?? 50;
  const noPct = no?.impliedPct ?? 50;
  const yesTone = yes?.color || "var(--theme-yes)";
  const noTone = no?.color || "var(--theme-no)";
  const yesName = yes?.shortLabel || yes?.label || "Yes";
  const noName = no?.shortLabel || no?.label || "No";
  const stakeValue = Math.floor(Number(stakeAmount) || 0);
  const isOpen = detail?.status === "open";
  const isFree = detail?.mode === "free";
  const myPositions = detail?.myPositions || [];
  // The per-account cap covers the sum of open stakes on this poll, so the
  // remaining room is cap minus what is already at risk here.
  const perUserCap = Number(detail?.perUserCap) || 0;
  const stakedOnPoll = myPositions
    .filter((position) => position.status === "open")
    .reduce((sum, position) => sum + position.stake, 0);
  const remainingCap = perUserCap > 0 ? Math.max(0, perUserCap - stakedOnPoll) : 0;
  const maxStake = perUserCap > 0 ? Math.min(balance, remainingCap) : balance;
  const overCap = perUserCap > 0 && stakeValue > remainingCap;
  const updateStakeAmount = (raw: string) => {
    const digits = raw.replace(/[^0-9]/g, "");
    const value = Math.floor(Number(digits) || 0);
    // Warn only on the way past the cap, not on every keystroke above it.
    if (perUserCap > 0 && value > remainingCap && stakeValue <= remainingCap) {
      toast.error(`You can stake at most ${formatCurrency(perUserCap)} on this poll.`);
    }
    setStakeAmount(digits);
  };
  const totalVotes = detail?.outcomes.reduce((sum, outcome) => sum + outcome.voteCount, 0) || 0;
  const detailClosingSoon = isOpen && Date.parse(String(detail?.closesAt || "")) - now < 60 * 60 * 1000;

  if (detail) {
    const openPositions = myPositions.filter((position) => position.status === "open");
    // One line for a settled poll: what happened to this account, in plain words.
    const settledPositions = myPositions.filter((position) => position.status !== "open");
    const wonPositions = settledPositions.filter((position) => position.status === "won");
    const wonPayout = wonPositions.reduce((sum, position) => sum + position.payout, 0);
    const wonStake = wonPositions.reduce((sum, position) => sum + position.stake, 0);
    const lostStake = settledPositions
      .filter((position) => position.status === "lost")
      .reduce((sum, position) => sum + position.stake, 0);
    const refundedStake = settledPositions
      .filter((position) => position.status === "refunded")
      .reduce((sum, position) => sum + position.stake, 0);
    const winnerName =
      detail.settledOutcomeKey === "yes" ? yesName : detail.settledOutcomeKey === "no" ? noName : null;
    // A poll can be won on one side and lost on the other: net the two so the
    // banner never says "won" while the account is actually down.
    // A ticket opened from the positions list speaks for itself; otherwise the
    // banner nets every settled bet on the poll.
    const focusedPosition =
      (focusedPositionId && settledPositions.find((position) => position.id === focusedPositionId)) || null;
    const profit = focusedPosition
      ? focusedPosition.status === "won"
        ? focusedPosition.payout - focusedPosition.stake
        : focusedPosition.status === "lost"
          ? -focusedPosition.stake
          : 0
      : wonPayout - wonStake - lostStake;
    const onlyRefunded = focusedPosition
      ? focusedPosition.status === "refunded"
      : wonPayout === 0 && lostStake === 0 && refundedStake > 0;
    const noActivity = !focusedPosition && settledPositions.length === 0;
    const resultTone = onlyRefunded
      ? "bg-amber-500/12 text-amber-600"
      : profit > 0
        ? "bg-emerald-500/12 text-emerald-500"
        : profit < 0
          ? "bg-[var(--theme-no-soft)] text-[var(--theme-no)]"
          : "bg-[var(--theme-card-border)] text-[var(--theme-text-muted)]";
    const ResultIcon = onlyRefunded ? Undo2 : profit > 0 ? Trophy : profit < 0 ? X : TrendingUp;
    const resultTitle = noActivity
      ? `${winnerName || "Result"} won`
      : onlyRefunded
        ? `${formatCurrency(focusedPosition ? focusedPosition.stake : refundedStake)} refunded`
        : profit > 0
          ? `You won ${formatCurrency(profit)}`
          : profit < 0
            ? `You lost ${formatCurrency(-profit)}`
            : "You broke even";
    const focusedSide = focusedPosition
      ? focusedPosition.outcomeKey === "yes"
        ? yesName
        : noName
      : "";
    const resultSubtitle = noActivity
      ? "You had no position"
      : onlyRefunded
        ? "This poll was voided · stakes returned"
        : focusedPosition
          ? [
              winnerName ? `${winnerName} won` : "Poll settled",
              `${focusedSide} · ${formatCurrency(focusedPosition.stake)} staked`
            ]
              .filter(Boolean)
              .join(" · ")
          : [
              winnerName ? `${winnerName} won` : "Poll settled",
              wonPayout > 0 ? `${formatCurrency(wonPayout)} paid` : "",
              lostStake > 0 ? `${formatCurrency(lostStake)} lost` : ""
            ]
              .filter(Boolean)
              .join(" · ");
    return (
      <div className="w-full pb-6">
        {/* Full-width banner; the back control and countdown sit on top of it. */}
        <div className="relative w-full overflow-hidden">
          {detail.image ? (
            <img src={detail.image} alt="" className="h-44 w-full object-cover" />
          ) : (
            <div className="grid h-40 w-full place-items-center bg-[var(--theme-primary)]/10">
              <PollAvatar image="" question={detail.question} size="4.5rem" />
            </div>
          )}
          <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-2 p-1.5">
            <button
              type="button"
              onClick={closeDetail}
              aria-label="Back"
              className="grid h-8 w-8 place-items-center rounded-full bg-black/45 text-white backdrop-blur-sm transition active:scale-95"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <span
              className={`flex items-center gap-1 rounded-full bg-black/45 px-2.5 py-1 text-[10px] font-bold backdrop-blur-sm ${
                detailClosingSoon ? "text-amber-400" : "text-white"
              }`}
            >
              <Clock className="h-3 w-3" />
              <CountdownFlow closesAt={detail.closesAt} now={now} />
            </span>
          </div>
        </div>

        <section className="px-3.5 pt-3">
          <h2 className="text-[18px] font-display font-black leading-[1.25] text-[var(--theme-text)]">
            {detail.question}
          </h2>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="rounded-full bg-[var(--theme-card-bg)] px-2 py-0.5 text-[9px] font-bold text-[var(--theme-text)]">
              #{detail.category}
            </span>
            <span className="rounded-full bg-[var(--theme-card-bg)] px-2 py-0.5 text-[9px] font-bold text-[var(--theme-text)]">
              {isFree ? (
                `${totalVotes} votes`
              ) : (
                <>
                  <span className="font-grotesk">{formatCompact(detail.poolTotal)}</span> vol
                </>
              )}
            </span>
            {!isOpen && (
              <span className="rounded-full bg-[var(--theme-card-bg)] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[var(--theme-text)] opacity-60">
                {detail.status === "settled" ? "Settled" : detail.status === "void" ? "Voided" : "Closed"}
              </span>
            )}
          </div>

          {detail.status === "closed" && (
            <div className="mt-3 rounded-xl bg-amber-500/10 px-2.5 py-2 text-[10.5px] font-semibold text-amber-600">
              Closed. The result is being finalised.
            </div>
          )}
          {detail.status === "settled" && (
            <div className="mt-3 flex items-center gap-3 rounded-[18px] bg-[var(--theme-card-bg)] px-3.5 py-3">
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${resultTone}`}>
                <ResultIcon className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold text-[var(--theme-text)]">{resultTitle}</p>
                <p className="mt-0.5 truncate text-[10.5px] font-medium text-[var(--theme-text-muted)]">
                  {resultSubtitle}
                </p>
              </div>
              {settledPositions.length > 0 && (
                <button
                  type="button"
                  onClick={showPositions}
                  className="flex shrink-0 items-center gap-0.5 text-[10px] font-bold text-[var(--theme-primary)]"
                >
                  View
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
          {detail.status === "void" && (
            <div className="mt-3 rounded-xl bg-amber-500/10 px-2.5 py-2 text-[10.5px] font-semibold text-amber-600">
              Voided. Open stakes were refunded.
            </div>
          )}
        </section>

        <section className="px-3.5 pt-3">
          {/* YES/NO progress, same reading as the market cards. */}
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-baseline gap-1.5">
              <span className="text-[9px] font-black uppercase tracking-wider text-[var(--theme-yes)]">
                {yes?.shortLabel || yes?.label || "Yes"}
              </span>
              <span className="font-grotesk text-[22px] font-black leading-none tabular-nums text-[var(--theme-yes)]">
                {yesPct}%
              </span>
            </p>
            <p className="flex items-baseline gap-1.5">
              <span className="text-[9px] font-black uppercase tracking-wider text-[var(--theme-no)]">
                {no?.shortLabel || no?.label || "No"}
              </span>
              <span className="font-grotesk text-[22px] font-black leading-none tabular-nums text-[var(--theme-no)]">
                {noPct}%
              </span>
            </p>
          </div>

          <div className="mt-1.5 flex h-2 gap-[3px] overflow-hidden rounded-full bg-[var(--theme-bg)]">
            <span
              className="h-full rounded-full bg-[var(--theme-yes-fill)] transition-[width] duration-500"
              style={{ width: `${yesPct}%` }}
            />
            <span className="h-full flex-1 rounded-full bg-[var(--theme-no-fill)]" />
          </div>

          {/* The two entry points: side, multiplier (or vote share) and the
              admin's reason for that side when one is set. */}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <PredictionOption
              side="yes"
              label={yes?.label}
              shortLabel={yes?.shortLabel}
              color={yes?.color}
              metric={isFree ? `${yes?.impliedPct ?? 50}%` : multiplierLabel(yes?.multiplier)}
              description={yes?.description}
              ctaLabel={isFree ? `Vote ${yes?.shortLabel || yes?.label || "Yes"}` : undefined}
              selected={isFree ? detail.myVote === "yes" : stakeSheetOpen && stakeSheetOutcome === "yes"}
              disabled={!isOpen || submitting}
              onClick={() => chooseOutcome("yes")}
            />
            <PredictionOption
              side="no"
              label={no?.label}
              shortLabel={no?.shortLabel}
              color={no?.color}
              metric={isFree ? `${no?.impliedPct ?? 50}%` : multiplierLabel(no?.multiplier)}
              description={no?.description}
              ctaLabel={isFree ? `Vote ${no?.shortLabel || no?.label || "No"}` : undefined}
              selected={isFree ? detail.myVote === "no" : stakeSheetOpen && stakeSheetOutcome === "no"}
              disabled={!isOpen || submitting}
              onClick={() => chooseOutcome("no")}
            />
          </div>

          {isFree && (
            <p className="mt-2 text-[10px] leading-relaxed text-[var(--theme-text-muted)]">
              One vote per account. You can change it before close.
            </p>
          )}
        </section>

        {/* Open positions on this poll, newest first, three at most. */}
        {openPositions.length > 0 && (
          <section className="mx-3.5 mt-3 rounded-[18px] bg-[var(--theme-bg)]/70 p-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[9px] font-black uppercase tracking-[0.14em] text-[var(--theme-text-muted)]">
                Open positions #{openPositions.length}
              </h3>
              <button
                type="button"
                onClick={showPositions}
                className="text-[10px] font-bold text-[var(--theme-primary)]"
              >
                View all
              </button>
            </div>
            <div className="mt-2 space-y-1.5">
              {openPositions.slice(0, 3).map((position) => (
                <div key={position.id} className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className={`min-w-[56px] shrink-0 rounded-full border px-2 py-0.5 text-center text-[8.5px] font-black uppercase tracking-wider ${sideClass(position.outcomeKey)}`}
                    >
                      {position.outcomeKey === "yes" ? yes?.shortLabel || "Yes" : no?.shortLabel || "No"}
                    </span>
                    <span className="truncate text-[11px] font-bold tabular-nums text-[var(--theme-text)]">
                      {formatCurrency(position.stake)}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 font-grotesk text-[11px] font-black tabular-nums ${
                      position.outcomeKey === "yes" ? "text-[var(--theme-yes)]" : "text-[var(--theme-no)]"
                    }`}
                  >
                    {multiplierLabel(position.outcomeKey === "yes" ? yes?.multiplier : no?.multiplier)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {isOpen && !isFree && !stakedPollsEnabled && (
          <p className="mt-2 px-3.5 text-[10.5px] leading-relaxed text-[var(--theme-text-muted)]">
            Staked polls are not enabled yet.
          </p>
        )}

        {detail.rulesText && (
          <details className="group px-3.5 py-3">
            <summary className="flex cursor-pointer list-none items-center justify-between text-[10.5px] font-bold text-[var(--theme-text-muted)]">
              <span>Rules</span>
              <span className="transition-transform group-open:rotate-180">▾</span>
            </summary>
            <div className="mt-2 space-y-2 text-[10.5px] leading-relaxed text-[var(--theme-text-muted)]">
              {detail.rulesText && <p>{detail.rulesText}</p>}
            </div>
          </details>
        )}

        {(detail.description || detail.resolutionSourceUrl) && (
          <div className="px-3.5 py-3">
            {detail.description && (
              <section className="space-y-1">
                <h3 className="text-[9px] font-black uppercase tracking-wider text-[var(--theme-text-muted)]">
                  Details
                </h3>
                <p className="whitespace-pre-line break-words text-[11px] leading-relaxed text-[var(--theme-text)]">
                  {detail.description}
                </p>
              </section>
            )}
            {detail.resolutionSourceUrl && (
              <a
                href={detail.resolutionSourceUrl}
                target="_blank"
                rel="noreferrer"
                className="group mt-2 flex items-start gap-2 border-t border-[var(--theme-card-border)] pt-3 transition active:scale-[0.98]"
              >
                <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--theme-primary)]" />
                <span className="min-w-0">
                  <span className="block text-[9px] font-black uppercase tracking-wider text-[var(--theme-text-muted)]">
                    Source
                  </span>
                  <span className="mt-0.5 block break-words text-[11px] font-semibold text-[var(--theme-primary)] group-hover:underline">
                    {detail.resolutionSourceUrl}
                  </span>
                </span>
              </a>
            )}
          </div>
        )}

        {createPortal(
          <AnimatePresence>
            {stakeSheetOpen && selected && selected.mode === "staked" && selected.status === "open" && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="fixed inset-0 z-50 flex items-end justify-center bg-black/85 backdrop-blur-[2px] sm:items-end"
                onClick={closeStakeSheet}
              >
                <motion.div
                  initial={reduceMotion ? { opacity: 0 } : { y: "100%" }}
                  animate={reduceMotion ? { opacity: 1 } : { y: 0 }}
                  exit={reduceMotion ? { opacity: 0 } : { y: "100%" }}
                  transition={reduceMotion ? { duration: 0.15 } : { type: "spring", bounce: 0.1, duration: 0.36 }}
                  onClick={(event) => event.stopPropagation()}
                  role="dialog"
                  aria-modal="true"
                  aria-label="Place a stake"
                  className="relative flex h-[80dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-[28px] border-t border-[var(--theme-card-border)] bg-[var(--theme-bg)] shadow-[0_-24px_64px_rgba(0,0,0,0.35)]"
                >
                  <div className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-[var(--theme-card-border)]" />

                  <div className="shrink-0 px-4 pt-3">
                    {/* Thumbnail + meta + title, per the sheet wireframe. */}
                    <div className="flex items-start gap-2.5">
                      <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-[var(--theme-card-bg)]">
                        {selected.image ? (
                          <img src={selected.image} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <div className="grid h-full w-full place-items-center bg-[var(--theme-primary)]/10">
                            <PollAvatar image="" question={selected.question} size="2.5rem" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-[10px] font-semibold text-[var(--theme-text-muted)]">
                            #{selected.category}
                          </p>
                          {!stakeReceipt && (
                            <span className="flex shrink-0 items-center gap-1 rounded-full bg-black/45 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-sm">
                              <Clock className="h-3 w-3" />
                              <CountdownFlow closesAt={selected.closesAt} now={now} />
                            </span>
                          )}
                        </div>
                        <h3 className="mt-0.5 text-[15px] font-display font-black leading-[1.25] text-[var(--theme-text)]">
                          {selected.question}
                        </h3>
                      </div>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto px-4 pb-5">
                    {stakeReceipt ? (
                      <div className="pt-3">
                        {/* Hero: the side, in its own colour, with the amount. */}
                        <div
                          className="overflow-hidden rounded-2xl"
                          style={{
                            backgroundColor:
                              stakeReceipt.outcomeKey === "yes"
                                ? "var(--theme-yes-fill)"
                                : "var(--theme-no-fill)"
                          }}
                        >
                          <div className="flex flex-col items-center px-4 py-6 text-center text-white">
                            <div className="flex items-center justify-center gap-2">
                              <span className="grid h-8 w-8 place-items-center rounded-full bg-white">
                                <Check
                                  className="h-5 w-5"
                                  strokeWidth={3}
                                  style={{
                                    color:
                                      stakeReceipt.outcomeKey === "yes"
                                        ? "var(--theme-yes-fill)"
                                        : "var(--theme-no-fill)"
                                  }}
                                />
                              </span>
                              <p className="font-grotesk text-[48px] font-black leading-none tracking-tight">
                                {stakeReceipt.outcomeKey === "yes" ? "YES" : "NO"}
                              </p>
                            </div>
                            <p className="mt-2 text-[13px] font-bold tabular-nums opacity-90">
                              {formatCurrency(stakeReceipt.amount)}
                            </p>
                          </div>
                        </div>

                        {/* Payout readout: label, multiplier, amount. */}
                        <div className="mt-4 text-center">
                          <p className="text-[9px] font-black uppercase tracking-[0.14em] text-[var(--theme-text-muted)]">
                            Potential payout
                          </p>
                          <p
                            className="mt-1 font-grotesk text-[15px] font-black tabular-nums"
                            style={{
                              color:
                                stakeReceipt.outcomeKey === "yes" ? "var(--theme-yes)" : "var(--theme-no)"
                            }}
                          >
                            {stakeReceipt.amount > 0
                              ? multiplierLabel(stakeReceipt.payoutPreview / stakeReceipt.amount)
                              : "—"}
                          </p>
                          <p className="mt-1 font-grotesk text-[24px] font-black tabular-nums text-[var(--theme-text)]">
                            {formatCurrency(stakeReceipt.payoutPreview)}
                          </p>
                        </div>

                        {/* Three steps: placed, closes, settles. */}
                        <div className="relative ml-1 mt-4 space-y-4 pl-6 before:absolute before:bottom-2 before:left-[9px] before:top-2 before:w-px before:bg-[var(--theme-card-border)]">
                          <div className="relative">
                            <span className="absolute -left-6 top-0 grid h-[18px] w-[18px] place-items-center rounded-full bg-emerald-500 text-white">
                              <Check className="h-2.5 w-2.5" strokeWidth={4} />
                            </span>
                            <p className="text-[11px] font-bold text-[var(--theme-text)]">Placed</p>
                          </div>
                          <div className="relative">
                            <span className="absolute -left-6 top-0 grid h-[18px] w-[18px] place-items-center rounded-full border border-[var(--theme-card-border)] bg-[var(--theme-bg)] text-[var(--theme-text-muted)]">
                              <Clock className="h-2.5 w-2.5" />
                            </span>
                            <p className="text-[11px] font-semibold text-[var(--theme-text)]">
                              Poll closes in <CountdownFlow closesAt={selected.closesAt} now={now} />
                            </p>
                          </div>
                          <div className="relative">
                            <span className="absolute -left-6 top-0 grid h-[18px] w-[18px] place-items-center rounded-full border border-[var(--theme-card-border)] bg-[var(--theme-bg)] text-[8px] font-black text-[var(--theme-text-muted)]">
                              3
                            </span>
                            <p className="text-[11px] font-semibold text-[var(--theme-text-muted)]">Settles</p>
                          </div>
                        </div>

                        <p className="mt-4 text-[10px] leading-relaxed text-[var(--theme-text-muted)]">
                          Your position is open. It settles when the poll closes and the outcome is resolved.
                        </p>
                      </div>
                    ) : (
                      <>
                        {/* Side selector: only the picked side is filled. */}
                        <div className="mt-4 grid grid-cols-2 gap-2">
                          {(["yes", "no"] as const).map((key) => {
                            const active = stakeSheetOutcome === key;
                            const fill = key === "yes" ? "var(--theme-yes-fill)" : "var(--theme-no-fill)";
                            const multiplier = key === "yes" ? yes?.multiplier : no?.multiplier;
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() => {
                                  setStakeSheetOutcome(key);
                                  setStakeError("");
                                }}
                                aria-pressed={active}
                                style={active ? { backgroundColor: fill, borderColor: fill } : undefined}
                                className={`flex h-14 items-center justify-center gap-1.5 rounded-2xl border text-[13px] font-black uppercase tracking-wider transition active:scale-[0.98] ${
                                  active
                                    ? "text-white"
                                    : "border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/40 text-[var(--theme-text-muted)]"
                                }`}
                              >
                                {key === "yes" ? yesName : noName}
                                <span className="font-grotesk text-[10.5px] font-bold opacity-85">
                                  {multiplierLabel(multiplier)}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                        <p className="mt-2.5 text-[10.5px] leading-relaxed text-[var(--theme-text-muted)]">
                          You&apos;re betting{" "}
                          <span
                            className="font-black"
                            style={{ color: stakeSheetOutcome === "yes" ? yesTone : noTone }}
                          >
                            {stakeSheetOutcome === "yes" ? yesName : noName}
                          </span>
                          {(stakeSheetOutcome === "yes" ? yes?.description : no?.description)
                            ? ` · ${stakeSheetOutcome === "yes" ? yes?.description : no?.description}`
                            : ""}
                        </p>

                        {/* Amount: unit muted, number is the hero. */}
                        <div className="mt-5 flex items-end gap-2 pb-2">
                          <span className="pb-2 text-[18px] font-bold text-[var(--theme-text-muted)]">UGX</span>
                          <input
                            autoFocus
                            inputMode="numeric"
                            aria-label="Stake amount"
                            value={stakeAmount ? Number(stakeAmount).toLocaleString("en-US") : ""}
                            onChange={(event) => updateStakeAmount(event.target.value)}
                            placeholder="0"
                            className="input-bare min-w-0 flex-1 font-grotesk text-[48px] font-black leading-none tabular-nums text-[var(--theme-text)] placeholder:opacity-25"
                          />
                        </div>

                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {[1_000, 5_000, 10_000].map((chip) => (
                            <button
                              key={chip}
                              type="button"
                              onClick={() =>
                                updateStakeAmount(String((Math.floor(Number(stakeAmount) || 0)) + chip))
                              }
                              className="h-8 rounded-lg bg-[var(--theme-card-bg)] px-2.5 text-[10.5px] font-bold text-[var(--theme-text)] transition active:scale-95"
                            >
                              +{chip / 1_000}k
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => setStakeAmount(String(maxStake))}
                            className="h-8 rounded-lg bg-[var(--theme-card-bg)] px-2.5 text-[10.5px] font-bold text-[var(--theme-text)] transition active:scale-95"
                          >
                            Max
                          </button>
                        </div>

                        {/* Summary for the selected side. */}
                        <div className="mt-4 space-y-1.5 rounded-2xl bg-[var(--theme-card-bg)] p-3">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-[10px] font-semibold text-[var(--theme-text-muted)]">
                              Multiplier
                            </span>
                            <span
                              className="font-grotesk text-[14px] font-black tabular-nums"
                              style={{ color: stakeSheetOutcome === "yes" ? yesTone : noTone }}
                            >
                              {multiplierLabel(sheetPreview.multiplier)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-[10px] font-semibold text-[var(--theme-text-muted)]">
                              Potential payout
                            </span>
                            <span className="font-grotesk text-[14px] font-black tabular-nums text-[var(--theme-text)]">
                              {sheetPreview.payout > 0 ? formatCurrency(sheetPreview.payout) : "—"}
                            </span>
                          </div>
                        </div>

                        {stakeError && (
                          <p className="mt-2 text-[10.5px] font-semibold text-[var(--theme-no)]">{stakeError}</p>
                        )}
                      </>
                    )}
                  </div>

                  <div className="shrink-0 bg-[var(--theme-bg)] px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3">
                    {stakeReceipt ? (
                      <button
                        type="button"
                        onClick={closeStakeSheet}
                        className="flex h-14 w-full items-center justify-center rounded-2xl bg-[var(--theme-primary)] text-[13px] font-black uppercase tracking-wider text-[var(--theme-on-primary)] transition active:scale-[0.99]"
                      >
                        Done
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={
                            submitting ||
                            stakeValue <= 0 ||
                            stakeValue < Number(selected.minStake || 0) ||
                            stakeValue > balance ||
                            overCap
                          }
                          onClick={() => void placeStake(stakeSheetOutcome, stakeValue)}
                          style={{
                            backgroundColor:
                              stakeSheetOutcome === "yes"
                                ? "var(--theme-yes-fill)"
                                : "var(--theme-no-fill)"
                          }}
                          className="flex h-14 w-full items-center justify-center rounded-2xl text-[13px] font-black uppercase tracking-wider text-white transition active:scale-[0.99] disabled:opacity-40"
                        >
                          {submitting
                            ? "Placing stake…"
                            : `Stake ${stakeSheetOutcome === "yes" ? yesName : noName}${
                                stakeValue > 0 ? ` · ${formatCurrency(stakeValue)}` : ""
                              }`}
                        </button>
                      </>
                    )}
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
      </div>
    );
  }

  const shownPositions = positionsTab === "open" ? myOpenPositions : settledPositions;

  return (
    <div className="w-full space-y-3 px-1.5 pb-4">
      {view === "markets" && myOpenPositions.length > 0 && (
        <button
          type="button"
          onClick={() => switchView("positions")}
          className="flex w-full items-center gap-3 rounded-[18px] bg-[var(--theme-card-bg)] px-3.5 py-3 text-left transition active:scale-[0.99]"
        >
          <BrandLogo siteConfig={siteConfig} className="flex h-7 w-7 shrink-0 items-center justify-center" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold leading-tight text-[var(--theme-text)]">
              {myOpenPositions.length} open position{myOpenPositions.length === 1 ? "" : "s"}
            </span>
            <span className="mt-0.5 block text-[10.5px] font-medium text-[var(--theme-text-muted)]">
              View bets
            </span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-[var(--theme-text)]" />
        </button>
      )}

      {view === "markets" && (
        <div className="space-y-2">
          <CategoryTabs items={categoryItems} active={activeCategory} onSelect={setActiveCategory} />
          {activeCategory !== "All" && (
            <SubcategoryTabs items={subcategories} active={activeSubcategory} onSelect={setActiveSubcategory} />
          )}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-[var(--theme-no-border)] bg-[var(--theme-no-soft)] px-3 py-2 text-[11px] font-semibold text-[var(--theme-no)]">
          {error}
        </div>
      )}

      {view === "positions" ? (
        <div className="space-y-3">
          <div className="rounded-[16px] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/60 p-3">
            <p className="text-[8.5px] font-black uppercase tracking-wider text-[var(--theme-text-muted)]">P&amp;L</p>
            <p className="mt-0.5 truncate text-[17px] font-black tabular-nums text-[var(--theme-text)]">
              {formatCurrency(realized)}
            </p>
          </div>

          <div className="flex gap-4 border-b border-[var(--theme-card-border)]">
            {(["open", "settled"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setPositionsTab(tab)}
                aria-pressed={positionsTab === tab}
                className={`relative -mb-px px-1 pb-2 text-[11px] font-bold transition-colors duration-300 ${
                  positionsTab === tab
                    ? "text-[var(--theme-text)]"
                    : "text-[var(--theme-text-muted)]"
                }`}
              >
                {tab === "open" ? "Open tickets" : "Closed tickets"}
                <span className="ml-1 opacity-60">
                  {tab === "open" ? myOpenPositions.length : settledPositions.length}
                </span>
                {positionsTab === tab && (
                  <motion.span
                    layoutId="positions-tab-underline"
                    className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-[var(--theme-text)]"
                    transition={
                      reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 40 }
                    }
                  />
                )}
              </button>
            ))}
          </div>

          {positionsLoading && positions.length === 0 && (
            <div className="space-y-2">
              {[0, 1, 2].map((index) => (
                <div
                  key={index}
                  className="h-28 skeleton-soft rounded-[20px] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/40"
                />
              ))}
            </div>
          )}

          {!positionsLoading && shownPositions.length === 0 && (
            <div className="flex min-h-[50vh] flex-col items-center justify-center rounded-[22px] px-5 py-8 text-center">
              <TrendingUp className="mx-auto h-6 w-6 text-[var(--theme-primary)] opacity-70" />
              <p className="mt-2 text-xs font-bold text-[var(--theme-text)]">
                {positionsTab === "open" ? "No open tickets" : "No closed tickets"}
              </p>
              {positionsTab === "settled" && (
                <p className="mx-auto mt-1 max-w-[240px] text-[10.5px] leading-relaxed text-[var(--theme-text-muted)]">
                  Results you have settled will appear here with what you won or lost.
                </p>
              )}
              {positionsTab === "open" && (
                <button
                  type="button"
                  onClick={() => switchView("markets")}
                  className="mt-3 rounded-full border border-[var(--theme-primary)]/50 px-3 py-1.5 text-[10.5px] font-bold text-[var(--theme-primary)] transition active:scale-95"
                >
                  Browse markets
                </button>
              )}
            </div>
          )}

          <motion.div
            key={positionsTab}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: reduceMotion ? 0.01 : 0.18, ease: [0.23, 1, 0.32, 1] }}
            className="space-y-2"
          >
            {shownPositions.map((position) => (
              <PositionCard
                key={position.id}
                position={position}
                now={now}
                formatCurrency={formatCurrency}
                onOpen={openPosition}
              />
            ))}
          </motion.div>

          {positionsTab === "open" && myOpenPositions.length > 0 && (
            <p className="px-1 text-[9.5px] leading-relaxed text-[var(--theme-text-muted)]">
              Open stake {formatCurrency(totalOpenStake)} is at risk until each poll closes.
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {loading && (
            <div className="space-y-2">
              {[0, 1, 2].map((index) => (
                <div
                  key={index}
                  className="h-28 skeleton-soft rounded-[20px] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/40"
                />
              ))}
            </div>
          )}

          {!loading && polls.length > 0 && visiblePolls.length === 0 && (
            <p className="rounded-xl px-3 py-6 text-center text-[11px] text-[var(--theme-text-muted)]">
              No open polls in {activeCategory}.
            </p>
          )}

          {!loading && polls.length === 0 && !error && (
            <div className="flex min-h-[55vh] flex-col items-center justify-center rounded-[22px] px-5 py-8 text-center">
              <TrendingUp className="mx-auto h-6 w-6 text-[var(--theme-primary)] opacity-70" />
              <p className="mt-2 text-xs font-bold text-[var(--theme-text)]">No open polls</p>
            </div>
          )}

          <motion.div
            key={`${activeCategory}-${activeSubcategory}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: reduceMotion ? 0.01 : 0.18, ease: [0.23, 1, 0.32, 1] }}
            className="space-y-2"
          >
            {visiblePolls.map((poll) => (
              <PollCard
                key={poll.id}
                poll={poll}
                now={now}
                formatCompact={formatCompact}
                onOpen={openDetail}
              />
            ))}
          </motion.div>
        </div>
      )}
    </div>
  );
}
