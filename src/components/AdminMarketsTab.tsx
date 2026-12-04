/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Admin → Poll Markets.
 *
 * A poll moves through draft → open → closed → settled (or void). The actions
 * are separate buttons so a settlement always names the winning outcome, and a
 * void always carries a reason. Exposure is shown as money at risk, not as a
 * count: escrow, the largest position, the top-three share and what each side
 * would pay out.
 */

import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  Clock,
  Coins,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Shield,
  Trash2,
  TrendingUp
} from "lucide-react";
import { toast } from "sonner";
import { useCurrency } from "../currency";
import type { PollExposure, PollOutcomeKey, PollSnapshot } from "../types";
import { readApiJson } from "../utils/api";

function formatLocalInput(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function relativeClose(closesAt: string): string {
  const remaining = Date.parse(String(closesAt || "")) - Date.now();
  if (!Number.isFinite(remaining)) return "—";
  if (remaining <= 0) return "closed";
  const minutes = Math.floor(remaining / 60_000);
  if (minutes < 60) return `${minutes}m left`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m left`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h left`;
}

function statusClasses(status: string): string {
  if (status === "open") return "border-emerald-500/40 bg-emerald-500/10 text-emerald-500";
  if (status === "settled") return "border-sky-500/40 bg-sky-500/10 text-sky-500";
  if (status === "closed") return "border-amber-500/40 bg-amber-500/10 text-amber-500";
  if (status === "void") return "border-red-400/40 bg-red-400/10 text-red-400";
  return "border-[var(--theme-card-border)] bg-[var(--theme-bg)]/40 opacity-70";
}

const fieldClass =
  "w-full rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/50 px-3 py-2 text-xs font-semibold text-[var(--theme-text)] outline-none focus:border-[var(--theme-primary)]";

export default function AdminMarketsTab() {
  // Admin works in UGX: every amount edited here is stored and settled in
  // UGX, so the labels must not follow the admin's display currency.
  const { formatCurrency } = useCurrency(undefined, undefined, { forceUgx: true });
  const [polls, setPolls] = useState<PollSnapshot[]>([]);
  const [exposure, setExposure] = useState<PollExposure[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string>("");
  const [error, setError] = useState("");
  const [stakedEnabled, setStakedEnabled] = useState(false);
  const [savingMode, setSavingMode] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [voidReasons, setVoidReasons] = useState<Record<string, string>>({});

  const [question, setQuestion] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("General");
  const [mode, setMode] = useState<"free" | "staked">("free");
  const [closesAt, setClosesAt] = useState(() => formatLocalInput(new Date(Date.now() + 6 * 60 * 60 * 1000)));
  const [minStake, setMinStake] = useState("1000");
  const [rakePercent, setRakePercent] = useState("3");
  const [perUserCap, setPerUserCap] = useState("0");
  const [rulesText, setRulesText] = useState("");
  const [resolutionSourceUrl, setResolutionSourceUrl] = useState("");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const [pollData, exposureData] = await Promise.all([
        readApiJson<{ polls: PollSnapshot[] }>(await fetch("/api/admin/polls", { credentials: "same-origin" })),
        readApiJson<{ exposure: PollExposure[] }>(await fetch("/api/admin/polls/exposure", { credentials: "same-origin" }))
      ]);
      setPolls(Array.isArray(pollData.polls) ? pollData.polls : []);
      setExposure(Array.isArray(exposureData.exposure) ? exposureData.exposure : []);
      setError("");
    } catch (err: any) {
      setError(err?.message || "Polls could not be loaded.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const loadMode = useCallback(async () => {
    try {
      const config = await readApiJson<any>(await fetch("/api/admin/config", { credentials: "same-origin" }));
      setStakedEnabled(Boolean(config?.stakedPollsEnabled));
    } catch {
      // the switch falls back to off until the config loads
    }
  }, []);

  useEffect(() => {
    void load();
    void loadMode();
  }, [load, loadMode]);

  const toggleStaked = async () => {
    if (savingMode) return;
    setSavingMode(true);
    try {
      const config = await readApiJson<any>(await fetch("/api/admin/config", { credentials: "same-origin" }));
      const updated = await readApiJson<{ config: any }>(
        await fetch("/api/admin/config", {
          method: "PUT",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...config, stakedPollsEnabled: !stakedEnabled })
        })
      );
      setStakedEnabled(Boolean(updated?.config?.stakedPollsEnabled));
      toast.success(updated?.config?.stakedPollsEnabled ? "Staked polls enabled." : "Staked polls disabled.");
    } catch (err: any) {
      toast.error(err?.message || "The staked-mode switch could not be saved.");
    } finally {
      setSavingMode(false);
    }
  };

  const runAction = async (poll: PollSnapshot, action: string, body?: Record<string, unknown>, label?: string) => {
    setBusyId(poll.id);
    setBusyAction(action);
    try {
      const data = await readApiJson<{ poll: PollSnapshot }>(
        await fetch(`/api/admin/polls/${encodeURIComponent(poll.id)}/${action}`, {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body || {})
        })
      );
      setPolls((current) => current.map((entry) => (entry.id === data.poll.id ? data.poll : entry)));
      toast.success(label || `Poll ${action}ed.`);
      void load(true);
    } catch (err: any) {
      toast.error(err?.message || `The poll could not be ${action}ed.`);
    } finally {
      setBusyId(null);
      setBusyAction("");
    }
  };

  const createDraft = async () => {
    if (creating) return;
    if (!question.trim()) {
      toast.error("Write the question first.");
      return;
    }
    const closeDate = new Date(closesAt);
    if (!Number.isFinite(closeDate.getTime())) {
      toast.error("Choose a close time.");
      return;
    }
    setCreating(true);
    try {
      const data = await readApiJson<{ poll: PollSnapshot }>(
        await fetch("/api/admin/polls", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            question,
            description,
            category,
            mode,
            closesAt: closeDate.toISOString(),
            minStake: Number(minStake) || 0,
            rakeBps: Math.round((Number(rakePercent) || 0) * 100),
            perUserCap: Number(perUserCap) || 0,
            rulesText,
            resolutionSourceUrl
          })
        })
      );
      setPolls((current) => [data.poll, ...current]);
      setQuestion("");
      setDescription("");
      setRulesText("");
      setResolutionSourceUrl("");
      setShowForm(false);
      toast.success("Draft saved. Publish it to open the poll.");
    } catch (err: any) {
      toast.error(err?.message || "The poll could not be saved.");
    } finally {
      setCreating(false);
    }
  };

  const drafts = polls.filter((poll) => poll.status === "draft");
  const live = polls.filter((poll) => poll.status === "open" || poll.status === "closed");
  const closed = polls.filter((poll) => poll.status === "settled" || poll.status === "void");

  return (
    <div className="max-w-6xl mx-auto space-y-4">
      <div className="rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-black text-[var(--theme-text)] flex items-center gap-2">
            <Shield className="h-4 w-4 text-[var(--theme-primary)]" />
            Staked polls
          </h3>
          <p className="mt-1 text-[11px] leading-relaxed text-[var(--theme-text)] opacity-60">
            Free polls are always on. Staked polls move real UGX from the trading balance into a pool, so
            they stay behind this switch until the betting licence and the gateway approval exist.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void toggleStaked()}
          disabled={savingMode}
          className={`shrink-0 rounded-full px-4 py-2 text-[11px] font-black uppercase tracking-wider transition disabled:opacity-60 ${
            stakedEnabled
              ? "bg-emerald-500 text-white"
              : "border border-[var(--theme-card-border)] text-[var(--theme-text)] opacity-70"
          }`}
        >
          {savingMode ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : stakedEnabled ? "Enabled" : "Disabled"}
        </button>
      </div>

      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-black uppercase tracking-wider text-[var(--theme-text)] opacity-60 flex items-center gap-1.5">
          <Activity className="h-3.5 w-3.5" />
          Polls ({polls.length})
        </h3>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-full border border-[var(--theme-card-border)] p-2 text-[var(--theme-text)] opacity-70 active:scale-95"
            aria-label="Refresh polls"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            onClick={() => setShowForm((value) => !value)}
            className="flex items-center gap-1.5 rounded-full bg-[var(--theme-primary)] px-3 py-2 text-[11px] font-bold text-white active:scale-95"
          >
            <Plus className="h-3.5 w-3.5" />
            New poll
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2 text-[11px] font-semibold text-red-400">
          {error}
        </div>
      )}

      {showForm && (
        <div className="rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 space-y-3">
          <h4 className="text-xs font-black uppercase tracking-wider text-[var(--theme-text)] opacity-60">
            New poll
          </h4>
          <input
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Will Uganda's CPI come in under 4% this month?"
            className={fieldClass}
          />
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Context shown on the poll card (optional)"
            rows={2}
            className={fieldClass}
          />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            <input
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              placeholder="Category"
              className={fieldClass}
            />
            <select
              value={mode}
              onChange={(event) => setMode(event.target.value === "staked" ? "staked" : "free")}
              className={fieldClass}
            >
              <option value="free">Free mode</option>
              <option value="staked">Staked mode</option>
            </select>
            <input
              value={minStake}
              onChange={(event) => setMinStake(event.target.value.replace(/[^0-9]/g, ""))}
              placeholder="Minimum stake (UGX)"
              className={fieldClass}
            />
            <input
              value={rakePercent}
              onChange={(event) => setRakePercent(event.target.value.replace(/[^0-9.]/g, ""))}
              placeholder="Rake %"
              className={fieldClass}
            />
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-2">
            <label className="flex items-center gap-2 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/40 px-3 py-2">
              <Calendar className="h-3.5 w-3.5 shrink-0 text-[var(--theme-primary)]" />
              <input
                type="datetime-local"
                value={closesAt}
                onChange={(event) => setClosesAt(event.target.value)}
                className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-[var(--theme-text)] outline-none"
              />
            </label>
            <input
              value={perUserCap}
              onChange={(event) => setPerUserCap(event.target.value.replace(/[^0-9]/g, ""))}
              placeholder="Per-account cap (0 = none)"
              className={fieldClass}
            />
            <input
              value={resolutionSourceUrl}
              onChange={(event) => setResolutionSourceUrl(event.target.value)}
              placeholder="Resolution source URL"
              className={fieldClass}
            />
          </div>
          <textarea
            value={rulesText}
            onChange={(event) => setRulesText(event.target.value)}
            placeholder="Resolution rules: exactly how this poll is decided"
            rows={3}
            className={fieldClass}
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-xl border border-[var(--theme-card-border)] px-3 py-2 text-[11px] font-semibold text-[var(--theme-text)] opacity-70"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void createDraft()}
              disabled={creating}
              className="flex items-center gap-1.5 rounded-xl bg-[var(--theme-primary)] px-3 py-2 text-[11px] font-bold text-white disabled:opacity-60"
            >
              {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save draft
            </button>
          </div>
        </div>
      )}

      {exposure.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-[10px] font-black uppercase tracking-wider text-[var(--theme-text)] opacity-50">
            Exposure
          </h4>
          <div className="grid gap-2 md:grid-cols-2">
            {exposure.map((row) => (
              <div
                key={row.id}
                className="rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-bold leading-snug text-[var(--theme-text)]">{row.question}</p>
                  {row.concentrationWarning && (
                    <span className="shrink-0 flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-bold text-amber-500">
                      <AlertTriangle className="h-2.5 w-2.5" />
                      Concentrated
                    </span>
                  )}
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1.5 text-[10px] text-[var(--theme-text)]">
                  <span>
                    escrow <b className="tabular-nums">{formatCurrency(row.escrowTotal)}</b>
                  </span>
                  <span>
                    largest <b className="tabular-nums">{formatCurrency(row.largestPosition)}</b>
                  </span>
                  <span>
                    top 3 <b className="tabular-nums">{Math.round(row.topThreeShare * 100)}%</b>
                  </span>
                  <span>
                    if Yes <b className="tabular-nums">{row.payoutIfYes ? `${row.payoutIfYes.toFixed(2)}×` : "—"}</b>
                  </span>
                  <span>
                    if No <b className="tabular-nums">{row.payoutIfNo ? `${row.payoutIfNo.toFixed(2)}×` : "—"}</b>
                  </span>
                  <span className="opacity-60">{relativeClose(row.closesAt)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {loading && polls.length === 0 && (
        <div className="flex items-center justify-center gap-2 py-10 text-[11px] text-[var(--theme-text)] opacity-50">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading polls
        </div>
      )}

      {!loading && polls.length === 0 && (
        <div className="rounded-[var(--theme-radius)] border border-dashed border-[var(--theme-card-border)] p-8 text-center">
          <TrendingUp className="mx-auto h-6 w-6 text-[var(--theme-primary)] opacity-70" />
          <p className="mt-2 text-xs font-bold text-[var(--theme-text)]">No polls yet</p>
          <p className="mt-1 text-[11px] text-[var(--theme-text)] opacity-55">
            Create a draft, then publish it to show it in the app.
          </p>
        </div>
      )}

      {[
        { label: "Drafts", rows: drafts },
        { label: "Live and closing", rows: live },
        { label: "Finished", rows: closed }
      ]
        .filter((group) => group.rows.length > 0)
        .map((group) => (
          <div key={group.label} className="space-y-2">
            <h4 className="text-[10px] font-black uppercase tracking-wider text-[var(--theme-text)] opacity-50">
              {group.label}
            </h4>
            {group.rows.map((poll) => {
              const isBusy = busyId === poll.id;
              const yes = poll.outcomes.find((outcome) => outcome.key === "yes");
              const no = poll.outcomes.find((outcome) => outcome.key === "no");
              return (
                <div
                  key={poll.id}
                  className="rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-3 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold leading-snug text-[var(--theme-text)]">{poll.question}</p>
                      <p className="mt-0.5 text-[10px] text-[var(--theme-text)] opacity-55">
                        {poll.mode === "staked" ? "Staked" : "Free"} · {poll.category} ·{" "}
                        {poll.mode === "staked" ? `escrow ${formatCurrency(poll.escrowTotal)}` : `${poll.outcomes.reduce((sum, outcome) => sum + outcome.voteCount, 0)} votes`} ·{" "}
                        {relativeClose(poll.closesAt)}
                      </p>
                    </div>
                    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${statusClasses(poll.status)}`}>
                      {poll.status}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-[10px] text-[var(--theme-text)] opacity-70">
                    <span>
                      Yes {yes?.impliedPct ?? 50}% · {formatCurrency(yes?.poolAmount || 0)}
                    </span>
                    <span className="opacity-40">|</span>
                    <span>
                      No {no?.impliedPct ?? 50}% · {formatCurrency(no?.poolAmount || 0)}
                    </span>
                  </div>

                  {poll.status === "settled" && (
                    <p className="flex items-center gap-1 text-[10px] font-bold text-sky-500">
                      <Check className="h-3 w-3" />
                      Settled {poll.settledOutcomeKey === "yes" ? "Yes" : "No"} · rake {formatCurrency(Math.round((poll.poolTotal * poll.rakeBps) / 10_000))}
                    </p>
                  )}
                  {poll.status === "void" && poll.voidReason && (
                    <p className="flex items-center gap-1 text-[10px] font-bold text-red-400">
                      <Trash2 className="h-3 w-3" />
                      {poll.voidReason}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5">
                    {poll.status === "draft" && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void runAction(poll, "publish", {}, "Poll published.")}
                        className="flex items-center gap-1 rounded-lg bg-[var(--theme-primary)] px-2.5 py-1.5 text-[10px] font-bold text-white disabled:opacity-60"
                      >
                        {isBusy && busyAction === "publish" ? <Loader2 className="h-3 w-3 animate-spin" /> : <ArrowRight className="h-3 w-3" />}
                        Publish
                      </button>
                    )}
                    {(poll.status === "open" || poll.status === "draft") && poll.status !== "draft" && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void runAction(poll, "close", {}, "Poll closed.")}
                        className="flex items-center gap-1 rounded-lg border border-[var(--theme-card-border)] px-2.5 py-1.5 text-[10px] font-bold text-[var(--theme-text)] disabled:opacity-60"
                      >
                        {isBusy && busyAction === "close" ? <Loader2 className="h-3 w-3 animate-spin" /> : <Clock className="h-3 w-3" />}
                        Close
                      </button>
                    )}
                    {(poll.status === "open" || poll.status === "closed") && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void runAction(poll, "settle", { outcomeKey: "yes" }, "Poll settled: Yes.")}
                          className="flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-[10px] font-bold text-emerald-500 disabled:opacity-60"
                        >
                          {isBusy && busyAction === "settle" ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                          Settle Yes
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void runAction(poll, "settle", { outcomeKey: "no" }, "Poll settled: No.")}
                          className="flex items-center gap-1 rounded-lg border border-red-400/40 bg-red-400/10 px-2.5 py-1.5 text-[10px] font-bold text-red-400 disabled:opacity-60"
                        >
                          Settle No
                        </button>
                      </>
                    )}
                  </div>

                  {(poll.status === "open" || poll.status === "closed" || poll.status === "draft") && (
                    <div className="flex items-center gap-1.5">
                      <input
                        value={voidReasons[poll.id] || ""}
                        onChange={(event) =>
                          setVoidReasons((current) => ({ ...current, [poll.id]: event.target.value }))
                        }
                        placeholder="Void reason (refunds every open stake)"
                        className="min-w-0 flex-1 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/40 px-2.5 py-1.5 text-[10px] text-[var(--theme-text)] outline-none focus:border-[var(--theme-primary)]"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void runAction(poll, "void", { reason: voidReasons[poll.id] || "" }, "Poll voided and stakes refunded.")
                        }
                        className="flex items-center gap-1 rounded-lg border border-[var(--theme-card-border)] px-2.5 py-1.5 text-[10px] font-bold text-[var(--theme-text)] opacity-70 disabled:opacity-60"
                      >
                        {isBusy && busyAction === "void" ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                        Void
                      </button>
                    </div>
                  )}

                  {poll.mode === "staked" && poll.status === "open" && (
                    <p className="flex items-center gap-1 text-[9px] text-[var(--theme-text)] opacity-45">
                      <Coins className="h-2.5 w-2.5" />
                      Rake {poll.rakeBps / 100}% of the pool at settlement; anything left after flooring goes to the rake.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        ))}
    </div>
  );
}
