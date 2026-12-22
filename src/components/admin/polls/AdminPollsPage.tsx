"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Loader2,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  TrendingUp
} from "lucide-react";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@ui-sdk/react/menu";
import {
  Pagination,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationList,
  PaginationNext,
  PaginationPrevious
} from "@ui-sdk/react/pagination";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { toast } from "sonner";
import { useCurrency } from "../../../currency";
import type { PollSnapshot } from "../../../types";
import { pollsNav, navigatePoll } from "./nav";
import { fetchPolls, filterPolls, relativeClose, reopenPoll, runPollAction, statusClasses, type PollFilter } from "./pollApi";

function outcome(poll: PollSnapshot, key: "yes" | "no") {
  return poll.outcomes.find((item) => item.key === key);
}

const PAGE_SIZE = 10;

export default function AdminPollsPage() {
  const { formatCurrency } = useCurrency(undefined, undefined, { forceUgx: true });
  const [polls, setPolls] = useState<PollSnapshot[]>([]);
  const [filter, setFilter] = useState<PollFilter>("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState("");

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      setPolls(await fetchPolls());
      setError("");
    } catch (err: any) {
      setError(err?.message || "Polls could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(
    () => ({
      all: polls.length,
      draft: polls.filter((poll) => poll.status === "draft").length,
      live: polls.filter((poll) => poll.status === "open" || poll.status === "closed").length,
      finished: polls.filter((poll) => poll.status === "settled" || poll.status === "void").length
    }),
    [polls]
  );

  const rows = useMemo(() => {
    const filtered = filterPolls(polls, filter);
    const q = query.trim().toLowerCase();
    if (!q) return filtered;
    return filtered.filter((poll) =>
      `${poll.question} ${poll.category} ${poll.status} ${poll.mode}`.toLowerCase().includes(q)
    );
  }, [polls, filter, query]);

  // A new filter or search starts at page one; the old page may not exist.
  useEffect(() => {
    setPage(1);
  }, [filter, query]);

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pageRows = rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const run = async (poll: PollSnapshot, action: "publish" | "close" | "settle", body?: Record<string, unknown>) => {
    setBusyId(poll.id);
    setBusyAction(action);
    try {
      await runPollAction(poll.id, action, body);
      toast.success(
        action === "publish"
          ? "Poll published."
          : action === "close"
            ? "Poll closed."
            : `Poll settled: ${body?.outcomeKey === "no" ? "No" : "Yes"}.`
      );
      await load(true);
    } catch (err: any) {
      toast.error(err?.message || "The poll could not be updated.");
    } finally {
      setBusyId(null);
      setBusyAction("");
    }
  };

  // Clones a finished poll into a new draft and jumps straight into its editor.
  const reopen = async (poll: PollSnapshot) => {
    setBusyId(poll.id);
    setBusyAction("reopen");
    try {
      const copy = await reopenPoll(poll.id);
      toast.success("Reopened as a new draft. Edit it, then publish when ready.");
      navigatePoll(pollsNav.edit(copy.id));
    } catch (err: any) {
      toast.error(err?.message || "The poll could not be reopened.");
    } finally {
      setBusyId(null);
      setBusyAction("");
    }
  };

  const onRowAction = (poll: PollSnapshot, action: string) => {
    if (action === "open") return navigatePoll(pollsNav.detail(poll.id));
    if (action === "edit") return navigatePoll(pollsNav.edit(poll.id));
    if (action === "publish") return void run(poll, "publish");
    if (action === "close") return void run(poll, "close");
    if (action === "settle-yes") return void run(poll, "settle", { outcomeKey: "yes" });
    if (action === "settle-no") return void run(poll, "settle", { outcomeKey: "no" });
    if (action === "reopen") return void reopen(poll);
  };

  const filters: Array<{ value: PollFilter; label: string; count: number }> = [
    { value: "all", label: "All", count: counts.all },
    { value: "draft", label: "Drafts", count: counts.draft },
    { value: "live", label: "Live", count: counts.live },
    { value: "finished", label: "Finished", count: counts.finished }
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-lg font-black tracking-tight text-[var(--theme-text)]">Poll markets</h2>
          <p className="mt-1 text-[11px] text-[var(--theme-text)] opacity-60">
            Create a draft, publish it, then watch the money move.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={() => navigatePoll(pollsNav.analytics)}
            className="h-8 rounded-lg border border-[var(--theme-card-border)] px-3 text-[11px] font-bold text-[var(--theme-text)]"
          >
            <TrendingUp className="mr-1.5 h-3.5 w-3.5" />
            Analytics
          </Button>
          <Button
            onClick={() => navigatePoll(pollsNav.settings)}
            className="h-8 rounded-lg border border-[var(--theme-card-border)] px-3 text-[11px] font-bold text-[var(--theme-text)]"
          >
            <Settings2 className="mr-1.5 h-3.5 w-3.5" />
            Settings
          </Button>
          <Button
            onClick={() => void load()}
            disabled={loading}
            className="h-8 rounded-lg border border-[var(--theme-card-border)] px-3 text-[11px] font-bold text-[var(--theme-text)]"
            aria-label="Refresh polls"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </Button>
          <Button
            onClick={() => navigatePoll(pollsNav.new)}
            data-variant="solid"
            className="h-8 rounded-lg px-3 text-[11px] font-bold"
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            New poll
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2 text-[11px] font-semibold text-red-400">
          {error}
        </div>
      )}

      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <SegmentedControl
          aria-label="Filter polls"
          value={filter}
          onValueChange={(value) => setFilter((value as PollFilter) || "all")}
          className="relative flex w-full gap-1 overflow-x-auto rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/40 p-1 lg:w-auto"
        >
          <SegmentedControlIndicator className="rounded-lg bg-[var(--theme-primary)]" />
          {filters.map((tab) => (
            <SegmentedControlItem
              key={tab.value}
              value={tab.value}
              className="relative z-10 shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-bold text-[var(--theme-text)] opacity-70 data-[checked]:text-white data-[checked]:opacity-100"
            >
              {tab.label} ({tab.count})
            </SegmentedControlItem>
          ))}
        </SegmentedControl>

        <div className="relative w-full lg:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--theme-text-muted)]" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search polls…"
            aria-label="Search polls"
            className="h-9 w-full rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/40 pl-8 text-xs"
          />
        </div>
      </div>

      <section className="overflow-hidden rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[46rem] text-left text-[11px]">
            <thead className="bg-[var(--theme-bg)]/40 text-[9px] uppercase tracking-wider text-[var(--theme-text-muted)]">
              <tr>
                <th className="px-3 py-2.5 font-black">Poll</th>
                <th className="px-3 py-2.5 font-black">Mode</th>
                <th className="px-3 py-2.5 font-black">Status</th>
                <th className="px-3 py-2.5 text-right font-black">Pool / votes</th>
                <th className="px-3 py-2.5 text-right font-black">Closes</th>
                <th className="px-3 py-2.5 text-right font-black">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && polls.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-10 text-center text-[var(--theme-text)] opacity-60">
                    <Loader2 className="mx-auto h-4 w-4 animate-spin" />
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-10 text-center">
                    <TrendingUp className="mx-auto h-5 w-5 text-[var(--theme-primary)] opacity-70" />
                    <p className="mt-2 text-xs font-bold text-[var(--theme-text)]">No polls here</p>
                    <p className="mt-1 text-[11px] text-[var(--theme-text)] opacity-55">
                      {query
                        ? "Nothing matches that search."
                        : "Create a draft, then publish it to show it in the app."}
                    </p>
                  </td>
                </tr>
              ) : (
                pageRows.map((poll) => {
                  const yes = outcome(poll, "yes");
                  const no = outcome(poll, "no");
                  const votes = poll.outcomes.reduce((sum, item) => sum + item.voteCount, 0);
                  const isBusy = busyId === poll.id;
                  return (
                    <tr
                      key={poll.id}
                      className="border-t border-[var(--theme-card-border)] transition-colors hover:bg-[var(--theme-primary)]/[0.03]"
                    >
                      <td className="max-w-[22rem] px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/50">
                            {poll.image ? (
                              <img src={poll.image} alt="" loading="lazy" className="h-full w-full object-cover" />
                            ) : (
                              <ImagePlus className="h-3.5 w-3.5 text-[var(--theme-text-muted)]" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-bold leading-snug text-[var(--theme-text)]">{poll.question}</p>
                            <p className="mt-0.5 truncate text-[9.5px] text-[var(--theme-text)] opacity-55">
                              {poll.category} · Yes {yes?.impliedPct ?? 50}% / No {no?.impliedPct ?? 50}%
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-[9.5px] font-bold uppercase text-[var(--theme-text)] opacity-70">
                        {poll.mode}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`rounded-full border px-1.5 py-0.5 text-[8.5px] font-black uppercase tracking-wider ${statusClasses(poll.status)}`}
                        >
                          {poll.status}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {poll.mode === "staked"
                          ? formatCurrency(poll.escrowTotal)
                          : `${votes} vote${votes === 1 ? "" : "s"}`}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{relativeClose(poll.closesAt)}</td>
                      <td className="px-3 py-2.5 text-right">
                        {isBusy ? (
                          <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase text-[var(--theme-text-muted)]">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            {busyAction}
                          </span>
                        ) : (
                          <Menu onAction={(value) => onRowAction(poll, String(value))}>
                            <MenuTrigger
                              aria-label={`Actions for ${poll.question}`}
                              className="ml-auto grid h-7 w-7 place-items-center rounded-md border border-[var(--theme-card-border)] text-[var(--theme-text)] transition hover:border-[var(--theme-primary)]"
                            >
                              <MoreHorizontal className="h-3.5 w-3.5" />
                            </MenuTrigger>
                            <MenuContent>
                              <MenuItem value="open">Open poll</MenuItem>
                              {poll.status === "draft" && <MenuItem value="edit">Edit draft</MenuItem>}
                              {poll.status === "draft" && <MenuItem value="publish">Publish</MenuItem>}
                              {poll.status === "open" && <MenuItem value="close">Close</MenuItem>}
                              {(poll.status === "open" || poll.status === "closed") && (
                                <>
                                  <MenuSeparator />
                                  <MenuItem value="settle-yes">Settle Yes</MenuItem>
                                  <MenuItem value="settle-no">Settle No</MenuItem>
                                </>
                              )}
                              {(poll.status === "closed" || poll.status === "settled" || poll.status === "void") && (
                                <>
                                  <MenuSeparator />
                                  <MenuItem value="reopen">Reopen as draft</MenuItem>
                                </>
                              )}
                            </MenuContent>
                          </Menu>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {pageCount > 1 && (
          <div className="flex justify-center border-t border-[var(--theme-card-border)] px-3 py-2">
            <Pagination aria-label="Poll pages" pageCount={pageCount} page={safePage} onPageChange={setPage}>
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
