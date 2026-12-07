/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Profile, fintech-style: identity at the top (avatar, username, contact),
 * the balance and its two money actions, then settings as grouped list rows.
 * Every row is one job; nothing is a decorative tile.
 */

import React, { useEffect, useRef, useState } from "react";
import { useGatedInterval } from "../hooks/useGatedInterval";
import { UserProfile } from "../types";
import { usePwaInstall } from "../hooks/usePwaInstall";
import {
  CalendarCheck,
  ChevronRight,
  Download,
  Gift,
  History,
  Info,
  LogOut,
  Monitor,
  Moon,
  Pencil,
  Settings,
  Sun,
  Users,
  X
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { POLL_INTERVAL_MS } from "../utils/motion";
import { getTodayKey } from "../utils/runs";
import { toast } from "sonner";
import { useCurrency } from "../currency";
import gift3d2 from "@/src/assets/3d/3dicons-gift-box-iso-premium.png";
import { Button } from "./ui/button";
import confetti from "canvas-confetti";
import UserAvatar from "./UserAvatar";
import { AvatarDialog } from "./AvatarPicker";
import { useTheme, type ThemePreference } from "../context/ThemeContext";

interface ProfileViewProps {
  userProfile: UserProfile;
  siteConfig?: any;
  /** The header's eye: masks the identity under the avatar as well as the balance. */
  privacyHidden?: boolean;
  onProfileUpdate: (newProfile: UserProfile) => void;
  onNavigateToDeposit: () => void;
  onNavigateToWithdraw?: () => void;
  onNavigate: (
    tab:
      | "dashboard"
      | "positions"
      | "history"
      | "referral"
      | "chat"
      | "profile"
      | "account"
      | "deposit"
      | "withdraw"
      | "alerts"
      | "streaks",
    chatRoom?: "shared" | "admin"
  ) => void;
  onLogout: () => void;
}

/** One settings row. Icon, label, optional supporting line, chevron. */
function SettingsRow({
  icon: Icon,
  label,
  sub,
  onClick,
  href,
  badge
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  sub?: string;
  onClick?: () => void;
  href?: string;
  badge?: boolean;
}) {
  const body = (
    <>
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--theme-text-muted)]/10 text-[var(--theme-text-muted)]">
        <Icon className="h-[17px] w-[17px]" />
      </span>
      <span className="min-w-0 flex-1 text-left">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[12.5px] font-bold text-[var(--theme-text)]">{label}</span>
          {badge ? <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--theme-primary)]" /> : null}
        </span>
        {sub ? (
          <span className="mt-0.5 block truncate text-[10px] font-medium text-[var(--theme-text-muted)]">{sub}</span>
        ) : null}
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-[var(--theme-text-muted)]" />
    </>
  );

  const className =
    "flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors active:bg-[var(--theme-primary)]/5";

  if (href) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
        {body}
      </a>
    );
  }
  return (
    <button type="button" onClick={onClick} className={className}>
      {body}
    </button>
  );
}

function SettingsSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-[20px] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]">
      <p className="px-3.5 pb-1 pt-3 text-[9px] font-black uppercase tracking-[0.16em] text-[var(--theme-text-muted)]">
        {title}
      </p>
      <div className="divide-y divide-[var(--theme-card-border)]">{children}</div>
    </section>
  );
}

const THEME_OPTIONS = [
  { value: "light" as const, label: "Light theme", icon: Sun },
  { value: "dark" as const, label: "Dark theme", icon: Moon },
  { value: "system" as const, label: "Use device theme", icon: Monitor }
];

/** Collapsed to the active mode; hover (mouse) or tap opens the three choices. */
function ThemeSwitcher() {
  const { themePreference, setThemePreference } = useTheme();
  const [open, setOpen] = useState(false);
  const selected = THEME_OPTIONS.find((option) => option.value === themePreference) || THEME_OPTIONS[2];
  const SelectedIcon = selected.icon;

  return (
    <div
      className="relative"
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setOpen(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") setOpen(false);
      }}
    >
      <button
        type="button"
        aria-label={`Theme: ${selected.label}`}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="grid h-9 w-9 place-items-center rounded-full bg-transparent text-[var(--theme-secondary)] transition active:scale-95"
      >
        <SelectedIcon className="h-4 w-4" />
      </button>

      {open && (
        <>
          <button
            type="button"
            aria-label="Close theme menu"
            className="fixed inset-0 z-20 cursor-default"
            onClick={() => setOpen(false)}
          />
          <div className="absolute right-0 top-full z-30 mt-1 flex items-center gap-0.5 rounded-full border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-1 shadow-lg">
            {THEME_OPTIONS.map((option) => {
              const Icon = option.icon;
              const active = option.value === themePreference;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-label={option.label}
                  title={option.label}
                  aria-pressed={active}
                  onClick={() => {
                    setThemePreference(option.value as ThemePreference);
                    setOpen(false);
                  }}
                  className={`grid h-8 w-9 place-items-center rounded-full transition-colors ${
                    active
                      ? "bg-[var(--theme-primary)]/15 text-[var(--theme-primary)]"
                      : "text-[var(--theme-text-muted)] hover:text-[var(--theme-text)]"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

export default function ProfileView({
  userProfile,
  siteConfig,
  privacyHidden = false,
  onProfileUpdate,
  onNavigateToDeposit,
  onNavigateToWithdraw,
  onNavigate,
  onLogout
}: ProfileViewProps) {
  const { formatCurrency } = useCurrency();

  const [avatarUrl, setAvatarUrl] = useState(userProfile.avatarUrl || "");
  useEffect(() => setAvatarUrl(userProfile.avatarUrl || ""), [userProfile.avatarUrl]);

  // The avatar zooms with the page: largest at the top, shrinking as the list
  // scrolls down, and growing back as it scrolls up. The scroll container is
  // owned by App, so find the nearest scrollable ancestor instead of guessing.
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [avatarZoom, setAvatarZoom] = useState(1.12);
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let scroller: HTMLElement | null = root.parentElement;
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) {
      scroller = scroller.parentElement;
    }
    if (!scroller) return;
    const target = scroller;
    const onScroll = () => {
      const max = 1.12;
      const min = 0.82;
      const span = 280;
      setAvatarZoom(Math.max(min, max - (target.scrollTop / span) * (max - min)));
    };
    target.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => {
      target.removeEventListener("scroll", onScroll);
    };
  }, []);

  const handleAvatarChange = async (url: string) => {
    setAvatarUrl(url);
    try {
      const res = await fetch("/api/auth/avatar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatarUrl: url })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not save your avatar.");
      onProfileUpdate(data.profile);
      toast.success("Avatar updated.");
    } catch (err: any) {
      toast.error(err.message || "Could not save your avatar.");
    }
  };

  const [showGiftCodeSheet, setShowGiftCodeSheet] = useState(false);
  const [giftCodeValue, setGiftCodeValue] = useState("");
  const [isRedeemingGiftCode, setIsRedeemingGiftCode] = useState(false);

  const { isInstalled, canInstall, platform, install } = usePwaInstall();

  const todayStr = getTodayKey();
  const checkedInToday = userProfile.lastCheckinDate === todayStr;
  const currentStreak = userProfile.checkinStreak || 0;

  // Gift-code pulse — true while the admin has a live code this user can
  // still redeem (active, unexpired, redemptions left, not yet claimed).
  const [giftAvailable, setGiftAvailable] = useState(false);
  const fetchGiftAvailability = async () => {
    try {
      const res = await fetch(`/api/user/gift_codes/available/${userProfile.phone}`);
      if (res.ok) {
        const data = await res.json();
        setGiftAvailable(!!data.available);
      }
    } catch {
      // Silent — the dot just stays off.
    }
  };
  useEffect(() => {
    void fetchGiftAvailability();
  }, [userProfile.phone]);
  useGatedInterval(fetchGiftAvailability, POLL_INTERVAL_MS, {
    enabled: !!userProfile.phone,
    visibilityGate: true,
    runOnVisible: true
  });

  const handleRedeemGiftCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!giftCodeValue) return;
    setIsRedeemingGiftCode(true);
    try {
      const res = await fetch("/api/user/redeem_gift_code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: userProfile.phone, code: giftCodeValue })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to redeem gift code.");

      const formattedAmount = formatCurrency(data.amount);
      const formattedNewBalance = formatCurrency(userProfile.points + data.amount);

      toast.success(`Redeemed gift code of ${formattedAmount}! New balance: ${formattedNewBalance}`);

      try {
        confetti({ particleCount: 150, spread: 85, origin: { y: 0.6 } });
      } catch (confettiErr) {
        console.error("Confetti failed", confettiErr);
      }

      setGiftCodeValue("");
      setTimeout(() => setShowGiftCodeSheet(false), 1500);

      onProfileUpdate({ ...userProfile, points: userProfile.points + data.amount });
      void fetchGiftAvailability();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setIsRedeemingGiftCode(false);
    }
  };

  const dialablePhone = /^\d{9,10}$/.test(userProfile.phone || "");
  const contactLine =
    userProfile.email || (dialablePhone ? `+256 ${userProfile.phone}` : "Add an email to get your avatar");

  return (
    <div ref={rootRef} className="relative select-none space-y-4 bg-transparent p-1 text-[var(--theme-text)]">
      {/* Theme: the user's own override of the admin's global default. */}
      <div className="absolute right-1 top-0 z-10">
        <ThemeSwitcher />
      </div>

      {/* Identity */}
      <section className="flex flex-col items-center pt-0 text-center">
        <AvatarDialog
          seed={userProfile.username || userProfile.email || userProfile.phone}
          value={avatarUrl}
          onChange={(url) => void handleAvatarChange(url)}
          trigger={(open) => (
            <button
              type="button"
              onClick={open}
              aria-label="Change avatar"
              style={{ transform: `scale(${avatarZoom})` }}
              className="relative transition-transform duration-150 ease-out will-change-transform"
            >
              <UserAvatar
                username={userProfile.username}
                phone={userProfile.phone}
                imageUrl={avatarUrl}
                className="h-32 w-32 text-[38px]"
              />
              <span className="absolute bottom-0 right-0 grid h-8 w-8 place-items-center text-[var(--theme-secondary)] drop-shadow-[0_1px_3px_rgba(0,0,0,0.35)]">
                <Pencil className="h-4 w-4" />
              </span>
            </button>
          )}
        />
        <h1 className="mt-4 font-display text-[20px] font-black leading-tight tracking-tight">
          {privacyHidden ? (
            "••••••"
          ) : (
            <>
              <span className="mr-1.5 text-[var(--theme-text-muted)]">#</span>
              {userProfile.username || "account"}
            </>
          )}
        </h1>
        <p className="mt-0.5 max-w-[260px] truncate text-[11px] font-semibold text-[var(--theme-text-muted)]">
          {privacyHidden ? "••••••••••••" : contactLine}
        </p>
      </section>

      {/* Money actions sit directly on the app background; the header already
          carries the balance. */}
      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={onNavigateToDeposit}
          className="inline-flex items-center justify-center rounded-full border border-[var(--theme-primary)]/40 px-4 py-2 text-[12px] font-sans font-extrabold text-[var(--theme-primary)] transition-colors hover:bg-[var(--theme-primary)]/10 active:scale-[0.98]"
        >
          Deposit
        </button>
        <button
          onClick={() => (onNavigateToWithdraw ? onNavigateToWithdraw() : onNavigate("withdraw"))}
          className="inline-flex items-center justify-center rounded-full border border-[var(--theme-primary)]/40 px-4 py-2 text-[12px] font-sans font-extrabold text-[var(--theme-primary)] transition-colors hover:bg-[var(--theme-primary)]/10 active:scale-[0.98]"
        >
          Withdraw
        </button>
      </div>

      {/* Account settings */}
      <SettingsSection title="Account">
        <SettingsRow
          icon={Settings}
          label="Account & security"
          sub="Email, password, payout details"
          onClick={() => onNavigate("account")}
        />
        <SettingsRow
          icon={History}
          label="Transactions"
          sub="Deposits, withdrawals and payouts"
          onClick={() => onNavigate("history")}
        />
        <SettingsRow
          icon={Gift}
          label="Gift code"
          sub="Redeem a code"
          badge={giftAvailable}
          onClick={() => setShowGiftCodeSheet(true)}
        />
        <SettingsRow
          icon={CalendarCheck}
          label="Daily check-in"
          sub={
            checkedInToday
              ? `Checked in today · ${currentStreak} day streak`
              : `Streak ${currentStreak} · check in for a bonus`
          }
          onClick={() => onNavigate("streaks")}
        />
        <SettingsRow
          icon={Users}
          label="Invite friends"
          sub="Your team and referral earnings"
          onClick={() => onNavigate("referral")}
        />
      </SettingsSection>

      {/* Preferences & support */}
      <SettingsSection title="Preferences">
        {!isInstalled ? (
          <SettingsRow
            icon={Download}
            label="Install app"
            sub="Keep the app on your home screen"
            onClick={async () => {
              if (canInstall) {
                const accepted = await install();
                if (!accepted) toast.info("Installation was cancelled.");
                return;
              }
              if (platform === "Safari iOS") {
                toast.info("Tap Share, then Add to Home Screen.", { duration: 6000 });
              } else {
                toast.info("Use your browser's Install app / Add to Home screen option.");
              }
            }}
          />
        ) : null}
        {siteConfig?.telegramLink ? (
          <SettingsRow icon={Users} label="Telegram" sub="Community and support" href={siteConfig.telegramLink} />
        ) : null}
        {siteConfig?.whatsappLink ? (
          <SettingsRow icon={Users} label="WhatsApp" sub="Community and support" href={siteConfig.whatsappLink} />
        ) : null}
      </SettingsSection>

      {/* Logout */}
      <button
        onClick={onLogout}
        className="flex w-full items-center justify-center gap-2 rounded-[14px] border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-[12px] font-sans font-extrabold text-rose-500 transition-all hover:bg-rose-500/20 active:scale-[0.98]"
      >
        <LogOut className="h-4 w-4" />
        <span>Log out</span>
      </button>

      {/* Gift Code Modal */}
      <AnimatePresence>
        {showGiftCodeSheet && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/75 backdrop-blur-md"
              onClick={() => setShowGiftCodeSheet(false)}
            />
            <motion.div
              initial={{ scale: 0.94, y: 15, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.94, y: 15, opacity: 0 }}
              transition={{ type: "spring", damping: 25, stiffness: 350 }}
              className="relative w-full max-w-[345px] rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-6 text-[var(--theme-text)] shadow-2xl"
            >
              <button
                onClick={() => setShowGiftCodeSheet(false)}
                aria-label="Close gift code"
                className="absolute right-4 top-4 rounded-full border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-1.5 text-[var(--theme-text)] opacity-60 transition-all hover:opacity-100 active:scale-95"
              >
                <X className="h-4 w-4" />
              </button>
              <div className="mb-5 mt-1 flex flex-col items-center justify-center">
                <span className="mb-3 flex h-20 w-20 items-center justify-center rounded-[22px]">
                  <img
                    src={gift3d2}
                    alt=""
                    className="h-12 w-12 object-contain drop-shadow-sm"
                    loading="lazy"
                    decoding="async"
                  />
                </span>
                <h3 className="font-display text-lg font-black tracking-tight text-[var(--theme-text)]">Gift code</h3>
                <p className="mt-1 text-center font-sans text-[12px] leading-relaxed text-[var(--theme-text)] opacity-70">
                  Enter the code shared with you, the bonus lands in your balance.
                </p>
              </div>
              <form onSubmit={handleRedeemGiftCode} className="space-y-4">
                <input
                  id="gift-code-input"
                  type="text"
                  required
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  value={giftCodeValue}
                  onChange={(e) => setGiftCodeValue(e.target.value.toUpperCase())}
                  placeholder="ENTER CODE"
                  className="w-full rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/90 px-4 py-3.5 text-center font-display text-sm font-black uppercase tracking-[0.2em] text-[var(--theme-text)] uppercase shadow-inner outline-none transition-all placeholder-[var(--theme-text)]/40 focus:border-[var(--theme-primary)]"
                />
                <Button
                  variant="primary"
                  size="md"
                  type="submit"
                  loading={isRedeemingGiftCode}
                  disabled={!giftCodeValue.trim()}
                  className="w-full"
                >
                  <Gift className="h-4 w-4" /> Redeem gift
                </Button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
