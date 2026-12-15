/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * One side of a poll as an action card: the side's current metric (multiplier
 * for staked polls, vote share for free ones), the admin's reason for that side
 * when set, and a solid white CTA carrying the side colour. The CTA is the only
 * click target, so the card reads as a surface and the action reads as a button.
 */
import { ChevronRight } from "lucide-react";
import type { PollOutcomeKey } from "../../types";

export default function PredictionOption({
  side,
  label,
  shortLabel,
  color,
  metric,
  description,
  ctaLabel,
  selected = false,
  disabled = false,
  onClick
}: {
  side: PollOutcomeKey;
  /** Full outcome name; defaults to Yes/No. */
  label?: string;
  /** Compact name for the button, e.g. a team code. */
  shortLabel?: string;
  /** Representative side color (any CSS color). */
  color?: string;
  /** The number under the side name: ×2.41 or 62%. */
  metric: string;
  /** Short per-poll explanation written by the admin. */
  description?: string;
  /** Text on the white CTA, e.g. "Stake YES". */
  ctaLabel?: string;
  selected?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  const isYes = side === "yes";
  const tone = color || (isYes ? "var(--theme-yes)" : "var(--theme-no)");
  const primary = shortLabel || label || (isYes ? "Yes" : "No");
  const cta = ctaLabel || `Stake ${primary}`;
  const surface = {
    backgroundColor: `color-mix(in srgb, ${tone} ${selected ? 20 : 10}%, transparent)`
  };

  return (
    <div style={surface} className="flex w-full flex-col items-stretch gap-1.5 rounded-2xl px-3 py-2.5">
      <span className="font-grotesk text-[20px] font-black leading-none tabular-nums" style={{ color: tone }}>
        {metric}
      </span>
      {description ? (
        <span className="line-clamp-2 text-[9.5px] font-medium leading-snug text-[var(--theme-text-muted)]">
          {description}
        </span>
      ) : null}
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-pressed={selected}
        aria-label={`${cta}: ${label || primary}`}
        className="mt-0.5 flex h-9 w-full items-center justify-center gap-1 rounded-xl bg-white text-[11px] font-black uppercase tracking-wider shadow-sm transition active:scale-[0.97] disabled:opacity-50"
        style={{ color: tone }}
      >
        {cta}
        <ChevronRight className="h-3.5 w-3.5" strokeWidth={3} />
      </button>
    </div>
  );
}
