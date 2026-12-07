/**
 * A poll moves through draft → open → closed → settled (or void). Resolutions
 * run alongside direct settlement: propose → confirm → challenge window →
 * finalize. A direct settle cancels any active resolution.
 */
import { useState } from "react";
import { toast } from "sonner";
import { useCurrency } from "../../../currency";
import type { PollSnapshot } from "../../../types";

interface ResolutionPanelProps {
  poll: PollSnapshot;
  resolutions: any[];
  onChanged: () => void;
}

export default function ResolutionPanel({ poll, resolutions, onChanged }: ResolutionPanelProps) {
  const { formatCurrency } = useCurrency(undefined, undefined, { forceUgx: true });
  const [outcomeKey, setOutcomeKey] = useState<"yes" | "no">("yes");
  const [note, setNote] = useState("");
  const [bond, setBond] = useState("");
  const [busy, setBusy] = useState(false);

  const active = resolutions.find((row) => ["proposed", "confirmed", "challenged"].includes(row.status)) || null;
  const finalized = resolutions.find((row) => row.status === "finalized") || null;

  const call = async (path: string, body?: Record<string, unknown>) => {
    setBusy(true);
    try {
      const response = await fetch(path, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body || {})
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || "The resolution could not be saved.");
      toast.success("Resolution updated.");
      onChanged();
    } catch (error: any) {
      toast.error(error?.message || "The resolution could not be saved.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/30 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[9.5px] font-black uppercase tracking-wider text-[var(--theme-text-muted)]">Resolution</p>
        {finalized && (
          <span className="text-[9px] font-black uppercase tracking-wider text-emerald-500">Finalized</span>
        )}
      </div>

      {finalized ? (
        <p className="text-[10px] leading-relaxed text-[var(--theme-text-muted)]">
          Resolved{" "}
          <span className="font-bold text-[var(--theme-text)]">
            {finalized.proposedOutcomeKey === "yes" ? "Yes" : "No"}
          </span>{" "}
          by resolution {finalized.finalizedAt ? new Date(finalized.finalizedAt).toLocaleString() : "on file"}.
        </p>
      ) : (
        <>
          {!active && poll.status !== "settled" && (
            <div className="space-y-2">
              <div className="flex gap-1.5">
                {(["yes", "no"] as const).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setOutcomeKey(key)}
                    className={`flex-1 rounded-lg border px-2 py-1.5 text-[10px] font-black uppercase tracking-wider transition ${
                      outcomeKey === key
                        ? key === "yes"
                          ? "border-[var(--theme-yes-border)] bg-[var(--theme-yes-soft)] text-[var(--theme-yes)]"
                          : "border-[var(--theme-no-border)] bg-[var(--theme-no-soft)] text-[var(--theme-no)]"
                        : "border-[var(--theme-card-border)] text-[var(--theme-text)] opacity-70"
                    }`}
                  >
                    {key}
                  </button>
                ))}
              </div>
              <input
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Resolution note (why this outcome)"
                className="w-full rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/50 px-2.5 py-1.5 text-[10px] text-[var(--theme-text)] outline-none focus:border-[var(--theme-primary)]"
              />
              <div className="flex gap-1.5">
                <input
                  value={bond}
                  onChange={(event) => setBond(event.target.value.replace(/[^0-9]/g, ""))}
                  placeholder="Bond (optional)"
                  inputMode="numeric"
                  className="w-24 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/50 px-2.5 py-1.5 text-[10px] text-[var(--theme-text)] outline-none focus:border-[var(--theme-primary)]"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void call(`/api/admin/polls/${poll.id}/resolution`, {
                      outcomeKey,
                      note,
                      bond: Number(bond) || 0
                    })
                  }
                  className="flex-1 rounded-lg bg-[var(--theme-primary)] px-2.5 py-1.5 text-[10px] font-bold text-white disabled:opacity-60"
                >
                  {busy ? "Proposing…" : "Propose resolution"}
                </button>
              </div>
            </div>
          )}

          {active && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--theme-text)]">
                <span className="rounded-full border border-[var(--theme-card-border)] px-2 py-0.5 text-[9px] font-black uppercase tracking-wider">
                  {active.status}
                </span>
                <span>Proposes {active.proposedOutcomeKey === "yes" ? "Yes" : "No"}</span>
                {Number(active.bond) > 0 && <span>· bond {formatCurrency(Number(active.bond))}</span>}
              </div>
              {active.note && (
                <p className="text-[10px] leading-relaxed text-[var(--theme-text-muted)]">{active.note}</p>
              )}
              {active.status === "confirmed" && active.challengeDeadline && (
                <p className="text-[9.5px] text-[var(--theme-text-muted)]">
                  Challenge window closes {new Date(active.challengeDeadline).toLocaleTimeString()}.
                </p>
              )}
              <div className="flex flex-wrap gap-1.5">
                {active.status === "proposed" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void call(`/api/admin/resolutions/${active.id}/confirm`)}
                    className="rounded-lg bg-[var(--theme-primary)] px-2.5 py-1.5 text-[10px] font-bold text-white disabled:opacity-60"
                  >
                    Confirm
                  </button>
                )}
                {active.status === "confirmed" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void call(`/api/admin/resolutions/${active.id}/challenge`, { note: "Admin challenge" })
                    }
                    className="rounded-lg border border-amber-500/40 px-2.5 py-1.5 text-[10px] font-bold text-amber-500 disabled:opacity-60"
                  >
                    Challenge
                  </button>
                )}
                {active.status === "confirmed" &&
                  active.challengeDeadline &&
                  new Date(active.challengeDeadline).getTime() <= Date.now() && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void call(`/api/admin/resolutions/${active.id}/finalize`)}
                      className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[10px] font-bold text-white disabled:opacity-60"
                    >
                      Finalize
                    </button>
                  )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void call(`/api/admin/resolutions/${active.id}/cancel`)}
                  className="rounded-lg border border-[var(--theme-card-border)] px-2.5 py-1.5 text-[10px] font-bold text-[var(--theme-text)] disabled:opacity-60"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {!active && poll.status === "settled" && (
            <p className="text-[10px] leading-relaxed text-[var(--theme-text-muted)]">
              Settled directly — no resolution recorded.
            </p>
          )}
        </>
      )}

      {resolutions.length > 0 && (
        <ul className="space-y-1 border-t border-[var(--theme-card-border)] pt-1.5 text-[9.5px] text-[var(--theme-text-muted)]">
          {resolutions.slice(0, 5).map((row) => (
            <li key={row.id} className="flex items-center justify-between gap-2">
              <span className="truncate">
                {row.proposedOutcomeKey === "yes" ? "Yes" : "No"} · {row.status}
              </span>
              <span className="shrink-0">{row.createdAt ? new Date(row.createdAt).toLocaleDateString() : ""}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
