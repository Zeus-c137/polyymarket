import React, { useState, useEffect, useMemo } from "react";
import {
  Search,
  Loader2,
  Plus,
  Wallet,
  TrendingUp,
  CalendarCheck,
  BadgeCheck,
  Gift,
  Link2,
  Trophy,
  SlidersHorizontal,
  Bell,
  type LucideIcon
} from "lucide-react";
import { useCurrency } from "../currency";
import {
  asMetadataRecord,
  canonicalTypeOf,
  getTransactionDisplayMeta,
  isPositiveTransaction,
  getWithdrawalDisplayAmounts
} from "@/src/utils/transactionMeta";
import { fixGitHubImageUrl } from "@/src/utils/imageUtils";
import { buildRadialSlices, FILTER_TO_RADIAL_KEYS } from "../utils/radialFlow";
import RadialFlowChart, { RadialFlowChartSkeleton } from "./RadialFlowChart";

interface Props {
  phone: string;
  siteConfig?: any;
  initialFilter?: string;
  onBack?: () => void;
}

const HISTORY_TABS = [
  { id: "all", label: "All" },
  { id: "deposit", label: "Recharge" },
  { id: "withdraw", label: "Withdraw" },
  { id: "polls", label: "Polls" },
  { id: "referral", label: "Referral income" },
  { id: "checkin", label: "Daily check-in" },
  { id: "voucher", label: "Gift Code" }
];

const ICON_BY_CANON: Record<string, LucideIcon> = {
  deposit: Plus,
  withdrawal: Wallet,
  poll_stake: TrendingUp,
  poll_payout: Trophy,
  daily_checkin_bonus: CalendarCheck,
  registration_bonus: BadgeCheck,
  gift_code: Gift,
  referral_signup_bonus: Link2,
  referral_level_income: Link2,
  poll_refund: Wallet,
  admin_adjustment: SlidersHorizontal
};

// Browsers can only render URL-like sources. Legacy ledger rows carry
// Tailwind gradient keys (e.g. "from-blue-600 ...") as product images —
// those must fall back to the bundled icon instead of a broken <img>.
const isUrlLike = (v: unknown) => {
  const s = String(v || "")
    .trim()
    .toLowerCase();
  return (
    s.startsWith("http://") ||
    s.startsWith("https://") ||
    s.startsWith("data:") ||
    s.startsWith("/") ||
    s.startsWith("blob:")
  );
};

const firstRenderableImage = (...candidates: unknown[]) => {
  for (const candidate of candidates) {
    const image = fixGitHubImageUrl(String(candidate || "").trim());
    if (isUrlLike(image)) return image;
  }
  return "";
};

export default function TransactionHistoryView({ phone, siteConfig, initialFilter = "all", onBack }: Props) {
  const { formatCurrency, exchangeRate } = useCurrency();
  const [transactions, setTransactions] = useState<any[]>([]);
  const [txLoading, setTxLoading] = useState(true);
  const [historyFilter, setHistoryFilter] = useState<string>(initialFilter);
  const [search, setSearch] = useState("");

  const fetchTxHistory = async () => {
    setTxLoading(true);
    try {
      const res = await fetch(`/api/profile/transactions/${phone}`);
      if (res.ok) {
        const data = await res.json();
        setTransactions(data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setTxLoading(false);
    }
  };

  useEffect(() => {
    fetchTxHistory();
  }, [phone]);

  const filtered = useMemo(
    () =>
      transactions.filter((tx) => {
        const canon = canonicalTypeOf(tx.type, tx.metadata) as string;
        const matchesFilter =
          historyFilter === "all"
            ? true
            : historyFilter === "deposit"
              ? canon === "deposit"
              : historyFilter === "withdraw"
                ? canon === "withdrawal"
                : historyFilter === "polls"
                  ? canon === "poll_stake" || canon === "poll_payout" || canon === "poll_refund"
                  : historyFilter === "checkin"
                    ? canon === "daily_checkin_bonus"
                    : historyFilter === "voucher"
                      ? canon === "gift_code"
                      : historyFilter === "referral"
                        ? canon === "referral_signup_bonus" || canon === "referral_level_income"
                        : historyFilter === "referral_bonus"
                          ? canon === "referral_signup_bonus"
                          : historyFilter === "referral_level"
                            ? canon === "referral_level_income"
                            : historyFilter === "registration_bonus"
                              ? canon === "registration_bonus"
                              : true;
        if (!matchesFilter) return false;
        if (search) {
          const q = search.toLowerCase();
          const meta = getTransactionDisplayMeta(tx.type, tx.metadata);
          return (
            canon.includes(q) ||
            (tx.status || "").toLowerCase().includes(q) ||
            String(tx.amount).includes(q) ||
            meta.label.toLowerCase().includes(q) ||
            (meta.isReferralLevel && String(meta.level).includes(q))
          );
        }
        return true;
      }),
    [transactions, search, historyFilter]
  );

  const getMeta = (type: string, metadata?: any) => {
    const disp = getTransactionDisplayMeta(type, metadata);
    const canon = canonicalTypeOf(type, metadata) as string;
    return {
      label: disp.label,
      icon: ICON_BY_CANON[canon] ?? Bell,
      card: "border-0 bg-transparent",
      canon,
      isReferralLevel: disp.isReferralLevel,
      level: disp.level
    };
  };

  const selectedTab = HISTORY_TABS.find((tab) => tab.id === historyFilter);
  const selectedKeys = FILTER_TO_RADIAL_KEYS[historyFilter] || [];
  const selectedLabel = selectedTab && selectedTab.id !== "all" ? selectedTab.label : undefined;

  return (
    <div className="w-full flex-1 min-h-0 overflow-y-auto overscroll-contain scrollbar-none bg-[var(--theme-card-bg)]/40 backdrop-blur-[20px] backdrop-saturate-[180%] border-0 rounded-none p-0">
      <div className="flex items-center justify-center py-4">
        <h1 className="text-[13px] font-display font-bold tracking-wide text-[var(--theme-text)]">
          Transaction History
        </h1>
        <p className="sr-only">Your ledger — newest first</p>
      </div>

      <div className="space-y-3 px-1 py-2 bg-transparent">
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--theme-text)] opacity-40" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search type, product or amount…"
            className="w-full pl-9 pr-3 py-2.5 rounded-full bg-[var(--theme-card-bg)]/90 backdrop-blur-xl border border-[var(--theme-card-border)] text-xs font-sans font-medium text-[var(--theme-text)] placeholder:text-[var(--theme-text)]/40 outline-none focus:border-[var(--theme-primary)]"
          />
        </div>
        <div className="flex gap-1 overflow-x-auto scrollbar-none pb-1 -mx-1 px-1 border-b border-[var(--theme-card-border)]">
          {HISTORY_TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setHistoryFilter(tab.id)}
              className={`px-3 py-2 relative text-[11px] tracking-wide shrink-0 transition-[transform,color] duration-150 active:scale-[0.97] cursor-pointer ${historyFilter === tab.id ? "font-semibold text-[var(--theme-text)]" : "font-medium text-[var(--theme-text)] opacity-55 hover:opacity-100"}`}
            >
              {tab.label}
              {historyFilter === tab.id && (
                <span className="absolute bottom-0 left-2 right-2 h-[2.5px] bg-[var(--theme-primary)] rounded-full" />
              )}
            </button>
          ))}
        </div>
      </div>

      {txLoading ? (
        <div className="px-1 pt-1">
          <RadialFlowChartSkeleton />
        </div>
      ) : transactions.length > 0 ? (
        <div className="px-1 pt-1">
          <RadialFlowChart
            slices={buildRadialSlices(transactions)}
            formatCurrency={formatCurrency}
            selectedKeys={selectedKeys}
            selectedLabel={selectedLabel}
          />
        </div>
      ) : null}

      <div className="flex justify-center py-2">
        <span className="text-[10px] font-sans font-medium tracking-wide opacity-40">
          {filtered.length} {filtered.length === 1 ? "transaction" : "transactions"}
        </span>
      </div>

      <div className="space-y-2 px-1 pb-8 scrollbar-none">
        {txLoading ? (
          <div className="bg-transparent border border-white/10 rounded-[20px] p-10 flex flex-col items-center gap-2 backdrop-blur-[0px]">
            <Loader2 className="w-5 h-5 animate-spin text-[var(--theme-primary)]" />
            <span className="text-xs font-sans font-medium text-[var(--theme-text)] opacity-60">Syncing ledger…</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-14 text-center">
            <Bell className="w-9 h-9 text-[var(--theme-text)] opacity-35 mx-auto mb-3" aria-hidden="true" />
            <p className="text-xs font-sans font-semibold tracking-wide text-[var(--theme-text)]">No transactions</p>
            <p className="text-[11px] font-sans font-normal text-[var(--theme-text)] opacity-50 mt-1">
              Try a different filter or check back later.
            </p>
          </div>
        ) : (
          filtered.map((tx) => {
            const meta = getMeta(tx.type, tx.metadata);
            const isPositive = isPositiveTransaction(tx.type, tx.metadata);
            const { fee, payout } = getWithdrawalDisplayAmounts(tx);
            const amount = meta.canon === "withdrawal" ? payout : tx.amount || 0;
            const showFee = meta.canon === "withdrawal" && fee > 0;
            const level = meta.isReferralLevel ? meta.level : undefined;
            const txMetadata = asMetadataRecord(tx.metadata);

            const mappedImage = firstRenderableImage(txMetadata.sourceItemImage);
            const displayLabel = meta.label;
            const TransactionIcon = meta.icon;

            return (
              <div
                key={tx.id}
                className={`rounded-[20px] border-0 p-3.5 flex items-center gap-3 bg-transparent ${meta.card}`}
              >
                <div
                  className={`${mappedImage ? "w-12 h-12 rounded-2xl bg-white/5 p-1" : "w-11 h-11 rounded-2xl bg-[var(--theme-card-bg)]/60"} flex items-center justify-center shrink-0 overflow-hidden`}
                >
                  {mappedImage ? (
                    <img
                      src={mappedImage}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover rounded-xl"
                    />
                  ) : (
                    <TransactionIcon
                      className={`w-5 h-5 ${isPositive ? "text-[var(--theme-primary)]" : "text-[var(--theme-text)] opacity-70"}`}
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[12px] font-sans font-semibold tracking-tight text-[var(--theme-text)] leading-none">
                      {displayLabel}
                    </span>
                    {level != null && (
                      <span className="text-[10px] font-sans font-semibold px-1.5 py-0.5 rounded-full bg-[var(--theme-primary)]/12 text-[var(--theme-primary)] border border-[var(--theme-primary)]/15">
                        L{level}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-sans font-normal text-[var(--theme-text)] opacity-50 truncate mt-1 leading-none">
                    {new Date(tx.createdAt || tx.timestamp || Date.now()).toLocaleDateString()} •{" "}
                    {new Date(tx.createdAt || tx.timestamp || Date.now()).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit"
                    })}{" "}
                    {tx.operator ? `• ${tx.operator}` : ""}
                  </p>
                  {showFee && (
                    <p className="text-[11px] font-sans font-normal text-[var(--theme-text)] opacity-45 mt-0.5">
                      Fee {formatCurrency(fee)} • Payout {formatCurrency(payout)}
                    </p>
                  )}
                </div>
                <div className="text-right shrink-0 flex flex-col justify-center">
                  <p
                    className={`text-[13px] font-display font-bold tracking-tight leading-none ${isPositive ? "text-[var(--theme-text)]" : "text-[var(--theme-text)]"}`}
                  >
                    {isPositive ? "" : "-"} {formatCurrency(amount)}
                  </p>
                  {siteConfig?.usdtRate &&
                    (tx.operator === "USDT" ||
                      String(tx.usdtAddress || "").startsWith("T") ||
                      String(tx.phone || "").startsWith("T")) && (
                      <p className="text-[10px] font-sans font-medium text-[var(--theme-primary)] mt-1">
                        ≈ ${(amount / (Number(siteConfig.usdtRate) || exchangeRate)).toFixed(2)}
                      </p>
                    )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
