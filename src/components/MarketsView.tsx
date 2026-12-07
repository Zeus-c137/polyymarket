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
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { ArrowLeft, ArrowRight, Check, Clock, Coins, ExternalLink, RefreshCw, TrendingUp, X } from "lucide-react";
import { toast } from "sonner";
import { useCurrency } from "../currency";
import type { PollOutcomeKey, PollPositionView, PollSnapshot, UserProfile } from "../types";
import OddsDial from "./polls/OddsDial";
import PollAvatar from "./polls/PollAvatar";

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

function countdown(closesAt: string, now: number): string {
  const remaining = Date.parse(String(closesAt || "")) - now;
  if (!Number.isFinite(remaining)) return "closing soon";
  if (remaining <= 0) return "closed";
  const minutes = Math.floor(remaining / 60_000);
  if (minutes < 60) return `${minutes}m left`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m left`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h left`;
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
  formatCurrency,
  onOpen,
  index
}: {
  poll: PollSnapshot;
  now: number;
  formatCurrency: (amount: number) => string;
  onOpen: (poll: PollSnapshot) => void;
  index: number;
}) {
  const reduceMotion = useReducedMotion();
  const stagger = reduceMotion ? 0 : Math.min(index, 4) * 0.04;
  const yes = poll.outcomes.find((outcome) => outcome.key === "yes");
  const no = poll.outcomes.find((outcome) => outcome.key === "no");
  const yesPct = yes?.impliedPct ?? 50;
  const noPct = no?.impliedPct ?? 50;
  const isFree = poll.mode === "free";
  const votes = poll.outcomes.reduce((sum, outcome) => sum + outcome.voteCount, 0);
  const ownStake = poll.myStake || 0;

  return (
    <motion.button
      type="button"
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={reduceMotion ? { duration: 0.01 } : { duration: 0.22, ease: [0.23, 1, 0.32, 1], delay: stagger }}
      onClick={() => onOpen(poll)}
      className="w-full rounded-[20px] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-3 text-left transition-transform duration-100 active:scale-[0.98]"
    >
      <div className="flex items-start gap-2.5">
        <PollAvatar image={poll.image} question={poll.question} size="2.75rem" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="line-clamp-2 min-w-0 text-[13px] font-bold leading-[1.35] text-[var(--theme-text)]">
              {poll.question}
            </p>
            <span className="mt-0.5 shrink-0 rounded-full bg-[var(--theme-primary)]/10 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider text-[var(--theme-primary)]">
              {isFree ? "Free" : "Live"}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-[9.5px] font-semibold text-[var(--theme-text-muted)]">
            <span className="truncate">{poll.category}</span>
            <span className="h-0.5 w-0.5 shrink-0 rounded-full bg-current opacity-40" />
            <span className="flex shrink-0 items-center gap-1">
              <Clock className="h-3 w-3" />
              {countdown(poll.closesAt, now)}
            </span>
          </div>
        </div>
        <OddsDial yesPct={yesPct} noPct={noPct} size={58} compact status={poll.status} />
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 border-t border-dashed border-[var(--theme-card-border)] pt-2 text-[9.5px] font-semibold text-[var(--theme-text-muted)]">
        <span className="flex min-w-0 items-center gap-1">
          {isFree ? (
            <>
              <TrendingUp className="h-3 w-3 shrink-0" />
              <span className="truncate">{votes} votes</span>
            </>
          ) : (
            <>
              <Coins className="h-3 w-3 shrink-0" />
              <span className="truncate">{formatCurrency(poll.poolTotal)} pool</span>
            </>
          )}
        </span>
        {ownStake > 0 ? (
          <span className="shrink-0 font-bold text-[var(--theme-primary)]">You staked {formatCurrency(ownStake)}</span>
        ) : poll.myVote ? (
          <span className="shrink-0 font-bold text-[var(--theme-primary)]">
            You voted {poll.myVote === "yes" ? "Yes" : "No"}
          </span>
        ) : (
          <span className="shrink-0">{poll.status === "open" ? "Open" : "Closed"}</span>
        )}
      </div>
    </motion.button>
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

  return (
    <motion.button
      type="button"
      layout
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      onClick={() => onOpen(position)}
      className="w-full rounded-[20px] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-3 text-left transition-transform duration-100 active:scale-[0.98]"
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
                {poll.status === "open"
                  ? `Closes ${countdown(poll.closesAt, now)}`
                  : poll.status === "void"
                    ? "Voided"
                    : "Settled"}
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
            <span className="flex shrink-0 items-center gap-1">
              <Clock className="h-3 w-3" />
              {countdown(poll.closesAt, now)}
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
    </motion.button>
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
  const { formatCurrency } = useCurrency();
  const [view, setView] = useState<"markets" | "positions">(initialView);
  const [positionsTab, setPositionsTab] = useState<"open" | "settled">("open");
  const [polls, setPolls] = useState<PollSnapshot[]>([]);
  const [positions, setPositions] = useState<PollPositionView[]>([]);
  const [loading, setLoading] = useState(true);
  const [positionsLoading, setPositionsLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<PollSnapshot | null>(null);
  const [live, setLive] = useState(false);
  const [stakeAmount, setStakeAmount] = useState("");
  const [stakeSheetOpen, setStakeSheetOpen] = useState(false);
  const [stakeSheetOutcome, setStakeSheetOutcome] = useState<PollOutcomeKey>("yes");
  const [stakeError, setStakeError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [activeCategory, setActiveCategory] = useState("All");

  const categories = useMemo(() => {
    const configured = Array.isArray(siteConfig?.pollCategories)
      ? siteConfig.pollCategories.filter((value: unknown) => typeof value === "string" && value.trim())
      : [];
    const fromPolls = polls.map((poll) => poll.category).filter((value): value is string => Boolean(value));
    return Array.from(new Set([...configured, ...fromPolls]));
  }, [siteConfig?.pollCategories, polls]);

  const visiblePolls = useMemo(
    () => (activeCategory === "All" ? polls : polls.filter((poll) => poll.category === activeCategory)),
    [polls, activeCategory]
  );

  useEffect(() => {
    if (activeCategory !== "All" && !categories.includes(activeCategory)) setActiveCategory("All");
  }, [categories, activeCategory]);

  const balance = Number(userProfile?.points || 0);
  const stakedPollsEnabled = Boolean(siteConfig?.stakedPollsEnabled);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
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
      setLive(false);
      return;
    }
    const source = new EventSource(`/api/polls/${encodeURIComponent(pollId)}/stream`);
    source.onopen = () => setLive(true);
    source.onmessage = (event) => {
      try {
        const next = JSON.parse(event.data) as PollSnapshot;
        if (!next || next.id !== pollId) return;
        setLive(true);
        setSelected((current) => (current && current.id === pollId ? next : current));
        setPolls((current) => current.map((poll) => (poll.id === pollId ? next : poll)));
      } catch {
        // A malformed frame is ignored; the next snapshot replaces it.
      }
    };
    source.onerror = () => setLive(false);
    return () => {
      source.close();
      setLive(false);
    };
  }, [selected?.id]);

  const switchView = (next: "markets" | "positions") => {
    setView(next);
    onViewChange?.(next);
    if (next === "positions") void loadPositions(true);
    else void loadPolls(true);
  };

  const openDetail = (poll: PollSnapshot) => {
    setSelected(poll);
    setStakeAmount("");
    setStakeError("");
  };

  const openPosition = (position: PollPositionView) => {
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
    setSelected(null);
    setStakeAmount("");
    setStakeError("");
    setStakeSheetOpen(false);
    setLive(false);
    void loadPolls(true);
    void loadPositions(true);
  };

  const showPositions = () => {
    setSelected(null);
    setLive(false);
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
    setStakeSheetOpen(true);
  };

  const closeStakeSheet = () => {
    if (submitting) return;
    setStakeSheetOpen(false);
    setStakeError("");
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
      setStakeAmount("");
      setStakeSheetOpen(false);
      setStakeError("");
      toast.success("Stake placed.");
      void loadPositions(true);
    } catch (err: any) {
      setStakeError(err?.message || "The stake was not placed.");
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
  const isOpen = detail?.status === "open";
  const isFree = detail?.mode === "free";
  const myPositions = detail?.myPositions || [];
  const mySide = myPositions.find((position) => position.status === "open")?.outcomeKey || null;
  const totalVotes = detail?.outcomes.reduce((sum, outcome) => sum + outcome.voteCount, 0) || 0;

  if (detail) {
    return (
      <div className="w-full px-1.5 pb-6">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={closeDetail}
            className="flex items-center gap-1 rounded-full border border-[var(--theme-card-border)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--theme-text)] active:scale-95 transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {view === "positions" ? "Positions" : "Markets"}
          </button>
          <div className="flex items-center gap-1.5">
            <span className="rounded-full border border-[var(--theme-card-border)] px-2 py-1 text-[10px] font-bold text-[var(--theme-text)] opacity-70">
              {detail.category}
            </span>
            {isOpen ? (
              <span
                className={`flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-bold uppercase tracking-wider ${
                  live
                    ? "border-emerald-600/40 text-emerald-600"
                    : "border-[var(--theme-card-border)] text-[var(--theme-text)] opacity-60"
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${live ? "bg-emerald-600" : "bg-[var(--theme-text)]/40"}`} />
                {live ? "Live" : "Open"}
              </span>
            ) : (
              <span className="rounded-full border border-[var(--theme-card-border)] px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--theme-text)] opacity-60">
                {detail.status === "settled" ? "Settled" : detail.status === "void" ? "Voided" : "Closed"}
              </span>
            )}
          </div>
        </div>

        <section className="px-3.5 pb-4 pt-1">
          <div className="flex items-start gap-3">
            <PollAvatar image={detail.image} question={detail.question} size="3.5rem" />
            <div className="min-w-0 flex-1">
              <h2 className="text-[17px] font-display font-black leading-[1.25] text-[var(--theme-text)]">
                {detail.question}
              </h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10.5px] font-semibold text-[var(--theme-text-muted)]">
                <span className="flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {countdown(detail.closesAt, now)}
                </span>
                <span className="flex items-center gap-1">
                  {isFree ? <TrendingUp className="h-3 w-3" /> : <Coins className="h-3 w-3" />}
                  {isFree ? `${totalVotes} votes` : `${formatCurrency(detail.poolTotal)} pool`}
                </span>
                <span className="rounded-full bg-[var(--theme-primary)]/10 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider text-[var(--theme-primary)]">
                  {isFree ? "Free" : "Staked"}
                </span>
              </div>
            </div>
          </div>

          {detail.status === "closed" && (
            <div className="mt-3 rounded-xl bg-amber-500/10 px-2.5 py-2 text-[10.5px] font-semibold text-amber-600">
              Closed. The result is being finalised.
            </div>
          )}
          {detail.status === "settled" && (
            <div className="mt-3 rounded-xl bg-emerald-600/10 px-2.5 py-2 text-[10.5px] font-semibold text-emerald-600">
              Resolved: {detail.settledOutcomeKey === "yes" ? "Yes" : "No"}.
            </div>
          )}
          {detail.status === "settled" && detail.resolution && (
            <div className="mt-2 rounded-xl border border-[var(--theme-card-border)] px-2.5 py-2 text-[10px] leading-relaxed text-[var(--theme-text-muted)]">
              <p className="font-black uppercase tracking-wider">Resolution receipt · {detail.resolution.status}</p>
              {(detail.resolution.proposedAt || detail.resolution.finalizedAt) && (
                <p className="mt-0.5">
                  {detail.resolution.proposedAt
                    ? `Proposed ${new Date(detail.resolution.proposedAt).toLocaleDateString()}`
                    : ""}
                  {detail.resolution.confirmedAt
                    ? ` · confirmed ${new Date(detail.resolution.confirmedAt).toLocaleDateString()}`
                    : ""}
                  {detail.resolution.finalizedAt
                    ? ` · finalized ${new Date(detail.resolution.finalizedAt).toLocaleDateString()}`
                    : ""}
                </p>
              )}
              {detail.resolution.challenged && (
                <p className="mt-0.5 font-semibold text-amber-600">An admin challenged this proposal.</p>
              )}
              {detail.resolution.note && <p className="mt-0.5 break-words">{detail.resolution.note}</p>}
            </div>
          )}
          {detail.status === "void" && (
            <div className="mt-3 rounded-xl bg-amber-500/10 px-2.5 py-2 text-[10.5px] font-semibold text-amber-600">
              Voided. Open stakes were refunded.
            </div>
          )}
        </section>

        <section className="border-t border-[var(--theme-card-border)] px-3.5 py-4">
          <div className="flex items-center gap-3.5">
            <OddsDial yesPct={yesPct} noPct={noPct} size={104} status={detail.status} />
            <div className="min-w-0 flex-1 space-y-1.5">
              <button
                type="button"
                disabled={!isOpen || submitting}
                onClick={() => chooseOutcome("yes")}
                className={`flex w-full flex-col items-stretch gap-0.5 rounded-xl border px-3 py-2 text-left transition active:scale-[0.98] disabled:opacity-60 ${
                  isFree
                    ? detail.myVote === "yes"
                      ? "border-[var(--theme-yes-border)] bg-[var(--theme-yes-soft)]"
                      : "border-[var(--theme-card-border)] bg-[var(--theme-bg)]/40"
                    : stakeSheetOpen && stakeSheetOutcome === "yes"
                      ? "border-[var(--theme-yes-border)] bg-[var(--theme-yes-soft)]"
                      : "border-[var(--theme-card-border)] bg-[var(--theme-bg)]/40"
                }`}
              >
                <span className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide text-[var(--theme-yes)]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--theme-yes)]" />
                  Yes
                </span>
                <span className="flex items-center justify-between pl-2.5 text-[10px] font-bold text-[var(--theme-text-muted)]">
                  <span>{isFree ? `${yes?.impliedPct ?? 50}%` : `×${(yes?.multiplier ?? 0).toFixed(2)}`}</span>
                  {isFree && detail.myVote === "yes" ? <Check className="h-3 w-3 text-[var(--theme-yes)]" /> : null}
                </span>
              </button>
              <button
                type="button"
                disabled={!isOpen || submitting}
                onClick={() => chooseOutcome("no")}
                className={`flex w-full flex-col items-stretch gap-0.5 rounded-xl border px-3 py-2 text-left transition active:scale-[0.98] disabled:opacity-60 ${
                  isFree
                    ? detail.myVote === "no"
                      ? "border-[var(--theme-no-border)] bg-[var(--theme-no-soft)]"
                      : "border-[var(--theme-card-border)] bg-[var(--theme-bg)]/40"
                    : stakeSheetOpen && stakeSheetOutcome === "no"
                      ? "border-[var(--theme-no-border)] bg-[var(--theme-no-soft)]"
                      : "border-[var(--theme-card-border)] bg-[var(--theme-bg)]/40"
                }`}
              >
                <span className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide text-[var(--theme-no)]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--theme-no)]" />
                  No
                </span>
                <span className="flex items-center justify-between pl-2.5 text-[10px] font-bold text-[var(--theme-text-muted)]">
                  <span>{isFree ? `${no?.impliedPct ?? 50}%` : `×${(no?.multiplier ?? 0).toFixed(2)}`}</span>
                  {isFree && detail.myVote === "no" ? <Check className="h-3 w-3 text-[var(--theme-no)]" /> : null}
                </span>
              </button>
            </div>
          </div>
          <p className="mt-2 text-[10px] leading-relaxed text-[var(--theme-text-muted)]">
            {isFree ? "One vote per account. You can change it before close." : "Tap a side to choose your stake."}
          </p>
        </section>

        {detail.myStake > 0 && (
          <div className="flex items-center justify-between gap-2 border-t border-[var(--theme-card-border)] px-3.5 py-3">
            <div className="min-w-0">
              <p className="text-[9px] font-black uppercase tracking-wider text-[var(--theme-text-muted)]">
                Your position
              </p>
              <p className="truncate text-[12px] font-bold text-[var(--theme-text)]">
                {formatCurrency(detail.myStake)} staked
                {mySide ? ` on ${mySide === "yes" ? "Yes" : "No"}` : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={showPositions}
              className="shrink-0 text-[10px] font-bold text-[var(--theme-primary)]"
            >
              View
            </button>
          </div>
        )}

        {isOpen && !isFree && !stakedPollsEnabled && (
          <p className="text-[10.5px] leading-relaxed text-[var(--theme-text-muted)]">
            Staked polls are not enabled yet.
          </p>
        )}

        {detail.rulesText && (
          <details className="group border-t border-[var(--theme-card-border)] px-3.5 py-3">
            <summary className="flex cursor-pointer list-none items-center justify-between text-[10.5px] font-bold text-[var(--theme-text-muted)]">
              <span>Rules</span>
              <span className="transition-transform group-open:rotate-180">▾</span>
            </summary>
            <div className="mt-2 space-y-2 text-[10.5px] leading-relaxed text-[var(--theme-text-muted)]">
              {detail.rulesText && <p>{detail.rulesText}</p>}
            </div>
          </details>
        )}

        {myPositions.length > 1 && (
          <div className="border-t border-[var(--theme-card-border)] px-3.5 py-3">
            <h3 className="text-[9.5px] font-black uppercase tracking-wider text-[var(--theme-text-muted)]">
              Your positions
            </h3>
            <div className="mt-2 space-y-1.5">
              {myPositions.slice(0, 4).map((position) => (
                <div
                  key={position.id}
                  className="flex items-center justify-between gap-2 text-[10px] text-[var(--theme-text)]"
                >
                  <span className="min-w-0 truncate">
                    <span className="font-bold">{position.outcomeKey === "yes" ? "Yes" : "No"}</span>
                    <span className="text-[var(--theme-text-muted)]"> · {formatCurrency(position.stake)}</span>
                  </span>
                  <span className={`shrink-0 font-bold ${statusTone(position.status)}`}>
                    {position.status === "won"
                      ? `+${formatCurrency(position.payout)}`
                      : position.status === "lost"
                        ? "Lost"
                        : position.status === "refunded"
                          ? "Refunded"
                          : "Open"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {(detail.description || detail.resolutionSourceUrl) && (
          <div className="border-t border-[var(--theme-card-border)] px-3.5 py-3">
            {detail.description && (
              <section className="space-y-1">
                <h3 className="text-[9px] font-black uppercase tracking-wider text-[var(--theme-text-muted)]">
                  About this poll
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
                    Resolution source
                  </span>
                  <span className="mt-0.5 block break-words text-[11px] font-semibold text-[var(--theme-primary)] group-hover:underline">
                    {detail.resolutionSourceUrl}
                  </span>
                </span>
              </a>
            )}
          </div>
        )}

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
                transition={reduceMotion ? { duration: 0.15 } : { type: "spring", duration: 0.34, bounce: 0.06 }}
                onClick={(event) => event.stopPropagation()}
                role="dialog"
                aria-modal="true"
                aria-label={`Stake on ${stakeSheetOutcome === "yes" ? "Yes" : "No"}`}
                className="relative max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-t-[28px] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] shadow-[0_-24px_64px_rgba(0,0,0,0.45)]"
              >
                <div className="mx-auto mb-2 h-1.5 w-10 shrink-0 rounded-full bg-[var(--theme-card-border)]" />

                <div className="flex items-start gap-3">
                  <PollAvatar image={selected.image} question={selected.question} size="2.75rem" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-[14px] font-display font-black leading-snug text-[var(--theme-text)]">
                        Stake on {stakeSheetOutcome === "yes" ? "Yes" : "No"}
                      </h3>
                      <button
                        type="button"
                        onClick={closeStakeSheet}
                        aria-label="Close stake sheet"
                        className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-[var(--theme-card-border)] text-[var(--theme-text)] opacity-70 active:scale-95"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <p className="mt-1 line-clamp-1 text-[10.5px] leading-relaxed text-[var(--theme-text-muted)]">
                      {selected.question}
                    </p>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-[var(--theme-bg)]/40 px-2.5 py-2">
                    <p className="text-[9px] font-semibold text-[var(--theme-text-muted)]">Multiplier</p>
                    <p className="text-[13px] font-black tabular-nums text-[var(--theme-primary)]">
                      ×{sheetPreview.multiplier.toFixed(2)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[var(--theme-bg)]/40 px-2.5 py-2">
                    <p className="text-[9px] font-semibold text-[var(--theme-text-muted)]">If it closes now</p>
                    <p className="text-[13px] font-black tabular-nums text-[var(--theme-text)]">
                      {sheetPreview.payout > 0 ? formatCurrency(sheetPreview.payout) : "—"}
                    </p>
                  </div>
                </div>

                <label className="mt-3 block text-[9.5px] font-black uppercase tracking-wider text-[var(--theme-text-muted)]">
                  Amount
                </label>
                <input
                  autoFocus
                  inputMode="numeric"
                  value={stakeAmount}
                  onChange={(event) => setStakeAmount(event.target.value.replace(/[^0-9]/g, ""))}
                  placeholder={`Min ${formatCurrency(selected.minStake)}`}
                  className="mt-1 h-10 w-full rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/50 px-3 text-base font-black tabular-nums text-[var(--theme-text)] outline-none focus:border-[var(--theme-primary)]"
                />

                <div className="mt-2 flex flex-wrap gap-1.5">
                  {[1_000, 5_000, 10_000].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() =>
                        setStakeAmount((current) => {
                          const base = Math.floor(Number(current) || 0);
                          return String(base === 0 ? chip : base + chip);
                        })
                      }
                      className="h-8 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/40 px-2.5 text-[10.5px] font-bold text-[var(--theme-text)] active:scale-95"
                    >
                      +{chip / 1_000}k
                    </button>
                  ))}
                </div>

                {stakeError && <p className="mt-2 text-[10.5px] font-semibold text-[var(--theme-no)]">{stakeError}</p>}

                {Number(stakeAmount) > balance && (
                  <button
                    type="button"
                    onClick={onNavigateToDeposit}
                    className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--theme-primary)] px-3 py-2 text-[10.5px] font-bold text-[var(--theme-primary)]"
                  >
                    Add funds
                    <ArrowRight className="h-3 w-3" />
                  </button>
                )}

                <button
                  type="button"
                  disabled={submitting || !stakeAmount || Number(stakeAmount) > balance}
                  onClick={() => void placeStake(stakeSheetOutcome, Math.floor(Number(stakeAmount)))}
                  className={`mt-2.5 flex h-10 w-full items-center justify-center rounded-xl text-[11px] font-black uppercase tracking-wider text-white transition disabled:opacity-50 ${
                    stakeSheetOutcome === "yes" ? "bg-[var(--theme-yes)]" : "bg-[var(--theme-no)]"
                  }`}
                >
                  {submitting ? "Placing stake…" : `Stake ${stakeSheetOutcome === "yes" ? "Yes" : "No"}`}
                </button>
                <p className="mt-2 text-center text-[9px] text-[var(--theme-text-muted)]">
                  {formatCurrency(balance)} available · min {formatCurrency(selected.minStake)}
                </p>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }

  const shownPositions = positionsTab === "open" ? myOpenPositions : settledPositions;

  return (
    <div className="w-full space-y-3 px-1.5 pb-4">
      {view === "markets" && categories.length > 0 && (
        <div className="flex gap-3 overflow-x-auto border-b border-[var(--theme-card-border)] pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {["All", ...categories].map((category) => (
            <button
              key={category}
              type="button"
              onClick={() => setActiveCategory(category)}
              aria-pressed={activeCategory === category}
              className={`relative shrink-0 px-1 pb-1.5 text-[11px] font-bold transition after:absolute after:inset-x-0 after:-bottom-px after:h-[2px] after:rounded-full after:transition-colors ${
                activeCategory === category
                  ? "text-[var(--theme-primary)] after:bg-[var(--theme-primary)]"
                  : "text-[var(--theme-text-muted)] after:bg-transparent"
              }`}
            >
              {category}
            </button>
          ))}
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
                className={`relative -mb-px px-1 pb-2 text-[11px] font-bold transition after:absolute after:inset-x-0 after:-bottom-px after:h-[2px] after:rounded-full after:transition-colors ${
                  positionsTab === tab
                    ? "text-[var(--theme-primary)] after:bg-[var(--theme-primary)]"
                    : "text-[var(--theme-text-muted)] after:bg-transparent"
                }`}
              >
                {tab === "open" ? "Open tickets" : "Closed tickets"}
                <span className="ml-1 opacity-60">
                  {tab === "open" ? myOpenPositions.length : settledPositions.length}
                </span>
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

          <AnimatePresence initial={false}>
            {shownPositions.map((position) => (
              <PositionCard
                key={position.id}
                position={position}
                now={now}
                formatCurrency={formatCurrency}
                onOpen={openPosition}
              />
            ))}
          </AnimatePresence>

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

          <AnimatePresence initial={false}>
            {visiblePolls.map((poll, index) => (
              <PollCard
                key={poll.id}
                poll={poll}
                now={now}
                formatCurrency={formatCurrency}
                onOpen={openDetail}
                index={index}
              />
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
