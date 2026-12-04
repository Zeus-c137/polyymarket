/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Markets — the poll product's hero surface.
 *
 * A poll card is priced by its own pool: two outcomes, each with a whole-number
 * share, the pool total, the time left, and what 1,000 would return if the poll
 * closed right now. A free poll shows the vote share instead and never mentions
 * money. Nothing here invents a price: an empty poll reads 50 / 50.
 *
 * Live odds arrive over SSE (`/api/polls/:id/stream`) and fall back to a 20 s
 * poll when the stream drops, so a dead proxy degrades instead of freezing.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  Coins,
  Info,
  Loader2,
  RefreshCw,
  Shield,
  Sparkles,
  TrendingUp,
  Wallet
} from "lucide-react";
import { toast } from "sonner";
import { useCurrency } from "../currency";
import type { PollOutcomeKey, PollPositionView, PollSnapshot, UserProfile } from "../types";

interface MarketsViewProps {
  userProfile: UserProfile;
  siteConfig?: any;
  initialView?: "markets" | "positions";
  onViewChange?: (view: "markets" | "positions") => void;
  onNavigateToDeposit?: () => void;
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
  if (status === "won") return "text-emerald-500";
  if (status === "lost") return "text-red-400";
  if (status === "refunded") return "text-amber-400";
  return "text-[var(--theme-primary)]";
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

export default function MarketsView({
  userProfile,
  siteConfig,
  initialView = "markets",
  onViewChange,
  onNavigateToDeposit
}: MarketsViewProps) {
  const { formatCurrency } = useCurrency();
  const [view, setView] = useState<"markets" | "positions">(initialView);
  const [polls, setPolls] = useState<PollSnapshot[]>([]);
  const [positions, setPositions] = useState<PollPositionView[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<PollSnapshot | null>(null);
  const [live, setLive] = useState(false);
  const [stakeAmount, setStakeAmount] = useState("");
  const [stakeOutcome, setStakeOutcome] = useState<PollOutcomeKey>("yes");
  const [submitting, setSubmitting] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const phone = userProfile?.phone || "";
  const balance = Number(userProfile?.rechargeBalance || 0);
  const stakedPollsEnabled = Boolean(siteConfig?.stakedPollsEnabled);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);

  const loadPolls = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const data = await readJson<{ polls: PollSnapshot[] }>(await fetch("/api/polls?status=open", { credentials: "same-origin" }));
      setPolls(Array.isArray(data.polls) ? data.polls : []);
      setError("");
    } catch (err: any) {
      if (!silent) setError(err?.message || "Markets could not be loaded.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const loadPositions = useCallback(async () => {
    try {
      const data = await readJson<{ positions: PollPositionView[] }>(
        await fetch("/api/polls/mine", { credentials: "same-origin" })
      );
      setPositions(Array.isArray(data.positions) ? data.positions : []);
    } catch (err: any) {
      setError(err?.message || "Your positions could not be loaded.");
    }
  }, []);

  // The tab stays mounted while the user is on it, so the raised Positions
  // button and the dock label drive the view through this prop, not a remount.
  useEffect(() => {
    setView(initialView);
  }, [initialView]);

  useEffect(() => {
    void loadPolls();
    void loadPositions();
  }, [loadPolls, loadPositions]);

  // List refresh: a poll's pool moves on every stake, and there is no stream
  // for the list, so it re-reads on an interval and when the tab comes back.
  useEffect(() => {
    const timer = setInterval(() => void loadPolls(true), 20_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void loadPolls(true);
        void loadPositions();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [loadPolls, loadPositions]);

  const switchView = (next: "markets" | "positions") => {
    setView(next);
    onViewChange?.(next);
    if (next === "positions") void loadPositions();
    else void loadPolls(true);
  };

  // Detail: snapshot over SSE, with the same 20 s poll as a fallback.
  useEffect(() => {
    if (!selected) return;
    const pollId = selected.id;
    let cancelled = false;
    let source: EventSource | null = null;

    const refresh = async () => {
      try {
        const data = await readJson<{ poll: PollSnapshot }>(
          await fetch(`/api/polls/${encodeURIComponent(pollId)}`, { credentials: "same-origin" })
        );
        if (!cancelled) setSelected(data.poll);
      } catch {
        // keep the last good snapshot
      }
    };

    try {
      source = new EventSource(`/api/polls/${encodeURIComponent(pollId)}/stream`, { withCredentials: true });
      source.onopen = () => { if (!cancelled) setLive(true); };
      source.onmessage = (event) => {
        if (cancelled) return;
        try {
          const next = JSON.parse(event.data) as PollSnapshot;
          if (next && next.id === pollId) setSelected(next);
        } catch {
          // ignore a malformed frame
        }
      };
      source.onerror = () => {
        if (cancelled) return;
        setLive(false);
        source?.close();
      };
    } catch {
      setLive(false);
    }

    const timer = setInterval(() => void refresh(), 20_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
      source?.close();
    };
  }, [selected?.id]);

  const closeDetail = () => {
    setSelected(null);
    setStakeAmount("");
    setStakeOutcome("yes");
    setLive(false);
    void loadPolls(true);
    void loadPositions();
  };

  const openDetail = (poll: PollSnapshot) => {
    setSelected(poll);
    setStakeOutcome(poll.outcomes[0]?.key || "yes");
    setStakeAmount("");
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

  const submitStake = async () => {
    if (!selected || submitting) return;
    const amount = Math.floor(Number(stakeAmount));
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error("Enter a stake in whole shillings.");
      return;
    }
    if (amount > balance) {
      toast.error("Your trading balance does not cover this stake.");
      return;
    }
    setSubmitting(true);
    try {
      const data = await readJson<{ poll: PollSnapshot }>(
        await fetch(`/api/polls/${encodeURIComponent(selected.id)}/stake`, {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ outcomeKey: stakeOutcome, amount, clientRequestId: newClientRequestId() })
        })
      );
      setSelected(data.poll);
      setStakeAmount("");
      toast.success("Stake placed.");
      void loadPositions();
    } catch (err: any) {
      toast.error(err?.message || "The stake was not placed.");
    } finally {
      setSubmitting(false);
    }
  };

  const selectedOutcome = useMemo(
    () => selected?.outcomes.find((outcome) => outcome.key === stakeOutcome) || selected?.outcomes[0] || null,
    [selected, stakeOutcome]
  );

  const stakePreview = useMemo(() => {
    if (!selected || !selectedOutcome) return { payout: 0, multiplier: 0 };
    const amount = Math.floor(Number(stakeAmount));
    if (!Number.isFinite(amount) || amount <= 0 || selectedOutcome.multiplier <= 0) {
      return { payout: 0, multiplier: selectedOutcome.multiplier };
    }
    return {
      payout: Math.floor(amount * selectedOutcome.multiplier),
      multiplier: selectedOutcome.multiplier
    };
  }, [selected, selectedOutcome, stakeAmount]);

  const myOpenPositions = useMemo(
    () => positions.filter((position) => position.status === "open"),
    [positions]
  );
  const settledPositions = useMemo(
    () => positions.filter((position) => position.status !== "open"),
    [positions]
  );

  // -------------------------------------------------------------------------
  // Detail screen
  // -------------------------------------------------------------------------
  if (selected) {
    const yes = selected.outcomes.find((outcome) => outcome.key === "yes");
    const no = selected.outcomes.find((outcome) => outcome.key === "no");
    const isOpen = selected.status === "open";
    const isFree = selected.mode === "free";
    const myPositions = selected.myPositions || [];
    const maxPct = Math.max(yes?.impliedPct ?? 50, no?.impliedPct ?? 50);

    return (
      <div className="w-full space-y-3 px-1.5 pb-6">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={closeDetail}
            className="flex items-center gap-1 rounded-full border border-[var(--theme-card-border)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--theme-text)] active:scale-95 transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Markets
          </button>
          <div className="flex items-center gap-1.5">
            {isOpen && (
              <span
                className={`flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-bold uppercase tracking-wider ${
                  live
                    ? "border-emerald-500/40 text-emerald-500"
                    : "border-[var(--theme-card-border)] text-[var(--theme-text)] opacity-60"
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${live ? "bg-emerald-500" : "bg-[var(--theme-text)]/40"}`} />
                {live ? "Live" : "Polling"}
              </span>
            )}
            <span className="rounded-full border border-[var(--theme-card-border)] px-2 py-1 text-[10px] font-bold text-[var(--theme-text)] opacity-70">
              {selected.category}
            </span>
          </div>
        </div>

        <div className="rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/60 p-4 space-y-3">
          <h2 className="text-base font-sans font-bold leading-snug text-[var(--theme-text)]">{selected.question}</h2>
          <div className="flex items-center gap-3 text-[11px] text-[var(--theme-text)] opacity-65">
            <span className="flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {countdown(selected.closesAt, now)}
            </span>
            <span className="flex items-center gap-1">
              {isFree ? <TrendingUp className="h-3 w-3" /> : <Coins className="h-3 w-3" />}
              {isFree ? "Free vote" : `Pool ${formatCurrency(selected.poolTotal)}`}
            </span>
            {!isFree && (
              <span className="flex items-center gap-1">
                <Shield className="h-3 w-3" />
                {(selected.rakeBps / 100).toFixed(1)}% rake
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            {[yes, no].filter(Boolean).map((outcome) => {
              const isMine = selected.myVote === outcome!.key;
              const pct = outcome!.impliedPct;
              const leading = pct >= maxPct;
              return (
                <button
                  key={outcome!.key}
                  type="button"
                  disabled={!isOpen || submitting}
                  onClick={() => {
                    if (isFree) {
                      if (isMine) void clearVote();
                      else void submitVote(outcome!.key);
                    } else {
                      setStakeOutcome(outcome!.key);
                    }
                  }}
                  className={`relative overflow-hidden rounded-2xl border p-3 text-left transition active:scale-[0.98] disabled:opacity-60 ${
                    (isFree ? isMine : stakeOutcome === outcome!.key)
                      ? "border-[var(--theme-primary)] bg-[var(--theme-primary)]/10"
                      : "border-[var(--theme-card-border)] bg-[var(--theme-bg)]/40"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-[var(--theme-text)]">
                      {outcome!.label}
                    </span>
                    {isMine && <Check className="h-3.5 w-3.5 text-[var(--theme-primary)]" />}
                  </div>
                  <p className={`mt-1 font-sans font-black tabular-nums ${leading ? "text-3xl" : "text-2xl"} ${
                    leading ? "text-[var(--theme-primary)]" : "text-[var(--theme-text)]"
                  }`}>
                    {pct}%
                  </p>
                  <p className="text-[10px] font-semibold text-[var(--theme-text)] opacity-60">
                    {isFree
                      ? `${outcome!.voteCount} vote${outcome!.voteCount === 1 ? "" : "s"}`
                      : outcome!.multiplier > 0
                        ? `payout ${outcome!.multiplier.toFixed(2)}×`
                        : "no stakers yet"}
                  </p>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--theme-card-border)]">
                    <div
                      className="h-full rounded-full bg-[var(--theme-primary)]"
                      style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {isOpen && (
            <p className="text-[11px] text-[var(--theme-text)] opacity-60">
              {isFree
                ? "One vote per account. You can change or remove it before the poll closes."
                : selected.myStake && selected.myStake > 0
                  ? `Your stake: ${formatCurrency(selected.myStake)}.`
                  : "Be the first to move this."}
            </p>
          )}

          {selected.status === "closed" && (
            <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] font-semibold text-amber-500">
              This poll is closed and waiting for its result.
            </p>
          )}
          {selected.status === "settled" && (
            <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] font-semibold text-emerald-500">
              Resolved: {selected.settledOutcomeKey === "yes" ? "Yes" : "No"}.
            </p>
          )}
          {selected.status === "void" && (
            <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] font-semibold text-amber-500">
              This poll was voided. Every open stake was refunded.
            </p>
          )}
        </div>

        {myPositions.length > 0 && (
          <div className="rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/60 p-3 space-y-2">
            <h3 className="text-[11px] font-black uppercase tracking-wider text-[var(--theme-text)] opacity-60">
              Your positions on this poll
            </h3>
            {myPositions.slice(0, 6).map((position) => (
              <div key={position.id} className="flex items-center justify-between text-xs text-[var(--theme-text)]">
                <span className="font-semibold">
                  {position.outcomeKey === "yes" ? "Yes" : "No"} · {formatCurrency(position.stake)}
                </span>
                <span className={`font-bold ${statusTone(position.status)}`}>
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
        )}

        {isOpen && !isFree && (
          <div className="rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/60 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-[var(--theme-text)] opacity-60">
                Stake on {stakeOutcome === "yes" ? "Yes" : "No"}
              </h3>
              <span className="flex items-center gap-1 text-[10px] font-semibold text-[var(--theme-text)] opacity-60">
                <Wallet className="h-3 w-3" />
                {formatCurrency(balance)}
              </span>
            </div>

            {!stakedPollsEnabled ? (
              <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] font-semibold text-amber-500">
                Staked polls are not enabled yet. You can still read the odds.
              </p>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <input
                    inputMode="numeric"
                    value={stakeAmount}
                    onChange={(event) => setStakeAmount(event.target.value.replace(/[^0-9]/g, ""))}
                    placeholder={`Minimum ${formatCurrency(selected.minStake)}`}
                    className="min-w-0 flex-1 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/50 px-3 py-2.5 text-sm font-bold tabular-nums text-[var(--theme-text)] outline-none focus:border-[var(--theme-primary)]"
                  />
                  {[1_000, 5_000, 10_000].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setStakeAmount(String(chip))}
                      className="rounded-lg border border-[var(--theme-card-border)] px-2 py-1.5 text-[10px] font-bold text-[var(--theme-text)] opacity-70 active:scale-95"
                    >
                      {chip / 1_000}k
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-xl bg-[var(--theme-bg)]/40 px-2.5 py-2">
                    <p className="text-[var(--theme-text)] opacity-55">If it closed now</p>
                    <p className="font-bold tabular-nums text-[var(--theme-primary)]">
                      {stakePreview.payout > 0 ? formatCurrency(stakePreview.payout) : "—"}
                    </p>
                    <p className="text-[10px] text-[var(--theme-text)] opacity-55">
                      {stakePreview.multiplier > 0 ? `${stakePreview.multiplier.toFixed(2)}×` : "no pool yet"}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[var(--theme-bg)]/40 px-2.5 py-2">
                    <p className="text-[var(--theme-text)] opacity-55">You can lose</p>
                    <p className="font-bold tabular-nums text-red-400">
                      {formatCurrency(Math.floor(Number(stakeAmount) || 0))}
                    </p>
                    <p className="text-[10px] text-[var(--theme-text)] opacity-55">
                      Odd move against you raises the payout.
                    </p>
                  </div>
                </div>

                {Number(stakeAmount) > balance && (
                  <button
                    type="button"
                    onClick={onNavigateToDeposit}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--theme-primary)] px-3 py-2 text-[11px] font-bold text-[var(--theme-primary)]"
                  >
                    Add funds
                    <ArrowRight className="h-3 w-3" />
                  </button>
                )}

                <button
                  type="button"
                  disabled={submitting || !stakeAmount}
                  onClick={() => void submitStake()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--theme-primary)] px-3 py-2.5 text-xs font-black uppercase tracking-wider text-white transition active:scale-[0.99] disabled:opacity-50"
                >
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Coins className="h-4 w-4" />}
                  {submitting ? "Placing stake" : `Stake ${stakeOutcome === "yes" ? "Yes" : "No"}`}
                </button>
                <p className="text-[10px] leading-relaxed text-[var(--theme-text)] opacity-50">
                  No fixed odds. Your payout depends on how much the pool holds when the poll closes, so
                  the number above can move against you.
                </p>
              </>
            )}
          </div>
        )}

        {(selected.rulesText || selected.resolutionSourceUrl) && (
          <div className="rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/60 p-3 space-y-2">
            <h3 className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-[var(--theme-text)] opacity-60">
              <Info className="h-3 w-3" />
              How this resolves
            </h3>
            {selected.rulesText && (
              <p className="text-[11px] leading-relaxed text-[var(--theme-text)] opacity-75">{selected.rulesText}</p>
            )}
            {selected.resolutionSourceUrl && (
              <a
                href={selected.resolutionSourceUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--theme-primary)]"
              >
                Resolution source
                <ArrowRight className="h-3 w-3" />
              </a>
            )}
          </div>
        )}

        <div className="rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/40 p-3">
          <p className="text-[10px] leading-relaxed text-[var(--theme-text)] opacity-55">
            {selected.mode === "free"
              ? "This is a free poll: votes are counted, no money moves. Live vote share is what moves."
              : "This is a parimutuel poll: all stakes on the winning side share the pool after rake. The percentage is a pool share, not a promise."}
          </p>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // List + positions
  // -------------------------------------------------------------------------
  return (
    <div className="w-full space-y-3 px-1.5 pb-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex rounded-full border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/50 p-0.5">
          <button
            type="button"
            onClick={() => switchView("markets")}
            className={`rounded-full px-3 py-1.5 text-[11px] font-bold transition ${
              view === "markets"
                ? "bg-[var(--theme-primary)] text-white"
                : "text-[var(--theme-text)] opacity-65"
            }`}
          >
            Markets
          </button>
          <button
            type="button"
            onClick={() => switchView("positions")}
            className={`rounded-full px-3 py-1.5 text-[11px] font-bold transition ${
              view === "positions"
                ? "bg-[var(--theme-primary)] text-white"
                : "text-[var(--theme-text)] opacity-65"
            }`}
          >
            Positions
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            void loadPolls();
            void loadPositions();
          }}
          className="rounded-full border border-[var(--theme-card-border)] p-2 text-[var(--theme-text)] opacity-70 active:scale-95"
          aria-label="Refresh markets"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2 text-[11px] font-semibold text-red-400">
          {error}
        </div>
      )}

      {view === "positions" ? (
        <div className="space-y-2">
          {myOpenPositions.length === 0 && settledPositions.length === 0 && (
            <div className="rounded-[var(--theme-radius)] border border-dashed border-[var(--theme-card-border)] p-6 text-center">
              <Sparkles className="mx-auto h-6 w-6 text-[var(--theme-primary)] opacity-70" />
              <p className="mt-2 text-xs font-bold text-[var(--theme-text)]">No positions yet</p>
              <p className="mt-1 text-[11px] text-[var(--theme-text)] opacity-55">
                Stake on a poll and it shows up here with its payout.
              </p>
            </div>
          )}

          {myOpenPositions.length > 0 && (
            <div className="space-y-2">
              <h3 className="px-1 text-[10px] font-black uppercase tracking-wider text-[var(--theme-text)] opacity-50">
                Open
              </h3>
              {myOpenPositions.map((position) => (
                <button
                  key={position.id}
                  type="button"
                  onClick={() => {
                    void (async () => {
                      try {
                        const data = await readJson<{ poll: PollSnapshot }>(
                          await fetch(`/api/polls/${encodeURIComponent(position.pollId)}`, {
                            credentials: "same-origin"
                          })
                        );
                        openDetail(data.poll);
                      } catch (err: any) {
                        toast.error(err?.message || "This poll could not be opened.");
                      }
                    })();
                  }}
                  className="w-full rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/60 p-3 text-left"
                >
                  <p className="truncate text-xs font-bold text-[var(--theme-text)]">{position.poll.question}</p>
                  <div className="mt-1 flex items-center justify-between text-[11px]">
                    <span className="text-[var(--theme-text)] opacity-60">
                      {position.outcomeKey === "yes" ? "Yes" : "No"} · {formatCurrency(position.stake)}
                    </span>
                    <span className="flex items-center gap-1 font-semibold text-[var(--theme-primary)]">
                      <Clock className="h-3 w-3" />
                      {countdown(position.poll.closesAt, now)}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}

          {settledPositions.length > 0 && (
            <div className="space-y-2">
              <h3 className="px-1 text-[10px] font-black uppercase tracking-wider text-[var(--theme-text)] opacity-50">
                Settled
              </h3>
              {settledPositions.map((position) => (
                <div
                  key={position.id}
                  className="rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/40 p-3"
                >
                  <p className="truncate text-xs font-bold text-[var(--theme-text)]">{position.poll.question}</p>
                  <div className="mt-1 flex items-center justify-between text-[11px]">
                    <span className="text-[var(--theme-text)] opacity-60">
                      {position.outcomeKey === "yes" ? "Yes" : "No"} · {formatCurrency(position.stake)}
                    </span>
                    <span className={`font-bold ${statusTone(position.status)}`}>
                      {position.status === "won"
                        ? `+${formatCurrency(position.payout)}`
                        : position.status === "lost"
                          ? "Lost"
                          : "Refunded"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {loading && (
            <div className="space-y-2">
              {[0, 1, 2].map((index) => (
                <div
                  key={index}
                  className="h-28 animate-pulse rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/40"
                />
              ))}
            </div>
          )}

          {!loading && polls.length === 0 && !error && (
            <div className="rounded-[var(--theme-radius)] border border-dashed border-[var(--theme-card-border)] p-6 text-center">
              <TrendingUp className="mx-auto h-6 w-6 text-[var(--theme-primary)] opacity-70" />
              <p className="mt-2 text-xs font-bold text-[var(--theme-text)]">No open polls</p>
              <p className="mt-1 text-[11px] text-[var(--theme-text)] opacity-55">
                When an administrator opens a poll it appears here with live odds.
              </p>
            </div>
          )}

          <AnimatePresence initial={false}>
            {polls.map((poll) => {
              const yes = poll.outcomes.find((outcome) => outcome.key === "yes");
              const no = poll.outcomes.find((outcome) => outcome.key === "no");
              return (
                <motion.button
                  key={poll.id}
                  type="button"
                  layout
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  onClick={() => openDetail(poll)}
                  className="w-full rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/60 p-3 text-left active:scale-[0.99] transition"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-bold leading-snug text-[var(--theme-text)]">{poll.question}</p>
                    <span className="shrink-0 rounded-full border border-[var(--theme-card-border)] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[var(--theme-text)] opacity-60">
                      {poll.mode === "free" ? "Free" : "Staked"}
                    </span>
                  </div>

                  <div className="mt-2 space-y-1.5">
                    {[yes, no].filter(Boolean).map((outcome) => (
                      <div key={outcome!.key} className="flex items-center gap-2">
                        <span className="w-6 shrink-0 text-[10px] font-black uppercase text-[var(--theme-text)] opacity-70">
                          {outcome!.label}
                        </span>
                        <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--theme-card-border)]">
                          <div
                            className={`h-full rounded-full ${outcome!.key === "yes" ? "bg-emerald-500" : "bg-red-400"}`}
                            style={{ width: `${Math.max(0, Math.min(100, outcome!.impliedPct))}%` }}
                          />
                        </div>
                        <span className="w-8 shrink-0 text-right text-[10px] font-bold tabular-nums text-[var(--theme-text)] opacity-75">
                          {outcome!.impliedPct}%
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-2 flex items-center justify-between text-[10px] text-[var(--theme-text)] opacity-55">
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {countdown(poll.closesAt, now)}
                    </span>
                    <span className="flex items-center gap-1">
                      {poll.mode === "free" ? (
                        <>
                          <TrendingUp className="h-3 w-3" />
                          {poll.outcomes.reduce((sum, outcome) => sum + outcome.voteCount, 0)} votes
                        </>
                      ) : (
                        <>
                          <Coins className="h-3 w-3" />
                          {formatCurrency(poll.poolTotal)}
                        </>
                      )}
                    </span>
                  </div>

                  {poll.myStake && poll.myStake > 0 ? (
                    <p className="mt-1.5 flex items-center gap-1 text-[10px] font-bold text-[var(--theme-primary)]">
                      <Check className="h-3 w-3" />
                      You have {formatCurrency(poll.myStake)} staked
                    </p>
                  ) : poll.myVote ? (
                    <p className="mt-1.5 flex items-center gap-1 text-[10px] font-bold text-[var(--theme-primary)]">
                      <Check className="h-3 w-3" />
                      You voted {poll.myVote === "yes" ? "Yes" : "No"}
                    </p>
                  ) : null}
                </motion.button>
              );
            })}
          </AnimatePresence>

          {loading && (
            <div className="flex items-center justify-center gap-2 text-[11px] text-[var(--theme-text)] opacity-50">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Loading live odds
            </div>
          )}
        </div>
      )}
    </div>
  );
}
