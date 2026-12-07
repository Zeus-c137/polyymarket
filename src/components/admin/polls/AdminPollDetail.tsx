"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Loader2, ShieldCheck, Coins } from "lucide-react";
import { Button } from "@ui-sdk/react/button";
import { toast } from "sonner";
import { useCurrency } from "../../../currency";
import type { PollSnapshot } from "../../../types";
import { navigatePoll, pollsNav } from "./nav";
import Breadcrumbs from "./Breadcrumbs";
import ResolutionPanel from "./ResolutionPanel";
import {
  emptyBooks,
  fetchBooks,
  fetchPolls,
  fetchResolutions,
  pollBookFor,
  relativeClose,
  runPollAction,
  statusClasses,
  type PollBooks
} from "./pollApi";

export default function AdminPollDetail({ pollId }: { pollId: string }) {
  const { formatCurrency } = useCurrency(undefined, undefined, { forceUgx: true });
  const [poll, setPoll] = useState<PollSnapshot | null>(null);
  const [resolutions, setResolutions] = useState<any[]>([]);
  const [books, setBooks] = useState<PollBooks>(emptyBooks);
  const [loading, setLoading] = useState(true);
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
        const [nextResolutions, nextBooks] = await Promise.all([fetchResolutions(pollId), fetchBooks()]);
        setResolutions(nextResolutions);
        setBooks(nextBooks);
        setError("");
      } catch (err: any) {
        setError(err?.message || "The poll could not be loaded.");
      } finally {
        setLoading(false);
      }
    },
    [pollId]
  );

  useEffect(() => {
    void load();
  }, [load]);

  const book = useMemo(() => (poll ? pollBookFor(books, poll.id) : undefined), [books, poll]);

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
      await load(true);
    } catch (err: any) {
      toast.error(err?.message || "The poll could not be updated.");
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

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <Breadcrumbs
        items={[
          { label: "Polls", href: pollsNav.list },
          { label: poll.question.length > 44 ? `${poll.question.slice(0, 42)}…` : poll.question }
        ]}
      />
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
                className="h-7 rounded-md px-2.5 text-[10px] font-bold disabled:opacity-60"
              >
                {busy === "publish" ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                Publish
              </Button>
            )}
            {poll.status === "open" && (
              <Button
                onClick={() => void run("close")}
                disabled={busy === "close"}
                className="h-7 rounded-md border border-[var(--theme-card-border)] px-2.5 text-[10px] font-bold text-[var(--theme-text)] disabled:opacity-60"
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
                  className="h-7 rounded-md border border-[var(--theme-yes-border)] bg-[var(--theme-yes-soft)] px-2.5 text-[10px] font-bold text-[var(--theme-yes)] disabled:opacity-60"
                >
                  Settle Yes
                </Button>
                <Button
                  onClick={() => void run("settle", { outcomeKey: "no" })}
                  disabled={busy === "settle"}
                  className="h-7 rounded-md border border-[var(--theme-no-border)] bg-[var(--theme-no-soft)] px-2.5 text-[10px] font-bold text-[var(--theme-no)] disabled:opacity-60"
                >
                  Settle No
                </Button>
              </>
            )}
            {poll.status !== "settled" && poll.status !== "void" && (
              <Button
                onClick={() => setConfirmingVoid((value) => !value)}
                className="h-7 rounded-md border border-red-400/40 px-2.5 text-[10px] font-bold text-red-400"
              >
                Void poll
              </Button>
            )}
          </div>

          {confirmingVoid && (
            <div className="space-y-2 rounded-xl border border-red-400/30 bg-red-500/5 p-2">
              <p className="text-[10px] leading-relaxed text-[var(--theme-text)] opacity-70">
                Voiding refunds every open stake. Add a reason so the admin log explains it.
              </p>
              <input
                value={voidReason}
                onChange={(event) => setVoidReason(event.target.value)}
                placeholder="Reason (required)"
                className="w-full rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/60 px-2.5 py-1.5 text-[10px] text-[var(--theme-text)] outline-none focus:border-red-400"
              />
              <div className="flex gap-1.5">
                <Button
                  onClick={() => void run("void", { reason: voidReason })}
                  disabled={busy === "void" || !voidReason.trim()}
                  className="h-7 flex-1 rounded-md bg-red-500 px-2 text-[10px] font-bold text-white disabled:opacity-50"
                >
                  {busy === "void" ? <Loader2 className="mx-auto h-3 w-3 animate-spin" /> : "Confirm void"}
                </Button>
                <Button
                  onClick={() => setConfirmingVoid(false)}
                  className="h-7 rounded-md border border-[var(--theme-card-border)] px-2.5 text-[10px] font-bold text-[var(--theme-text)]"
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </section>

        <div className="lg:col-span-2">
          <ResolutionPanel poll={poll} resolutions={resolutions} onChanged={() => void load(true)} />
        </div>
      </div>

      <section className="overflow-hidden rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--theme-card-border)] px-3 py-2">
          <h3 className="text-[10px] font-black uppercase tracking-wider text-[var(--theme-text-muted)]">Positions</h3>
          <span className="text-[10px] text-[var(--theme-text)] opacity-60">
            {book
              ? `${book.positions.length} position${book.positions.length === 1 ? "" : "s"}`
              : "Free poll — no staked positions"}
          </span>
        </div>
        {!book || book.positions.length === 0 ? (
          <p className="p-3 text-[10px] text-[var(--theme-text)] opacity-60">No staked positions on this poll.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[10px]">
              <thead className="bg-[var(--theme-bg)]/40 text-[9px] uppercase tracking-wider text-[var(--theme-text-muted)]">
                <tr>
                  <th className="px-3 py-2 font-black">User</th>
                  <th className="px-3 py-2 font-black">Side</th>
                  <th className="px-3 py-2 text-right font-black">Stake</th>
                  <th className="px-3 py-2 font-black">Status</th>
                  <th className="px-3 py-2 text-right font-black">Payout</th>
                </tr>
              </thead>
              <tbody>
                {book.positions.map((position) => (
                  <tr
                    key={`${position.user}-${position.side}-${position.stake}`}
                    className="border-t border-[var(--theme-card-border)]"
                  >
                    <td className="max-w-[16rem] truncate px-3 py-2 font-mono text-[9.5px] opacity-80">
                      {position.user}
                    </td>
                    <td className="px-3 py-2 font-black uppercase">{position.side}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatCurrency(position.stake)}</td>
                    <td className="px-3 py-2">{position.status}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {position.payout > 0 ? `+${formatCurrency(position.payout)}` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
