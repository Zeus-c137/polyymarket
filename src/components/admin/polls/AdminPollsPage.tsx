"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, ImagePlus, Loader2, Plus, RefreshCw, Settings2, TrendingUp } from "lucide-react";
import { Button } from "@ui-sdk/react/button";
import { Tabs, TabsList, TabsTab, TabsPanel } from "@ui-sdk/react/tabs";
import { toast } from "sonner";
import { useCurrency } from "../../../currency";
import type { PollSnapshot } from "../../../types";
import { pollsNav, navigatePoll } from "./nav";
import { fetchPolls, filterPolls, relativeClose, runPollAction, statusClasses, type PollFilter } from "./pollApi";
import Breadcrumbs from "./Breadcrumbs";

function outcome(poll: PollSnapshot, key: "yes" | "no") {
  return poll.outcomes.find((item) => item.key === key);
}

export default function AdminPollsPage() {
  const [polls, setPolls] = useState<PollSnapshot[]>([]);
  const [filter, setFilter] = useState<PollFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState("");

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const nextPolls = await fetchPolls();
      setPolls(nextPolls);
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

  const rows = filterPolls(polls, filter);
  const drafts = polls.filter((poll) => poll.status === "draft").length;
  const live = polls.filter((poll) => poll.status === "open" || poll.status === "closed").length;
  const finished = polls.filter((poll) => poll.status === "settled" || poll.status === "void").length;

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

  const tabs: Array<{ value: PollFilter; label: string; count: number }> = [
    { value: "all", label: "All", count: polls.length },
    { value: "draft", label: "Drafts", count: drafts },
    { value: "live", label: "Live", count: live },
    { value: "finished", label: "Finished", count: finished }
  ];

  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "Polls" }]} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-lg font-black tracking-tight text-[var(--theme-text)]">Poll markets</h2>
          <p className="mt-1 text-[11px] text-[var(--theme-text)] opacity-60">
            Create a draft, publish it, then watch the money move. Analytics and settings live on their own pages.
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

      <Tabs value={filter} onValueChange={(value) => setFilter(value as PollFilter)}>
        <TabsList
          aria-label="Filter polls"
          className="flex w-full gap-1 overflow-x-auto rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/40 p-1"
        >
          {tabs.map((tab) => (
            <TabsTab
              key={tab.value}
              value={tab.value}
              className="shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-bold text-[var(--theme-text)] opacity-70 data-[selected]:bg-[var(--theme-primary)] data-[selected]:text-white"
            >
              {tab.label} ({tab.count})
            </TabsTab>
          ))}
        </TabsList>
        <TabsPanel value="all" className="pt-3">
          <PollTable
            polls={rows}
            busyId={busyId}
            busyAction={busyAction}
            onRun={run}
            onOpen={(poll) => navigatePoll(pollsNav.detail(poll.id))}
            onEdit={(poll) => navigatePoll(pollsNav.edit(poll.id))}
            empty={
              <div className="rounded-[var(--theme-radius)] border border-dashed border-[var(--theme-card-border)] p-8 text-center">
                <TrendingUp className="mx-auto h-6 w-6 text-[var(--theme-primary)] opacity-70" />
                <p className="mt-2 text-xs font-bold text-[var(--theme-text)]">No polls here yet</p>
                <p className="mt-1 text-[11px] text-[var(--theme-text)] opacity-55">
                  Create a draft, then publish it to show it in the app.
                </p>
              </div>
            }
          />
        </TabsPanel>
        <TabsPanel value="draft" className="pt-3">
          <PollTable
            polls={rows}
            busyId={busyId}
            busyAction={busyAction}
            onRun={run}
            onOpen={(poll) => navigatePoll(pollsNav.detail(poll.id))}
            onEdit={(poll) => navigatePoll(pollsNav.edit(poll.id))}
            empty={
              <EmptyState
                title="No drafts"
                hint="New polls start as drafts so you can check them before they go live."
              />
            }
          />
        </TabsPanel>
        <TabsPanel value="live" className="pt-3">
          <PollTable
            polls={rows}
            busyId={busyId}
            busyAction={busyAction}
            onRun={run}
            onOpen={(poll) => navigatePoll(pollsNav.detail(poll.id))}
            onEdit={(poll) => navigatePoll(pollsNav.edit(poll.id))}
            empty={
              <EmptyState title="No live polls" hint="Published polls appear here while they are open or closing." />
            }
          />
        </TabsPanel>
        <TabsPanel value="finished" className="pt-3">
          <PollTable
            polls={rows}
            busyId={busyId}
            busyAction={busyAction}
            onRun={run}
            onOpen={(poll) => navigatePoll(pollsNav.detail(poll.id))}
            onEdit={(poll) => navigatePoll(pollsNav.edit(poll.id))}
            empty={
              <EmptyState title="No finished polls" hint="Settled and voided polls are kept here for analytics." />
            }
          />
        </TabsPanel>
      </Tabs>
    </div>
  );
}

function EmptyState({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="rounded-[var(--theme-radius)] border border-dashed border-[var(--theme-card-border)] p-8 text-center">
      <p className="text-xs font-bold text-[var(--theme-text)]">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-[11px] text-[var(--theme-text)] opacity-60">{hint}</p>
    </div>
  );
}

function PollTable({
  polls,
  busyId,
  busyAction,
  onRun,
  onOpen,
  onEdit,
  empty
}: {
  polls: PollSnapshot[];
  busyId: string | null;
  busyAction: string;
  onRun: (poll: PollSnapshot, action: "publish" | "close" | "settle", body?: Record<string, unknown>) => void;
  onOpen: (poll: PollSnapshot) => void;
  onEdit: (poll: PollSnapshot) => void;
  empty: React.ReactNode;
}) {
  const { formatCurrency } = useCurrency(undefined, undefined, { forceUgx: true });

  if (polls.length === 0) return <>{empty}</>;

  return (
    <div className="space-y-2">
      {polls.map((poll) => {
        const yes = outcome(poll, "yes");
        const no = outcome(poll, "no");
        const isBusy = busyId === poll.id;
        const votes = poll.outcomes.reduce((sum, item) => sum + item.voteCount, 0);
        return (
          <div
            key={poll.id}
            className="rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-3"
          >
            <div className="flex items-start gap-3">
              <div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/50">
                {poll.image ? (
                  <img src={poll.image} alt="" loading="lazy" className="h-full w-full object-cover" />
                ) : (
                  <ImagePlus className="h-4 w-4 text-[var(--theme-text-muted)]" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold leading-snug text-[var(--theme-text)]">{poll.question}</p>
                <p className="mt-0.5 text-[10px] text-[var(--theme-text)] opacity-60">
                  {poll.mode === "staked" ? "Staked" : "Free"} · {poll.category} ·{" "}
                  {poll.mode === "staked" ? formatCurrency(poll.escrowTotal) : `${votes} vote${votes === 1 ? "" : "s"}`}{" "}
                  · {relativeClose(poll.closesAt)}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1.5">
                <span
                  className={`rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${statusClasses(poll.status)}`}
                >
                  {poll.status}
                </span>
                <div className="flex gap-1">
                  <Button
                    onClick={() => onOpen(poll)}
                    className="h-6 rounded-md border border-[var(--theme-card-border)] px-2 text-[10px] font-bold text-[var(--theme-text)]"
                  >
                    Open
                  </Button>
                  {poll.status === "draft" && (
                    <Button
                      onClick={() => onEdit(poll)}
                      className="h-6 rounded-md border border-[var(--theme-card-border)] px-2 text-[10px] font-bold text-[var(--theme-text)]"
                    >
                      Edit
                    </Button>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[var(--theme-text)]">
              <span className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--theme-yes)]" />
                Yes {yes?.impliedPct ?? 50}% · {formatCurrency(yes?.poolAmount || 0)}
              </span>
              <span className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--theme-no)]" />
                No {no?.impliedPct ?? 50}% · {formatCurrency(no?.poolAmount || 0)}
              </span>
              {poll.status === "settled" && (
                <span className="font-bold text-sky-500">
                  Settled {poll.settledOutcomeKey === "yes" ? "Yes" : "No"}
                </span>
              )}
              {poll.status === "void" && poll.voidReason && (
                <span className="truncate font-bold text-red-400">{poll.voidReason}</span>
              )}
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {poll.status === "draft" && (
                <Button
                  onClick={() => onRun(poll, "publish")}
                  disabled={isBusy}
                  data-variant="solid"
                  className="h-7 rounded-md px-2.5 text-[10px] font-bold disabled:opacity-60"
                >
                  {isBusy && busyAction === "publish" ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Plus className="h-3 w-3" />
                  )}
                  Publish
                </Button>
              )}
              {poll.status === "open" && (
                <Button
                  onClick={() => onRun(poll, "close")}
                  disabled={isBusy}
                  className="h-7 rounded-md border border-[var(--theme-card-border)] px-2.5 text-[10px] font-bold text-[var(--theme-text)] disabled:opacity-60"
                >
                  {isBusy && busyAction === "close" ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <TrendingUp className="h-3 w-3" />
                  )}
                  Close
                </Button>
              )}
              {(poll.status === "open" || poll.status === "closed") && (
                <>
                  <Button
                    onClick={() => onRun(poll, "settle", { outcomeKey: "yes" })}
                    disabled={isBusy}
                    className="h-7 rounded-md border border-[var(--theme-yes-border)] bg-[var(--theme-yes-soft)] px-2.5 text-[10px] font-bold text-[var(--theme-yes)] disabled:opacity-60"
                  >
                    {isBusy && busyAction === "settle" ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Check className="h-3 w-3" />
                    )}
                    Settle Yes
                  </Button>
                  <Button
                    onClick={() => onRun(poll, "settle", { outcomeKey: "no" })}
                    disabled={isBusy}
                    className="h-7 rounded-md border border-[var(--theme-no-border)] bg-[var(--theme-no-soft)] px-2.5 text-[10px] font-bold text-[var(--theme-no)] disabled:opacity-60"
                  >
                    Settle No
                  </Button>
                </>
              )}
              <span className="ml-auto text-[10px] text-[var(--theme-text)] opacity-45">
                {poll.status === "draft" ? "Draft" : poll.escrowTotal ? formatCurrency(poll.escrowTotal) : ""}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
