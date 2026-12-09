/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Header capital tile — the account's one balance, without a label. The eye
 * and the + beside it live in the header ribbon; this component only draws
 * the number (or the dots when the eye hides it).
 *
 * The digits tween with NumberFlow, so a deposit, stake or payout rolls into
 * the new value instead of snapping.
 */
import React from "react";
import { motion, useReducedMotion } from "motion/react";
import NumberFlow from "@number-flow/react";

interface CapitalChipProps {
  /** The account balance in UGX. */
  amount: number;
  /** Formatter from useCurrency(), used for the screen-reader label. */
  formatCurrency: (amountUgx: number) => string;
  /** Current display currency, so the digits animate in the shown unit. */
  currency: "UGX" | "USD";
  /** UGX per 1 USD, used to convert before rendering. */
  exchangeRate: number;
  /** The eye is off: render dots instead of the amount. */
  hidden?: boolean;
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
  const rate = exchangeRate > 0 ? exchangeRate : 1;
  const target = currency === "USD" ? value / rate : value;
  // Same rule as formatIn: a sub-cent USD amount shows its fraction, never $0.00.
  const usdDecimals = target > 0 && target < 0.01 ? 4 : 2;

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
        {hidden ? (
          "••••••"
        ) : (
          <NumberFlow
            value={target}
            locales="en-US"
            animated={!reduce}
            prefix={currency === "USD" ? "$" : "UGX "}
            format={
              currency === "USD"
                ? { minimumFractionDigits: usdDecimals, maximumFractionDigits: usdDecimals }
                : { maximumFractionDigits: 0 }
            }
          />
        )}
      </span>
      <span className="sr-only">{hidden ? "Balance hidden" : `Balance ${formatCurrency(value)}`}</span>
    </motion.span>
  );
}
