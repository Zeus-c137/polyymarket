"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Coins, Loader2, MoreHorizontal, ShieldCheck } from "lucide-react";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle
} from "@ui-sdk/react/alert-dialog";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import {
  Pagination,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationList,
  PaginationNext,
  PaginationPrevious
} from "@ui-sdk/react/pagination";
import { toast } from "sonner";
import { useCurrency } from "../../../currency";
import type { PollSnapshot } from "../../../types";
import { navigatePoll, pollsNav } from "./nav";
import ResolutionPanel from "./ResolutionPanel";
import {
  fetchPollPositions,
  fetchPolls,
  fetchResolutions,
  relativeClose,
  reopenPoll,
  runPollAction,
  statusClasses,
  type AdminPollPositionPage
} from "./pollApi";

const EMPTY_POSITIONS: AdminPollPositionPage = {
  positions: [],
  total: 0,
  page: 1,
  pageSize: 10,
  pageCount: 1,
  summary: { usersStaked: 0, amountStaked: 0, amountPaidOut: 0, amountRaked: 0, openPositions: 0 }
};

const PAGE_SIZE = 10;

export default function AdminPollDetail({ pollId }: { pollId: string }) {
  const { formatCurrency } = useCurrency(undefined, undefined, { forceUgx: true });
  const [poll, setPoll] = useState<PollSnapshot | null>(null);
  const [resolutions, setResolutions] = useState<any[]>([]);
  const [positions, setPositions] = useState<AdminPollPositionPage>(EMPTY_POSITIONS);
  const [positionPage, setPositionPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [positionsLoading, setPositionsLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [voidReason, setVoidReason] = useState("");
  const [confirmingVoid, setConfirmingVoid] = useState(false);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const polls = await fetchPolls();
        const found = polls.find((item) => item.id === pollId);
        if (!found) throw new Error("That poll could not be found.");
        setPoll(found);
        setResolutions(await fetchResolutions(pollId));
        setError("");
      } catch (err: any) {
        setError(err?.message || "The poll could not be loaded.");
      } finally {
        setLoading(false);
      }
    },
    [pollId]
  );

  const loadPositions = useCallback(async () => {
    setPositionsLoading(true);
    try {
      setPositions(await fetchPollPositions(pollId, positionPage, PAGE_SIZE));
    } catch (err: any) {
      toast.error(err?.message || "Positions could not be loaded.");
    } finally {
      setPositionsLoading(false);
    }
  }, [pollId, positionPage]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void loadPositions();
  }, [loadPositions]);

  const run = async (action: "publish" | "close" | "settle" | "void", body: Record<string, unknown> = {}) => {
    if (!poll) return;
    setBusy(action);
    try {
      await runPollAction(poll.id, action, body);
      toast.success(
        action === "publish"
          ? "Poll published."
          : action === "close"
            ? "Poll closed."
            : action === "settle"
              ? `Poll settled: ${body.outcomeKey === "no" ? "No" : "Yes"}.`
              : "Poll voided and stakes refunded."
      );
      setConfirmingVoid(false);
      setVoidReason("");
      await Promise.all([load(true), loadPositions()]);
    } catch (err: any) {
      toast.error(err?.message || "The poll could not be updated.");
    } finally {
      setBusy("");
    }
  };

  // A finished poll is cloned into a fresh draft instead of being reopened in
  // place: its positions, payouts and pool must stay untouched.
  const reopen = async () => {
    if (!poll) return;
    setBusy("reopen");
    try {
      const copy = await reopenPoll(poll.id);
      toast.success("Reopened as a new draft. Edit it, then publish when ready.");
      navigatePoll(pollsNav.edit(copy.id));
    } catch (err: any) {
      toast.error(err?.message || "The poll could not be reopened.");
    } finally {
      setBusy("");
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-[11px] text-[var(--theme-text)] opacity-60">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading poll…
      </div>
    );
  }

  if (!poll) {
    return (
      <div className="space-y-3">
        <Button
          onClick={() => navigatePoll(pollsNav.list)}
          className="h-8 rounded-lg border border-[var(--theme-card-border)] px-3 text-[11px] font-bold"
        >
          <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
          Back to polls
        </Button>
        <div className="rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2 text-[11px] font-semibold text-red-400">
          {error || "That poll could not be found."}
        </div>
      </div>
    );
  }

  const canSettle = poll.status === "open" || poll.status === "closed";
  const summary = positions.summary;
  const metrics = [
    { label: "Users staked", value: String(summary.usersStaked) },
    { label: "Amount staked", value: formatCurrency(summary.amountStaked) },
    { label: "Paid out", value: formatCurrency(summary.amountPaidOut) },
    { label: "Raked", value: formatCurrency(summary.amountRaked) }
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/50">
            {poll.image ? (
              <img src={poll.image} alt="" className="h-full w-full object-cover" />
            ) : (
              <div className="grid h-full w-full place-items-center">
                <Coins className="h-5 w-5 text-[var(--theme-text-muted)]" />
              </div>
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-black leading-snug tracking-tight text-[var(--theme-text)]">
                {poll.question}
              </h2>
              <span
                className={`rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${statusClasses(poll.status)}`}
              >
                {poll.status}
              </span>
            </div>
            <p className="mt-1 text-[10px] text-[var(--theme-text)] opacity-60">
              {poll.mode === "staked" ? "Staked" : "Free"} · {poll.category} · closes{" "}
              {new Date(poll.closesAt).toLocaleString()} · {relativeClose(poll.closesAt)}
            </p>
          </div>
        </div>
        {poll.status === "draft" && (
          <Button
            onClick={() => navigatePoll(pollsNav.edit(poll.id))}
            className="h-8 shrink-0 rounded-lg border border-[var(--theme-card-border)] px-3 text-[11px] font-bold text-[var(--theme-text)]"
          >
            Edit draft
          </Button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2 text-[11px] font-semibold text-red-400">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {metrics.map((metric) => (
          <div
            key={metric.label}
            className="rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-3"
          >
            <p className="text-[9px] font-black uppercase tracking-wider text-[var(--theme-text-muted)]">
              {metric.label}
            </p>
            <p className="mt-1 truncate text-sm font-black tabular-nums text-[var(--theme-text)]">{metric.value}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <section className="space-y-2 rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-3 lg:col-span-1">
          <h3 className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[var(--theme-text-muted)]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Lifecycle
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {poll.status === "draft" && (
              <Button
                onClick={() => void run("publish")}
                disabled={busy === "publish"}
                data-variant="solid"
                className="h-8 rounded-lg px-2.5 text-[10px] font-bold disabled:opacity-60"
              >
                {busy === "publish" ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                Publish
              </Button>
            )}
            {poll.status === "open" && (
              <Button
                onClick={() => void run("close")}
                disabled={busy === "close"}
                className="h-8 rounded-lg border border-[var(--theme-card-border)] px-2.5 text-[10px] font-bold text-[var(--theme-text)] disabled:opacity-60"
              >
                {busy === "close" ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                Close
              </Button>
            )}
            {canSettle && (
              <>
                <Button
                  onClick={() => void run("settle", { outcomeKey: "yes" })}
                  disabled={busy === "settle"}
                  className="h-8 rounded-lg border border-[var(--theme-yes-border)] bg-[var(--theme-yes-soft)] px-2.5 text-[10px] font-bold text-[var(--theme-yes)] disabled:opacity-60"
                >
                  Settle Yes
                </Button>
                <Button
                  onClick={() => void run("settle", { outcomeKey: "no" })}
                  disabled={busy === "settle"}
                  className="h-8 rounded-lg border border-[var(--theme-no-border)] bg-[var(--theme-no-soft)] px-2.5 text-[10px] font-bold text-[var(--theme-no)] disabled:opacity-60"
                >
                  Settle No
                </Button>
              </>
            )}
            {poll.status !== "settled" && poll.status !== "void" && (
              <Button
                onClick={() => setConfirmingVoid(true)}
                className="h-8 rounded-lg border border-red-400/40 px-2.5 text-[10px] font-bold text-red-400"
              >
                Void poll
              </Button>
            )}
            {(poll.status === "closed" || poll.status === "settled" || poll.status === "void") && (
              <Button
                onClick={() => void reopen()}
                disabled={busy === "reopen"}
                className="h-8 rounded-lg border border-[var(--theme-primary)]/40 bg-[var(--theme-primary)]/10 px-2.5 text-[10px] font-bold text-[var(--theme-primary)] disabled:opacity-60"
              >
                {busy === "reopen" ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                Reopen as draft
              </Button>
            )}
          </div>

          <AlertDialog open={confirmingVoid} onOpenChange={(open) => setConfirmingVoid(open)}>
            <AlertDialogBackdrop className="fixed inset-0 z-[80] bg-black/70 backdrop-blur-sm" />
            <AlertDialogContent className="fixed left-1/2 top-1/2 z-[81] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-[20px] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 text-[var(--theme-text)] shadow-2xl outline-none">
              <AlertDialogTitle className="font-display text-sm font-black">Void this poll?</AlertDialogTitle>
              <AlertDialogDescription className="mt-1 text-[11px] leading-relaxed text-[var(--theme-text-muted)]">
                Voiding refunds every open stake exactly once and cancels any active resolution. Add a reason so the
                admin log explains it.
              </AlertDialogDescription>
              <div className="mt-3">
                <Input
                  value={voidReason}
                  onChange={(event) => setVoidReason(event.target.value)}
                  placeholder="Reason (required)"
                  aria-label="Void reason"
                  className="h-9 w-full rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/60 text-[11px]"
                />
              </div>
              <div className="mt-3 flex justify-end gap-2">
                <AlertDialogClose className="rounded-lg border border-[var(--theme-card-border)] px-3 py-1.5 text-[10px] font-bold text-[var(--theme-text)]">
                  Cancel
                </AlertDialogClose>
                <AlertDialogClose
                  onClick={() => void run("void", { reason: voidReason })}
                  disabled={busy === "void" || !voidReason.trim()}
                  className="rounded-lg bg-red-500 px-3 py-1.5 text-[10px] font-bold text-white disabled:opacity-50"
                >
                  {busy === "void" ? <Loader2 className="h-3 w-3 animate-spin" /> : "Confirm void"}
                </AlertDialogClose>
              </div>
            </AlertDialogContent>
          </AlertDialog>
        </section>

        <div className="lg:col-span-2">
          <ResolutionPanel poll={poll} resolutions={resolutions} onChanged={() => void load(true)} />
        </div>
      </div>

      <section className="overflow-hidden rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--theme-card-border)] px-3 py-2">
          <h3 className="text-[10px] font-black uppercase tracking-wider text-[var(--theme-text-muted)]">Positions</h3>
          <span className="text-[10px] text-[var(--theme-text)] opacity-60">
            {positions.total} row{positions.total === 1 ? "" : "s"} · {summary.openPositions} open
          </span>
        </div>

        {positionsLoading && positions.positions.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-10 text-[10px] text-[var(--theme-text)] opacity-60">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading positions…
          </div>
        ) : positions.positions.length === 0 ? (
          <p className="p-3 text-[10px] text-[var(--theme-text)] opacity-60">No positions on this poll yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-[10px]">
              <thead className="bg-[var(--theme-bg)]/40 text-[9px] uppercase tracking-wider text-[var(--theme-text-muted)]">
                <tr>
                  <th className="px-3 py-2 font-black">User</th>
                  <th className="px-3 py-2 font-black">Side</th>
                  <th className="px-3 py-2 text-right font-black">Stake</th>
                  <th className="px-3 py-2 font-black">Status</th>
                  <th className="px-3 py-2 text-right font-black">Payout</th>
                  <th className="px-3 py-2 text-right font-black">Placed</th>
                </tr>
              </thead>
              <tbody>
                {positions.positions.map((position) => (
                  <tr key={position.id} className="border-t border-[var(--theme-card-border)]">
                    <td className="max-w-[12rem] truncate px-3 py-2 font-mono text-[9.5px] opacity-80">
                      {position.user}
                    </td>
                    <td className="px-3 py-2 font-black uppercase">{position.side}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatCurrency(position.stake)}</td>
                    <td className="px-3 py-2">
                      <span className="rounded-full border border-[var(--theme-card-border)] px-1.5 py-0.5 text-[8.5px] font-black uppercase tracking-wider">
                        {position.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {position.payout > 0 ? `+${formatCurrency(position.payout)}` : "—"}
                    </td>
                    <td className="px-3 py-2 text-right opacity-60">
                      {position.createdAt ? new Date(position.createdAt).toLocaleDateString() : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {positions.pageCount > 1 && (
          <div className="flex justify-center border-t border-[var(--theme-card-border)] px-3 py-2">
            <Pagination
              aria-label="Positions pages"
              pageCount={positions.pageCount}
              page={positions.page}
              onPageChange={(next) => setPositionPage(next)}
            >
              <PaginationList>
                {({ items }) => (
                  <>
                    <PaginationItem>
                      <PaginationPrevious className="grid h-7 w-7 place-items-center rounded-md border border-[var(--theme-card-border)]">
                        <ChevronLeft className="h-3.5 w-3.5" />
                        <span className="sr-only">Previous</span>
                      </PaginationPrevious>
                    </PaginationItem>
                    {items.map((item) => (
                      <PaginationItem key={String(item)}>
                        {typeof item === "number" ? (
                          <PaginationLink
                            page={item}
                            className="grid h-7 min-w-7 place-items-center rounded-md px-1.5 text-[10px] font-bold data-[current]:bg-[var(--theme-primary)] data-[current]:text-white"
                          />
                        ) : (
                          <PaginationEllipsis className="grid h-7 w-7 place-items-center">
                            <MoreHorizontal className="h-3.5 w-3.5" />
                          </PaginationEllipsis>
                        )}
                      </PaginationItem>
                    ))}
                    <PaginationItem>
                      <PaginationNext className="grid h-7 w-7 place-items-center rounded-md border border-[var(--theme-card-border)]">
                        <span className="sr-only">Next</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </PaginationNext>
                    </PaginationItem>
                  </>
                )}
              </PaginationList>
            </Pagination>
          </div>
        )}
      </section>
    </div>
  );
}
