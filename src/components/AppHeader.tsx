/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * App header — identical on every tab: eye, balance, +, streak, notifications.
 * The eye hides the balance without hiding the controls around it, and the +
 * is the one-tap way into deposit.
 */
import React from "react";
import { Bell, Eye, EyeOff, Plus } from "lucide-react";
import { UserProfile } from "../types";
import CapitalChip from "./CapitalChip";
import { StreakPill } from "../features/checkin/StreakPill";

interface AppHeaderProps {
  profile: UserProfile;
  formatCurrency: (amountUgx: number) => string;
  /** Display currency, so the capital chip counts in the shown unit. */
  currency: "UGX" | "USD";
  exchangeRate: number;
  alertsUnread: number;
  streak: number;
  /** Shared privacy switch: also masks the identity on the profile page. */
  balanceHidden: boolean;
  onToggleBalanceHidden: () => void;
  onOpenDeposit: () => void;
  onOpenAlerts: () => void;
  onOpenStreaks: () => void;
}

/** Icon rail button — same geometry as the original ribbon icons. */
function RailButton({
  label,
  onClick,
  badge,
  children
}: {
  label: string;
  onClick: () => void;
  badge?: number;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={badge ? `${label}. ${badge} unread.` : label}
      className="relative p-1 flex items-center justify-center border-0 transition-[transform,opacity] duration-100 cursor-pointer outline-none h-9 w-9 shrink-0 bg-transparent active:scale-[0.97] will-change-transform opacity-80 hover:opacity-100"
    >
      {children}
      {badge ? (
        <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-rose-500 text-white text-[9px] font-black rounded-full flex items-center justify-center border-2 border-[var(--theme-card-bg)] shadow-xs">
          {badge > 9 ? "9+" : badge}
        </span>
      ) : null}
    </button>
  );
}

export default function AppHeader({
  profile,
  formatCurrency,
  currency,
  exchangeRate,
  alertsUnread,
  streak,
  balanceHidden,
  onToggleBalanceHidden,
  onOpenDeposit,
  onOpenAlerts,
  onOpenStreaks
}: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-40 flex h-[calc(72px+env(safe-area-inset-top))] shrink-0 items-center justify-between gap-2 overflow-hidden bg-[var(--theme-bg)] px-3.5 pt-[env(safe-area-inset-top)] sm:px-4.5">
      <div className="relative flex min-w-0 flex-1 items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleBalanceHidden}
          aria-pressed={balanceHidden}
          aria-label={balanceHidden ? "Show balance" : "Hide balance"}
          title={balanceHidden ? "Show balance" : "Hide balance"}
          className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[var(--theme-text)] opacity-70 transition active:scale-95"
        >
          {balanceHidden ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
        </button>

        <CapitalChip
          amount={profile.points || 0}
          formatCurrency={formatCurrency}
          currency={currency}
          exchangeRate={exchangeRate}
          hidden={balanceHidden}
        />

        <button
          type="button"
          onClick={onOpenDeposit}
          aria-label="Add funds — open deposit"
          title="Add funds"
          className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[var(--theme-primary)]/15 text-[var(--theme-primary)] transition active:scale-95"
        >
          <Plus className="h-4 w-4" strokeWidth={3} />
        </button>
      </div>

      <div className="relative flex shrink-0 items-center gap-1.5">
        <StreakPill streak={streak} onClick={onOpenStreaks} />
        <RailButton label="View Alerts & Notifications" onClick={onOpenAlerts} badge={alertsUnread}>
          <Bell className="w-6 h-6 text-[var(--theme-text)]" />
        </RailButton>
      </div>
    </header>
  );
}
