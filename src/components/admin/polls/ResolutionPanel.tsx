/**
 * A poll moves through draft → open → closed → settled (or void). Resolutions
 * run alongside direct settlement: propose → confirm → challenge window →
 * finalize. A direct settle cancels any active resolution.
 */
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@ui-sdk/react/button";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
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
              <SegmentedControl
                aria-label="Proposed outcome"
                value={outcomeKey}
                onValueChange={(value) => setOutcomeKey(value === "no" ? "no" : "yes")}
                className="relative grid grid-cols-2 rounded-lg border border-[var(--theme-card-border)] p-0.5"
              >
                <SegmentedControlIndicator className="rounded-md bg-[var(--theme-primary)]" />
                <SegmentedControlItem
                  value="yes"
                  className="relative z-10 rounded-md px-2 py-1.5 text-[10px] font-black uppercase tracking-wider text-[var(--theme-yes)] data-[checked]:text-white"
                >
                  Yes
                </SegmentedControlItem>
                <SegmentedControlItem
                  value="no"
                  className="relative z-10 rounded-md px-2 py-1.5 text-[10px] font-black uppercase tracking-wider text-[var(--theme-no)] data-[checked]:text-white"
                >
                  No
                </SegmentedControlItem>
              </SegmentedControl>

              <Field>
                <FieldLabel className="sr-only">Resolution note</FieldLabel>
                <Input
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Resolution note (why this outcome)"
                  className="h-8 w-full rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/50 text-[10px]"
                />
              </Field>

              <div className="flex gap-1.5">
                <Field className="w-24 shrink-0">
                  <FieldLabel className="sr-only">Bond</FieldLabel>
                  <Input
                    value={bond}
                    onChange={(event) => setBond(event.target.value.replace(/[^0-9]/g, ""))}
                    placeholder="Bond"
                    inputMode="numeric"
                    className="h-8 w-full rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/50 text-[10px]"
                  />
                </Field>
                <Button
                  onClick={() =>
                    void call(`/api/admin/polls/${poll.id}/resolution`, {
                      outcomeKey,
                      note,
                      bond: Number(bond) || 0
                    })
                  }
                  disabled={busy}
                  className="h-8 flex-1 rounded-lg px-2.5 text-[10px] font-bold"
                >
                  {busy ? "Proposing…" : "Propose resolution"}
                </Button>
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
                  <Button
                    onClick={() => void call(`/api/admin/resolutions/${active.id}/confirm`)}
                    disabled={busy}
                    className="h-7 rounded-lg px-2.5 text-[10px] font-bold"
                  >
                    Confirm
                  </Button>
                )}
                {active.status === "confirmed" && (
                  <Button
                    onClick={() =>
                      void call(`/api/admin/resolutions/${active.id}/challenge`, { note: "Admin challenge" })
                    }
                    disabled={busy}
                    className="h-7 rounded-lg border border-amber-500/40 px-2.5 text-[10px] font-bold text-amber-500"
                  >
                    Challenge
                  </Button>
                )}
                {active.status === "confirmed" &&
                  active.challengeDeadline &&
                  new Date(active.challengeDeadline).getTime() <= Date.now() && (
                    <Button
                      onClick={() => void call(`/api/admin/resolutions/${active.id}/finalize`)}
                      disabled={busy}
                      className="h-7 rounded-lg bg-emerald-600 px-2.5 text-[10px] font-bold text-white"
                    >
                      Finalize
                    </Button>
                  )}
                <Button
                  onClick={() => void call(`/api/admin/resolutions/${active.id}/cancel`)}
                  disabled={busy}
                  className="h-7 rounded-lg border border-[var(--theme-card-border)] px-2.5 text-[10px] font-bold text-[var(--theme-text)]"
                >
                  Cancel
                </Button>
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
