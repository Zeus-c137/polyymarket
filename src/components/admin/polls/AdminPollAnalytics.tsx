"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, MoreHorizontal, RefreshCw, TrendingUp } from "lucide-react";
import { Button } from "@ui-sdk/react/button";
import {
  Pagination,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationList,
  PaginationNext,
  PaginationPrevious
} from "@ui-sdk/react/pagination";
import { useCurrency } from "../../../currency";
import type { PollExposure, PollSnapshot } from "../../../types";
import { navigatePoll, pollsNav } from "./nav";
import { fetchBooks, fetchExposure, fetchPolls, relativeClose, statusClasses, type PollBooks } from "./pollApi";

function outcome(poll: PollSnapshot, key: "yes" | "no") {
  return poll.outcomes.find((item) => item.key === key);
}

export default function AdminPollAnalytics() {
  const { formatCurrency } = useCurrency(undefined, undefined, { forceUgx: true });
  const [polls, setPolls] = useState<PollSnapshot[]>([]);
  const [exposure, setExposure] = useState<PollExposure[]>([]);
  const [books, setBooks] = useState<PollBooks>({
    summary: { rakeCollected: 0, openEscrow: 0, paidOut: 0, voters: 0, openPositions: 0, settledPolls: 0 },
    polls: []
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [bookPage, setBookPage] = useState(1);
  const BOOK_PAGE_SIZE = 10;

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [nextPolls, nextExposure, nextBooks] = await Promise.all([fetchPolls(), fetchExposure(), fetchBooks()]);
      setPolls(nextPolls);
      setExposure(nextExposure);
      setBooks(nextBooks);
      setError("");
    } catch (err: any) {
      setError(err?.message || "Poll analytics could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const settled = useMemo(() => polls.filter((poll) => poll.status === "settled"), [polls]);
  const yesWins = settled.filter((poll) => poll.settledOutcomeKey === "yes").length;
  const noWins = settled.filter((poll) => poll.settledOutcomeKey === "no").length;
  const voided = polls.filter((poll) => poll.status === "void").length;
  const yesPool = settled.reduce((sum, poll) => sum + (outcome(poll, "yes")?.poolAmount || 0), 0);
  const noPool = settled.reduce((sum, poll) => sum + (outcome(poll, "no")?.poolAmount || 0), 0);
  const totalPool = yesPool + noPool;
  const concentration = exposure.filter((row) => row.concentrationWarning).length;
  const bookPageCount = Math.max(1, Math.ceil(polls.length / BOOK_PAGE_SIZE));
  const safeBookPage = Math.min(bookPage, bookPageCount);
  const bookRows = polls.slice((safeBookPage - 1) * BOOK_PAGE_SIZE, safeBookPage * BOOK_PAGE_SIZE);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <Button
            onClick={() => navigatePoll(pollsNav.list)}
            className="mt-0.5 h-8 w-8 shrink-0 rounded-lg border border-[var(--theme-card-border)] p-0"
            aria-label="Back to polls"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h2 className="text-lg font-black tracking-tight text-[var(--theme-text)]">Poll analytics</h2>
            <p className="mt-1 text-[11px] text-[var(--theme-text)] opacity-60">
              Where the volume went, how settled polls split, and where the money is at risk.
            </p>
          </div>
        </div>
        <Button
          onClick={() => void load()}
          disabled={loading}
          className="h-8 shrink-0 rounded-lg border border-[var(--theme-card-border)] px-3 text-[11px] font-bold text-[var(--theme-text)]"
        >
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2 text-[11px] font-semibold text-red-400">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {[
          {
            label: "Polls",
            value: String(polls.length),
            hint: `${polls.filter((poll) => poll.status === "draft").length} drafts`
          },
          { label: "Settled", value: String(settled.length), hint: `${yesWins} Yes · ${noWins} No` },
          {
            label: "Rake collected",
            value: formatCurrency(books.summary.rakeCollected),
            hint: "kept on settled polls"
          },
          {
            label: "Escrow at risk",
            value: formatCurrency(books.summary.openEscrow),
            hint: `${concentration} concentrated`
          }
        ].map((tile) => (
          <div
            key={tile.label}
            className="rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-3"
          >
            <p className="text-[9.5px] font-black uppercase tracking-wider text-[var(--theme-text-muted)]">
              {tile.label}
            </p>
            <p className="mt-1 truncate text-sm font-black tabular-nums text-[var(--theme-text)]">{tile.value}</p>
            <p className="mt-0.5 text-[10px] text-[var(--theme-text)] opacity-55">{tile.hint}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <section className="rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-3">
          <h3 className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[var(--theme-text-muted)]">
            <TrendingUp className="h-3.5 w-3.5" />
            Settled poll outcomes
          </h3>
          <div className="mt-3 space-y-2">
            {[
              { label: "Yes", count: yesWins, total: settled.length, className: "bg-[var(--theme-yes)]" },
              { label: "No", count: noWins, total: settled.length, className: "bg-[var(--theme-no)]" },
              { label: "Voided", count: voided, total: polls.length, className: "bg-red-400" }
            ].map((row) => {
              const width = row.total === 0 ? 0 : Math.max(4, Math.round((row.count / row.total) * 100));
              return (
                <div key={row.label}>
                  <div className="mb-1 flex items-center justify-between text-[10px] text-[var(--theme-text)]">
                    <span>{row.label}</span>
                    <span className="font-black tabular-nums">
                      {row.count} · {row.total === 0 ? 0 : Math.round((row.count / row.total) * 100)}%
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[var(--theme-bg)]">
                    <div className={`h-full rounded-full ${row.className}`} style={{ width: `${width}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-3 border-t border-[var(--theme-card-border)] pt-2 text-[10px] leading-relaxed text-[var(--theme-text)] opacity-60">
            Settled pools: {formatCurrency(yesPool)} Yes · {formatCurrency(noPool)} No
            {totalPool > 0 ? ` · ${Math.round((yesPool / totalPool) * 100)}% of settled value on Yes.` : "."}
          </p>
        </section>

        <section className="rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-3">
          <h3 className="text-[10px] font-black uppercase tracking-wider text-[var(--theme-text-muted)]">
            Open exposure
          </h3>
          {exposure.length === 0 ? (
            <p className="mt-2 text-[10px] text-[var(--theme-text)] opacity-60">
              No open staked polls. Nothing is at risk right now.
            </p>
          ) : (
            <div className="mt-2 space-y-1.5">
              {exposure.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => navigatePoll(pollsNav.detail(row.id))}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-[var(--theme-card-border)] px-2 py-1.5 text-left text-[10px] transition hover:border-[var(--theme-primary)]"
                >
                  <span className="min-w-0 flex-1 font-bold text-[var(--theme-text)]">{row.question}</span>
                  <span className="shrink-0 tabular-nums">{formatCurrency(row.escrowTotal)}</span>
                  <span className="w-16 shrink-0 text-right opacity-60">
                    {Math.round(row.topThreeShare * 100)}% top 3
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="overflow-hidden rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]">
        <div className="border-b border-[var(--theme-card-border)] px-3 py-2">
          <h3 className="text-[10px] font-black uppercase tracking-wider text-[var(--theme-text-muted)]">Poll book</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[72rem] text-left text-[10px]">
            <thead className="bg-[var(--theme-bg)]/40 text-[9px] uppercase tracking-wider text-[var(--theme-text-muted)]">
              <tr>
                <th className="px-3 py-2 font-black">Poll</th>
                <th className="px-3 py-2 font-black">Status</th>
                <th className="px-3 py-2 text-right font-black">Yes</th>
                <th className="px-3 py-2 text-right font-black">No</th>
                <th className="px-3 py-2 text-right font-black">Pool</th>
                <th className="px-3 py-2 text-right font-black">Rake</th>
                <th className="px-3 py-2 text-right font-black">Voters</th>
                <th className="px-3 py-2 text-right font-black">Closes</th>
              </tr>
            </thead>
            <tbody>
              {bookRows.map((poll) => {
                const book = books.polls.find((entry) => entry.id === poll.id);
                const yes = outcome(poll, "yes");
                const no = outcome(poll, "no");
                return (
                  <tr key={poll.id} className="border-t border-[var(--theme-card-border)]">
                    <td className="max-w-[20rem] truncate px-3 py-2 font-bold">{poll.question}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded-full border px-1.5 py-0.5 text-[8.5px] font-black uppercase ${statusClasses(poll.status)}`}
                      >
                        {poll.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatCurrency(book?.yesPool ?? yes?.poolAmount ?? 0)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatCurrency(book?.noPool ?? no?.poolAmount ?? 0)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatCurrency(book?.poolTotal ?? poll.poolTotal)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatCurrency(book?.rakeCollected || 0)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{book?.voters ?? 0}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{relativeClose(poll.closesAt)}</td>
                  </tr>
                );
              })}
              {polls.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-3 py-8 text-center text-[10px] text-[var(--theme-text)] opacity-60">
                    No polls yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {bookPageCount > 1 && (
          <div className="flex justify-center border-t border-[var(--theme-card-border)] px-3 py-2">
            <Pagination
              aria-label="Poll book pages"
              pageCount={bookPageCount}
              page={safeBookPage}
              onPageChange={setBookPage}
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
