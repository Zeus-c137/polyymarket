/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { UserProfile, SubscriptionItem, SubscribedNode, SystemStats, NotificationItem } from "./types";
import AuthView from "./components/AuthView";
import DashboardView from "./components/DashboardView";
import CatalogView from "./components/CatalogView";
import IncomeView from "./components/IncomeView";
import CollectionView from "./components/CollectionView";
import DepositView from "./components/DepositView";
import WithdrawView from "./components/WithdrawView";
import ReferralView from "./components/ReferralView";
import ProfileView from "./components/ProfileView";
import BindAccountView from "./components/BindAccountView";
import GuideView from "./components/GuideView";
import ChatView from "./components/ChatView";
import TransactionHistoryView from "./components/TransactionHistoryView";
import VipTasksPage from "./components/VipTasksPage";
import AlertsView from "./components/AlertsView";
import AdminView from "./components/AdminView";
import MarketsView from "./components/MarketsView";
import { BrandLogo } from "./components/BrandLogo";
import { toast } from "sonner";
import {
  CurrencyProvider,
  loadCurrencyPreference,
  saveCurrencyPreference,
  useCurrency,
  type CurrencyPreference,
} from "./currency";

import {
  Zap,
  MessagesSquare,
  User,
  X,
  Store,
  Trophy,
  Bell,
  Home,
  Compass
} from "lucide-react";

import AppHeader from "./components/AppHeader";
import { CheckinHost } from "./features/checkin/CheckinHost";
import StreakSheet from "./features/checkin/StreakSheet";
import { getTodayKey } from "./utils/runs";
import { motion, AnimatePresence } from "motion/react";

import { ThemeProvider } from "./context/ThemeContext";
import { useChatUnread } from "./hooks/useChatUnread";
import { useGatedInterval, useAbortSignal } from "./hooks/useGatedInterval";
import { fetchJsonSafe } from "./utils/abortableFetch";

// Last-known shell (theme preset + logo) cached on every successful site-config
// load. The boot splash reads it synchronously so the first paint already
// wears the active theme instead of flashing the light-preset default while
// the session and config are still being restored.
interface BootShell {
  themePreset?: string;
  themeMode?: string;
  logoUrl?: string;
  brandName?: string;
  bg?: string;
}

const BOOT_SHELL_KEY = "rentdue_boot_shell";

function readBootShell(): BootShell | null {
  try {
    const raw = localStorage.getItem(BOOT_SHELL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const shell: BootShell = {};
    for (const key of ["themePreset", "themeMode", "logoUrl", "brandName", "bg"] as const) {
      if (typeof parsed[key] === "string" && parsed[key]) shell[key] = parsed[key];
    }
    return Object.keys(shell).length > 0 ? shell : null;
  } catch {
    return null;
  }
}

function writeBootShell(config: any) {
  try {
    const shell: BootShell = {};
    if (typeof config?.themePreset === "string" && config.themePreset) shell.themePreset = config.themePreset;
    if (typeof config?.themeMode === "string" && config.themeMode) shell.themeMode = config.themeMode;
    if (typeof config?.logoUrl === "string" && config.logoUrl) shell.logoUrl = config.logoUrl;
    if (typeof config?.brandName === "string" && config.brandName) shell.brandName = config.brandName;
    // Resolved background (already applied by the theme layout effect), so an
    // inline pre-React script can paint it before the first frame.
    const bg = getComputedStyle(document.documentElement).getPropertyValue("--theme-bg").trim();
    if (bg) shell.bg = bg;
    if (Object.keys(shell).length > 0) {
      localStorage.setItem(BOOT_SHELL_KEY, JSON.stringify(shell));
    }
  } catch {
    // caching must never break the app
  }
}

/** One dock item. Icon cross-fades to its filled form; label and bar carry state. */
function NavItem({
  label,
  active,
  onClick,
  icon,
  activeIcon,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  activeIcon: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`flex flex-col items-center gap-1 rounded-xl px-1 py-1.5 transition-colors active:scale-[0.96] ${active ? "text-[var(--theme-primary)]" : "text-[var(--theme-text)] opacity-60 hover:opacity-90"}`}
    >
      <span className="grid h-[22px] w-[22px] place-items-center">
        <span className="col-start-1 row-start-1">{icon}</span>
        <span className={`col-start-1 row-start-1 transition-opacity duration-200 ${active ? "opacity-100" : "opacity-0"}`}>
          {activeIcon}
        </span>
      </span>
      <span className="font-sans text-[10px] font-semibold leading-none">{label}</span>
      <NavDot active={active} />
    </button>
  );
}

/** Active indicator — a short bar, sized to read as a state not a badge. */
function NavDot({ active }: { active: boolean }) {
  return (
    <span className="flex h-1 w-4 items-center justify-center">
      {active && (
        <motion.span
          layoutId="nav-active-dot"
          transition={{ type: "spring", stiffness: 550, damping: 38 }}
          className="h-1 w-4 rounded-full bg-[var(--theme-primary)]"
        />
      )}
    </span>
  );
}

export default function App() {
  // NOTE: do not call useCurrency() here for the header formatter. This
  // component renders the provider, so at this point the hook would read the
  // module default (always UGX) and the header would never follow a currency
  // change. `currencyValue.formatCurrency` below is the live one.
  const [isAdminRoute, setIsAdminRoute] = useState(
    window.location.pathname.startsWith("/admin/access") || window.location.hash.startsWith("#/admin/access")
  );

  useEffect(() => {
    const handleUrlChange = () => {
      const isAdm = window.location.pathname.startsWith("/admin/access") || window.location.hash.startsWith("#/admin/access");
      setIsAdminRoute(isAdm);
      
      // Enforce session isolation
      if (isAdm) {
        // User sessions are HttpOnly cookies and are deliberately not copied
        // into localStorage. AdminView validates its own separate cookie.
      } else {
        // If entering user space, clear admin session
        localStorage.removeItem("hut8_admin_active");
      }
    };
    window.addEventListener("popstate", handleUrlChange);
    window.addEventListener("hashchange", handleUrlChange);
    
    // Initial check
    handleUrlChange();
    
    return () => {
      window.removeEventListener("popstate", handleUrlChange);
      window.removeEventListener("hashchange", handleUrlChange);
    };
  }, []);

  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isRestoringSession, setIsRestoringSession] = useState(true);

  // The server owns the signed HttpOnly cookie. Restore the profile from it
  // before rendering the login screen, so a refresh is not treated as logout.
  useEffect(() => {
    if (isAdminRoute) {
      setIsRestoringSession(false);
      return;
    }

    let cancelled = false;
    setIsRestoringSession(true);
    fetch("/api/auth/session", {
      credentials: "same-origin",
      cache: "no-store"
    })
      .then(async (response) => {
        if (!response.ok) return null;
        return response.json();
      })
      .then((data) => {
        if (!cancelled && data?.authenticated && data.profile) {
          setUserProfile(data.profile);
        }
      })
      .catch((error) => {
        if (!cancelled) console.warn("Unable to restore the user session:", error);
      })
      .finally(() => {
        if (!cancelled) setIsRestoringSession(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isAdminRoute]);
  const [activeTab, setActiveTab] = useState<"dashboard" | "catalog" | "income" | "collection" | "history" | "referral" | "chat" | "profile" | "account" | "guide" | "deposit" | "withdraw" | "alerts" | "vip">("dashboard");
  const [historyFilterRequest, setHistoryFilterRequest] = useState<string | null>(null);
  const [journeyStage, setJourneyStage] = useState<string | null>(null);
  const [referralView, setReferralView] = useState<"overview" | "team">("overview");

  const [streakSheetOpen, setStreakSheetOpen] = useState(false);
  const [collectionReturn, setCollectionReturn] = useState<"dashboard" | "income" | "profile">("profile");
  const [siteConfig, setSiteConfig] = useState<any>(null);
  // Synchronous boot seed: theme + logo from the last successful load so the
  // splash and first paint already match the active preset.
  const [bootShell] = useState<BootShell | null>(readBootShell);
  const themeSeed = useMemo(
    () => siteConfig ?? (bootShell ? { themePreset: bootShell.themePreset, themeMode: bootShell.themeMode } : null),
    [siteConfig, bootShell]
  );

  // Refresh the cached shell whenever live config lands.
  useEffect(() => {
    if (siteConfig) writeBootShell(siteConfig);
  }, [siteConfig]);

  // Currency is resolved once, here, and shared through context so the ~25
  // components that format money never have to know which viewer they serve.
  // The admin-configured USDT rate is the conversion rate; before site config
  // lands (or when it is not set) the module fallback applies.
  //
  // "auto" is the default and follows the account: a Ugandan number sees UGX,
  // everyone else USD. The toggle on the home card and in account details pins
  // it to one or the other, and that choice is remembered per device.
  const [currencyPreference, setCurrencyPreferenceState] = useState<CurrencyPreference>(loadCurrencyPreference);
  const setCurrencyPreference = useCallback((next: CurrencyPreference) => {
    setCurrencyPreferenceState(next);
    saveCurrencyPreference(next);
  }, []);

  const currencyValue = useCurrency(userProfile?.phone, Number(siteConfig?.usdtRate) || null, {
    preference: currencyPreference,
    setPreference: setCurrencyPreference,
    countryCode: userProfile?.countryCode ?? null,
  });

  const chatUnread = useChatUnread(userProfile?.phone);
  const [userNotifications, setUserNotifications] = useState<NotificationItem[]>([]);
  // Unread alerts: anything newer than the last time the bell was opened. Kept
  // out of render so the badge does not re-scan the list on every keystroke.
  const alertsUnread = useMemo(() => {
    const lastViewed = Number(localStorage.getItem("lastViewedAlertsTime") || 0);
    return userNotifications.filter((n) => new Date(n.timestamp).getTime() > lastViewed).length;
  }, [userNotifications]);
  const [welcomeBonusAmount, setWelcomeBonusAmount] = useState(0);

  // Registration bonus handoff: shown once, and only when the register flow
  // left a fresh bonus in sessionStorage for this phone.
  useEffect(() => {
    if (!userProfile?.phone) {
      setWelcomeBonusAmount(0);
      return;
    }

    const welcomeKey = `pending_welcome_bonus_${userProfile.phone}`;
    let pendingBonus: { amount?: number; issuedAt?: number } | null = null;
    try {
      const rawPendingBonus = sessionStorage.getItem(welcomeKey);
      pendingBonus = rawPendingBonus ? JSON.parse(rawPendingBonus) : null;
    } catch {
      pendingBonus = null;
    }

    const amount = Number(pendingBonus?.amount || 0);
    const issuedAt = Number(pendingBonus?.issuedAt || 0);
    const isFreshHandoff = issuedAt > 0 && Date.now() - issuedAt <= 15 * 60 * 1000;
    if (amount <= 0 || !isFreshHandoff) {
      sessionStorage.removeItem(welcomeKey);
      setWelcomeBonusAmount(0);
      return;
    }
    setWelcomeBonusAmount(amount);
  }, [userProfile?.phone]);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/config/site", { signal: ctrl.signal })
      .then(r => r.json())
      .then(data => {
        if (!ctrl.signal.aborted && !data.error) {
          setSiteConfig(data);
        }
      })
      .catch(err => { if (err?.name !== "AbortError") console.error("Failed to fetch site config", err); });
    return () => ctrl.abort();
  }, []);

  // Hidden override fix: refetch siteConfig when admin saves (same tab via custom event + other tabs via storage) — throttled focus 60s
  useEffect(() => {
    const refresh = () => {
      if (document.hidden) return;
      const now = Date.now();
      if (now - lastFocusSiteFetch.current < 60000) return;
      lastFocusSiteFetch.current = now;
      fetch("/api/config/site")
        .then(r => r.json())
        .then(data => { if (!data.error) setSiteConfig(data); })
        .catch(() => {});
    };
    const onStorage = (e: StorageEvent) => { if (e.key === "siteConfigUpdatedAt") refresh(); };
    const onCustom = () => refresh();
    const onFocus = () => refresh();
    window.addEventListener("storage", onStorage);
    window.addEventListener("siteConfigUpdated", onCustom as unknown as EventListener);
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("siteConfigUpdated", onCustom as unknown as EventListener);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  useEffect(() => {
    if (siteConfig?.brandName) {
      document.title = siteConfig.brandName;
    }
    if (siteConfig?.logoUrl) {
      let link = document.querySelector("link[rel*='icon']") as HTMLLinkElement;
      if (!link) {
        link = document.createElement('link');
        link.type = 'image/x-icon';
        link.rel = 'shortcut icon';
        document.getElementsByTagName('head')[0].appendChild(link);
      }
      const url = siteConfig.logoUrl.trim();
      const isSvg = url.toLowerCase().includes("<svg") || url.startsWith("<");
      if (isSvg) {
        link.href = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(url)));
      } else {
        link.href = url;
      }
    }
  }, [siteConfig]);

  const [previousTab, setPreviousTab] = useState<"dashboard" | "catalog" | "income" | "collection" | "history" | "referral" | "chat" | "profile" | "account" | "guide" | "deposit" | "withdraw" | "alerts" | "vip">("dashboard");
  // Home closes the header card with its own balance block; every other tab
  // keeps the header as a finished card.
  const showHomeCard = activeTab === "dashboard" || (activeTab === "alerts" && previousTab === "dashboard");

  useEffect(() => {
    if (activeTab !== "history" && !(activeTab === "alerts" && previousTab === "history")) {
      setHistoryFilterRequest(null);
    }
  }, [activeTab, previousTab]);

  useEffect(() => {
    if (activeTab !== "alerts") {
      setPreviousTab(activeTab as any);
    }
  }, [activeTab]);

  // Leaving the journey resets the deep link: coming back always lands on
  // the tier list, never a stale stage detail. The alerts overlay keeps the
  // underlying tab mounted, so focus survives a peek at alerts.
  const vipVisible = activeTab === "vip" || (activeTab === "alerts" && previousTab === "vip");
  useEffect(() => {
    if (!vipVisible) setJourneyStage(null);
  }, [vipVisible]);
  const [chatRoomDefault, setChatRoomDefault] = useState<"shared" | "admin" | "ai">("shared");
  // The Markets tab has two surfaces: open polls and this account's positions.
  // The dock's raised button opens positions; the tab itself opens the list.
  const [marketsView, setMarketsView] = useState<"markets" | "positions">("markets");
  const [autoOpenWithdraw, setAutoOpenWithdraw] = useState(false);
  const [preselectedGpuRent, setPreselectedGpuRent] = useState<SubscriptionItem | null>(null);
  
  // Data lists
  const [items, setItems] = useState<SubscriptionItem[]>([]);
  const [activeNodes, setActiveNodes] = useState<SubscribedNode[]>([]);
  const [systemStats, setSystemStats] = useState<SystemStats | undefined>(undefined);
  
  // Every sign-out path funnels through here so nothing account-scoped
  // survives into the next session on a shared device. The catalog and the
  // platform stats are global, so they are deliberately left in place.
  const resetUserScopedState = () => {
    if (abortRef.current) abortRef.current.abort();
    setUserProfile(null);
    setActiveNodes([]);
    setUserNotifications([]);
    setActiveTab("dashboard");
  };

  // 5-minute inactivity auto sign out for users
  const revokeUserSession = () => {
    void fetch("/api/auth/logout", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store"
    }).catch(() => undefined);
  };

  useEffect(() => {
    if (!userProfile || isAdminRoute) return;

    let timeoutId: ReturnType<typeof setTimeout>;
    let rafId: number | null = null;
    let ticking = false;

    const resetTimer = () => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        revokeUserSession();
        resetUserScopedState();
        toast.info("You have been signed out due to inactivity.");
      }, 5 * 60 * 1000); // 5 minutes
    };

    const throttledReset = () => {
      if (ticking) return;
      ticking = true;
      rafId = requestAnimationFrame(() => {
        ticking = false;
        resetTimer();
      });
    };

    const activityEvents = ["mousedown", "mousemove", "keypress", "scroll", "touchstart"];
    activityEvents.forEach((event) => {
      window.addEventListener(event, throttledReset);
    });

    resetTimer();

    return () => {
      clearTimeout(timeoutId);
      if (rafId !== null) cancelAnimationFrame(rafId);
      activityEvents.forEach((event) => {
        window.removeEventListener(event, throttledReset);
      });
    };
    // Keyed on the phone rather than the profile object: the 60s poll swaps
    // that object out every minute, which used to restart this countdown.
  }, [userProfile?.phone, isAdminRoute]);

  // Fetch lists and stats once user is active
  const abortRef = useRef<AbortController | null>(null);
  const lastFocusSiteFetch = useRef<number>(0);
  const _abortSignal = useAbortSignal(); void _abortSignal;

  const applyUserDataResults = useCallback((results: Record<string, unknown>) => {
    const setters: Record<string, (d: unknown) => void> = {
      items: (d) => setItems(d as SubscriptionItem[]),
      subs: (d) => setActiveNodes(d as SubscribedNode[]),
      stats: (d) => setSystemStats(d as SystemStats),
      notifs: (d) => setUserNotifications(d as NotificationItem[]),
    };
    for (const [k, v] of Object.entries(results)) {
      const setter = setters[k];
      if (setter && v !== undefined) setter(v);
    }
  }, []);

  const fetchUserDataAndCatalog = useCallback(async (phone: string) => {
    if (abortRef.current) abortRef.current.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const signal = ctrl.signal;
    if (document.hidden) return;
    try {
      // The profile and alert reads are checked for 401 explicitly. The server
      // session can expire, or be revoked from another tab, while this tab
      // stays open; a thrown Error carries no status to branch on, so without
      // this the app keeps polling a dead cookie every minute and the user is
      // only signed out whenever they finally tap something.
      const [itemsRes, subsRes, statsRes, notifsRes, profileRes, siteRes] = await Promise.all([
        fetchJsonSafe<SubscriptionItem[]>("/api/items", signal),
        fetchJsonSafe<SubscribedNode[]>(`/api/subscriptions/${phone}`, signal),
        fetchJsonSafe<SystemStats>("/api/system/stats", signal),
        fetchJsonSafe<NotificationItem[]>(`/api/profile/notifications/${phone}`, signal),
        fetchJsonSafe<UserProfile>(`/api/profile/${phone}`, signal),
        fetchJsonSafe<unknown>("/api/config/site", signal),
      ]);
      if (signal.aborted) return;

      if (profileRes.status === 401 || notifsRes.status === 401) {
        resetUserScopedState();
        toast.info("Your session has expired. Please sign in again.");
        return;
      }

      // A single failing endpoint must not blank the others: previously one
      // rejection discarded every result from that cycle.
      const results: Record<string, unknown> = {};
      if (itemsRes.ok) results.items = itemsRes.data;
      if (subsRes.ok) results.subs = subsRes.data;
      if (statsRes.ok) results.stats = statsRes.data;
      if (notifsRes.ok) results.notifs = notifsRes.data;
      applyUserDataResults(results);

      if (profileRes.ok && profileRes.data) setUserProfile(profileRes.data as UserProfile);
      if (siteRes.ok && siteRes.data && !(siteRes.data as { error?: unknown }).error) setSiteConfig(siteRes.data);
    } catch (e: unknown) {
      if ((e as Error)?.name === "AbortError") return;
      console.error("Failed to sync backend endpoints:", e);
    }
  }, [applyUserDataResults]);

  useEffect(() => {
    if (userProfile && !isAdminRoute) {
      void fetchUserDataAndCatalog(userProfile.phone);
    }
    return () => { if (abortRef.current) abortRef.current.abort(); };
  }, [userProfile?.phone, isAdminRoute, fetchUserDataAndCatalog]);

  useGatedInterval(() => {
    if (userProfile?.phone && !isAdminRoute) void fetchUserDataAndCatalog(userProfile.phone);
  }, 60000, { enabled: !!userProfile?.phone && !isAdminRoute, visibilityGate: true, runOnVisible: true });

  const handleAuthSuccess = (profile: UserProfile) => {
    setUserProfile(profile);
  };

  const handleLogout = () => {
    if (userProfile?.phone) {
      sessionStorage.removeItem(`pending_welcome_bonus_${userProfile.phone}`);
    }
    revokeUserSession();
    resetUserScopedState();
  };

  const handleProfileChange = (newProfile: UserProfile) => {
    setUserProfile(newProfile);
  };

  // Callback on successful active subscription activation. State only —
  // Catalog shows the activation modal and the user continues deliberately.
  const handleSubscribeSuccess = (newSub: SubscribedNode, costAmt: number) => {
    if (userProfile) {
      const updatedProfile = {
        ...userProfile,
        rechargeBalance: Math.max(0, (userProfile.rechargeBalance || 0) - costAmt),
        // Server credits day-1 yield to withdrawable instantly — mirror it
        // locally so the balance is correct before the next refetch.
        points: (userProfile.points || 0) + (Number(newSub.totalEarned) || 0)
      };
      setUserProfile(updatedProfile);
    }
    setActiveNodes((prev) => [newSub, ...prev]);
    // Refresh system global counts
    fetch("/api/system/stats")
      .then((res) => res.json())
      .then(setSystemStats)
      .catch((e) => console.log(e));
  };

  const handleDepositSuccess = (newProfile: UserProfile) => {
    setUserProfile(newProfile);
  };

  const handleGpuSuccess = (newSub: any, CostAmount: number) => {
    setActiveNodes((prev) => [newSub, ...prev]);
    // Refresh system stats
    handleManualStatsRefresh();
    // Redirect to Income tab
    setActiveTab("income");
  };

  // Callback on manual points claims harvesting succeed
  const handleClaimSuccess = (pointsEarned: number, newBalance: number, subId: string) => {
    if (userProfile) {
      const updatedProfile = {
        ...userProfile,
        points: newBalance
      };
      setUserProfile(updatedProfile);
    }
    // Update local node yield tracker to reflect earned values & set status to expired without reloading full page
    setActiveNodes((prev) =>
      prev.map((n) =>
        n.id === subId
          ? {
              ...n,
              status: "expired",
              lastClaimedDate: getTodayKey(),
              totalEarned: (n.totalEarned || 0) + pointsEarned
            }
          : n
      )
    );
    // Refresh stats from server
    handleManualStatsRefresh();
  };

  // Refresh whole dashboard — consolidated to single fetchUserDataAndCatalog (already includes referrals+stats)
  const handleManualStatsRefresh = useCallback(async () => {
    if (userProfile) {
      await fetchUserDataAndCatalog(userProfile.phone);
    }
  }, [userProfile, fetchUserDataAndCatalog]);

  const renderContent = () => {
    if (!isAdminRoute && isRestoringSession) {
      const splashConfig = siteConfig ?? (bootShell ? { logoUrl: bootShell.logoUrl, brandName: bootShell.brandName } : null);
      // Never show the fallback mark here: it flashes for a frame before the
      // real logo arrives. No known logo yet = empty stage, logo pops in.
      const splashLogoUrl = (splashConfig as any)?.logoUrl;
      return (
        <div
          role="status"
          aria-label="Loading"
          className="min-h-screen bg-[var(--theme-bg)] flex items-center justify-center"
        >
          {splashLogoUrl ? (
            <BrandLogo
              siteConfig={splashConfig}
              className="w-20 h-20 flex items-center justify-center shrink-0 splash-logo-pulse [&>img]:rounded-2xl"
            />
          ) : (
            <div className="w-20 h-20" aria-hidden="true" />
          )}
        </div>
      );
    }

    if (isAdminRoute) {
      return <AdminView />;
    }

    if (!userProfile) {
      return <AuthView onAuthSuccess={handleAuthSuccess} siteConfig={siteConfig} />;
    }

    return null; // main content rendered below
  };

  const isMainApp = !isAdminRoute && !isRestoringSession && !!userProfile;

  return (
    <CurrencyProvider value={currencyValue}>
      <ThemeProvider siteConfig={themeSeed}>
      {!isMainApp ? renderContent() : (
      <div className="relative h-[100dvh] w-full bg-[var(--theme-bg)] text-[var(--theme-text)] font-sans selection:bg-blue-600/35 selection:text-white overflow-hidden flex items-center justify-center p-0 md:p-4">
      

      {/* Main vertical handset application envelope */}
      <div 
        className="relative w-full max-w-xl md:max-w-3xl h-full md:h-[94vh] md:rounded-[36px] md:border-[8px] md:border-[var(--theme-card-border)] bg-[var(--theme-bg)] flex flex-col overflow-hidden shadow-2xl z-10 font-[var(--theme-font-family)]"
        style={{
          fontFamily: "var(--theme-font-family), 'Plus Jakarta Sans', sans-serif",
          fontSize: "var(--theme-font-base)",
          backgroundImage: siteConfig?.dashboardBgImage ? `url("${siteConfig.dashboardBgImage}")` : undefined,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat'
        }}
      >
        
        {/* Header ribbon — the top edge of the home card. AppHeader carries the card
            material so every tab wears it; Home closes the seam with its balance card. */}
        <AppHeader
          profile={userProfile}
          formatCurrency={currencyValue.formatCurrency}
          currency={currencyValue.currency}
          exchangeRate={currencyValue.exchangeRate}
          chatUnread={chatUnread}
          alertsUnread={alertsUnread}
          streak={userProfile.checkinStreak || 0}
          onOpenDeposit={() => setActiveTab("deposit")}
          onOpenChat={() => setActiveTab("chat")}
          onOpenStreaks={() => setStreakSheetOpen(true)}
          onOpenAlerts={() => {
            localStorage.setItem("lastViewedAlertsTime", Date.now().toString());
            setPreviousTab(activeTab as any);
            setActiveTab("alerts");
          }}
        />

        {/* Main interactive tabs content view block */}
        <main className="flex-1 relative min-h-0 flex flex-col isolate overflow-hidden"
              style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
          <AnimatePresence mode="wait" initial={false}>
            {(activeTab === "dashboard" || (activeTab === "alerts" && previousTab === "dashboard")) && (
              <motion.div
                key="dash"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12 }}
                className="w-full flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-1.5 sm:px-2 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                <DashboardView
                  isHomeActive={activeTab === "dashboard"}
                  profile={userProfile}
                  welcomeBonusAmount={welcomeBonusAmount}
                  activeNodes={activeNodes}
                  items={items}
                  onNavigateToCatalog={() => setActiveTab("catalog")}
                  onNavigateToIncome={() => setActiveTab("income")}
                  onNavigateToMilestones={(stage) => { setJourneyStage(stage || null); setActiveTab("vip"); }}
                  onNavigateToStreaks={() => setStreakSheetOpen(true)}
                  onNavigateToDeposit={() => setActiveTab("deposit")}
                  onNavigateToWithdraw={() => setActiveTab("withdraw")}
                  onNavigateToHistory={() => setActiveTab("history")}
                  onProfileUpdate={handleProfileChange}
                />
              </motion.div>
            )}

            {(activeTab === "catalog" || (activeTab === "alerts" && previousTab === "catalog")) && (
              <motion.div
                key="cat"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12 }}
                className="w-full flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-1.5 sm:px-2 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                <MarketsView
                  userProfile={userProfile}
                  siteConfig={siteConfig}
                  initialView={marketsView}
                  onViewChange={setMarketsView}
                  onNavigateToDeposit={() => setActiveTab("deposit")}
                />
              </motion.div>
            )}

            {(activeTab === "income" || (activeTab === "alerts" && previousTab === "income")) && (
              <motion.div
                key="inc"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12 }}
                className="w-full flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-1.5 sm:px-2 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                <IncomeView
                  profile={userProfile}
                  activeNodes={activeNodes}
                  items={items}
                  onNavigateToCatalog={() => setActiveTab("catalog")}
                  onNavigateToIncomeHistory={() => { setHistoryFilterRequest("yield"); setActiveTab("history"); }}
                  onNavigateToCollection={() => { setCollectionReturn("income"); setActiveTab("collection"); }}
                  onCollectibleClaimed={() => { void handleManualStatsRefresh(); }}
                  onClaimSuccess={handleClaimSuccess}
                  onRenew={(item) => {
                    setPreselectedGpuRent(item);
                    setActiveTab("deposit");
                  }}
                />
              </motion.div>
            )}

            {(activeTab === "collection" || (activeTab === "alerts" && previousTab === "collection")) && (
              <motion.div
                key="coll"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12 }}
                className="w-full flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-1.5 sm:px-2 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                <CollectionView
                  phone={userProfile.phone}
                  onBack={() => setActiveTab(collectionReturn)}
                  onNavigateToCatalog={() => setActiveTab("catalog")}
                  onClaimed={() => { void handleManualStatsRefresh(); }}
                />
              </motion.div>
            )}

            {(activeTab === "history" || (activeTab === "alerts" && previousTab === "history")) && (
              <motion.div
                key="hist"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12 }}
                className="w-full flex-1 min-h-0 h-full flex flex-col overflow-hidden"
              >
                <TransactionHistoryView phone={userProfile.phone} siteConfig={siteConfig} initialFilter={historyFilterRequest || "all"} onBack={() => setActiveTab("profile")} />
              </motion.div>
            )}

            {(activeTab === "deposit" || (activeTab === "alerts" && previousTab === "deposit")) && (
              <motion.div
                key="dep"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12 }}
                className="w-full flex-1 min-h-0 overflow-y-auto overscroll-y-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                <DepositView
                  userProfile={userProfile}
                  items={items}
                  siteConfig={siteConfig}
                  onDepositSuccess={handleDepositSuccess}
                  onGpuSuccess={handleGpuSuccess}
                  preselectedItem={preselectedGpuRent}
                  onBack={() => {
                    setPreselectedGpuRent(null);
                    setActiveTab("profile");
                  }}
                />
              </motion.div>
            )}

            {(activeTab === "withdraw" || (activeTab === "alerts" && previousTab === "withdraw")) && (
              <motion.div
                key="wit"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12 }}
                className="w-full flex-1 min-h-0 overflow-y-auto overscroll-y-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                <WithdrawView
                  userProfile={userProfile}
                  siteConfig={siteConfig}
                  activeNodes={activeNodes}
                  onBack={() => setActiveTab("profile")}
                  onProfileUpdate={handleProfileChange}
                />
              </motion.div>
            )}

            {(activeTab === "referral" || (activeTab === "alerts" && previousTab === "referral")) && (
              <motion.div
                key="ref"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12 }}
                className="w-full flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-1.5 sm:px-2 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                <ReferralView userProfile={userProfile} siteConfig={siteConfig} initialView={referralView} onBack={() => setActiveTab("profile")} />
              </motion.div>
            )}

            {(activeTab === "chat" || (activeTab === "alerts" && previousTab === "chat")) && (
              <motion.div
                key="chat"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12 }}
                className="w-full flex-1 flex flex-col min-h-0 h-full overflow-hidden"
              >
                <ChatView userProfile={userProfile} initialRoom={chatRoomDefault} canUpload={userProfile.phone === siteConfig?.adminPhone} brandName={siteConfig?.brandName} activeNodes={activeNodes} siteConfig={siteConfig} />
              </motion.div>
            )}

            {(activeTab === "vip" || (activeTab === "alerts" && previousTab === "vip")) && (              <motion.div
                key="vip"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12 }}
                className="w-full flex-1 min-h-0 h-full flex flex-col overflow-hidden"
              >
                <VipTasksPage phone={userProfile.phone} siteConfig={siteConfig} userProfile={userProfile} onClaimSuccess={handleProfileChange} onBack={() => setActiveTab("profile")} focusStage={journeyStage} />
              </motion.div>
            )}

            {(activeTab === "guide" || (activeTab === "alerts" && previousTab === "guide")) && (
              <motion.div
                key="guide"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12 }}
                className="w-full flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-1.5 sm:px-2 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                <GuideView
                  siteConfig={siteConfig}
                  onBack={() => setActiveTab("profile")}
                />
              </motion.div>
            )}

            {(activeTab === "account" || (activeTab === "alerts" && previousTab === "account")) && (
              <motion.div
                key="account"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12 }}
                className="w-full flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-1.5 sm:px-2 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                <BindAccountView
                  userProfile={userProfile!}
                  onProfileUpdate={handleProfileChange}
                  onBack={() => setActiveTab("profile")}
                />
              </motion.div>
            )}

            {(activeTab === "profile" || (activeTab === "alerts" && previousTab === "profile")) && (
              <motion.div
                key="prof"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12 }}
                className="w-full flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-1.5 sm:px-2 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                <ProfileView
                  userProfile={userProfile!}
                  siteConfig={siteConfig}
                  activeNodes={activeNodes}
                  notifications={userNotifications}
                  onProfileUpdate={handleProfileChange}
                  onNavigateToDeposit={() => setActiveTab("deposit")}
                  onNavigateToWithdraw={() => setActiveTab("withdraw")}
                  onNavigateToTeamRevenue={() => { setReferralView("team"); setActiveTab("referral"); }}
                  autoOpenWithdraw={autoOpenWithdraw}
                  onCloseAutoWithdraw={() => setAutoOpenWithdraw(false)}
                  onNavigate={(tab, room) => {
                    if (tab === "streaks") {
                      setStreakSheetOpen(true);
                      return;
                    }
                    if (tab === "referral") {
                      setReferralView("overview");
                    }
                    if (room) {
                      setChatRoomDefault(room);
                    } else {
                      setChatRoomDefault("shared");
                    }
                    setActiveTab(tab as any);
                  }}
                  onLogout={handleLogout}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        {/* Alerts Bottom Sheet Overlay */}
        <AnimatePresence>
          {activeTab === "alerts" && (
            <div className="absolute inset-0 z-50 flex flex-col justify-end overflow-hidden">
              {/* Blur Backdrop */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 0.65 }}
                exit={{ opacity: 0 }}
                onClick={() => setActiveTab(previousTab)}
                className="absolute inset-0 bg-black/70 backdrop-blur-xs cursor-pointer"
              />
              {/* The Bottom Sheet Body */}
              <motion.div
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                transition={{ type: "spring", damping: 25, stiffness: 220 }}
                className="relative w-full h-[96vh] max-h-[96vh] bg-[var(--theme-card-bg)]/40 backdrop-blur-[20px] backdrop-saturate-[180%] border border-white/10 rounded-t-[var(--theme-radius)] flex flex-col overflow-hidden z-10 shadow-2xl"
              >
                {/* Drag Handle + Close */}
                <div className="flex items-center justify-center relative py-3 shrink-0">
                  <div className="w-10 h-1.5 bg-[var(--theme-card-border)] rounded-full" />
                  <button
                    onClick={() => setActiveTab(previousTab)}
                    className="absolute right-4 p-1.5 rounded-full btn-3d-secondary border border-[var(--theme-card-border)] text-[var(--theme-text)] cursor-pointer focus:outline-none"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto scrollbar-none pb-6">
                  <AlertsView
                    profile={userProfile!}
                    siteConfig={siteConfig}
                    initialNotifications={userNotifications}
                    onBack={() => setActiveTab(previousTab)}
                    onNotificationsChange={setUserNotifications}
                  />
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

      {/* Bottom Tab Bar — compact dock. Labels drop the uppercase/black treatment
          (too heavy at 10px) and the active dot becomes a short bar. */}
        <div className="w-full px-4 pt-0 pb-[calc(0.25rem+env(safe-area-inset-bottom))] bg-transparent shrink-0 z-40 select-none">
          <nav className="w-full max-w-xl mx-auto bg-[var(--theme-card-bg)]/40 backdrop-blur-[20px] backdrop-saturate-[180%] border border-white/10 rounded-[22px] shadow-[0_-10px_40px_rgba(0,0,0,0.08)] px-1.5 py-1 grid grid-cols-5 items-end">
            <NavItem
              label="Home"
              active={activeTab === "dashboard"}
              onClick={() => setActiveTab("dashboard")}
              icon={<Home className="h-[22px] w-[22px]" />}
              activeIcon={<Home fill="currentColor" className="h-[22px] w-[22px]" />}
            />
            <NavItem
              label="Markets"
              active={activeTab === "catalog"}
              onClick={() => { setMarketsView("markets"); setActiveTab("catalog"); }}
              icon={<Compass className="h-[22px] w-[22px]" />}
              activeIcon={<Compass fill="currentColor" className="h-[22px] w-[22px]" />}
            />

            {/* Positions — raised floating action. The dock shows this
                account's open and settled poll positions; the Markets tab
                stays one tap away beside it. */}
            <div className="flex flex-col items-center">
              <button
                type="button"
                onClick={() => { setMarketsView("positions"); setActiveTab("catalog"); }}
                aria-label="Positions"
                aria-current={activeTab === "catalog" && marketsView === "positions" ? "page" : undefined}
                className={`-mt-7 mb-0.5 h-12 w-12 place-items-center rounded-full bg-[var(--theme-card-bg)]/40 backdrop-blur-[20px] backdrop-saturate-[180%] grid border active:scale-90 transition-all duration-200 ${activeTab === "catalog" && marketsView === "positions" ? "border-[var(--theme-primary)] text-[var(--theme-primary)]" : "border-[var(--theme-card-border)] text-[var(--theme-text)] opacity-70"}`}
              >
                {siteConfig?.logoUrl?.trim() ? (
                  <BrandLogo siteConfig={siteConfig} className="h-7 w-7 flex items-center justify-center shrink-0 [&>img]:rounded-lg" />
                ) : (
                  <Zap fill="currentColor" className="h-6 w-6" />
                )}
              </button>
              <span className={`text-[10px] font-sans font-semibold leading-none transition-colors ${activeTab === "catalog" && marketsView === "positions" ? "text-[var(--theme-primary)]" : "text-[var(--theme-text)] opacity-60"}`}>Positions</span>
              <NavDot active={activeTab === "catalog" && marketsView === "positions"} />
            </div>

            <NavItem
              label="Tasks"
              active={activeTab === "vip"}
              onClick={() => setActiveTab("vip")}
              icon={<Trophy className="h-[22px] w-[22px]" />}
              activeIcon={<Trophy fill="currentColor" className="h-[22px] w-[22px]" />}
            />
            <NavItem
              label="Profile"
              active={activeTab === "profile"}
              onClick={() => setActiveTab("profile")}
              icon={<User className="h-[22px] w-[22px]" />}
              activeIcon={<User fill="currentColor" className="h-[22px] w-[22px]" />}
            />
          </nav>
        </div>
        <CheckinHost
          welcomeBonus={welcomeBonusAmount > 0 && userProfile ? {
            key: `${userProfile.phone}:${welcomeBonusAmount}`,
            amount: welcomeBonusAmount,
            balance: Number(userProfile.points) || 0,
          } : null}
          onWelcomeConsumed={() => {
            if (userProfile?.phone) sessionStorage.removeItem(`pending_welcome_bonus_${userProfile.phone}`);
            setWelcomeBonusAmount(0);
          }}
        />
        <StreakSheet
          open={streakSheetOpen}
          onClose={() => setStreakSheetOpen(false)}
          streak={userProfile?.checkinStreak || 0}
          checkedInToday={userProfile?.lastCheckinDate === getTodayKey()}
          baseBonus={siteConfig?.checkinBaseBonus || 0}
          increment={siteConfig?.checkinIncrement || 0}
          createdAt={userProfile?.createdAt}
          phone={userProfile?.phone}
          lastCheckinDate={userProfile?.lastCheckinDate}
          claimedDays={null}
          claimedLedger={null}
          runStartDay={1}
        />

      </div>
    </div>
      )}
      </ThemeProvider>
    </CurrencyProvider>
  );
}
