/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Header capital tile — the account's one balance, without a label. The eye
 * and the + beside it live in the header ribbon; this component only draws
 * the number (or the dots when the eye hides it).
 *
 * Entrance matches the rest of the app: the tile fades/slides in on mount
 * while the amount counts up from zero.
 */
import React, { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";

interface CapitalChipProps {
  /** The account balance in UGX. */
  amount: number;
  /** Formatter from useCurrency(), so the tile matches every other surface. */
  formatCurrency: (amountUgx: number) => string;
  /** Current display currency, so the count-up animates in the shown unit. */
  currency: "UGX" | "USD";
  /** UGX per 1 USD, used to convert before counting. */
  exchangeRate: number;
  /** The eye is off: render dots instead of the amount. */
  hidden?: boolean;
}

/**
 * Counts from 0 to `value` on mount, then snaps to any later change without
 * re-running the sweep — a poll that updates the balance every minute should
 * not replay the entrance. The mount sweep and the live sync share one effect
 * so the two cannot race.
 */
function useCountUp(value: number, animate: boolean, decimals = 0): number {
  const factor = Math.pow(10, decimals);
  const quantise = (n: number) => Math.round(n * factor) / factor;

  const [display, setDisplay] = useState(() => (animate ? 0 : quantise(value)));
  const mounted = useRef(false);

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      if (!animate) {
        setDisplay(quantise(value));
        return;
      }
      const duration = 620;
      const startedAt = performance.now();
      let frame = 0;
      const tick = (now: number) => {
        const t = Math.min(1, (now - startedAt) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        setDisplay(quantise(value * eased));
        if (t < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(frame);
    }
    setDisplay(quantise(value));
  }, [value, animate, factor]);

  return display;
}

export default function CapitalChip({
  amount,
  formatCurrency,
  currency,
  exchangeRate,
  hidden = false
}: CapitalChipProps) {
  const reduce = useReducedMotion();

  const value = Math.max(0, Number(amount) || 0);

  // Count in the displayed unit. Counting in UGX and converting at the end
  // would animate 0 -> 20,000 and then jump to $5.41, which reads as a
  // glitch rather than a currency switch.
  const rate = exchangeRate > 0 ? exchangeRate : 1;
  const target = currency === "USD" ? value / rate : value;
  const display = useCountUp(target, !reduce, currency === "USD" ? 2 : 0);

  const shown =
    currency === "USD"
      ? "$" + display.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : formatCurrency(display);

  return (
    <motion.span
      initial={reduce ? { opacity: 0 } : { opacity: 0, x: 10 }}
      animate={reduce ? { opacity: 1 } : { opacity: 1, x: 0 }}
      transition={{ duration: 0.22, ease: "easeOut" }}
      className="block min-w-0 leading-none"
    >
      <span
        className={`block truncate font-display font-black tracking-tight text-[var(--theme-text)] tabular-nums text-[16px] sm:text-[18px] ${
          hidden ? "tracking-[0.18em]" : ""
        }`}
      >
        {hidden ? "••••••" : shown}
      </span>
      <span className="sr-only">{hidden ? "Balance hidden" : `Balance ${formatCurrency(value)}`}</span>
    </motion.span>
  );
}
