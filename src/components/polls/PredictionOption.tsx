/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * One side of a poll: the primary label (YES / NO, or the poll's own short
 * label such as a team code) and the poll's short description underneath.
 * Odds live in the dial, so this control stays about what each side means.
 * A configured side color repaints the mark and the selected surface.
 */
import type { PollOutcomeKey } from "../../types";

export default function PredictionOption({
  side,
  label,
  shortLabel,
  color,
  iconUrl,
  description,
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
  /** Optional side mark. */
  iconUrl?: string;
  /** Short per-poll explanation; falls back to the odds when unset. */
  description?: string;
  selected?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  const isYes = side === "yes";
  const tone = color || (isYes ? "var(--theme-yes)" : "var(--theme-no)");
  const primary = shortLabel || label || (isYes ? "Yes" : "No");
  const surface = selected
    ? { borderColor: tone, backgroundColor: `color-mix(in srgb, ${tone} 12%, transparent)` }
    : undefined;

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      aria-label={`${isYes ? "Yes" : "No"}: ${label || primary}`}
      style={surface}
      className="flex w-full flex-col items-stretch gap-0.5 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/40 px-3 py-2 text-left transition active:scale-[0.98] disabled:opacity-60"
    >
      <span
        className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide"
        style={{ color: tone }}
      >
        {iconUrl ? (
          <img src={iconUrl} alt="" className="h-3.5 w-3.5 shrink-0 object-contain" />
        ) : (
          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: tone }} />
        )}
        {primary}
      </span>
      {description ? (
        <span className="pl-2.5 text-[10px] font-semibold leading-snug text-[var(--theme-text-muted)]">
          {description}
        </span>
      ) : null}
    </button>
  );
}
