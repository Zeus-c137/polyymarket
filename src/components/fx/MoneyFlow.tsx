/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Animated money and countdown values. NumberFlow tweens the digits when a
 * value changes, which is what makes a pool or a balance feel live instead of
 * snapping. Formatting stays identical to the app's currency rules.
 */
import NumberFlow from "@number-flow/react";
import { useCurrency } from "../../currency";

const FALLBACK_RATE = 3700;

export function MoneyFlow({
  amount,
  className = "",
  animated = true
}: {
  /** Amount in UGX; converted to the viewer's display currency. */
  amount: number;
  className?: string;
  animated?: boolean;
}) {
  const { currency, exchangeRate } = useCurrency();
  const isUsd = currency === "USD";
  const rate = exchangeRate > 0 ? exchangeRate : FALLBACK_RATE;
  const value = Number.isFinite(amount) ? amount : 0;
  const shown = isUsd ? value / rate : value;
  // Same rule as formatIn: a sub-cent USD amount shows its fraction, never $0.00.
  const usdDecimals = Math.abs(shown) > 0 && Math.abs(shown) < 0.01 ? 4 : 2;

  return (
    <NumberFlow
      value={shown}
      locales="en-US"
      animated={animated}
      prefix={isUsd ? "$" : "UGX "}
      format={
        isUsd
          ? { minimumFractionDigits: usdDecimals, maximumFractionDigits: usdDecimals }
          : { maximumFractionDigits: 0 }
      }
      className={className}
    />
  );
}

/** Live countdown: HH:MM:SS under a day, Xd Yh above it. The final hour drops
 *  to MM:SS in amber, and a closed poll becomes a status chip. */
export function CountdownFlow({
  closesAt,
  now,
  className = ""
}: {
  closesAt: string;
  now: number;
  className?: string;
}) {
  const remaining = Date.parse(String(closesAt || "")) - now;
  if (!Number.isFinite(remaining)) return <span className={className}>closing soon</span>;
  if (remaining <= 0) {
    return (
      <span
        className={`inline-flex items-center rounded-full border border-[var(--theme-card-border)] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[var(--theme-text-muted)] ${className}`}
      >
        Closed
      </span>
    );
  }

  const totalSeconds = Math.max(0, Math.floor(remaining / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  if (hours >= 24) {
    return (
      <time dateTime={closesAt} className={`tabular-nums ${className}`}>
        <NumberFlow value={Math.floor(hours / 24)} />d <NumberFlow value={hours % 24} />h
      </time>
    );
  }

  const pad = { minimumIntegerDigits: 2, maximumFractionDigits: 0 };
  if (hours < 1) {
    return (
      <time dateTime={closesAt} className={`tabular-nums text-amber-500 ${className}`}>
        <NumberFlow value={Math.floor(totalSeconds / 60)} format={pad} />:
        <NumberFlow value={totalSeconds % 60} format={pad} />
      </time>
    );
  }

  return (
    <time dateTime={closesAt} className={`tabular-nums ${className}`}>
      <NumberFlow value={hours} format={pad} />:
      <NumberFlow value={Math.floor((totalSeconds % 3600) / 60)} format={pad} />:
      <NumberFlow value={totalSeconds % 60} format={pad} />
    </time>
  );
}
