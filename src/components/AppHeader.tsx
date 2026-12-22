/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * App header — identical on every tab: eye, balance, +, streak.
 * The eye hides the balance without hiding the controls around it, and the +
 * is the one-tap way into deposit.
 */
import React from "react";
import { Eye, EyeOff, Plus } from "lucide-react";
import { UserProfile } from "../types";
import CapitalChip from "./CapitalChip";
import UserAvatar from "./UserAvatar";
import { StreakPill } from "../features/checkin/StreakPill";

interface AppHeaderProps {
  profile: UserProfile;
  formatCurrency: (amountUgx: number) => string;
  /** Display currency, so the capital chip counts in the shown unit. */
  currency: "UGX" | "USD";
  exchangeRate: number;
  streak: number;
  /** Shared privacy switch: also masks the identity on the profile page. */
  balanceHidden: boolean;
  onToggleBalanceHidden: () => void;
  onOpenDeposit: () => void;
  onOpenStreaks: () => void;
}

export default function AppHeader({
  profile,
  formatCurrency,
  currency,
  exchangeRate,
  streak,
  balanceHidden,
  onToggleBalanceHidden,
  onOpenDeposit,
  onOpenStreaks
}: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-40 flex h-[calc(72px+env(safe-area-inset-top))] shrink-0 items-center justify-between gap-2 overflow-hidden bg-[var(--theme-bg)] px-3.5 pt-[env(safe-area-inset-top)] sm:px-4.5">
      <div className="relative flex min-w-0 flex-1 items-center gap-2">
        <UserAvatar
          username={profile.username}
          phone={profile.phone}
          imageUrl={profile.avatarUrl}
          className="h-8 w-8 text-[11px]"
        />
        <StreakPill streak={streak} onClick={onOpenStreaks} />
      </div>

      <div className="relative flex shrink-0 items-center">
        <div className="flex w-fit max-w-full min-w-0 items-center gap-1 rounded-full bg-[var(--theme-card-bg)]/60 px-1.5 py-1">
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
            className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-[var(--theme-primary)] text-[var(--theme-on-primary)] transition active:scale-95"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={3} />
          </button>
        </div>
      </div>
    </header>
  );
}
