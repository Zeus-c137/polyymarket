import { useMemo, useEffect, useState } from "react";
import { Coins, Lock, Percent, Radio, Repeat2, Users } from "lucide-react";
import { Button } from "@ui-sdk/react/button";
import { Separator } from "@ui-sdk/react/separator";
import AdminChart from "../AdminChart";
import MetricCard from "../MetricCard";
import { useCurrency } from "../../currency";
import type { PollSnapshot, UserProfile } from "../../types";
import { asMetadataRecord, canonicalTypeOf } from "../../utils/transactionMeta";
import { fetchBooks, fetchPolls } from "./polls/pollApi";
import { navigatePoll, pollsNav } from "./polls/nav";
import { relativeClose, statusClasses } from "./polls/pollApi";

interface AdminOverviewProps {
  transactionsList: any[];
  usersList: UserProfile[];
  siteConfig: any;
}

function isSettledTransaction(transaction: any): boolean {
  const status = String(transaction?.status || "").toUpperCase();
  return status === "SUCCESSFUL" || status === "COMPLETED" || status === "APPROVED";
}

function adjustmentDelta(tx: any): number {
  const meta = asMetadataRecord(tx.metadata);
  const rawDelta = Number(meta.delta);
  if (Number.isFinite(rawDelta) && rawDelta !== 0) return rawDelta;
  const magnitude = Math.abs(Number(tx.amount) || 0);
  return meta.direction === "debit" ? -magnitude : magnitude;
}

export default function AdminOverview({ transactionsList, usersList, siteConfig }: AdminOverviewProps) {
  const { formatCurrency } = useCurrency(undefined, undefined, { forceUgx: true });
  const [pollSummary, setPollSummary] = useState<{ polls: number; open: number; settled: number; escrow: number }>({
    polls: 0,
    open: 0,
    settled: 0,
    escrow: 0
  });
  const [polls, setPolls] = useState<PollSnapshot[]>([]);
  const [pollMoney, setPollMoney] = useState({
    rakeCollected: 0,
    paidOut: 0,
    voters: 0,
    openPositions: 0
  });

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchPolls(), fetchBooks()])
      .then(([nextPolls, books]) => {
        if (cancelled) return;
        setPolls(nextPolls);
        setPollMoney({
          rakeCollected: books.summary.rakeCollected,
          paidOut: books.summary.paidOut,
          voters: books.summary.voters,
          openPositions: books.summary.openPositions
        });
        setPollSummary({
          polls: nextPolls.length,
          open: nextPolls.filter((poll) => poll.status === "open").length,
          settled: nextPolls.filter((poll) => poll.status === "settled" || poll.status === "void").length,
          escrow: books.summary.openEscrow
        });
      })
      .catch(() => {
        // The financial cards still render; the poll summary stays at zero.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const settledList = transactionsList.filter(isSettledTransaction);
  const depositList = settledList.filter((tx) => {
    const canon = canonicalTypeOf(tx.type, tx.metadata);
    return canon === "deposit" || (canon === "admin_adjustment" && adjustmentDelta(tx) > 0);
  });
  const cashoutList = settledList.filter((tx) => {
    const canon = canonicalTypeOf(tx.type, tx.metadata);
    return canon === "withdrawal" || (canon === "admin_adjustment" && adjustmentDelta(tx) < 0);
  });
  const totalDeposits = depositList.reduce((sum, tx) => sum + Math.abs(Number(tx.amount) || 0), 0);
  const totalCashouts = cashoutList.reduce((sum, tx) => sum + Math.abs(Number(tx.amount) || 0), 0);
  const totalWithdrawFees = settledList
    .filter((tx) => canonicalTypeOf(tx.type, tx.metadata) === "withdrawal")
    .reduce((sum, tx) => sum + (tx.feeAmount || tx.metadata?.feeAmount || 0), 0);

  const pollCounts = useMemo(
    () => ({
      draft: polls.filter((poll) => poll.status === "draft").length,
      live: polls.filter((poll) => poll.status === "open").length,
      closed: polls.filter((poll) => poll.status === "closed").length,
      settled: polls.filter((poll) => poll.status === "settled").length,
      void: polls.filter((poll) => poll.status === "void").length,
      total: polls.length
    }),
    [polls]
  );

  const latestPolls = useMemo(
    () => [...polls].sort((a, b) => new Date(b.closesAt).getTime() - new Date(a.closesAt).getTime()).slice(0, 5),
    [polls]
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <MetricCard
          title="Total Deposits"
          value={formatCurrency(totalDeposits)}
          subtitle={`${depositList.length} successful deposits & credits`}
          icon={<Coins className="h-4 w-4" />}
          titleColor="primary"
        />
        <MetricCard
          title="Total Cashout"
          value={formatCurrency(totalCashouts)}
          subtitle={`${cashoutList.length} withdrawals & debits`}
          icon={<Repeat2 className="h-4 w-4" />}
          titleColor="secondary"
        />
        <MetricCard
          title="Withdraw Revenue"
          value={formatCurrency(totalWithdrawFees)}
          subtitle={`Fee: ${siteConfig?.withdrawFee || 0}% on withdrawals`}
          icon={<Percent className="h-4 w-4" />}
          titleColor="accent"
        />
        <MetricCard
          title="Users"
          value={usersList.length.toLocaleString()}
          subtitle="Registered accounts"
          icon={<Users className="h-4 w-4" />}
          titleColor="primary"
        />
        <MetricCard
          title="Polls"
          value={String(pollSummary.polls)}
          subtitle={`${pollSummary.open} live · ${polls.filter((poll) => poll.status === "draft").length} draft · ${pollSummary.settled} settled/void`}
          icon={<Radio className="h-4 w-4" />}
          titleColor="accent"
        />
        <MetricCard
          title="Poll Escrow"
          value={formatCurrency(pollSummary.escrow)}
          subtitle="Staked polls holding user funds"
          icon={<Lock className="h-4 w-4" />}
          titleColor="primary"
        />
      </div>

      <div className="mt-2">
        <AdminChart transactionsList={transactionsList} />
      </div>

      <Separator className="bg-[var(--theme-card-border)]" />

      <section
        aria-label="Poll summary"
        className="rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-xs font-black uppercase tracking-wider text-[var(--theme-text)]">Polls</h2>
            <p className="mt-0.5 text-[10px] text-[var(--theme-text-muted)]">
              Status mix, escrow and the latest polls. Details, analytics and settings have their own pages.
            </p>
          </div>
          <Button
            onClick={() => navigatePoll(pollsNav.analytics)}
            className="h-8 shrink-0 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] px-3 text-[11px] font-bold text-[var(--theme-primary)] hover:bg-[var(--theme-hover)]"
          >
            Open analytics
          </Button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: "Draft", value: pollCounts.draft },
            { label: "Live", value: pollCounts.live },
            { label: "Closed", value: pollCounts.closed },
            { label: "Settled", value: pollCounts.settled },
            { label: "Voided", value: pollCounts.void },
            { label: "Total", value: pollCounts.total }
          ].map((tile) => (
            <div
              key={tile.label}
              className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-bg)] p-2.5"
            >
              <p className="text-[9px] font-black uppercase tracking-wider text-[var(--theme-text-muted)]">
                {tile.label}
              </p>
              <p className="mt-0.5 text-sm font-black tabular-nums text-[var(--theme-text)]">{tile.value}</p>
            </div>
          ))}
        </div>

        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: "Escrow", value: formatCurrency(pollSummary.escrow) },
            { label: "Rake collected", value: formatCurrency(pollMoney.rakeCollected) },
            { label: "Paid out", value: formatCurrency(pollMoney.paidOut) },
            {
              label: "Voters",
              value: `${pollMoney.voters} voters · ${pollMoney.openPositions} open`
            }
          ].map((tile) => (
            <div
              key={tile.label}
              className="rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-bg)] px-3 py-2"
            >
              <p className="text-[9px] font-black uppercase tracking-wider text-[var(--theme-text-muted)]">
                {tile.label}
              </p>
              <p className="mt-0.5 truncate text-[11px] font-bold tabular-nums text-[var(--theme-text)]">
                {tile.value}
              </p>
            </div>
          ))}
        </div>

        {latestPolls.length > 0 && (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-[10px]">
              <thead>
                <tr className="text-[9px] uppercase tracking-wider text-[var(--theme-text-muted)]">
                  <th className="py-1.5 pr-2 font-black">Poll</th>
                  <th className="px-2 py-1.5 font-black">Mode</th>
                  <th className="px-2 py-1.5 font-black">Status</th>
                  <th className="px-2 py-1.5 text-right font-black">Escrow</th>
                  <th className="px-2 py-1.5 font-black">Closes</th>
                  <th className="px-2 py-1.5 text-right font-black">Open</th>
                </tr>
              </thead>
              <tbody>
                {latestPolls.map((poll) => (
                  <tr key={poll.id} className="border-t border-[var(--theme-card-border)]">
                    <td className="max-w-[260px] truncate py-1.5 pr-2 font-semibold">{poll.question}</td>
                    <td className="px-2 py-1.5">
                      {poll.mode === "staked" ? "Staked" : "Free"} · {poll.category}
                    </td>
                    <td className="px-2 py-1.5">
                      <span
                        className={`rounded-full border px-1.5 py-0.5 text-[9px] font-black uppercase ${statusClasses(
                          poll.status
                        )}`}
                      >
                        {poll.status}
                      </span>
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{formatCurrency(poll.escrowTotal)}</td>
                    <td className="px-2 py-1.5">{relativeClose(poll.closesAt)}</td>
                    <td className="px-2 py-1.5 text-right">
                      <Button
                        type="button"
                        onClick={() => navigatePoll(pollsNav.detail(poll.id))}
                        aria-label={`View poll: ${poll.question}`}
                        className="font-bold text-[var(--theme-primary)] hover:underline"
                      >
                        View
                      </Button>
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
