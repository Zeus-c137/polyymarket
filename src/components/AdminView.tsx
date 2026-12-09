/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from "react";
import {
  Coins,
  CheckCircle2,
  X,
  AlertCircle,
  Plus,
  Trash2,
  Lock,
  Unlock,
  RefreshCw,
  Search,
  Key,
  Filter,
  LayoutDashboard,
  MoreVertical,
  Edit,
  ChevronRight,
  ChevronLeft,
  Loader,
  Save,
  Loader2,
  Eye,
  EyeOff,
  Copy,
  Gift,
  Folder,
  Calendar,
  Clock,
  Sparkles,
  Check,
  ChevronDown,
  MoreHorizontal
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle
} from "@ui-sdk/react/alert-dialog";
import { Button } from "@ui-sdk/react/button";
import { Checkbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle
} from "@ui-sdk/react/dialog";
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field";
import { FileInput, FileInputTrigger } from "@ui-sdk/react/file-input";
import { Input } from "@ui-sdk/react/input";
import { Menu, MenuContent, MenuItem, MenuItemIcon, MenuSeparator, MenuTrigger } from "@ui-sdk/react/menu";
import {
  Pagination,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationList,
  PaginationNext,
  PaginationPrevious
} from "@ui-sdk/react/pagination";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectTrigger,
  SelectValue
} from "@ui-sdk/react/select";
import { Separator } from "@ui-sdk/react/separator";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { Textarea } from "@ui-sdk/react/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-sdk/react/tooltip";
import { motion, AnimatePresence } from "motion/react";
import { toast } from "sonner";
import { useCurrency } from "../currency";
import { UserProfile } from "../types";
import AdminChatDesk from "./AdminChatDesk";
import AdminOverview from "./admin/AdminOverview";
import AdminSidebarNav from "./admin/AdminSidebarNav";
import AdminMarkets from "./admin/polls/AdminMarkets";
import Breadcrumbs from "./admin/polls/Breadcrumbs";
import { BrandLogo } from "./BrandLogo";
import { useTheme } from "../context/ThemeContext";
import { HUT12_PRESETS, HUT12_PRESET_OPTIONS } from "../utils/themeTokens";
import { migrateCardStyle, migratePreset, sanitizeSiteConfig } from "../utils/themeTokens";
import { fixGitHubImageUrl } from "../utils/imageUtils";
import { canonicalTypeOf, asMetadataRecord } from "../utils/transactionMeta";

function isSettledTransaction(transaction: any): boolean {
  const status = String(transaction?.status || "").toUpperCase();
  return status === "SUCCESSFUL" || status === "COMPLETED" || status === "APPROVED";
}

function getTimeLeft(expiryDate: string): string {
  const difference = new Date(expiryDate).getTime() - Date.now();
  if (difference <= 0) return "Expired";
  const days = Math.floor(difference / (1000 * 60 * 60 * 24));
  const hours = Math.floor((difference / (1000 * 60 * 60)) % 24);
  const minutes = Math.floor((difference / 1000 / 60) % 60);
  const seconds = Math.floor((difference / 1000) % 60);
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0 || days > 0) parts.push(`${hours}h`);
  parts.push(`${minutes}m`);
  parts.push(`${seconds}s`);
  return parts.join(" ");
}

function GiftCountdown({ expiryDate }: { expiryDate: string }) {
  const timeLeft = getTimeLeft(expiryDate);
  const isExpired = timeLeft === "Expired";
  return (
    <span className={`font-mono text-xs ${isExpired ? "text-rose-500 font-semibold" : "text-blue-400 font-semibold"}`}>
      {timeLeft}
    </span>
  );
}

const adminDialogBackdropClass = "fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm";
const adminDialogContentClass =
  "fixed left-1/2 top-1/2 z-[101] max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-0 text-[var(--theme-text)] shadow-2xl outline-none";
const adminTabClass =
  "shrink-0 cursor-pointer border-b-2 border-transparent pb-3 text-sm font-bold text-[var(--theme-text)] opacity-60 outline-none transition-all hover:opacity-100 data-[selected]:border-[var(--theme-primary)] data-[selected]:opacity-100";
const adminFieldLabelClass =
  "block text-[11px] font-sans font-semibold uppercase tracking-wide text-[var(--theme-text)] opacity-60";
const adminInputClass =
  "w-full rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] px-3.5 py-2.5 text-sm text-[var(--theme-text)] outline-none transition-colors focus:border-[var(--theme-primary)]";
const adminSelectTriggerClass =
  "flex h-8 items-center gap-1 rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] px-2.5 text-xs font-bold text-[var(--theme-text)] outline-none data-[open]:border-[var(--theme-primary)]";
const adminSelectContentClass =
  "z-[120] min-w-[10rem] rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-1 text-[var(--theme-text)] shadow-xl";
const adminSelectItemClass =
  "flex cursor-default items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold outline-none data-[highlighted]:bg-[var(--theme-bg)] data-[selected]:text-[var(--theme-primary)]";
const adminMenuContentClass =
  "z-[120] min-w-[11rem] rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-1 text-[var(--theme-text)] shadow-xl";
const adminMenuItemClass =
  "flex cursor-default items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold outline-none data-[highlighted]:bg-[var(--theme-bg)]";
const adminIconButtonClass =
  "grid h-7 w-7 place-items-center rounded-lg border border-[var(--theme-card-border)] text-[var(--theme-text)] transition hover:border-[var(--theme-primary)] disabled:opacity-50";

const TX_STATUS_OPTIONS = [
  { value: "ALL", label: "All Status" },
  { value: "PENDING", label: "Pending" },
  { value: "SUCCESSFUL", label: "Successful" },
  { value: "FAILED", label: "Failed" }
];
const TX_TYPE_OPTIONS = [
  { value: "ALL", label: "All Types" },
  { value: "deposit", label: "Deposit (Account Credit)" },
  { value: "withdrawal", label: "Withdrawal" },
  { value: "polls", label: "Poll stake / payout / refund" },
  { value: "admin_adjustment", label: "Admin Adjustment" }
];
const TX_MODE_OPTIONS = [
  { value: "ALL", label: "All Modes" },
  { value: "automatic", label: "Automated" },
  { value: "manual", label: "Manual" },
  { value: "admin", label: "Admin" }
];
const ANN_CATEGORY_OPTIONS = [
  { value: "announcement", label: "Announcement (Alerts)" },
  { value: "news", label: "News (Dashboard Carousel)" }
];

export default function AdminView() {
  // Admin always works in UGX: every amount edited here is stored and
  // settled in UGX, so the labels must not follow the display currency.
  const { formatCurrency, currency } = useCurrency(undefined, undefined, { forceUgx: true });
  const isActivateRoute =
    window.location.pathname === "/admin/access/activate" || window.location.hash.startsWith("#/admin/access/activate");
  const [seedStatus, setSeedStatus] = useState<"pending" | "success" | "error">("pending");
  const [seedMessage, setSeedMessage] = useState("Activating admin account...");
  const [seedError, setSeedError] = useState("");
  const [activatedAdminInfo, setActivatedAdminInfo] = useState<{ username?: string; phone?: string }>({});
  // The activate route POSTs on mount; StrictMode double-invokes effects in
  // dev, so guard against firing the seed request twice.
  const seedFiredRef = useRef(false);

  const [isAdminLoggedIn, setIsAdminLoggedIn] = useState(false);
  const [uploadingField, setUploadingField] = useState<"logoUrl" | "authBgImage" | "dashboardBgImage" | null>(null);

  useEffect(() => {
    if (!isActivateRoute) return;
    if (seedFiredRef.current) return;
    seedFiredRef.current = true;

    const triggerSeed = async () => {
      try {
        const res = await fetch("/api/admin/access/activate", {
          method: "POST",
          headers: { "Content-Type": "application/json" }
        });
        const data = await res.json();
        if (res.ok) {
          setSeedStatus("success");
          setSeedMessage("Admin account successfully activated.");
          setActivatedAdminInfo({ username: data.username, phone: data.phone });
          toast.success("Activation successful!");
        } else {
          setSeedStatus("error");
          setSeedError(data.error || "Seeding failed.");
          toast.error(data.error || "Activation failed.");
        }
      } catch (err: any) {
        setSeedStatus("error");
        setSeedError(err.message || "Internal network error.");
        toast.error("Internal network error.");
      }
    };

    triggerSeed();
  }, [isActivateRoute]);

  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Admin tabs
  type AdminTab = "home" | "markets" | "users" | "transactions" | "announcements" | "chat" | "config" | "profile" | "giftcodes";
  // Derive the tab from the URL so a direct load of #/admin/polls/... opens that
  // page immediately. Previously the tab started at "home" and only hashchange
  // updated it, so the first navigation of a session (and any same-hash click)
  // changed the URL without changing the UI.
  const adminTabFromHash = (hash: string): AdminTab => {
    const path = hash.replace(/^#/, "") || "/admin";
    if (path.startsWith("/admin/polls")) return "markets";
    if (path.startsWith("/admin/users")) return "users";
    if (path.startsWith("/admin/transactions")) return "transactions";
    if (path.startsWith("/admin/announcements")) return "announcements";
    if (path.startsWith("/admin/chat")) return "chat";
    if (path.startsWith("/admin/config")) return "config";
    if (path.startsWith("/admin/profile")) return "profile";
    if (path.startsWith("/admin/giftcodes")) return "giftcodes";
    return "home";
  };
  const [activeAdminTab, setActiveAdminTab] = useState<AdminTab>(() => adminTabFromHash(window.location.hash));
  const [pollHash, setPollHash] = useState(() => window.location.hash);

  useEffect(() => {
    const onHash = () => {
      setPollHash(window.location.hash);
      setActiveAdminTab(adminTabFromHash(window.location.hash));
    };
    // Run once on mount: the URL may already point deeper than #/admin.
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // Data layers
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [transactionsList, setTransactionsList] = useState<any[]>([]);
  const [announcements, setAnnouncements] = useState<any[]>([]);

  // Site Config state
  const [siteConfig, setSiteConfig] = useState<any>({
    adminPhone: "",
    adminPass: "",
    adminUsername: "",
    whatsappLink: "",
    telegramLink: ""
  });

  // Filtering & Search
  const [userSearchText, setUserSearchText] = useState("");
  const [txFilterStatus, setTxFilterStatus] = useState<string>("ALL");
  const [txSearchText, setTxSearchText] = useState<string>("");
  const [txFilterType, setTxFilterType] = useState<string>("ALL");
  const [txFilterMode, setTxFilterMode] = useState<string>("ALL");

  // Pagination states
  const [usersPage, setUsersPage] = useState(1);
  const [txPage, setTxPage] = useState(1);
  const ITEMS_PER_PAGE = 10;

  // Modals & Confirmations
  const [confirmDialog, setConfirmDialog] = useState<{ title: string; message: string; onConfirm: () => void } | null>(
    null
  );

  // User management modals
  const [userToOverride, setUserToOverride] = useState<UserProfile | null>(null);
  const [newOverridePassword, setNewOverridePassword] = useState("");
  const [userToAdjust, setUserToAdjust] = useState<UserProfile | null>(null);
  const [adjustDirection, setAdjustDirection] = useState<"credit" | "debit">("credit");
  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjustReason, setAdjustReason] = useState("");

  // Gift code management
  const [giftCodesList, setGiftCodesList] = useState<any[]>([]);
  const [newGiftCode, setNewGiftCode] = useState("");
  const [newGiftCodeAmount, setNewGiftCodeAmount] = useState<number>(5000);
  const [newGiftCodeMax, setNewGiftCodeMax] = useState<number>(100);
  const [newGiftCodeExpiryDateTime, setNewGiftCodeExpiryDateTime] = useState(() => {
    const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 16);
  });
  const [isCreateGiftModalOpen, setIsCreateGiftModalOpen] = useState(false);
  const [selectedGiftCode, setSelectedGiftCode] = useState<any | null>(null);
  const [isDeleteGiftConfirmOpen, setIsDeleteGiftConfirmOpen] = useState(false);
  const [isCreatingGiftCode, setIsCreatingGiftCode] = useState(false);
  const [isDeletingGiftCode, setIsDeletingGiftCode] = useState(false);

  // Announcements Form
  const [isCreatingAnnx, setIsCreatingAnnx] = useState(false);
  const [annTitle, setAnnTitle] = useState("");
  const [annMessage, setAnnMessage] = useState("");
  const [annLink, setAnnLink] = useState("");
  const [annCategory, setAnnCategory] = useState("announcement");
  const [annImageUrl, setAnnImageUrl] = useState("");
  const [annTag, setAnnTag] = useState("");
  const [editingAnnx, setEditingAnnx] = useState<any | null>(null);
  const [annSubTab, setAnnSubTab] = useState("announcements");
  const [annAlertUsers, setAnnAlertUsers] = useState(false);
  const [configSubTab, setConfigSubTab] = useState<
    "brand" | "theme" | "rewards" | "referral" | "gateways" | "giftcodes" | "checkin"
  >("brand");
  const { updateLocalThemeConfig } = useTheme();

  const currentWithdrawMode: "automatic" | "manual" = siteConfig?.allowAutoWithdraw === false ? "manual" : "automatic";

  const fetchAllAdminData = async () => {
    const ctrl = new AbortController();
    const signal = ctrl.signal;
    try {
      setIsLoading(true);
      const [usersRes, txRes, annRes, confRes, gcRes] = await Promise.all([
        fetch("/api/admin/users", { signal }),
        fetch("/api/admin/transactions", { signal }),
        fetch("/api/admin/announcements", { signal }),
        fetch("/api/admin/config", { signal }),
        fetch(`/api/admin/gift_codes`, { signal })
      ]);
      if (signal.aborted) return;
      if (usersRes.ok) {
        let users: UserProfile[] = await usersRes.json();
        const adminPh = siteConfig?.adminPhone || "admin";
        users = users.filter((u) => u.phone !== adminPh);
        setUsersList(users);
      }
      if (txRes.ok) setTransactionsList(await txRes.json());
      if (annRes.ok) setAnnouncements(await annRes.json());
      if (confRes.ok) setSiteConfig(await confRes.json());
      if (gcRes.ok) setGiftCodesList(await gcRes.json());
    } catch (err: unknown) {
      if ((err as Error)?.name === "AbortError") return;
      toast.error("Failed loading admin states");
    } finally {
      if (!signal.aborted) setIsLoading(false);
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{9,10}$/.test(phone.trim())) {
      const message = "Phone number must be 9 or 10 digits.";
      toast.error(message);
      return;
    }
    if (!password || password.length > 128) {
      const message = "Enter a valid admin password.";
      toast.error(message);
      return;
    }
    try {
      setIsLoggingIn(true);
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phone.trim(), password })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success("Authenticated successfully");
        setIsAdminLoggedIn(true);
        localStorage.removeItem("session_phone");
        fetchAllAdminData();
      } else {
        const message = data.error || "Admin phone number or password is incorrect.";
        toast.error(message);
      }
    } catch (err: any) {
      const message = err?.message || "Admin sign-in is temporarily unavailable.";
      toast.error(message);
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleAdminLogout = () => {
    setIsAdminLoggedIn(false);
    localStorage.removeItem("admin_active");
    localStorage.removeItem("hut8_admin_active");
    fetch("/api/admin/logout", { method: "POST" }).catch(() => undefined);
    toast.info("Logged out of Admin Console");
  };

  const handleSaveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle || !annMessage) return;
    try {
      setIsLoading(true);
      const url = editingAnnx ? `/api/admin/announcements/${editingAnnx.id}` : "/api/admin/announcements";
      const method = editingAnnx ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: annTitle,
          message: annMessage,
          readMoreLink: annLink,
          category: annCategory,
          imageUrl: annImageUrl,
          tag: annTag,
          alertUsers: annCategory === "news" ? annAlertUsers : true
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      toast.success(editingAnnx ? "Announcement updated." : "Announcement published.");
      setIsCreatingAnnx(false);
      setEditingAnnx(null);
      setAnnTitle("");
      setAnnMessage("");
      setAnnLink("");
      setAnnCategory("announcement");
      setAnnImageUrl("");
      setAnnTag("");
      fetchAllAdminData();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    setConfirmDialog({
      title: "Delete Announcement",
      message: "Are you sure you want to delete this announcement?",
      onConfirm: async () => {
        try {
          setIsLoading(true);
          const res = await fetch(`/api/admin/announcements/${id}`, { method: "DELETE" });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error);

          toast.success("Announcement deleted.");
          fetchAllAdminData();
        } catch (err: any) {
          toast.error(err.message);
        } finally {
          setIsLoading(false);
          setConfirmDialog(null);
        }
      }
    });
  };

  const handleCreateGiftCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGiftCode.trim()) {
      toast.error("Please enter a gift code name");
      return;
    }
    if (!newGiftCodeExpiryDateTime) {
      toast.error("Please select an expiry date and time");
      return;
    }
    try {
      setIsCreatingGiftCode(true);
      const calculatedExpiry = new Date(newGiftCodeExpiryDateTime).toISOString();

      const res = await fetch("/api/admin/gift_codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: newGiftCode.toUpperCase().trim(),
          amount: newGiftCodeAmount,
          maxRedemptions: newGiftCodeMax,
          expiryDate: calculatedExpiry
        })
      });
      if (res.ok) {
        toast.success("Gift code created successfully");
        setNewGiftCode("");
        setIsCreateGiftModalOpen(false);
        fetchAllAdminData();
      } else {
        const data = await res.json();
        toast.error(data.error || "Failed to create gift code");
      }
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setIsCreatingGiftCode(false);
    }
  };

  const handleDeleteGiftCode = async (codeId: string) => {
    try {
      setIsDeletingGiftCode(true);
      const res = await fetch(`/api/admin/gift_codes/${codeId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" }
      });
      if (res.ok) {
        toast.success("Gift code deleted successfully");
        setSelectedGiftCode(null);
        setIsDeleteGiftConfirmOpen(false);
        fetchAllAdminData();
      } else {
        const data = await res.json();
        toast.error(data.error || "Failed to delete gift code");
      }
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setIsDeletingGiftCode(false);
    }
  };

  const uploadSiteImage = async (
    file: File,
    kind: "logo" | "authbg" | "dashboardbg",
    field: "logoUrl" | "authBgImage" | "dashboardBgImage",
    label: string
  ) => {
    const allowed =
      kind === "logo"
        ? ["image/png", "image/jpeg", "image/webp", "image/svg+xml"]
        : ["image/png", "image/jpeg", "image/webp"];
    if (!allowed.includes(file.type)) {
      toast.error(
        kind === "logo" ? "Only PNG, JPG, WebP or SVG images are allowed." : "Only PNG, JPG or WebP images are allowed."
      );
      return;
    }
    const maxBytes = kind === "logo" ? 2 * 1024 * 1024 : 4 * 1024 * 1024;
    if (file.size > maxBytes) {
      toast.error(`Image must be smaller than ${maxBytes / (1024 * 1024)} MB.`);
      return;
    }
    setUploadingField(field);
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Could not read file."));
        reader.readAsDataURL(file);
      });
      const res = await fetch("/api/admin/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, data })
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Upload failed.");
      setSiteConfig({ ...siteConfig, [field]: body.url });
      toast.success(`${label} uploaded. Save configuration to apply it.`);
    } catch (err: any) {
      toast.error(err.message || "Upload failed.");
    } finally {
      setUploadingField(null);
    }
  };

  const handleSiteImageFiles =
    (kind: "logo" | "authbg" | "dashboardbg", field: "logoUrl" | "authBgImage" | "dashboardBgImage", label: string) =>
    (files: File[]) => {
      const file = files[0];
      if (file) void uploadSiteImage(file, kind, field, label);
    };

  const handleSaveSiteConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{9,10}$/.test(siteConfig.adminPhone)) {
      toast.error("Admin phone number must be 9 or 10 digits.");
      return;
    }
    const minimumDeposit =
      Number(siteConfig.minimumDeposit) > 0 ? Math.floor(Number(siteConfig.minimumDeposit)) : 20000;
    const maximumDeposit = Number(siteConfig.maximumDeposit) > 0 ? Math.floor(Number(siteConfig.maximumDeposit)) : 0;
    const minimumWithdrawal =
      Number(siteConfig.minimumWithdrawal) > 0 ? Math.floor(Number(siteConfig.minimumWithdrawal)) : 0;
    const maximumWithdrawal =
      Number(siteConfig.maximumWithdrawal) > 0 ? Math.floor(Number(siteConfig.maximumWithdrawal)) : 0;
    if (maximumDeposit > 0 && maximumDeposit < minimumDeposit) {
      toast.error("Maximum deposit cannot be lower than minimum deposit.");
      return;
    }
    if (maximumWithdrawal > 0 && maximumWithdrawal < minimumWithdrawal) {
      toast.error("Maximum withdrawal cannot be lower than minimum withdrawal.");
      return;
    }
    try {
      setIsLoading(true);
      const sanitized = sanitizeSiteConfig({ ...siteConfig, updatedAt: Date.now() });
      const payload = sanitized as any;
      const res = await fetch("/api/admin/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to save site configuration.");
      toast.success("Site configuration updated successfully");
      const saved = data.config || {
        ...payload,
        minimumDeposit,
        maximumDeposit,
        minimumWithdrawal,
        maximumWithdrawal
      };
      setSiteConfig(saved);
      updateLocalThemeConfig(saved);
      // Notify user tabs (same browser) to refetch siteConfig immediately — prevents 60s delay
      try {
        localStorage.setItem("siteConfigUpdatedAt", String(Date.now()));
        window.dispatchEvent(new Event("siteConfigUpdated"));
      } catch {}
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  // User Actions
  const handleOverrideUserPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userToOverride || !newOverridePassword.trim()) return;

    try {
      setIsLoading(true);
      const res = await fetch("/api/admin/users/override-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: userToOverride.phone,
          newPassword: newOverridePassword.trim()
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      toast.success(`Password updated for ${userToOverride.phone}`);
      setUserToOverride(null);
      setNewOverridePassword("");
      fetchAllAdminData();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleAdjustBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userToAdjust) return;
    const magnitude = Math.abs(Number(adjustAmount));
    if (!Number.isSafeInteger(magnitude) || magnitude <= 0) {
      toast.error("Enter a whole number amount greater than zero.");
      return;
    }
    const current = Number(userToAdjust.points) || 0;
    if (adjustDirection === "debit" && magnitude > current) {
      toast.error(`Debit exceeds the available balance of UGX ${current.toLocaleString()}.`);
      return;
    }
    const delta = adjustDirection === "debit" ? -magnitude : magnitude;
    try {
      setIsLoading(true);
      const res = await fetch("/api/admin/users/adjust-balance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: userToAdjust.phone,
          amount: delta,
          reason: adjustReason.trim()
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      toast.success(data.message);
      setUserToAdjust(null);
      setAdjustAmount("");
      setAdjustReason("");
      fetchAllAdminData();
    } catch (err: any) {
      toast.error(err.message || "Balance adjustment failed.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleToggleUserLock = async (u: any) => {
    const newLockStatus = !u.locked;

    setConfirmDialog({
      title: newLockStatus ? "Lock Account" : "Unlock Account",
      message: `Are you sure you want to ${newLockStatus ? "lock" : "unlock"} account ${u.phone}?`,
      onConfirm: async () => {
        try {
          setIsLoading(true);
          const res = await fetch("/api/admin/users/lock", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ phone: u.phone, locked: newLockStatus })
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error);

          toast.success(data.message);
          fetchAllAdminData();
        } catch (err: any) {
          toast.error(err.message);
        } finally {
          setIsLoading(false);
          setConfirmDialog(null);
        }
      }
    });
  };

  // Trans Actions
  const handleUpdateTxStatus = async (transId: string, targetStatus: "SUCCESSFUL" | "FAILED") => {
    try {
      setIsLoading(true);
      const res = await fetch("/api/admin/transactions/update-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transId, status: targetStatus })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      toast.success(`Transaction marked as ${targetStatus}`);
      fetchAllAdminData();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  // Pagination Logic
  const adminPh = siteConfig?.adminPhone || "admin";
  const filteredUsers = usersList.filter(
    (u) =>
      u.phone !== adminPh &&
      (u.phone.toLowerCase().includes(userSearchText.toLowerCase()) ||
        (u.username && u.username.toLowerCase().includes(userSearchText.toLowerCase())))
  );

  const paginatedUsers = filteredUsers.slice((usersPage - 1) * ITEMS_PER_PAGE, usersPage * ITEMS_PER_PAGE);
  const totalUsersPages = Math.ceil(filteredUsers.length / ITEMS_PER_PAGE);

  const filteredTransactions = transactionsList.filter((tx) => {
    const canon = canonicalTypeOf(tx.type, tx.metadata) as string;
    const isWithdraw = canon === "withdrawal";
    const isAccountDeposit = canon === "deposit";
    const isPoll = ["poll_stake", "poll_payout", "poll_refund"].includes(canon);
    const isAdjustment = canon === "admin_adjustment";

    // Keep poll ledger rows alongside deposits and withdrawals, with admin
    // adjustments visible for audit.
    if (!isWithdraw && !isAccountDeposit && !isPoll && !isAdjustment) return false;

    // 1. Status filter (normalized)
    if (txFilterStatus !== "ALL") {
      const st = (tx.status || "").toUpperCase();
      const isPending = st === "PENDING" || st === "PROCESSING";
      const isSuccess = st === "SUCCESSFUL" || st === "COMPLETED" || st === "APPROVED";
      const isFailed = st === "FAILED" || st === "REJECTED";

      if (txFilterStatus === "PENDING" && !isPending) return false;
      if (txFilterStatus === "SUCCESSFUL" && !isSuccess) return false;
      if (txFilterStatus === "FAILED" && !isFailed) return false;
    }

    // 2. Type filter
    if (txFilterType !== "ALL") {
      if (txFilterType === "withdrawal" && !isWithdraw) return false;
      if (txFilterType === "deposit" && !isAccountDeposit) return false;
      if (txFilterType === "polls" && !isPoll) return false;
      if (txFilterType === "admin_adjustment" && !isAdjustment) return false;
    }

    // 3. Mode filter
    if (txFilterMode !== "ALL") {
      const rawMode = String(tx.mode || "automatic").toLowerCase();
      const actualMode = rawMode === "manual" || rawMode === "admin" ? rawMode : "automatic";
      const requestedMode = txFilterMode.toLowerCase() === "auto" ? "automatic" : txFilterMode.toLowerCase();
      if (requestedMode !== actualMode) return false;
    }

    // 4. Search text filter
    if (txSearchText.trim()) {
      const searchLower = txSearchText.toLowerCase();
      const txIdMatch = tx.id?.toLowerCase().includes(searchLower);
      const phoneMatch =
        (tx.phone || "").toLowerCase().includes(searchLower) || (tx.userId || "").toLowerCase().includes(searchLower);
      const user = usersList.find((u) => u.phone === tx.userId);
      const usernameMatch = user?.username?.toLowerCase().includes(searchLower);

      if (!txIdMatch && !phoneMatch && !usernameMatch) {
        return false;
      }
    }

    return true;
  });
  const sortedTransactions = [...filteredTransactions].sort((a, b) => {
    const tA = new Date(a.timestamp || a.createdAt || a.date || 0).getTime();
    const tB = new Date(b.timestamp || b.createdAt || b.date || 0).getTime();
    return tB - tA; // Newest first
  });
  const paginatedTransactions = sortedTransactions.slice((txPage - 1) * ITEMS_PER_PAGE, txPage * ITEMS_PER_PAGE);
  const totalTxPages = Math.ceil(sortedTransactions.length / ITEMS_PER_PAGE);

  const renderPagination = (
    currentPage: number,
    totalPages: number,
    setPage: (p: number) => void,
    label = "Pagination"
  ) => {
    if (totalPages <= 1) return null;
    const safePage = Math.min(Math.max(1, currentPage), totalPages);
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] px-5 py-3">
        <span className="text-xs text-[var(--theme-text)] opacity-70">
          Page {safePage} of {totalPages}
        </span>
        <Pagination aria-label={label} pageCount={totalPages} page={safePage} onPageChange={(next) => setPage(next)}>
          <PaginationList className="flex items-center gap-1">
            {({ items }) => (
              <>
                <PaginationItem>
                  <PaginationPrevious
                    aria-label="Previous page"
                    className="grid h-7 w-7 place-items-center rounded-lg border border-[var(--theme-card-border)] text-[var(--theme-text)] transition hover:border-[var(--theme-primary)] data-[disabled]:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    <span className="sr-only">Previous</span>
                  </PaginationPrevious>
                </PaginationItem>
                {items.map((item) => (
                  <PaginationItem key={String(item)}>
                    {typeof item === "number" ? (
                      <PaginationLink
                        page={item}
                        className="grid h-7 min-w-7 place-items-center rounded-lg px-1.5 text-[11px] font-bold text-[var(--theme-text)] transition hover:border-[var(--theme-primary)] data-[current]:bg-[var(--theme-primary)] data-[current]:text-white"
                      />
                    ) : (
                      <PaginationEllipsis className="grid h-7 w-7 place-items-center text-[var(--theme-text)] opacity-60">
                        <MoreHorizontal className="h-3.5 w-3.5" />
                      </PaginationEllipsis>
                    )}
                  </PaginationItem>
                ))}
                <PaginationItem>
                  <PaginationNext
                    aria-label="Next page"
                    className="grid h-7 w-7 place-items-center rounded-lg border border-[var(--theme-card-border)] text-[var(--theme-text)] transition hover:border-[var(--theme-primary)] data-[disabled]:opacity-40"
                  >
                    <span className="sr-only">Next</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </PaginationNext>
                </PaginationItem>
              </>
            )}
          </PaginationList>
        </Pagination>
      </div>
    );
  };

  const renderAnnouncementsPanel = (kind: "announcements" | "news") => {
    const isNews = kind === "news";
    const visibleAnnouncements = announcements.filter((a) => (isNews ? a.category === "news" : a.category !== "news"));
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between py-2">
          <div>
            <h2 className="text-lg font-extrabold text-[var(--theme-text)]">
              {isNews ? "Home News Carousel" : "Global Announcements"}
            </h2>
            <p className="mt-1 text-sm text-[var(--theme-text)] opacity-70">
              {isNews
                ? "Create news items that appear in the dashboard slider."
                : "Create updates that broadcast to all users via Alerts."}
            </p>
          </div>
          <Button
            type="button"
            onClick={() => {
              setEditingAnnx(null);
              setAnnTitle("");
              setAnnMessage("");
              setAnnLink("");
              setAnnCategory(isNews ? "news" : "announcement");
              setAnnImageUrl("");
              setAnnTag("");
              setAnnAlertUsers(false);
              setIsCreatingAnnx(true);
            }}
            className="btn-3d-primary cursor-pointer px-5 py-2.5 text-xs font-black uppercase tracking-wider text-white transition-all active:translate-y-1"
          >
            {isNews ? "+ Add News" : "+ Add Announcement"}
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {visibleAnnouncements.map((ann) => (
            <div
              key={ann.id}
              className="relative rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-5 text-[var(--theme-text)] shadow-md transition-all"
            >
              <div className="mb-2 flex items-start justify-between">
                <span className="rounded border border-[var(--theme-primary)]/20 bg-[var(--theme-primary)]/10 px-2 py-0.5 font-mono text-[12px] font-bold uppercase text-[var(--theme-primary)]">
                  {ann.category}
                </span>
                <div className="flex gap-2.5">
                  <Tooltip>
                    <TooltipTrigger
                      aria-label={`Edit announcement ${ann.title}`}
                      onClick={() => {
                        setEditingAnnx(ann);
                        setAnnTitle(ann.title);
                        setAnnMessage(ann.message);
                        setAnnLink(ann.readMoreLink || ann.metadata?.link || "");
                        setAnnCategory(ann.category || "announcement");
                        setAnnImageUrl(ann.imageUrl || ann.metadata?.imageUrl || "");
                        setAnnTag(ann.tag || ann.metadata?.tag || "");
                        setAnnAlertUsers(!!(ann.metadata?.alertUsers ?? true));
                        setIsCreatingAnnx(true);
                      }}
                      className="cursor-pointer text-[var(--theme-text)] opacity-70 transition-colors hover:opacity-100"
                    >
                      <Edit className="h-4 w-4" />
                    </TooltipTrigger>
                    <TooltipContent className="z-[120]">Edit</TooltipContent>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger
                      aria-label={`Delete announcement ${ann.title}`}
                      onClick={() => void handleDeleteAnnouncement(ann.id)}
                      className="cursor-pointer text-rose-400 transition-colors hover:text-rose-300"
                    >
                      <X className="h-4 w-4" />
                    </TooltipTrigger>
                    <TooltipContent className="z-[120]">Delete</TooltipContent>
                  </Tooltip>
                </div>
              </div>
              <h3 className="mb-1 text-sm font-extrabold leading-snug text-[var(--theme-text)]">{ann.title}</h3>
              <p className="text-xs text-[var(--theme-text)] opacity-70 line-clamp-2">{ann.message}</p>
              <div className="mt-3 font-mono text-[12px] text-[var(--theme-text)] opacity-50">
                {new Date(ann.timestamp).toLocaleString()}
              </div>
            </div>
          ))}
          {visibleAnnouncements.length === 0 && (
            <div className="col-span-full py-10 text-center font-mono text-sm text-[var(--theme-text)] opacity-50">
              No {isNews ? "news items" : "global announcements"} currently published.
            </div>
          )}
        </div>
      </div>
    );
  };

  if (isActivateRoute) {
    return (
      <div className="min-h-screen bg-[var(--theme-bg)] text-[var(--theme-text)] font-[var(--theme-font-family)] flex flex-col items-center justify-center p-4 relative overflow-hidden transition-colors">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          className="w-full max-w-sm sm:max-w-md bg-[var(--theme-card-bg)] border border-[var(--theme-card-border)] rounded-[var(--theme-radius)] p-8 shadow-2xl z-10 relative overflow-hidden backdrop-blur-md text-center space-y-6"
        >
          <div className="flex items-center justify-center">
            {seedStatus === "pending" && (
              <div className="w-12 h-12 border-4 border-[var(--theme-primary)] border-t-transparent rounded-full animate-spin" />
            )}
            {seedStatus === "success" && (
              <div className="w-12 h-12 bg-emerald-500/15 border border-emerald-500/30 rounded-full flex items-center justify-center text-emerald-500 animate-pulse">
                <CheckCircle2 className="w-6 h-6" />
              </div>
            )}
            {seedStatus === "error" && (
              <div className="w-12 h-12 bg-rose-500/15 border border-rose-500/30 rounded-full flex items-center justify-center text-rose-500">
                <AlertCircle className="w-6 h-6" />
              </div>
            )}
          </div>

          <div className="space-y-3">
            <h1 className="text-xl font-display font-extrabold tracking-tight text-[var(--theme-text)]">
              {seedStatus === "pending" && "Activating Admin Account..."}
              {seedStatus === "success" && "Admin Account Activated"}
              {seedStatus === "error" && "Activation Locked"}
            </h1>

            <div className="space-y-1 py-2 bg-[var(--theme-bg)]/50 rounded-lg border border-[var(--theme-card-border)] p-3 text-left">
              <div className="flex justify-between items-center text-xs">
                <span className="opacity-60 font-medium">Username:</span>
                <span className="font-bold text-[var(--theme-text)]">
                  {activatedAdminInfo.username || siteConfig?.adminUsername || "admin"}
                </span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="opacity-60 font-medium">Phone:</span>
                <span className="font-bold text-[var(--theme-text)]">
                  {activatedAdminInfo.phone || siteConfig?.adminPhone || "075269320"}
                </span>
              </div>
            </div>

            {seedStatus === "pending" && (
              <div className="w-full bg-[var(--theme-bg)] rounded-full h-2 overflow-hidden border border-[var(--theme-card-border)] mt-4">
                <motion.div
                  className="bg-[var(--theme-primary)] h-full"
                  initial={{ width: "10%" }}
                  animate={{ width: "90%" }}
                  transition={{ duration: 2, repeat: Infinity, repeatType: "reverse" }}
                />
              </div>
            )}

            {seedStatus === "success" && (
              <div className="w-full bg-[var(--theme-bg)] rounded-full h-2 overflow-hidden border border-[var(--theme-card-border)] mt-4">
                <div className="bg-emerald-500 h-full w-full" />
              </div>
            )}

            <p className="text-xs text-[var(--theme-text)] opacity-70 leading-relaxed">
              {seedStatus === "pending" && seedMessage}
              {seedStatus === "success" && "Your admin account is ready. Click below to sign in."}
              {seedStatus === "error" && seedError}
            </p>
          </div>

          {(seedStatus === "success" || seedStatus === "error") && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="pt-2">
              <Button
                type="button"
                onClick={() => {
                  window.location.href = window.location.pathname.includes("/activate")
                    ? "/admin/access"
                    : "#/admin/access";
                }}
                className="btn-3d-primary flex w-full cursor-pointer items-center justify-center gap-2 py-3 text-xs font-bold uppercase tracking-wider text-white transition-all"
              >
                Sign In to Admin Console
              </Button>
            </motion.div>
          )}
        </motion.div>
      </div>
    );
  }

  if (!isAdminLoggedIn) {
    const authBg = fixGitHubImageUrl(siteConfig?.authBgImage);
    return (
      <div
        className="min-h-screen bg-[var(--theme-bg)] text-[var(--theme-text)] font-[var(--theme-font-family)] flex flex-col items-center justify-center p-4 relative overflow-hidden transition-colors"
        style={{
          backgroundImage: authBg
            ? `linear-gradient(to bottom, rgba(0,0,0,0.4), rgba(0,0,0,0.7)), url('${authBg}')`
            : undefined,
          backgroundSize: "cover",
          backgroundPosition: "center"
        }}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          className="w-full max-w-sm sm:max-w-md bg-[var(--theme-card-bg)]/40 backdrop-blur-[20px] backdrop-saturate-[180%] border border-white/10 rounded-[24px] p-8 shadow-2xl z-10 relative overflow-hidden"
        >
          <div className="text-center space-y-3 mb-6">
            <BrandLogo siteConfig={siteConfig} className="w-14 h-14 mx-auto block bg-transparent shadow-none" />
            <div>
              <h2 className="font-display font-bold text-2xl tracking-tight text-[var(--theme-text)]">
                {(siteConfig?.brandName || " ") + " Admin"}
              </h2>
              <p className="text-xs font-sans font-normal text-[var(--theme-text)] opacity-50 mt-1">
                Administrative access only
              </p>
            </div>
          </div>

          <form onSubmit={handleAdminLogin} className="space-y-4">
            <Field name="admin-phone">
              <FieldLabel className={adminFieldLabelClass}>Username / Phone</FieldLabel>
              <Input
                type="text"
                required
                autoComplete="username"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="input-frosted w-full select-text rounded-[14px] border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/60 px-4 py-2.5 font-sans text-sm font-medium text-[var(--theme-text)] outline-none backdrop-blur-xl transition-colors focus:border-[var(--theme-primary)]"
                placeholder="Enter identifier"
              />
            </Field>

            <Field name="admin-password">
              <FieldLabel className={adminFieldLabelClass}>Password</FieldLabel>
              <div className="relative">
                <Input
                  type={showLoginPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input-frosted w-full select-text rounded-[14px] border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/60 px-4 py-2.5 pr-10 font-sans text-sm font-medium text-[var(--theme-text)] outline-none backdrop-blur-xl transition-colors focus:border-[var(--theme-primary)]"
                  placeholder="••••••••"
                />
                <Button
                  type="button"
                  onClick={() => setShowLoginPassword(!showLoginPassword)}
                  aria-label={showLoginPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--theme-text)] opacity-40 transition-opacity hover:opacity-100"
                >
                  {showLoginPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </Button>
              </div>
            </Field>

            <Button
              type="submit"
              disabled={isLoggingIn}
              className="btn-3d-primary mt-2 flex w-full cursor-pointer select-none items-center justify-center gap-2 py-3 font-sans text-sm font-bold tracking-wide text-white transition-all disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isLoggingIn ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-white" />
                  <span>Signing In...</span>
                </>
              ) : (
                <span>Sign In</span>
              )}
            </Button>
          </form>
        </motion.div>
      </div>
    );
  }

  const NavContent = ({ dark = false }: { dark?: boolean }) => (
    <AdminSidebarNav activeTab={activeAdminTab} pollPath={pollHash} onLogout={handleAdminLogout} dark={dark} />
  );

  const pollPath = pollHash.replace(/^#/, "");
  const isPollDetail = /^\/admin\/polls\/[^/]+$/.test(pollPath);
  const pageTitle =
    activeAdminTab === "markets"
      ? isPollDetail
        ? "Poll details"
        : pollPath.endsWith("/new")
          ? "New poll"
          : pollPath.endsWith("/edit")
            ? "Edit poll"
            : pollPath.endsWith("/analytics")
              ? "Poll analytics"
              : pollPath.endsWith("/settings")
                ? "Poll settings"
                : "Poll markets"
      : activeAdminTab === "home"
        ? "Summary"
        : activeAdminTab === "users"
          ? "User Management"
          : activeAdminTab === "transactions"
            ? "Global Ledger"
            : activeAdminTab === "announcements"
              ? "Announcements"
              : activeAdminTab === "chat"
                ? "Support Chat Desk"
                : activeAdminTab === "config"
                  ? "Global Site Configuration"
                  : "Admin Profile";
  const crumbs =
    activeAdminTab === "markets"
      ? [
          { label: "Admin", href: "#/admin" },
          { label: "Polls", href: "#/admin/polls" },
          {
            label: isPollDetail
              ? "Poll details"
              : pollPath.endsWith("/new")
                ? "New poll"
                : pollPath.endsWith("/edit")
                  ? "Edit poll"
                  : pollPath.endsWith("/analytics")
                    ? "Analytics"
                    : pollPath.endsWith("/settings")
                      ? "Settings"
                      : "Polls"
          }
        ]
      : [{ label: "Admin", href: "#/admin" }, { label: pageTitle }];

  return (
    <div className="h-screen w-full bg-[var(--theme-bg)] text-[var(--theme-text)] font-[var(--theme-font-family)] flex z-10 overflow-hidden relative transition-colors">
      {/* Desktop Sidebar Navigation - Uses same background as canvas so main outlet acts as floating card */}
      <aside className="w-60 bg-[var(--theme-bg)] z-20 hidden md:flex flex-col shrink-0 transition-colors">
        <div className="h-14 flex items-center justify-start gap-2 pl-3.5 pr-4 shrink-0">
          <div className="w-7 h-7 rounded shrink-0 flex items-center justify-center">
            <BrandLogo siteConfig={siteConfig} className="w-7 h-7 mx-auto block" />
          </div>
          <span className="font-display font-bold text-xs text-[var(--theme-text)] tracking-tight truncate">
            {siteConfig?.brandName || ""} Admin
          </span>
        </div>
        <nav className="flex-1 flex flex-col px-2.5 py-4 space-y-1 overflow-y-auto w-full">
          <NavContent />
        </nav>
      </aside>

      {/* Main Content Area / Floating Card Outlet */}
      <main className="flex-1 flex flex-col overflow-hidden z-20 relative bg-[var(--theme-card-bg)] rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] m-2.5 md:m-3.5 md:ml-1 shadow-lg transition-colors">
        {/* Mobile Header / Top Nav */}
        <header className="h-16 flex items-center justify-between px-6 bg-transparent shrink-0">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              aria-label="Open admin navigation"
              className="p-1.5 text-[var(--theme-text)] opacity-80 hover:opacity-100 md:hidden"
              onClick={() => setIsMobileMenuOpen(true)}
            >
              <LayoutDashboard className="h-5 w-5" />
            </Button>
            <div className="min-w-0">
              <Breadcrumbs items={crumbs} />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Button
              type="button"
              onClick={() => void fetchAllAdminData()}
              className="btn-3d-secondary flex cursor-pointer items-center gap-2 px-3.5 py-1.5 text-xs font-bold outline-none md:text-sm"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </div>
        </header>

        {/* Mobile slide-over navigation menu */}
        <AnimatePresence>
          {isMobileMenuOpen && (
            <div className="fixed inset-0 z-50 flex md:hidden">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm"
                onClick={() => setIsMobileMenuOpen(false)}
              />
              <motion.div
                initial={{ x: "-100%" }}
                animate={{ x: 0 }}
                exit={{ x: "-100%" }}
                className="relative w-64 bg-slate-950 h-full shadow-2xl flex flex-col"
              >
                <div className="h-16 flex items-center justify-between px-4">
                  <div className="flex items-center gap-3">
                    <div className="w-6 h-6 flex items-center justify-center">
                      <BrandLogo siteConfig={siteConfig} className="w-6 h-6 mx-auto block" />
                    </div>
                    <span className="font-display font-medium text-slate-100 text-sm tracking-tight">
                      {siteConfig?.brandName || ""} Admin
                    </span>
                  </div>
                  <Button
                    type="button"
                    aria-label="Close admin navigation"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="p-1 text-slate-400"
                  >
                    <X className="h-5 w-5" />
                  </Button>
                </div>
                <nav className="flex-1 flex flex-col px-4 py-6 space-y-2 overflow-y-auto">
                  <NavContent dark />
                </nav>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        <div
          className={`flex-1 ${activeAdminTab === "chat" ? "overflow-hidden flex flex-col p-4" : "overflow-y-auto p-6 md:p-8 lg:p-10 pb-28"}`}
        >
          <div
            className={
              activeAdminTab === "chat" ? "flex-1 w-full overflow-hidden flex flex-col" : "max-w-6xl mx-auto space-y-6"
            }
          >
            {/* TAB: HOME */}
            {activeAdminTab === "home" && (
              <AdminOverview transactionsList={transactionsList} usersList={usersList} siteConfig={siteConfig} />
            )}

            {/* TAB: POLLS */}
            {activeAdminTab === "markets" && <AdminMarkets />}

            {activeAdminTab === "users" && (
              <div className="space-y-4 animate-in fade-in slide-in-from-bottom-2 duration-300">
                <div className="flex flex-col items-stretch justify-between gap-4 py-2 sm:flex-row sm:items-center">
                  <Field name="user-search" className="relative w-full sm:w-72">
                    <FieldLabel className="sr-only">Search users</FieldLabel>
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--theme-text)] opacity-50" />
                    <Input
                      type="text"
                      placeholder="Search phone or username..."
                      value={userSearchText}
                      onChange={(e) => {
                        setUserSearchText(e.target.value);
                        setUsersPage(1);
                      }}
                      className="w-full rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] py-2 pl-9 pr-4 text-sm text-[var(--theme-text)] outline-none transition-colors focus:border-[var(--theme-primary)]"
                    />
                  </Field>
                </div>

                <div className="theme-card overflow-hidden flex flex-col text-[var(--theme-text)] transition-all shadow-lg">
                  <div className="overflow-x-auto min-h-[400px]">
                    <table className="w-full text-left text-sm whitespace-nowrap">
                      <thead>
                        <tr className="bg-[var(--theme-bg)] border-b border-[var(--theme-card-border)]">
                          <th className="px-5 py-4 font-bold text-[var(--theme-text)] opacity-70">User / Phone</th>
                          <th className="px-5 py-4 font-bold text-[var(--theme-text)] opacity-70 text-center">
                            Joined At
                          </th>
                          <th className="px-5 py-4 font-bold text-[var(--theme-text)] opacity-70 text-center">
                            Invites
                          </th>
                          <th className="px-5 py-4 font-bold text-[var(--theme-text)] opacity-70 text-center">
                            Products
                          </th>
                          <th className="px-5 py-4 font-bold text-[var(--theme-text)] opacity-70 text-right">
                            Balance
                          </th>
                          <th className="px-5 py-4 font-bold text-[var(--theme-text)] opacity-70 text-right">
                            Lifetime deposits
                          </th>
                          <th className="px-5 py-4 font-bold text-[var(--theme-text)] opacity-70 text-right">
                            Withdraws
                          </th>
                          <th className="px-5 py-4 font-bold text-[var(--theme-text)] opacity-70 text-center">
                            Status
                          </th>
                          <th className="px-5 py-4 font-bold text-[var(--theme-text)] opacity-70 text-right">
                            Actions
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--theme-card-border)]/30">
                        {paginatedUsers.map((u) => {
                          const nodesCount = (u as any).activeNodesCount || 0;
                          const isLocked = !!(u as any).locked;
                          const successWithdrawals = transactionsList
                            .filter(
                              (tx) =>
                                tx.userId === u.phone &&
                                canonicalTypeOf(tx.type, tx.metadata) === "withdrawal" &&
                                isSettledTransaction(tx)
                            )
                            .reduce((sum, tx) => sum + (tx.amount || 0), 0);
                          return (
                            <tr
                              key={u.phone}
                              className={`hover:bg-[var(--theme-bg)]/50 transition-colors border-b border-[var(--theme-card-border)]/30 ${isLocked ? "opacity-60" : ""}`}
                            >
                              <td className="px-5 py-4">
                                <div className="font-bold text-[var(--theme-text)]">{u.username || "Unknown"}</div>
                                <div className="text-xs text-[var(--theme-text)] opacity-60 mt-0.5">{u.phone}</div>
                              </td>
                              <td className="px-5 py-4 text-center text-xs text-[var(--theme-text)] opacity-70 font-medium">
                                {u.createdAt
                                  ? new Date(u.createdAt).toLocaleDateString(undefined, {
                                      year: "numeric",
                                      month: "short",
                                      day: "numeric"
                                    })
                                  : "—"}
                              </td>
                              <td className="px-5 py-4 text-center">
                                <span className="font-bold text-[var(--theme-text)]">{u.invitesCount || 0}</span>
                              </td>
                              <td className="px-5 py-4 text-center">
                                <span className="font-bold text-[var(--theme-primary)]">{nodesCount}</span>
                              </td>
                              <td className="px-5 py-4 text-right">
                                <div className="font-bold text-[var(--theme-text)]">
                                  {formatCurrency(u.points || 0)}
                                </div>
                              </td>
                              <td className="px-5 py-4 text-right">
                                <div className="font-bold text-[var(--theme-text)]">
                                  {formatCurrency(u.totalDeposits || 0)}
                                </div>
                              </td>
                              <td className="px-5 py-4 text-right">
                                <div className="font-bold text-[var(--theme-text)]">
                                  {formatCurrency(successWithdrawals)}
                                </div>
                              </td>
                              <td className="px-5 py-4 text-center">
                                {isLocked ? (
                                  <span className="px-2 py-0.5 bg-rose-500/10 text-rose-400 text-[12px] rounded border border-rose-500/20 uppercase font-extrabold">
                                    Locked
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 bg-emerald-500/10 text-emerald-400 text-[12px] rounded border border-emerald-500/20 uppercase font-extrabold">
                                    Active
                                  </span>
                                )}
                              </td>
                              <td className="px-5 py-4 text-right">
                                <Menu
                                  onAction={(value) => {
                                    if (value === "reset-password") {
                                      setUserToOverride(u);
                                      setNewOverridePassword("");
                                    } else if (value === "edit-balance") {
                                      setUserToAdjust(u);
                                      setAdjustDirection("credit");
                                      setAdjustAmount("");
                                      setAdjustReason("");
                                    } else if (value === "toggle-lock") {
                                      void handleToggleUserLock(u);
                                    }
                                  }}
                                >
                                  <MenuTrigger
                                    aria-label={`Actions for ${u.username || u.phone}`}
                                    className="ml-auto grid h-7 w-7 cursor-pointer place-items-center rounded-lg text-[var(--theme-text)] opacity-70 outline-none transition hover:bg-[var(--theme-bg)] hover:opacity-100"
                                  >
                                    <MoreVertical className="h-4 w-4" />
                                  </MenuTrigger>
                                  <MenuContent align="end" className={adminMenuContentClass}>
                                    <MenuItem value="reset-password" className={adminMenuItemClass}>
                                      <MenuItemIcon>
                                        <Key className="h-4 w-4 text-amber-400" />
                                      </MenuItemIcon>
                                      Reset Password
                                    </MenuItem>
                                    <MenuItem value="edit-balance" className={adminMenuItemClass}>
                                      <MenuItemIcon>
                                        <Coins className="h-4 w-4 text-emerald-400" />
                                      </MenuItemIcon>
                                      Edit Balance
                                    </MenuItem>
                                    <MenuSeparator className="mx-2 my-1 h-px bg-[var(--theme-card-border)]" />
                                    <MenuItem value="toggle-lock" className={adminMenuItemClass}>
                                      <MenuItemIcon>
                                        {isLocked ? (
                                          <Unlock className="h-4 w-4 text-emerald-400" />
                                        ) : (
                                          <Lock className="h-4 w-4 text-rose-400" />
                                        )}
                                      </MenuItemIcon>
                                      {isLocked ? "Unlock Account" : "Lock Account"}
                                    </MenuItem>
                                  </MenuContent>
                                </Menu>
                              </td>
                            </tr>
                          );
                        })}
                        {paginatedUsers.length === 0 && (
                          <tr>
                            <td colSpan={9} className="px-5 py-8 text-center text-slate-500">
                              No users found.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  {renderPagination(usersPage, totalUsersPages, setUsersPage, "User pages")}
                </div>
              </div>
            )}

            {/* TAB: TRANSACTIONS */}
            {activeAdminTab === "transactions" && (
              <div className="space-y-4 animate-in fade-in slide-in-from-bottom-2 duration-300">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 py-2">
                  <Field name="tx-search" className="relative w-full sm:w-72">
                    <FieldLabel className="sr-only">Search transactions</FieldLabel>
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--theme-text)] opacity-50" />
                    <Input
                      type="text"
                      placeholder="Search ref or user..."
                      value={txSearchText}
                      onChange={(e) => {
                        setTxSearchText(e.target.value);
                        setTxPage(1);
                      }}
                      className="w-full rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] py-2 pl-9 pr-4 text-sm text-[var(--theme-text)] outline-none transition-colors focus:border-[var(--theme-primary)]"
                    />
                  </Field>

                  {/* Filter group with Filter Icon */}
                  <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-2 px-3 shadow-sm">
                    <Filter className="h-3.5 w-3.5 shrink-0 text-[var(--theme-text)] opacity-60" />
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <Select
                        items={TX_STATUS_OPTIONS}
                        value={txFilterStatus}
                        onValueChange={(value) => {
                          if (value) {
                            setTxFilterStatus(value);
                            setTxPage(1);
                          }
                        }}
                      >
                        <SelectTrigger aria-label="Transaction status" className={adminSelectTriggerClass}>
                          <SelectValue placeholder="All Status" />
                          <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                        </SelectTrigger>
                        <SelectContent className={adminSelectContentClass}>
                          {TX_STATUS_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value} className={adminSelectItemClass}>
                              {option.label}
                              <SelectItemIndicator>
                                <Check className="h-3.5 w-3.5" />
                              </SelectItemIndicator>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Separator orientation="vertical" className="h-4 w-px bg-[var(--theme-card-border)]" />
                      <Select
                        items={TX_TYPE_OPTIONS}
                        value={txFilterType}
                        onValueChange={(value) => {
                          if (value) {
                            setTxFilterType(value);
                            setTxPage(1);
                          }
                        }}
                      >
                        <SelectTrigger aria-label="Transaction type" className={adminSelectTriggerClass}>
                          <SelectValue placeholder="All Types" />
                          <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                        </SelectTrigger>
                        <SelectContent className={adminSelectContentClass}>
                          {TX_TYPE_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value} className={adminSelectItemClass}>
                              {option.label}
                              <SelectItemIndicator>
                                <Check className="h-3.5 w-3.5" />
                              </SelectItemIndicator>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Separator orientation="vertical" className="h-4 w-px bg-[var(--theme-card-border)]" />
                      <Select
                        items={TX_MODE_OPTIONS}
                        value={txFilterMode}
                        onValueChange={(value) => {
                          if (value) {
                            setTxFilterMode(value);
                            setTxPage(1);
                          }
                        }}
                      >
                        <SelectTrigger aria-label="Transaction mode" className={adminSelectTriggerClass}>
                          <SelectValue placeholder="All Modes" />
                          <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                        </SelectTrigger>
                        <SelectContent className={adminSelectContentClass}>
                          {TX_MODE_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value} className={adminSelectItemClass}>
                              {option.label}
                              <SelectItemIndicator>
                                <Check className="h-3.5 w-3.5" />
                              </SelectItemIndicator>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>

                <div className="theme-card overflow-hidden flex flex-col text-[var(--theme-text)] transition-all shadow-lg">
                  <div className="overflow-x-auto min-h-[400px]">
                    <table className="w-full text-left text-sm whitespace-nowrap">
                      <thead>
                        <tr className="bg-[var(--theme-bg)] border-b border-[var(--theme-card-border)]">
                          <th className="px-5 py-4 font-bold text-[var(--theme-text)] opacity-70">Ref ID / Time</th>
                          <th className="px-5 py-4 font-bold text-[var(--theme-text)] opacity-70">User</th>
                          <th className="px-5 py-4 font-bold text-[var(--theme-text)] opacity-70">Type</th>
                          <th className="px-5 py-4 font-bold text-[var(--theme-text)] opacity-70 text-center">Mode</th>
                          <th className="px-5 py-4 font-bold text-[var(--theme-text)] opacity-70 text-right">Amount</th>
                          <th className="px-5 py-4 font-bold text-[var(--theme-text)] opacity-70 text-center">
                            Status
                          </th>
                          <th className="px-5 py-4 font-bold text-[var(--theme-text)] opacity-70 text-right">
                            Actions
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--theme-card-border)]/30">
                        {paginatedTransactions.map((tx) => {
                          const canon = canonicalTypeOf(tx.type, tx.metadata) as string;
                          const isWithdraw = canon === "withdrawal";
                          const isPoll = ["poll_stake", "poll_payout", "poll_refund"].includes(canon);
                          const isAdjustment = canon === "admin_adjustment";
                          const isManual = String(tx.mode || "").toLowerCase() === "manual";
                          const isAdminMode = String(tx.mode || "").toLowerCase() === "admin";
                          const isAutomaticWithdrawal = isWithdraw && !isManual;
                          const txMetadata = asMetadataRecord(tx.metadata);
                          const requestedAmount = Number(txMetadata.requestedAmount ?? tx.amount ?? 0);
                          const payoutAmount = Number(txMetadata.payoutAmount ?? requestedAmount);
                          const feeAmount = Number(txMetadata.feeAmount ?? Math.max(0, requestedAmount - payoutAmount));
                          return (
                            <tr
                              key={tx.id}
                              className="hover:bg-[var(--theme-bg)]/50 transition-colors border-b border-[var(--theme-card-border)]/30"
                            >
                              <td className="px-5 py-4">
                                <div className="font-mono text-[var(--theme-text)] font-bold">{tx.id}</div>
                                <div className="text-[12px] text-[var(--theme-text)] opacity-60 mt-0.5">
                                  {(() => {
                                    const rawDate = tx.timestamp || tx.createdAt || tx.date;
                                    if (!rawDate) return "N/A";
                                    try {
                                      const d = new Date(rawDate);
                                      return isNaN(d.getTime()) ? String(rawDate) : d.toLocaleString();
                                    } catch {
                                      return String(rawDate);
                                    }
                                  })()}
                                </div>
                                {txMetadata.externalReference && (
                                  <div
                                    className="text-[11px] text-[var(--theme-text)] opacity-55 mt-1 font-mono truncate max-w-[210px]"
                                    title={String(txMetadata.externalReference)}
                                  >
                                    External: {String(txMetadata.externalReference)}
                                  </div>
                                )}
                              </td>
                              <td className="px-5 py-4">
                                <div className="font-bold text-[var(--theme-text)]">
                                  {usersList.find((u) => u.phone === tx.userId)?.username || tx.userId}
                                </div>
                                <div className="text-xs text-[var(--theme-text)] opacity-60 flex items-center gap-1.5 mt-0.5">
                                  <span
                                    className="truncate max-w-[150px]"
                                    title={tx.withdrawPhone || tx.senderPhone || tx.phone || tx.userId}
                                  >
                                    {tx.withdrawPhone || tx.senderPhone || tx.phone || tx.userId}
                                  </span>
                                  {(tx.operator === "USDT" || tx.senderPhone === "USDT_TRANSFER") && (
                                    <Tooltip>
                                      <TooltipTrigger
                                        aria-label="Copy USDT address"
                                        onClick={() => {
                                          const addr = tx.withdrawPhone || tx.senderPhone || tx.phone;
                                          if (addr) {
                                            navigator.clipboard.writeText(addr);
                                            toast.success("Copied address: " + addr);
                                          }
                                        }}
                                        className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-700 hover:text-white"
                                      >
                                        <Copy className="h-3 w-3" />
                                      </TooltipTrigger>
                                      <TooltipContent className="z-[120]">Copy USDT address</TooltipContent>
                                    </Tooltip>
                                  )}
                                </div>
                                {tx.referenceId && (
                                  <div className="text-[12px] text-teal-500 font-mono mt-1 break-all">
                                    Ref/TxID: {tx.referenceId}
                                  </div>
                                )}
                              </td>
                              <td className="px-5 py-4">
                                <span
                                  className={`px-2.5 py-1 rounded-md text-[12px] font-medium uppercase ${
                                    isWithdraw
                                      ? "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                                      : isAdjustment
                                        ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                                        : isPoll
                                          ? "bg-blue-500/10 text-blue-400 border border-blue-500/20"
                                          : "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                                  }`}
                                >
                                  {isWithdraw
                                    ? "Withdrawal Payout"
                                    : isAdjustment
                                      ? "Admin Balance Adjustment"
                                      : isPoll
                                        ? "Poll"
                                        : "Deposit: Account Credit"}
                                </span>
                              </td>
                              <td className="px-5 py-4 text-center">
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-bold tracking-tight border ${
                                    isAdminMode
                                      ? "bg-purple-500/10 text-purple-400 border-purple-500/20"
                                      : isManual
                                        ? "bg-amber-500/10 text-amber-500 border-amber-500/20"
                                        : "bg-blue-500/10 text-blue-400 border-blue-500/20"
                                  }`}
                                >
                                  {isAdminMode ? "ADMIN" : isManual ? "MANUAL" : "AUTOMATIC"}
                                </span>
                              </td>
                              <td className="px-5 py-4 text-right">
                                {isAdjustment ? (
                                  (() => {
                                    const rawDelta = Number(txMetadata.delta ?? NaN);
                                    const hasDelta = Number.isFinite(rawDelta) && rawDelta !== 0;
                                    const isCredit =
                                      txMetadata.direction === "credit"
                                        ? true
                                        : txMetadata.direction === "debit"
                                          ? false
                                          : !hasDelta || rawDelta > 0;
                                    const adjustmentAmount = Math.abs(hasDelta ? rawDelta : requestedAmount);
                                    return (
                                      <span
                                        className={`font-extrabold ${isCredit ? "text-emerald-400" : "text-rose-400"}`}
                                      >
                                        {isCredit ? "+" : "-"}
                                        {formatCurrency(adjustmentAmount)}
                                      </span>
                                    );
                                  })()
                                ) : (
                                  <span className="font-extrabold text-[var(--theme-text)]">
                                    {formatCurrency(requestedAmount)}
                                  </span>
                                )}
                                {isWithdraw && payoutAmount !== requestedAmount && (
                                  <div className="text-[12px] text-[var(--theme-text)] font-medium opacity-60 mt-0.5">
                                    Fee {formatCurrency(feeAmount)}
                                  </div>
                                )}
                              </td>
                              <td className="px-5 py-4 text-center">
                                {(() => {
                                  const st = (tx.status || "").toUpperCase();
                                  if (st === "SUCCESSFUL" || st === "COMPLETED" || st === "APPROVED") {
                                    return (
                                      <span className="px-2.5 py-1 rounded-md text-[12px] font-medium text-emerald-400 bg-emerald-500/10 border border-emerald-500/20">
                                        Successful
                                      </span>
                                    );
                                  }
                                  if (st === "FAILED" || st === "REJECTED") {
                                    return (
                                      <span className="px-2.5 py-1 rounded-md text-[12px] font-medium text-rose-400 bg-rose-500/10 border border-rose-500/20">
                                        Failed
                                      </span>
                                    );
                                  }
                                  return (
                                    <span className="px-2.5 py-1 rounded-md text-[12px] font-medium text-amber-400 bg-amber-400/10 border border-amber-500/20 animate-pulse">
                                      Pending
                                    </span>
                                  );
                                })()}
                              </td>
                              <td className="px-5 py-4 text-right">
                                {(() => {
                                  const st = (tx.status || "").toUpperCase();
                                  const isPending = st === "PENDING" || st === "PROCESSING";
                                  if (isPending && isAutomaticWithdrawal) {
                                    return <span className="text-xs text-blue-400 font-mono">Webhook</span>;
                                  }
                                  if (isPending) {
                                    return (
                                      <Menu
                                        onAction={(value) => {
                                          if (value === "approve") void handleUpdateTxStatus(tx.id, "SUCCESSFUL");
                                          if (value === "reject") void handleUpdateTxStatus(tx.id, "FAILED");
                                        }}
                                      >
                                        <MenuTrigger
                                          aria-label={`Actions for transaction ${tx.id}`}
                                          className="ml-auto grid h-7 w-7 cursor-pointer place-items-center rounded-lg text-[var(--theme-text)] opacity-70 outline-none transition hover:bg-[var(--theme-bg)] hover:opacity-100"
                                        >
                                          <MoreVertical className="h-4 w-4" />
                                        </MenuTrigger>
                                        <MenuContent align="end" className={adminMenuContentClass}>
                                          <MenuItem
                                            value="approve"
                                            className={`${adminMenuItemClass} text-emerald-400`}
                                          >
                                            <MenuItemIcon>
                                              <CheckCircle2 className="h-4 w-4" />
                                            </MenuItemIcon>
                                            Approve
                                          </MenuItem>
                                          <MenuSeparator className="mx-2 my-1 h-px bg-[var(--theme-card-border)]" />
                                          <MenuItem
                                            value="reject"
                                            destructive
                                            className={`${adminMenuItemClass} text-rose-400`}
                                          >
                                            <MenuItemIcon>
                                              <X className="h-4 w-4" />
                                            </MenuItemIcon>
                                            Reject
                                          </MenuItem>
                                        </MenuContent>
                                      </Menu>
                                    );
                                  }
                                  return (
                                    <span className="text-xs text-[var(--theme-text)] opacity-40 font-mono">
                                      Resolved
                                    </span>
                                  );
                                })()}
                              </td>
                            </tr>
                          );
                        })}
                        {paginatedTransactions.length === 0 && (
                          <tr>
                            <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                              No transactions found.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  {renderPagination(txPage, totalTxPages, setTxPage, "Transaction pages")}
                </div>
              </div>
            )}

            {/* TAB: ANNOUNCEMENTS */}
            {activeAdminTab === "announcements" && (
              <div className="animate-in fade-in slide-in-from-bottom-2 duration-300 space-y-6 text-[var(--theme-text)]">
                <Tabs
                  value={annSubTab}
                  onValueChange={(value) => {
                    if (value) setAnnSubTab(value);
                  }}
                >
                  <TabsList
                    aria-label="Announcements"
                    className="mb-6 flex w-full gap-6 border-b border-[var(--theme-card-border)]"
                  >
                    <TabsTab value="announcements" className={adminTabClass}>
                      User Alerts
                    </TabsTab>
                    <TabsTab value="news" className={adminTabClass}>
                      Home News Carousel
                    </TabsTab>
                  </TabsList>
                  <TabsPanel value="announcements">{renderAnnouncementsPanel("announcements")}</TabsPanel>
                  <TabsPanel value="news">{renderAnnouncementsPanel("news")}</TabsPanel>
                </Tabs>
              </div>
            )}

            {/* TAB: SUPPORT CHAT DESK */}
            {activeAdminTab === "chat" && (
              <div className="animate-in fade-in duration-300 flex-1 w-full flex flex-col overflow-hidden">
                <AdminChatDesk usersList={usersList} />
              </div>
            )}

            {/* TAB: CONFIG */}
            {activeAdminTab === "config" && (
              <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
                <Tabs
                  value={configSubTab}
                  onValueChange={(value) => {
                    if (value) setConfigSubTab(value as typeof configSubTab);
                  }}
                >
                  <TabsList
                    aria-label="Site configuration"
                    className="no-scrollbar mb-6 flex w-full gap-6 overflow-x-auto border-b border-[var(--theme-card-border)]"
                  >
                    <TabsTab value="brand" className={adminTabClass}>
                      Brand Identity
                    </TabsTab>
                    <TabsTab value="theme" className={adminTabClass}>
                      Theme & Aesthetic
                    </TabsTab>
                    <TabsTab value="rewards" className={adminTabClass}>
                      Rewards
                    </TabsTab>
                    <TabsTab value="referral" className={adminTabClass}>
                      Referral Levels
                    </TabsTab>
                    <TabsTab value="gateways" className={adminTabClass}>
                      Payment Config & Gateways
                    </TabsTab>
                    <TabsTab value="giftcodes" className={adminTabClass}>
                      Gift Codes
                    </TabsTab>
                    <TabsTab value="checkin" className={adminTabClass}>
                      Daily Check-in
                    </TabsTab>
                  </TabsList>
                  <form onSubmit={handleSaveSiteConfig} className="space-y-0">
                    <TabsPanel value="brand">
                      <div className="space-y-0">
                        {/* General Branding */}
                        <div className="flex flex-col md:flex-row md:gap-12 py-8">
                          <div className="md:w-1/3 mb-6 md:mb-0 shrink-0">
                            <h3 className="text-sm font-extrabold text-[var(--theme-text)]">Brand Identity</h3>
                            <p className="text-xs text-[var(--theme-text)] opacity-70 mt-2 leading-relaxed">
                              The name of the website, which will be displayed in headers, emails, and alerts.
                            </p>
                          </div>
                          <div className="md:w-2/3 max-w-xl space-y-4">
                            <div className="space-y-2">
                              <Field>
                                <FieldLabel className="text-xs font-bold text-[var(--theme-text)] opacity-80 uppercase tracking-wider block">
                                  Website Name
                                </FieldLabel>
                                <Input
                                  type="text"
                                  value={siteConfig.brandName || ""}
                                  onChange={(e) => setSiteConfig({ ...siteConfig, brandName: e.target.value })}
                                  className="theme-input w-full px-4 py-3 text-sm"
                                  placeholder="e.g. Acme Nodes"
                                />
                              </Field>
                            </div>
                            <Field name="logo-url" className="space-y-2">
                              <FieldLabel className="block text-xs font-bold text-[var(--theme-text)] opacity-80 uppercase tracking-wider">
                                Logo URL or SVG String
                              </FieldLabel>
                              <div className="flex gap-4 items-center">
                                <Input
                                  type="text"
                                  value={siteConfig.logoUrl || ""}
                                  onChange={(e) => setSiteConfig({ ...siteConfig, logoUrl: e.target.value })}
                                  className="theme-input flex-1 px-4 py-3 text-sm font-mono"
                                  placeholder="<svg>...</svg> or logo URL"
                                />
                                <div
                                  className="w-12 h-12 rounded-[var(--theme-radius)] bg-[var(--theme-card-bg)] border border-[var(--theme-card-border)] flex items-center justify-center p-2 shrink-0 shadow-sm"
                                  title="Logo Preview"
                                >
                                  <BrandLogo siteConfig={siteConfig} className="w-full h-full object-contain" />
                                </div>
                              </div>
                              <div className="flex items-center gap-3">
                                <FileInput
                                  accept={["image/png", "image/jpeg", "image/webp", "image/svg+xml"]}
                                  maxSize={2 * 1024 * 1024}
                                  maxFiles={1}
                                  disabled={uploadingField === "logoUrl"}
                                  onValueChange={handleSiteImageFiles("logo", "logoUrl", "Logo")}
                                  onReject={() =>
                                    toast.error("Only PNG, JPG, WebP or SVG images under 2 MB are allowed.")
                                  }
                                >
                                  <FileInputTrigger
                                    className={`inline-flex items-center gap-2 rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] px-4 py-2.5 text-xs font-bold text-[var(--theme-text)] transition-all active:scale-[0.97] ${uploadingField === "logoUrl" ? "pointer-events-none opacity-60" : "cursor-pointer hover:border-[var(--theme-primary)]"}`}
                                  >
                                    {uploadingField === "logoUrl" ? "Uploading…" : "Upload logo from disk"}
                                  </FileInputTrigger>
                                </FileInput>
                                <span className="text-[11px] text-[var(--theme-text)] opacity-60">
                                  PNG / JPG / WebP / SVG, max 2 MB. Saved on the server — then Save configuration.
                                </span>
                              </div>
                            </Field>

                            <div className="border-t border-[var(--theme-card-border)] pt-4 mt-4 space-y-4">
                              <h4 className="text-xs font-black uppercase text-[var(--theme-primary)] tracking-wider">
                                Progressive Web App (PWA) Settings
                              </h4>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-2">
                                  <Field>
                                    <FieldLabel className="text-xs font-bold text-[var(--theme-text)] opacity-80 uppercase tracking-wider block">
                                      PWA Short Name
                                    </FieldLabel>
                                    <Input
                                      type="text"
                                      value={siteConfig.manifestShortName || ""}
                                      onChange={(e) =>
                                        setSiteConfig({ ...siteConfig, manifestShortName: e.target.value })
                                      }
                                      className="theme-input w-full px-4 py-3 text-sm"
                                      placeholder="e.g. Canan AI"
                                    />
                                  </Field>
                                </div>

                                <div className="space-y-2">
                                  <Field>
                                    <FieldLabel className="text-xs font-bold text-[var(--theme-text)] opacity-80 uppercase tracking-wider block">
                                      PWA Theme Color
                                    </FieldLabel>
                                    <Input
                                      type="text"
                                      value={siteConfig.manifestThemeColor || ""}
                                      onChange={(e) =>
                                        setSiteConfig({ ...siteConfig, manifestThemeColor: e.target.value })
                                      }
                                      className="theme-input w-full px-4 py-3 text-sm font-mono"
                                      placeholder="e.g. #020617"
                                    />
                                  </Field>
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-2">
                                  <Field>
                                    <FieldLabel className="text-xs font-bold text-[var(--theme-text)] opacity-80 uppercase tracking-wider block">
                                      PWA Background Color
                                    </FieldLabel>
                                    <Input
                                      type="text"
                                      value={siteConfig.manifestBgColor || ""}
                                      onChange={(e) =>
                                        setSiteConfig({ ...siteConfig, manifestBgColor: e.target.value })
                                      }
                                      className="theme-input w-full px-4 py-3 text-sm font-mono"
                                      placeholder="e.g. #020617"
                                    />
                                  </Field>
                                </div>

                                <div className="space-y-2">
                                  <Field>
                                    <FieldLabel className="text-xs font-bold text-[var(--theme-text)] opacity-80 uppercase tracking-wider block">
                                      PWA Description
                                    </FieldLabel>
                                    <Input
                                      type="text"
                                      value={siteConfig.manifestDescription || ""}
                                      onChange={(e) =>
                                        setSiteConfig({ ...siteConfig, manifestDescription: e.target.value })
                                      }
                                      className="theme-input w-full px-4 py-3 text-sm"
                                      placeholder="Yes/No markets on the stories that matter, with live pooled odds."
                                    />
                                  </Field>
                                </div>
                              </div>
                              <Field name="seo-description" className="mt-4 space-y-2">
                                <FieldLabel className="block text-xs font-bold uppercase tracking-wider text-[var(--theme-text)] opacity-80">
                                  SEO and link preview description
                                </FieldLabel>
                                <Textarea
                                  value={
                                    siteConfig.seoDescription ||
                                    "Yes/No markets on the stories that matter, with live pooled odds. Vote free, stake on an outcome, and withdraw winnings via mobile money or USDT."
                                  }
                                  onChange={(e) => setSiteConfig({ ...siteConfig, seoDescription: e.target.value })}
                                  className="theme-input min-h-24 w-full resize-y px-4 py-3 text-sm"
                                  maxLength={320}
                                  placeholder="A short description shown in search results and shared links"
                                />
                                <FieldDescription className="text-[11px] text-[var(--theme-text)] opacity-55">
                                  Used by search engines and link previews. Keep it clear and concise.
                                </FieldDescription>
                              </Field>
                            </div>
                          </div>
                        </div>

                        {/* Support Channels */}
                        <div className="flex flex-col md:flex-row md:gap-12 py-4">
                          <div className="md:w-1/3 mb-6 md:mb-0 shrink-0">
                            <h3 className="text-sm font-extrabold text-[var(--theme-text)]">Support Channels</h3>
                            <p className="text-xs text-[var(--theme-text)] opacity-70 mt-2 leading-relaxed">
                              Configure official communication links for your community customer support channels.
                            </p>
                          </div>
                          <div className="md:w-2/3 max-w-xl space-y-6">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              <div className="space-y-2">
                                <Field>
                                  <FieldLabel className="text-xs font-bold text-[var(--theme-text)] opacity-80 uppercase tracking-wider flex items-center gap-1.5">
                                    <svg
                                      xmlns="http://www.w3.org/2000/svg"
                                      viewBox="0 0 24 24"
                                      className="w-3.5 h-3.5 shrink-0 fill-emerald-500"
                                    >
                                      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.26-1.38a9.87 9.87 0 004.78 1.22h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.91-7.99zM12.05 20.04a8.13 8.13 0 01-4.15-1.13l-.3-.18-3.12.82.83-3.04-.2-.31a8.2 8.2 0 01-1.27-4.29c0-4.54 3.7-8.24 8.24-8.24 2.2 0 4.27.86 5.82 2.41a8.18 8.18 0 012.42 5.83c0 4.54-3.7 8.24-8.27 8.24zm6.74-6.05c-.37-.19-2.2-1.09-2.54-1.21-.34-.12-.59-.19-.84.19-.25.37-.97 1.21-1.19 1.46-.22.25-.44.28-.81.09-.37-.19-1.57-.58-2.99-1.85-.91-.81-1.52-1.81-1.7-2.12-.18-.31-.02-.48.13-.63.14-.14.37-.37.56-.56.18-.19.25-.31.37-.52.12-.22.06-.4-.03-.56-.09-.19-.84-2.02-1.15-2.77-.3-.73-.61-.63-.84-.64l-.72-.01c-.25 0-.65.09-.99.47-.34.37-1.3 1.27-1.3 3.1s1.33 3.6 1.52 3.85c.19.25 2.62 4 6.35 5.61.89.38 1.58.61 2.12.78.89.28 1.7.24 2.34.15.71-.11 2.2-.9 2.51-1.77.31-.87.31-1.61.22-1.77-.09-.16-.34-.25-.71-.43z" />
                                    </svg>
                                    <span>WhatsApp Support Link</span>
                                  </FieldLabel>
                                  <Input
                                    type="url"
                                    value={siteConfig.whatsappLink || ""}
                                    onChange={(e) => setSiteConfig({ ...siteConfig, whatsappLink: e.target.value })}
                                    className="theme-input w-full px-4 py-3 text-sm focus:border-emerald-500"
                                    placeholder="https://wa.me/..."
                                  />
                                </Field>
                              </div>
                              <div className="space-y-2">
                                <Field>
                                  <FieldLabel className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--theme-text)] opacity-80">
                                    <svg
                                      xmlns="http://www.w3.org/2000/svg"
                                      viewBox="0 0 24 24"
                                      className="w-3.5 h-3.5 shrink-0 fill-sky-500"
                                    >
                                      <path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.894 8.221l-1.97 9.28c-.145.658-.537.818-1.084.508l-3-2.21-1.446 1.394c-.14.18-.357.295-.6.295-.002 0-.003 0-.005 0l.213-3.054 5.56-5.022c.24-.213-.054-.334-.373-.121l-6.869 4.326-2.96-.924c-.64-.203-.658-.64.135-.954l11.566-4.458c.538-.196 1.006.128.832.94z" />
                                    </svg>
                                    <span>Telegram Channel Link</span>
                                  </FieldLabel>
                                  <Input
                                    type="url"
                                    value={siteConfig.telegramLink || ""}
                                    onChange={(e) => setSiteConfig({ ...siteConfig, telegramLink: e.target.value })}
                                    className="theme-input w-full px-4 py-3 text-sm focus:border-sky-500"
                                    placeholder="https://t.me/..."
                                  />
                                </Field>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </TabsPanel>
                    <TabsPanel value="theme">
                      <div className="py-2 space-y-6">
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                          <div className="lg:col-span-7 space-y-5 text-[var(--theme-text)] font-sans">
                            <div className="space-y-2">
                              <span className="block text-xs font-bold uppercase tracking-wider">Theme Preset</span>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {HUT12_PRESET_OPTIONS.map((preset) => {
                                  const isActive = (siteConfig.themePreset || "hut12-light") === preset.id;
                                  return (
                                    <button
                                      key={preset.id}
                                      type="button"
                                      aria-pressed={isActive}
                                      aria-label={`Theme preset ${preset.name}`}
                                      onClick={() => {
                                        const details = HUT12_PRESETS[preset.id];
                                        setSiteConfig({
                                          ...siteConfig,
                                          themePreset: preset.id,
                                          primaryColor: details.primary,
                                          accentColor: details.accent,
                                          secondaryColor: details.secondary,
                                          bgColor: details.bg,
                                          cardBgColor: details.cardBg,
                                          cardStyle: preset.cardStyle,
                                          borderRadius: preset.radius,
                                          themeMode: details.isDark ? "dark" : "light",
                                          textColor: details.textColor || ""
                                        });
                                      }}
                                      className={`p-4 rounded-[var(--theme-radius)] border text-left transition-all ${isActive ? "border-[var(--theme-primary)] bg-[var(--theme-primary)]/10" : "border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] hover:border-[var(--theme-primary)]/40"}`}
                                    >
                                      <div className="flex items-center gap-3">
                                        <span className="text-lg">{preset.icon}</span>
                                        <div>
                                          <div className="text-sm font-bold">{preset.name}</div>
                                          <div className="text-xs opacity-60">{preset.description}</div>
                                        </div>
                                      </div>
                                      <div className="flex gap-1.5 mt-3">
                                        <span
                                          className="w-6 h-6 rounded-full border border-black/10"
                                          style={{ background: preset.primary }}
                                        />
                                        <span
                                          className="w-6 h-6 rounded-full border border-black/10"
                                          style={{ background: preset.accent }}
                                        />
                                        <span
                                          className="w-6 h-6 rounded-full border border-black/10"
                                          style={{ background: preset.secondary }}
                                        />
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                              <p className="mt-2 text-[11px] font-medium opacity-60">
                                Each preset is one mode: Daylight Blue is light, Midnight Blue is dark. Pick one — it
                                sets the whole palette.
                              </p>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                              <div className="p-3 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]">
                                <div className="text-[11px] font-bold opacity-60 uppercase">Font</div>
                                <div className="text-sm font-bold">Sora</div>
                              </div>
                              <div className="p-3 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]">
                                <div className="text-[11px] font-bold opacity-60 uppercase">Card</div>
                                <div className="text-sm font-bold">{migrateCardStyle(siteConfig.cardStyle)}</div>
                              </div>
                              <div className="p-3 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]">
                                <div className="text-[11px] font-bold opacity-60 uppercase">Button</div>
                                <div className="text-sm font-bold">pill-gradient</div>
                              </div>
                              <div className="p-3 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]">
                                <div className="text-[11px] font-bold opacity-60 uppercase">Radius</div>
                                <div className="text-sm font-bold">rounded-2xl</div>
                              </div>
                            </div>
                            <div className="space-y-1.5">
                              <span className="block text-xs font-semibold">Custom Wallpapers</span>
                              <div className="space-y-2">
                                <Field name="auth-bg-image">
                                  <FieldLabel className="mb-1 block text-[11px] opacity-70">
                                    Auth View Background Image URL
                                  </FieldLabel>
                                  <div className="flex gap-3 items-center">
                                    <Input
                                      type="text"
                                      value={siteConfig.authBgImage || ""}
                                      onChange={(e) => setSiteConfig({ ...siteConfig, authBgImage: e.target.value })}
                                      placeholder="https://images.unsplash.com/..."
                                      className="theme-input flex-1 px-3.5 py-2 text-xs font-mono"
                                    />
                                    <div className="w-10 h-10 rounded-lg bg-[var(--theme-card-bg)] border border-[var(--theme-card-border)] overflow-hidden shrink-0 flex items-center justify-center">
                                      {siteConfig.authBgImage ? (
                                        <img
                                          src={fixGitHubImageUrl(siteConfig.authBgImage)}
                                          referrerPolicy="no-referrer"
                                          className="w-full h-full object-cover"
                                          alt="Auth Preview"
                                        />
                                      ) : (
                                        <div className="w-full h-full bg-slate-200 flex items-center justify-center text-[10px] text-slate-400">
                                          N/A
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                  <FileInput
                                    accept={["image/png", "image/jpeg", "image/webp"]}
                                    maxSize={4 * 1024 * 1024}
                                    maxFiles={1}
                                    disabled={uploadingField === "authBgImage"}
                                    onValueChange={handleSiteImageFiles("authbg", "authBgImage", "Auth background")}
                                    onReject={() => toast.error("Only PNG, JPG or WebP images under 4 MB are allowed.")}
                                  >
                                    <FileInputTrigger
                                      className={`inline-flex w-fit items-center gap-2 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] px-3 py-2 text-[11px] font-bold text-[var(--theme-text)] transition-all active:scale-[0.97] ${uploadingField === "authBgImage" ? "pointer-events-none opacity-60" : "cursor-pointer hover:border-[var(--theme-primary)]"}`}
                                    >
                                      {uploadingField === "authBgImage" ? "Uploading…" : "Upload from disk (max 4 MB)"}
                                    </FileInputTrigger>
                                  </FileInput>
                                </Field>
                                <div>
                                  <span className="text-[11px] opacity-70 block mb-1">
                                    Landing carousel images (4 slides, no fallback)
                                  </span>
                                  <div className="grid grid-cols-2 gap-2">
                                    {[0, 1, 2, 3].map((i) => {
                                      const slides = Array.isArray(siteConfig.authSlideImages)
                                        ? siteConfig.authSlideImages
                                        : [];
                                      const value = String(slides[i] || "");
                                      return (
                                        <div key={i} className="flex gap-2 items-center">
                                          <Input
                                            type="text"
                                            aria-label={`Slide ${i + 1} image URL`}
                                            value={value}
                                            onChange={(e) => {
                                              const next = [0, 1, 2, 3].map((j) =>
                                                String(
                                                  (Array.isArray(siteConfig.authSlideImages)
                                                    ? siteConfig.authSlideImages
                                                    : [])[j] || ""
                                                )
                                              );
                                              next[i] = e.target.value.trim();
                                              setSiteConfig({ ...siteConfig, authSlideImages: next });
                                            }}
                                            placeholder={`Slide ${i + 1} image URL`}
                                            className="theme-input flex-1 px-3 py-2 text-xs font-mono min-w-0"
                                          />
                                          <div className="w-10 h-10 rounded-lg bg-[var(--theme-card-bg)] border border-[var(--theme-card-border)] overflow-hidden shrink-0 flex items-center justify-center">
                                            {value ? (
                                              <img
                                                src={fixGitHubImageUrl(value)}
                                                referrerPolicy="no-referrer"
                                                className="w-full h-full object-cover"
                                                alt={`Slide ${i + 1} preview`}
                                              />
                                            ) : (
                                              <div className="w-full h-full bg-slate-200 flex items-center justify-center text-[10px] text-slate-400">
                                                {i + 1}
                                              </div>
                                            )}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                                <Field name="dashboard-bg-image">
                                  <FieldLabel className="mb-1 block text-[11px] opacity-70">
                                    Dashboard Wallpaper / Pattern URL
                                  </FieldLabel>
                                  <div className="flex gap-3 items-center">
                                    <Input
                                      type="text"
                                      value={siteConfig.dashboardBgImage || ""}
                                      onChange={(e) =>
                                        setSiteConfig({ ...siteConfig, dashboardBgImage: e.target.value })
                                      }
                                      placeholder="https://images.unsplash.com/..."
                                      className="theme-input flex-1 px-3.5 py-2 text-xs font-mono"
                                    />
                                    <div className="w-10 h-10 rounded-lg bg-[var(--theme-card-bg)] border border-[var(--theme-card-border)] overflow-hidden shrink-0 flex items-center justify-center">
                                      {siteConfig.dashboardBgImage ? (
                                        <img
                                          src={fixGitHubImageUrl(siteConfig.dashboardBgImage)}
                                          referrerPolicy="no-referrer"
                                          className="w-full h-full object-cover"
                                          alt="Dashboard Preview"
                                        />
                                      ) : (
                                        <div className="w-full h-full bg-slate-200 flex items-center justify-center text-[10px] text-slate-400">
                                          N/A
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                  <FileInput
                                    accept={["image/png", "image/jpeg", "image/webp"]}
                                    maxSize={4 * 1024 * 1024}
                                    maxFiles={1}
                                    disabled={uploadingField === "dashboardBgImage"}
                                    onValueChange={handleSiteImageFiles(
                                      "dashboardbg",
                                      "dashboardBgImage",
                                      "Dashboard wallpaper"
                                    )}
                                    onReject={() => toast.error("Only PNG, JPG or WebP images under 4 MB are allowed.")}
                                  >
                                    <FileInputTrigger
                                      className={`inline-flex w-fit items-center gap-2 rounded-lg border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] px-3 py-2 text-[11px] font-bold text-[var(--theme-text)] transition-all active:scale-[0.97] ${uploadingField === "dashboardBgImage" ? "pointer-events-none opacity-60" : "cursor-pointer hover:border-[var(--theme-primary)]"}`}
                                    >
                                      {uploadingField === "dashboardBgImage"
                                        ? "Uploading…"
                                        : "Upload from disk (max 4 MB)"}
                                    </FileInputTrigger>
                                  </FileInput>
                                </Field>
                              </div>
                            </div>
                          </div>
                          <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-2">
                            <div className="flex items-center justify-between px-1">
                              <h4 className="text-xs font-bold uppercase tracking-wider opacity-70 flex items-center gap-1.5">
                                <Sparkles className="w-4 h-4 text-amber-500" /> Preview
                              </h4>
                              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[var(--theme-card-bg)] text-[var(--theme-primary)] font-mono uppercase border border-[var(--theme-card-border)]">
                                {migratePreset(siteConfig.themePreset as string) === "hut12-dark" ? "dark" : "light"}
                              </span>
                            </div>
                            {(() => {
                              const previewMode =
                                migratePreset(siteConfig.themePreset as string) === "hut12-dark" ? "dark" : "light";
                              const previewDark = previewMode === "dark";
                              const presetDefaults = HUT12_PRESETS[previewDark ? "hut12-dark" : "hut12-light"];
                              const pPrimary = presetDefaults.primary;
                              const pAccent = presetDefaults.accent;
                              const pPrimaryShadow = presetDefaults.primaryShadow;
                              const pAccentShadow = presetDefaults.accentShadow;
                              const pCardBg = presetDefaults.cardBg;
                              const pCardBorder = presetDefaults.cardBorder;
                              const pBg = presetDefaults.bg;
                              const pText = presetDefaults.textColor || "#1c1917";
                              const pRadius = "1.25rem";
                              const cStyle = migrateCardStyle(siteConfig.cardStyle);
                              let cardBgStyle = pCardBg;
                              let cardBorderStyle = pCardBorder;
                              let cardShadowStyle =
                                cStyle === "glass" ? "0 8px 32px 0 rgba(0,0,0,0.18)" : "0 2px 8px 0 rgba(0,0,0,0.08)";
                              let backdropBlurStyle: string | undefined = cStyle === "glass" ? "blur(16px)" : undefined;
                              if (cStyle === "glass") {
                                cardBgStyle = presetDefaults.isDark
                                  ? "rgba(255,255,255,0.07)"
                                  : "rgba(255,255,255,0.82)";
                                cardBorderStyle = presetDefaults.isDark
                                  ? "rgba(255,255,255,0.10)"
                                  : "rgba(15, 23, 42, 0.12)";
                              }
                              const pFontSize = "15px";
                              return (
                                <div
                                  className="theme-card p-5 space-y-4 relative transition-all overflow-hidden rounded-2xl"
                                  data-card-style={cStyle}
                                  style={
                                    {
                                      backgroundColor: cardBgStyle,
                                      borderColor: cardBorderStyle,
                                      borderWidth: "1px",
                                      borderStyle: "solid",
                                      boxShadow: cardShadowStyle,
                                      backdropFilter: backdropBlurStyle,
                                      WebkitBackdropFilter: backdropBlurStyle,
                                      color: pText,
                                      borderRadius: pRadius,
                                      fontSize: pFontSize,
                                      fontFamily: "'Sora', sans-serif",
                                      backgroundImage: siteConfig.dashboardBgImage
                                        ? `linear-gradient(to bottom, rgba(0,0,0,0.1), rgba(0,0,0,0.4)), url('${siteConfig.dashboardBgImage}')`
                                        : undefined,
                                      backgroundSize: "cover",
                                      backgroundPosition: "center"
                                    } as React.CSSProperties
                                  }
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2.5">
                                      <div
                                        className="w-9 h-9 rounded-xl flex items-center justify-center text-lg shadow-sm shrink-0"
                                        style={{ backgroundColor: `${pPrimary}25` }}
                                      >
                                        ⚡
                                      </div>
                                      <div>
                                        <h5 className="text-sm font-extrabold leading-tight" style={{ color: pText }}>
                                          {siteConfig.brandName || "System"}
                                        </h5>
                                        <p className="text-[11px] opacity-70" style={{ color: pText }}>
                                          Sora · {cStyle}
                                        </p>
                                      </div>
                                    </div>
                                    <span
                                      className="px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white shrink-0"
                                      style={{
                                        backgroundColor: pAccent,
                                        borderRadius: pRadius,
                                        boxShadow: `0 2px 0 ${pAccentShadow}`
                                      }}
                                    >
                                      Live
                                    </span>
                                  </div>
                                  <div className="space-y-1.5">
                                    <div className="flex justify-between text-xs font-bold">
                                      <span style={{ color: pPrimary }}>85%</span>
                                    </div>
                                    <div
                                      className="w-full h-2.5 rounded-full overflow-hidden p-0.5 border"
                                      style={{ backgroundColor: pBg, borderColor: pCardBorder }}
                                    >
                                      <div
                                        className="h-full rounded-full transition-all duration-300 shadow-sm"
                                        style={{
                                          width: "85%",
                                          backgroundColor: pPrimary,
                                          boxShadow: `0 2px 0 ${pPrimaryShadow}`
                                        }}
                                      />
                                    </div>
                                  </div>
                                  <div className="space-y-1">
                                    <input
                                      type="text"
                                      aria-label="Theme mode preview"
                                      readOnly
                                      value={`Theme mode: ${previewMode}`}
                                      style={{
                                        backgroundColor: pBg,
                                        borderColor: pCardBorder,
                                        color: pText,
                                        borderRadius: pRadius
                                      }}
                                      className="w-full border px-3 py-1.5 text-xs outline-none font-mono transition-all"
                                    />
                                  </div>
                                  <div className="grid grid-cols-2 gap-2.5 pt-1" data-button-style="pill-gradient">
                                    <button
                                      type="button"
                                      style={{ borderRadius: pRadius, color: "#ffffff" }}
                                      className="btn-3d-primary flex cursor-pointer items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold transition-all"
                                    >
                                      <span>Primary Action</span>
                                    </button>
                                    <button
                                      type="button"
                                      style={{ borderRadius: pRadius, color: "#ffffff" }}
                                      className="btn-3d-accent flex cursor-pointer items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold transition-all"
                                    >
                                      <span>Secondary</span>
                                    </button>
                                  </div>
                                </div>
                              );
                            })()}
                          </div>
                        </div>
                      </div>
                    </TabsPanel>
                    <TabsPanel value="rewards">
                      <div className="flex flex-col md:flex-row md:gap-12 py-4">
                        <div className="md:w-1/3 mb-6 md:mb-0 shrink-0">
                          <h3 className="text-sm font-extrabold text-[var(--theme-text)]">Rewards</h3>
                          <p className="text-xs text-[var(--theme-text)] opacity-70 mt-2 leading-relaxed">
                            Set the welcome bonus issued during registration and the one-time bonus for a new referral.
                          </p>
                        </div>
                        <div className="md:w-2/3 max-w-xl grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <Field name="registration-bonus">
                            <FieldLabel className="text-xs font-bold opacity-80 uppercase tracking-wider">
                              Registration Bonus ({currency})
                            </FieldLabel>
                            <Input
                              type="text"
                              inputMode="numeric"
                              value={String(siteConfig.registrationBonus ?? 0)}
                              onChange={(e) =>
                                setSiteConfig({ ...siteConfig, registrationBonus: Number(e.target.value) || 0 })
                              }
                              className="theme-input mt-2 w-full px-4 py-3 text-sm"
                            />
                          </Field>
                          <Field name="invite-bonus">
                            <FieldLabel className="text-xs font-bold opacity-80 uppercase tracking-wider">
                              Base Invite Bonus ({currency})
                            </FieldLabel>
                            <Input
                              type="text"
                              inputMode="numeric"
                              value={String(siteConfig.inviteBonus ?? 0)}
                              onChange={(e) =>
                                setSiteConfig({ ...siteConfig, inviteBonus: Number(e.target.value) || 0 })
                              }
                              className="theme-input mt-2 w-full px-4 py-3 text-sm"
                            />
                          </Field>
                        </div>
                      </div>
                    </TabsPanel>
                    <TabsPanel value="referral">
                      <div className="flex flex-col md:flex-row md:gap-12 py-4">
                        <div className="md:w-1/3 mb-6 md:mb-0 shrink-0">
                          <h3 className="text-sm font-extrabold text-[var(--theme-text)]">Referral Levels</h3>
                          <p className="text-xs text-[var(--theme-text)] opacity-70 mt-2 leading-relaxed">
                            Configure commission earned when the network activates products. Levels 3 and 4 are enabled
                            by setting a percentage above zero.
                          </p>
                        </div>
                        <div className="md:w-2/3 max-w-xl grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {[1, 2, 3, 4].map((level) => {
                            const key = `level${level}InviteIncomePct`;
                            const fallback = level === 1 ? 15 : level === 2 ? 5 : 0;
                            return (
                              <Field key={level} name={key}>
                                <FieldLabel className="text-xs font-bold opacity-80 uppercase tracking-wider">
                                  Level {level} Commission (%)
                                </FieldLabel>
                                <Input
                                  type="text"
                                  inputMode="decimal"
                                  value={String(siteConfig[key] ?? fallback)}
                                  onChange={(e) => setSiteConfig({ ...siteConfig, [key]: Number(e.target.value) || 0 })}
                                  className="theme-input mt-2 w-full px-4 py-3 text-sm"
                                />
                              </Field>
                            );
                          })}
                        </div>
                      </div>
                    </TabsPanel>
                    <TabsPanel value="gateways">
                      <div className="space-y-0">
                        {/* Deposit and withdrawal limits */}
                        <div className="flex flex-col md:flex-row md:gap-12 py-4 border-b border-[var(--theme-card-border)]">
                          <div className="md:w-1/3 mb-6 md:mb-0 shrink-0">
                            <h3 className="text-sm font-extrabold text-[var(--theme-text)]">Transaction Limits</h3>
                            <p className="text-xs text-[var(--theme-text)] opacity-70 mt-2 leading-relaxed">
                              These limits are enforced on the server for automatic, manual, and legacy
                              deposit/withdrawal requests. Enter 0 for no maximum.
                            </p>
                          </div>
                          <div className="md:w-2/3 max-w-xl grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <Field name="minimum-deposit" className="space-y-2">
                              <FieldLabel className="block text-xs font-bold text-[var(--theme-text)] opacity-80 uppercase tracking-wider">
                                Minimum Deposit ({currency})
                              </FieldLabel>
                              <Input
                                type="number"
                                min="1"
                                value={String(siteConfig.minimumDeposit ?? 20000)}
                                onChange={(e) =>
                                  setSiteConfig({ ...siteConfig, minimumDeposit: Number(e.target.value) || 0 })
                                }
                                className="theme-input w-full px-4 py-3 text-sm"
                              />
                            </Field>
                            <div className="space-y-2">
                              <Field>
                                <FieldLabel className="block text-xs font-bold uppercase tracking-wider text-[var(--theme-text)] opacity-80">
                                  Maximum Deposit ({currency})
                                </FieldLabel>
                                <Input
                                  type="number"
                                  min="0"
                                  value={String(siteConfig.maximumDeposit ?? 0)}
                                  onChange={(e) =>
                                    setSiteConfig({ ...siteConfig, maximumDeposit: Number(e.target.value) || 0 })
                                  }
                                  className="theme-input w-full px-4 py-3 text-sm"
                                  placeholder="0 = no maximum"
                                />
                              </Field>
                            </div>
                            <div className="space-y-2">
                              <Field>
                                <FieldLabel className="text-xs font-bold text-[var(--theme-text)] opacity-80 uppercase tracking-wider block">
                                  Minimum Withdrawal ({currency})
                                </FieldLabel>
                                <Input
                                  type="number"
                                  min="1"
                                  value={String(siteConfig.minimumWithdrawal ?? 0)}
                                  onChange={(e) =>
                                    setSiteConfig({ ...siteConfig, minimumWithdrawal: Number(e.target.value) || 0 })
                                  }
                                  className="theme-input w-full px-4 py-3 text-sm"
                                />
                              </Field>
                            </div>
                            <div className="space-y-2">
                              <Field>
                                <FieldLabel className="text-xs font-bold text-[var(--theme-text)] opacity-80 uppercase tracking-wider block">
                                  Maximum Withdrawal ({currency})
                                </FieldLabel>
                                <Input
                                  type="number"
                                  min="0"
                                  value={String(siteConfig.maximumWithdrawal ?? 5000000)}
                                  onChange={(e) =>
                                    setSiteConfig({ ...siteConfig, maximumWithdrawal: Number(e.target.value) || 0 })
                                  }
                                  className="theme-input w-full px-4 py-3 text-sm"
                                  placeholder="0 = no maximum"
                                />
                              </Field>
                            </div>
                          </div>
                        </div>

                        {/* Fees */}
                        <div className="flex flex-col md:flex-row md:gap-12 py-4">
                          <div className="md:w-1/3 mb-6 md:mb-0 shrink-0">
                            <h3 className="text-sm font-extrabold text-[var(--theme-text)]">Fees</h3>
                            <p className="text-xs text-[var(--theme-text)] opacity-70 mt-2 leading-relaxed">
                              Adjust withdrawal taxes across the platform.
                            </p>
                          </div>
                          <div className="md:w-2/3 max-w-xl space-y-6">
                            <div className="space-y-2">
                              <Field>
                                <FieldLabel className="text-xs font-bold text-[var(--theme-text)] opacity-80 uppercase tracking-wider block">
                                  Global Withdrawal Fee (%)
                                </FieldLabel>
                                <Input
                                  type="text"
                                  inputMode="decimal"
                                  step="0.1"
                                  min="0"
                                  max="100"
                                  value={String(siteConfig.withdrawFee !== undefined ? siteConfig.withdrawFee : "0")}
                                  onChange={(e) =>
                                    setSiteConfig({ ...siteConfig, withdrawFee: parseFloat(e.target.value) || 0 })
                                  }
                                  className="theme-input w-full px-4 py-3 text-sm"
                                  placeholder="e.g. 5"
                                />
                              </Field>
                            </div>
                          </div>
                        </div>

                        {/* Transaction Logic */}
                        <div className="flex flex-col md:flex-row md:gap-12 py-4">
                          <div className="md:w-1/3 mb-6 md:mb-0 shrink-0">
                            <h3 className="text-sm font-extrabold text-[var(--theme-text)]">Transaction Modes</h3>
                            <p className="text-xs text-[var(--theme-text)] opacity-70 mt-2 leading-relaxed">
                              Toggle between automated integrations and manual processing workflows for deposits and
                              withdrawals.
                            </p>
                          </div>
                          <div className="md:w-2/3 max-w-xl grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <Field
                              name="allow-auto-deposit"
                              className="theme-card flex flex-row items-center justify-between p-4 transition-all hover:border-[var(--theme-primary)]"
                            >
                              <div>
                                <FieldLabel className="block cursor-pointer text-sm font-extrabold text-[var(--theme-text)]">
                                  Auto Deposits
                                </FieldLabel>
                                <FieldDescription className="mt-0.5 block text-xs text-[var(--theme-text)] opacity-70">
                                  API gateway based
                                </FieldDescription>
                              </div>
                              <Switch
                                aria-label="Auto Deposits"
                                checked={siteConfig.allowAutoDeposit !== false}
                                onCheckedChange={(checked) =>
                                  setSiteConfig({ ...siteConfig, allowAutoDeposit: Boolean(checked) })
                                }
                                className="shrink-0"
                              >
                                <SwitchThumb />
                              </Switch>
                            </Field>
                            <Field
                              name="allow-manual-deposit"
                              className="theme-card flex flex-row items-center justify-between p-4 transition-all hover:border-[var(--theme-primary)]"
                            >
                              <div>
                                <FieldLabel className="block cursor-pointer text-sm font-extrabold text-[var(--theme-text)]">
                                  Manual Deposits
                                </FieldLabel>
                                <FieldDescription className="mt-0.5 block text-xs text-[var(--theme-text)] opacity-70">
                                  Peer-to-peer transfers
                                </FieldDescription>
                              </div>
                              <Switch
                                aria-label="Manual Deposits"
                                checked={siteConfig.allowManualDeposit === true}
                                onCheckedChange={(checked) =>
                                  setSiteConfig({ ...siteConfig, allowManualDeposit: Boolean(checked) })
                                }
                                className="shrink-0"
                              >
                                <SwitchThumb />
                              </Switch>
                            </Field>
                            <Field
                              name="allow-auto-withdraw"
                              className="theme-card flex flex-row items-center justify-between p-4 transition-all hover:border-[var(--theme-primary)]"
                            >
                              <div>
                                <FieldLabel className="block cursor-pointer text-sm font-extrabold text-[var(--theme-text)]">
                                  Auto Payouts
                                </FieldLabel>
                                <FieldDescription className="mt-0.5 block text-xs text-[var(--theme-text)] opacity-70">
                                  API gateway based
                                </FieldDescription>
                              </div>
                              <Switch
                                aria-label="Auto Payouts"
                                checked={currentWithdrawMode === "automatic"}
                                onCheckedChange={(checked) => {
                                  const nextAuto = Boolean(checked);
                                  setSiteConfig({
                                    ...siteConfig,
                                    allowAutoWithdraw: nextAuto,
                                    allowManualWithdraw: nextAuto ? false : true
                                  });
                                }}
                                className="shrink-0"
                              >
                                <SwitchThumb />
                              </Switch>
                            </Field>
                            <Field
                              name="allow-manual-withdraw"
                              className="theme-card flex flex-row items-center justify-between p-4 transition-all hover:border-[var(--theme-primary)]"
                            >
                              <div>
                                <FieldLabel className="block cursor-pointer text-sm font-extrabold text-[var(--theme-text)]">
                                  Manual Payouts
                                </FieldLabel>
                                <FieldDescription className="mt-0.5 block text-xs text-[var(--theme-text)] opacity-70">
                                  Peer-to-peer transfers
                                </FieldDescription>
                              </div>
                              <Switch
                                aria-label="Manual Payouts"
                                checked={currentWithdrawMode === "manual"}
                                onCheckedChange={(checked) => {
                                  const nextManual = Boolean(checked);
                                  setSiteConfig({
                                    ...siteConfig,
                                    allowManualWithdraw: nextManual,
                                    allowAutoWithdraw: nextManual ? false : true
                                  });
                                }}
                                className="shrink-0"
                              >
                                <SwitchThumb />
                              </Switch>
                            </Field>
                          </div>
                        </div>

                        {/* Manual Account Details */}
                        <div className="flex flex-col md:flex-row md:gap-12 py-8 border-y border-[var(--theme-card-border)] mb-6">
                          <div className="md:w-1/3 mb-6 md:mb-0 shrink-0">
                            <h3 className="text-sm font-extrabold text-[var(--theme-text)]">Manual Gateway Accounts</h3>
                            <p className="text-xs text-[var(--theme-text)] opacity-70 mt-2 leading-relaxed">
                              Configure the MTN, Airtel, and USDT receiving details displayed to users during manual
                              deposits.
                            </p>
                          </div>
                          <div className="md:w-2/3 max-w-xl space-y-6">
                            {/* MTN Receiver */}
                            <div className="theme-card p-5 space-y-4">
                              <h4 className="text-xs font-black text-amber-500 uppercase tracking-widest">
                                MTN Mobile Money
                              </h4>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-2">
                                  <Field>
                                    <FieldLabel className="text-xs font-bold text-[var(--theme-text)] opacity-80 uppercase tracking-wider block">
                                      Receiver Phone
                                    </FieldLabel>
                                    <Input
                                      type="text"
                                      value={siteConfig.mtnReceiverPhone || ""}
                                      onChange={(e) =>
                                        setSiteConfig({ ...siteConfig, mtnReceiverPhone: e.target.value })
                                      }
                                      className="theme-input w-full px-4 py-3 text-sm focus:border-yellow-500"
                                      placeholder="e.g. 0771234567"
                                    />
                                  </Field>
                                </div>
                                <div className="space-y-2">
                                  <Field>
                                    <FieldLabel className="text-xs font-bold text-[var(--theme-text)] opacity-80 uppercase tracking-wider block">
                                      Account Name
                                    </FieldLabel>
                                    <Input
                                      type="text"
                                      value={siteConfig.mtnReceiverName || ""}
                                      onChange={(e) =>
                                        setSiteConfig({ ...siteConfig, mtnReceiverName: e.target.value })
                                      }
                                      className="theme-input w-full px-4 py-3 text-sm focus:border-yellow-500"
                                      placeholder="e.g. SYSTEM NODE MTN"
                                    />
                                  </Field>
                                </div>
                                <div className="space-y-2 col-span-1 sm:col-span-2">
                                  <Field>
                                    <FieldLabel className="text-xs font-bold text-[var(--theme-text)] opacity-80 uppercase tracking-wider block">
                                      MTN Logo URL
                                    </FieldLabel>
                                    <Input
                                      type="text"
                                      value={siteConfig.mtnLogoUrl || ""}
                                      onChange={(e) => setSiteConfig({ ...siteConfig, mtnLogoUrl: e.target.value })}
                                      className="theme-input w-full px-4 py-3 text-sm focus:border-yellow-500"
                                      placeholder="https://example.com/mtn-logo.png"
                                    />
                                  </Field>
                                </div>
                              </div>
                            </div>

                            {/* Airtel Receiver */}
                            <div className="theme-card p-5 space-y-4">
                              <h4 className="text-xs font-black text-rose-500 uppercase tracking-widest">
                                Airtel Money
                              </h4>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-2">
                                  <Field>
                                    <FieldLabel className="text-xs font-bold text-[var(--theme-text)] opacity-80 uppercase tracking-wider block">
                                      Receiver Phone
                                    </FieldLabel>
                                    <Input
                                      type="text"
                                      value={siteConfig.airtelReceiverPhone || ""}
                                      onChange={(e) =>
                                        setSiteConfig({ ...siteConfig, airtelReceiverPhone: e.target.value })
                                      }
                                      className="theme-input w-full px-4 py-3 text-sm focus:border-rose-500"
                                      placeholder="e.g. 0701234567"
                                    />
                                  </Field>
                                </div>
                                <div className="space-y-2">
                                  <Field>
                                    <FieldLabel className="text-xs font-bold text-[var(--theme-text)] opacity-80 uppercase tracking-wider block">
                                      Account Name
                                    </FieldLabel>
                                    <Input
                                      type="text"
                                      value={siteConfig.airtelReceiverName || ""}
                                      onChange={(e) =>
                                        setSiteConfig({ ...siteConfig, airtelReceiverName: e.target.value })
                                      }
                                      className="theme-input w-full px-4 py-3 text-sm focus:border-rose-500"
                                      placeholder="e.g. SYSTEM NODE AIRTEL"
                                    />
                                  </Field>
                                </div>
                                <div className="space-y-2 col-span-1 sm:col-span-2">
                                  <Field>
                                    <FieldLabel className="text-xs font-bold text-[var(--theme-text)] opacity-80 uppercase tracking-wider block">
                                      Airtel Logo URL
                                    </FieldLabel>
                                    <Input
                                      type="text"
                                      value={siteConfig.airtelLogoUrl || ""}
                                      onChange={(e) => setSiteConfig({ ...siteConfig, airtelLogoUrl: e.target.value })}
                                      className="theme-input w-full px-4 py-3 text-sm focus:border-rose-500"
                                      placeholder="https://example.com/airtel-logo.png"
                                    />
                                  </Field>
                                </div>
                              </div>
                            </div>

                            {/* USDT Receiver */}
                            <div className="theme-card p-5 space-y-4">
                              <h4 className="text-xs font-black text-teal-500 uppercase tracking-widest">
                                USDT Cryptocurrency
                              </h4>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-2 col-span-1 sm:col-span-2">
                                  <Field>
                                    <FieldLabel className="text-xs font-bold text-[var(--theme-text)] opacity-80 uppercase tracking-wider block">
                                      Wallet Address
                                    </FieldLabel>
                                    <Input
                                      type="text"
                                      value={siteConfig.usdtAddress || ""}
                                      onChange={(e) => setSiteConfig({ ...siteConfig, usdtAddress: e.target.value })}
                                      className="theme-input w-full px-4 py-3 text-sm focus:border-teal-500"
                                      placeholder="e.g. T..."
                                    />
                                  </Field>
                                </div>
                                <div className="space-y-2">
                                  <Field>
                                    <FieldLabel className="text-xs font-bold text-[var(--theme-text)] opacity-80 uppercase tracking-wider block">
                                      Network Type
                                    </FieldLabel>
                                    <Input
                                      type="text"
                                      value={siteConfig.usdtNetwork || ""}
                                      onChange={(e) => setSiteConfig({ ...siteConfig, usdtNetwork: e.target.value })}
                                      className="theme-input w-full px-4 py-3 text-sm focus:border-teal-500"
                                      placeholder="e.g. TRC20"
                                    />
                                  </Field>
                                </div>
                                <div className="space-y-2">
                                  <Field>
                                    <FieldLabel className="text-xs font-bold text-[var(--theme-text)] opacity-80 uppercase tracking-wider block">
                                      USDT to {currency} Rate
                                    </FieldLabel>
                                    <Input
                                      type="text"
                                      inputMode="numeric"
                                      value={String(siteConfig.usdtRate || 3700)}
                                      onChange={(e) =>
                                        setSiteConfig({ ...siteConfig, usdtRate: Number(e.target.value) })
                                      }
                                      className="theme-input w-full px-4 py-3 text-sm focus:border-teal-500"
                                      placeholder="e.g. 3700"
                                    />
                                  </Field>
                                </div>
                                <Field name="usdt-logo-url" className="col-span-1 space-y-2 sm:col-span-2">
                                  <FieldLabel className="block text-xs font-bold uppercase tracking-wider text-[var(--theme-text)] opacity-80">
                                    USDT Logo URL (For USDT contexts)
                                  </FieldLabel>
                                  <div className="flex gap-4 items-center">
                                    <Input
                                      type="text"
                                      value={siteConfig.usdtLogoUrl || ""}
                                      onChange={(e) => setSiteConfig({ ...siteConfig, usdtLogoUrl: e.target.value })}
                                      className="theme-input flex-1 px-4 py-3 text-sm font-mono focus:border-teal-500"
                                      placeholder="https://example.com/usdt-logo.png"
                                    />
                                    <div
                                      className="w-12 h-12 rounded-[var(--theme-radius)] bg-[var(--theme-card-bg)] border border-[var(--theme-card-border)] flex items-center justify-center p-1.5 shrink-0 shadow-sm"
                                      title="USDT Logo Preview"
                                    >
                                      {siteConfig.usdtLogoUrl ? (
                                        <img
                                          src={siteConfig.usdtLogoUrl}
                                          alt="USDT Logo"
                                          className="w-full h-full object-contain"
                                          onError={(e) => {
                                            (e.target as HTMLElement).style.display = "none";
                                          }}
                                        />
                                      ) : (
                                        <span className="text-[12px] text-[var(--theme-text)] opacity-60 font-mono uppercase font-black">
                                          Tether
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </Field>
                                <Field name="usdt-qr-url" className="col-span-1 space-y-2 sm:col-span-2">
                                  <FieldLabel className="block text-xs font-bold uppercase tracking-wider text-[var(--theme-text)] opacity-80">
                                    USDT QR Code URL
                                  </FieldLabel>
                                  <div className="flex gap-4 items-center">
                                    <Input
                                      type="text"
                                      value={siteConfig.usdtQrUrl || ""}
                                      onChange={(e) => setSiteConfig({ ...siteConfig, usdtQrUrl: e.target.value })}
                                      className="theme-input flex-1 px-4 py-3 text-sm font-mono focus:border-teal-500"
                                      placeholder="https://example.com/qr.png"
                                    />
                                    <div
                                      className="w-12 h-12 rounded-[var(--theme-radius)] bg-[var(--theme-card-bg)] border border-[var(--theme-card-border)] flex items-center justify-center p-1.5 shrink-0 shadow-sm"
                                      title="QR Code Preview"
                                    >
                                      {siteConfig.usdtQrUrl ? (
                                        <img
                                          src={siteConfig.usdtQrUrl}
                                          alt="QR Code"
                                          className="w-full h-full object-contain"
                                          onError={(e) => {
                                            (e.target as HTMLElement).style.display = "none";
                                          }}
                                        />
                                      ) : (
                                        <span className="text-[12px] text-[var(--theme-text)] opacity-60 font-mono uppercase font-black">
                                          QR
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </Field>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </TabsPanel>
                    <TabsPanel value="giftcodes">
                      <div className="space-y-6 py-4 animate-in fade-in duration-200">
                        {/* Subtab Header */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div>
                            <h3 className="text-base font-bold text-[var(--theme-text)] flex items-center gap-2">
                              <Gift className="w-5 h-5 text-[var(--theme-primary)]" />
                              Manage Gift Codes
                            </h3>
                            <p className="text-xs text-[var(--theme-text)] opacity-70 mt-1">
                              Generate and distribute bonus gift codes with precise custom expirations.
                            </p>
                          </div>
                          <Button
                            type="button"
                            onClick={() => {
                              setNewGiftCode("");
                              setNewGiftCodeAmount(5000);
                              setNewGiftCodeMax(100);
                              const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
                              setNewGiftCodeExpiryDateTime(d.toISOString().slice(0, 16));
                              setIsCreateGiftModalOpen(true);
                            }}
                            className="btn-3d-primary flex shrink-0 cursor-pointer items-center gap-2 rounded-[var(--theme-radius)] px-4 py-2.5 text-xs font-extrabold text-white shadow-md transition-all active:translate-y-1"
                          >
                            <Plus className="h-4 w-4" />
                            Create Gift Code
                          </Button>
                        </div>

                        {/* Gift Code Folders Grid */}
                        {giftCodesList.length === 0 ? (
                          <div className="flex flex-col items-center justify-center py-12 px-4 rounded-[var(--theme-radius)] bg-[var(--theme-card-bg)] border border-dashed border-[var(--theme-card-border)] text-center">
                            <Gift className="w-8 h-8 text-[var(--theme-text)] opacity-40 mb-2 stroke-1" />
                            <p className="text-xs text-[var(--theme-text)] opacity-60">
                              No active gift folders. Click the button above to launch one.
                            </p>
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                            {giftCodesList.map((gc: any) => {
                              const isExpired = new Date(gc.expiryDate).getTime() < Date.now();
                              const isActive = gc.status === "active" && !isExpired;
                              return (
                                <motion.button
                                  key={gc.id}
                                  type="button"
                                  aria-label={`View gift code ${gc.code}`}
                                  onClick={() => {
                                    setSelectedGiftCode(gc);
                                    setIsDeleteGiftConfirmOpen(false);
                                  }}
                                  whileHover={{ y: -2 }}
                                  whileTap={{ scale: 0.98 }}
                                  className="group relative flex min-h-[120px] w-full cursor-pointer flex-col justify-between overflow-hidden rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 text-left shadow-md transition-all duration-200 select-none hover:border-[var(--theme-primary)]"
                                >
                                  <span className="absolute -top-[1px] left-4 block h-[3px] w-12 rounded-b-md bg-amber-500 shadow-sm transition-colors group-hover:bg-amber-400" />

                                  <span className="flex items-start justify-between">
                                    <span className="inline-block rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/90 p-2 backdrop-blur-xl transition-colors group-hover:border-[var(--theme-primary)]">
                                      <Gift
                                        className={`h-4 w-4 ${isActive ? "text-[var(--theme-primary)]" : "text-[var(--theme-text)] opacity-40"}`}
                                      />
                                    </span>
                                    <span
                                      className={`h-2 w-2 rounded-full ${isActive ? "animate-pulse bg-emerald-500" : "bg-rose-500"}`}
                                    />
                                  </span>

                                  <span className="mt-3 block">
                                    <span className="block truncate font-mono text-xs font-bold uppercase tracking-wider text-[var(--theme-text)]">
                                      {gc.code}
                                    </span>
                                    <span className="mt-1.5 flex items-center justify-between gap-1 border-t border-[var(--theme-card-border)] pt-1.5 font-mono text-[12px] text-[var(--theme-text)] opacity-70">
                                      <span className="flex items-center gap-1">
                                        <Clock className="h-3 w-3 shrink-0 text-[var(--theme-text)] opacity-50" />
                                        <span>Timer:</span>
                                      </span>
                                      <GiftCountdown expiryDate={gc.expiryDate} />
                                    </span>
                                  </span>
                                </motion.button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </TabsPanel>
                    <TabsPanel value="checkin">
                      <div className="space-y-6 py-4">
                        <div className="flex flex-col md:flex-row md:gap-12">
                          <div className="md:w-1/3 mb-6 md:mb-0 shrink-0">
                            <h3 className="text-sm font-extrabold text-[var(--theme-text)]">Daily Check-in Config</h3>
                            <p className="text-xs text-[var(--theme-text)] opacity-70 mt-2 leading-relaxed">
                              Configure the base bonus amount and increment for consecutive daily check-ins.
                            </p>
                          </div>
                          <div className="flex-1 space-y-6">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              <Field name="checkin-base-bonus">
                                <FieldLabel className="mb-2 block text-xs font-bold text-[var(--theme-text)] opacity-80 uppercase tracking-wider">
                                  Base Bonus ({currency})
                                </FieldLabel>
                                <Input
                                  type="text"
                                  inputMode="numeric"
                                  value={String(siteConfig.checkinBaseBonus || "")}
                                  onChange={(e) =>
                                    setSiteConfig({ ...siteConfig, checkinBaseBonus: Number(e.target.value) || 0 })
                                  }
                                  className="theme-input w-full px-4 py-2.5 text-sm"
                                />
                              </Field>
                              <Field name="checkin-increment">
                                <FieldLabel className="mb-2 block text-xs font-bold text-[var(--theme-text)] opacity-80 uppercase tracking-wider">
                                  Daily Increment ({currency})
                                </FieldLabel>
                                <Input
                                  type="text"
                                  inputMode="numeric"
                                  value={String(siteConfig.checkinIncrement || "")}
                                  onChange={(e) =>
                                    setSiteConfig({ ...siteConfig, checkinIncrement: Number(e.target.value) || 0 })
                                  }
                                  className="theme-input w-full px-4 py-2.5 text-sm"
                                />
                              </Field>
                            </div>
                          </div>
                        </div>
                      </div>
                    </TabsPanel>
                    {configSubTab !== "giftcodes" && (
                      <div className="flex justify-end sticky bottom-6 z-10 pt-4">
                        <Button
                          type="submit"
                          disabled={isLoading}
                          className="btn-3d-primary flex cursor-pointer items-center gap-2 rounded-[var(--theme-radius)] px-8 py-3.5 text-sm font-black text-white shadow-xl transition-all active:translate-y-1 disabled:opacity-50"
                        >
                          {isLoading ? (
                            <Loader2 className="h-4 w-4 animate-spin text-white" />
                          ) : (
                            <Save className="h-4 w-4 text-white" />
                          )}
                          Save Configuration
                        </Button>
                      </div>
                    )}
                  </form>
                </Tabs>
                {/* Create Gift Code */}
                <Dialog
                  open={isCreateGiftModalOpen}
                  onOpenChange={(open) => {
                    if (!open && !isCreatingGiftCode) setIsCreateGiftModalOpen(false);
                  }}
                >
                  <DialogBackdrop className={adminDialogBackdropClass} />
                  <DialogContent className={`${adminDialogContentClass} max-w-md`}>
                    <div className="p-6">
                      <div className="mb-6 flex items-start justify-between">
                        <div className="flex items-center gap-2.5">
                          <div className="rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/90 p-2 text-[var(--theme-primary)] backdrop-blur-xl">
                            <Gift className="h-5 w-5" />
                          </div>
                          <div>
                            <DialogTitle className="text-sm font-extrabold text-[var(--theme-text)]">
                              Create Gift Code
                            </DialogTitle>
                            <DialogDescription className="mt-0.5 text-[11px] text-[var(--theme-text)] opacity-70">
                              Define name, values and exact expiration date.
                            </DialogDescription>
                          </div>
                        </div>
                        <DialogClose
                          aria-label="Close create gift code dialog"
                          disabled={isCreatingGiftCode}
                          className="cursor-pointer rounded-lg p-1 text-[var(--theme-text)] opacity-60 transition-colors hover:bg-[var(--theme-bg)] hover:opacity-100 disabled:opacity-40"
                        >
                          <X className="h-4 w-4" />
                        </DialogClose>
                      </div>

                      <form onSubmit={handleCreateGiftCode} className="space-y-4">
                        <Field name="gift-code-name">
                          <FieldLabel className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--theme-text)] opacity-80">
                            Code Name
                          </FieldLabel>
                          <Input
                            type="text"
                            value={newGiftCode}
                            onChange={(e) => setNewGiftCode(e.target.value)}
                            placeholder="e.g. SPECIAL777"
                            required
                            disabled={isCreatingGiftCode}
                            className="w-full rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/90 px-3 py-2 font-mono text-sm uppercase text-[var(--theme-text)] outline-none backdrop-blur-xl transition-colors focus:border-[var(--theme-primary)]"
                          />
                        </Field>

                        <div className="grid grid-cols-2 gap-4">
                          <Field name="gift-code-amount">
                            <FieldLabel className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--theme-text)] opacity-80">
                              Reward Amount ({currency})
                            </FieldLabel>
                            <Input
                              type="text"
                              inputMode="decimal"
                              value={String(newGiftCodeAmount)}
                              onChange={(e) => setNewGiftCodeAmount(Number(e.target.value))}
                              required
                              disabled={isCreatingGiftCode}
                              className="w-full rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/90 px-3 py-2 text-sm text-[var(--theme-text)] outline-none backdrop-blur-xl transition-colors focus:border-[var(--theme-primary)]"
                            />
                          </Field>
                          <Field name="gift-code-max">
                            <FieldLabel className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--theme-text)] opacity-80">
                              Max Claims
                            </FieldLabel>
                            <Input
                              type="text"
                              inputMode="decimal"
                              value={String(newGiftCodeMax)}
                              onChange={(e) => setNewGiftCodeMax(Number(e.target.value))}
                              required
                              disabled={isCreatingGiftCode}
                              className="w-full rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/90 px-3 py-2 text-sm text-[var(--theme-text)] outline-none backdrop-blur-xl transition-colors focus:border-[var(--theme-primary)]"
                            />
                          </Field>
                        </div>

                        <div>
                          <label
                            htmlFor="gift-code-expiry"
                            className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--theme-text)] opacity-80"
                          >
                            <Calendar className="h-3.5 w-3.5 text-[var(--theme-primary)]" />
                            Expiration Date &amp; Time
                          </label>
                          <input
                            id="gift-code-expiry"
                            type="datetime-local"
                            value={newGiftCodeExpiryDateTime}
                            onChange={(e) => setNewGiftCodeExpiryDateTime(e.target.value)}
                            required
                            disabled={isCreatingGiftCode}
                            className="w-full rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/90 px-3 py-2 text-sm text-[var(--theme-text)] outline-none backdrop-blur-xl transition-colors focus:border-[var(--theme-primary)]"
                          />
                        </div>

                        <div className="mt-6 flex justify-end gap-3 border-t border-[var(--theme-card-border)] pt-4">
                          <Button
                            type="button"
                            onClick={() => setIsCreateGiftModalOpen(false)}
                            disabled={isCreatingGiftCode}
                            className="cursor-pointer px-4 py-2 text-xs font-bold text-[var(--theme-text)] opacity-70 transition-colors hover:opacity-100 disabled:opacity-50"
                          >
                            Cancel
                          </Button>
                          <Button
                            type="submit"
                            disabled={isCreatingGiftCode}
                            className="btn-3d-primary flex cursor-pointer items-center gap-2 rounded-[var(--theme-radius)] px-5 py-2.5 text-xs font-extrabold text-white shadow-md transition-all active:translate-y-1 disabled:opacity-50"
                          >
                            {isCreatingGiftCode ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                Creating...
                              </>
                            ) : (
                              "Deploy Code"
                            )}
                          </Button>
                        </div>
                      </form>
                    </div>
                  </DialogContent>
                </Dialog>

                {/* View Gift Code Details */}
                <Dialog
                  open={Boolean(selectedGiftCode)}
                  onOpenChange={(open) => {
                    if (!open && !isDeletingGiftCode) {
                      setSelectedGiftCode(null);
                      setIsDeleteGiftConfirmOpen(false);
                    }
                  }}
                >
                  <DialogBackdrop className={adminDialogBackdropClass} />
                  <DialogContent className={`${adminDialogContentClass} max-w-md`}>
                    <div className="p-6">
                      <div className="mb-5 flex items-start justify-between">
                        <div className="flex items-center gap-2.5">
                          <div className="rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/90 p-2 text-[var(--theme-primary)] backdrop-blur-xl">
                            <Folder className="h-5 w-5 fill-[var(--theme-primary)]/10" />
                          </div>
                          <div>
                            <DialogTitle className="flex items-center gap-1.5 font-mono text-sm font-bold uppercase tracking-wider text-[var(--theme-text)]">
                              {selectedGiftCode?.code ?? ""}
                            </DialogTitle>
                            <DialogDescription className="sr-only">
                              Gift code details, claims and deletion controls
                            </DialogDescription>
                          </div>
                        </div>
                        <DialogClose
                          aria-label="Close gift code details"
                          disabled={isDeletingGiftCode}
                          className="cursor-pointer rounded-lg p-1 text-[var(--theme-text)] opacity-60 transition-colors hover:bg-[var(--theme-bg)] hover:opacity-100 disabled:opacity-40"
                        >
                          <X className="h-4 w-4" />
                        </DialogClose>
                      </div>

                      {selectedGiftCode && (
                        <div className="space-y-4">
                          <div className="flex items-center justify-between rounded-[var(--theme-radius)] border border-[var(--theme-card-border)]/55 bg-[var(--theme-card-bg)]/90 p-2.5 backdrop-blur-xl">
                            <span className="pl-1 font-mono text-xs font-bold text-[var(--theme-text)]">
                              {selectedGiftCode.code}
                            </span>
                            <Tooltip>
                              <TooltipTrigger
                                aria-label="Copy gift code"
                                onClick={() => {
                                  navigator.clipboard.writeText(selectedGiftCode.code);
                                  toast.success("Code copied to clipboard!");
                                }}
                                className="cursor-pointer rounded-lg p-1.5 text-[var(--theme-text)] opacity-70 transition-all hover:bg-[var(--theme-card-bg)] hover:opacity-100"
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </TooltipTrigger>
                              <TooltipContent className="z-[120]">Copy code</TooltipContent>
                            </Tooltip>
                          </div>

                          <div className="grid grid-cols-2 gap-3">
                            <div className="rounded-[var(--theme-radius)] border border-[var(--theme-card-border)]/30 bg-[var(--theme-card-bg)]/90 p-3 backdrop-blur-xl">
                              <span className="mb-0.5 block text-[12px] text-[var(--theme-text)] opacity-60">
                                Bonus Amount
                              </span>
                              <span className="text-sm font-bold text-[var(--theme-text)]">
                                {formatCurrency(selectedGiftCode.amount)}
                              </span>
                            </div>
                            <div className="rounded-[var(--theme-radius)] border border-[var(--theme-card-border)]/30 bg-[var(--theme-card-bg)]/90 p-3 backdrop-blur-xl">
                              <span className="mb-0.5 block text-[12px] text-[var(--theme-text)] opacity-60">
                                Folder Status
                              </span>
                              <span
                                className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[12px] font-bold uppercase ${
                                  selectedGiftCode.status === "active" &&
                                  new Date(selectedGiftCode.expiryDate).getTime() > Date.now()
                                    ? "border border-emerald-500/20 bg-emerald-500/10 text-emerald-500"
                                    : "border border-rose-500/20 bg-rose-500/10 text-rose-500"
                                }`}
                              >
                                {selectedGiftCode.status === "active" &&
                                new Date(selectedGiftCode.expiryDate).getTime() > Date.now()
                                  ? "active"
                                  : "expired"}
                              </span>
                            </div>
                          </div>

                          <div className="space-y-1 rounded-[var(--theme-radius)] border border-[var(--theme-card-border)]/40 bg-[var(--theme-bg)] p-3.5">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-medium text-[var(--theme-text)] opacity-70">Time Remaining:</span>
                              <GiftCountdown expiryDate={selectedGiftCode.expiryDate} />
                            </div>
                          </div>

                          <div className="space-y-2 rounded-[var(--theme-radius)] border border-[var(--theme-card-border)]/30 bg-[var(--theme-card-bg)]/90 p-3.5 backdrop-blur-xl">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-[var(--theme-text)] opacity-70">Claims Redeemed</span>
                              <span className="font-mono font-semibold text-[var(--theme-text)]">
                                {selectedGiftCode.currentRedemptions} / {selectedGiftCode.maxRedemptions}
                              </span>
                            </div>
                            <div
                              role="progressbar"
                              aria-label="Claims redeemed"
                              aria-valuemin={0}
                              aria-valuemax={selectedGiftCode.maxRedemptions || undefined}
                              aria-valuenow={selectedGiftCode.currentRedemptions || 0}
                              className="h-1.5 w-full overflow-hidden rounded-full border border-[var(--theme-card-border)]/20 bg-[var(--theme-card-bg)]"
                            >
                              <div
                                className="h-full bg-[var(--theme-primary)] transition-all duration-300"
                                style={{
                                  width: `${Math.min(
                                    100,
                                    (selectedGiftCode.currentRedemptions / selectedGiftCode.maxRedemptions) * 100
                                  )}%`
                                }}
                              />
                            </div>
                          </div>

                          <div className="space-y-1 rounded-[var(--theme-radius)] border border-[var(--theme-card-border)]/30 bg-[var(--theme-bg)] p-3">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-[var(--theme-text)] opacity-50">Scheduled Expiry:</span>
                              <span className="font-mono font-medium text-[var(--theme-text)]">
                                {new Date(selectedGiftCode.expiryDate).toLocaleString()}
                              </span>
                            </div>
                          </div>

                          <div className="mt-6 border-t border-[var(--theme-card-border)] pt-4">
                            {isDeleteGiftConfirmOpen ? (
                              <div className="space-y-3 rounded-[var(--theme-radius)] border border-rose-500/25 bg-rose-500/10 p-3.5">
                                <p className="text-xs font-medium leading-relaxed text-rose-500">
                                  Are you absolutely sure? This will delete the gift code permanently and end any future
                                  claims.
                                </p>
                                <div className="flex justify-end gap-2.5">
                                  <Button
                                    type="button"
                                    disabled={isDeletingGiftCode}
                                    onClick={() => setIsDeleteGiftConfirmOpen(false)}
                                    className="theme-btn-secondary cursor-pointer px-3 py-1.5 text-xs"
                                  >
                                    Cancel
                                  </Button>
                                  <Button
                                    type="button"
                                    disabled={isDeletingGiftCode}
                                    onClick={() => void handleDeleteGiftCode(selectedGiftCode.id)}
                                    className="flex cursor-pointer items-center gap-1.5 rounded-[var(--theme-radius)] bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white transition-all hover:bg-rose-600 disabled:opacity-50"
                                  >
                                    {isDeletingGiftCode ? (
                                      <>
                                        <Loader2 className="h-3 w-3 animate-spin" />
                                        Deleting...
                                      </>
                                    ) : (
                                      "Confirm Delete"
                                    )}
                                  </Button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex items-center justify-between">
                                <span className="text-[12px] text-[var(--theme-text)] opacity-50">
                                  Deleted codes cannot be redeemed.
                                </span>
                                <Button
                                  type="button"
                                  onClick={() => setIsDeleteGiftConfirmOpen(true)}
                                  className="flex cursor-pointer items-center gap-1.5 rounded-[var(--theme-radius)] border border-rose-500/25 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-500 transition-colors hover:bg-rose-500/25"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Delete Gift Code
                                </Button>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </DialogContent>
                </Dialog>
              </div>
            )}

            {/* TAB: PROFILE */}
            {activeAdminTab === "profile" && (
              <div className="animate-in fade-in slide-in-from-bottom-2 duration-300 space-y-6">
                <form onSubmit={handleSaveSiteConfig} className="theme-card p-6 sm:p-8 max-w-xl space-y-6">
                  <div>
                    <h3 className="text-base font-black text-[var(--theme-text)]">Admin Profile Credentials</h3>
                    <p className="text-xs text-[var(--theme-text)] opacity-70 mt-1">
                      Manage system password and override standard administrator login details.
                    </p>
                  </div>

                  <div className="space-y-4">
                    <Field name="admin-role" disabled>
                      <FieldLabel className={`${adminFieldLabelClass} tracking-widest`}>Role</FieldLabel>
                      <Input
                        type="text"
                        disabled
                        value="System Administrator"
                        className="theme-input w-full cursor-not-allowed px-4 py-3 font-sans text-sm text-[var(--theme-text)] opacity-50"
                      />
                    </Field>
                    <Field name="admin-username">
                      <FieldLabel className={`${adminFieldLabelClass} tracking-widest`}>Admin Username</FieldLabel>
                      <Input
                        type="text"
                        autoComplete="username"
                        value={siteConfig.adminUsername}
                        onChange={(e) => setSiteConfig({ ...siteConfig, adminUsername: e.target.value })}
                        className="theme-input w-full px-4 py-3 font-sans text-sm"
                      />
                    </Field>
                    <Field name="admin-phone-profile">
                      <FieldLabel className={`${adminFieldLabelClass} tracking-widest`}>Admin Phone Number</FieldLabel>
                      <Input
                        type="text"
                        inputMode="tel"
                        autoComplete="tel"
                        value={siteConfig.adminPhone}
                        onChange={(e) => setSiteConfig({ ...siteConfig, adminPhone: e.target.value })}
                        className="theme-input w-full px-4 py-3 font-mono text-sm"
                      />
                    </Field>
                    <Field name="admin-pass-profile">
                      <FieldLabel className={`${adminFieldLabelClass} tracking-widest`}>Admin Password</FieldLabel>
                      <Input
                        type="password"
                        autoComplete="current-password"
                        value={siteConfig.adminPass}
                        onChange={(e) => setSiteConfig({ ...siteConfig, adminPass: e.target.value })}
                        className="theme-input w-full px-4 py-3 font-mono text-sm"
                      />
                    </Field>
                  </div>

                  <Separator className="bg-[var(--theme-card-border)]" />

                  <div className="flex justify-start pt-2">
                    <Button
                      type="submit"
                      disabled={isLoading}
                      className="btn-3d-primary flex cursor-pointer items-center gap-2 rounded-[var(--theme-radius)] px-8 py-3.5 text-xs font-black uppercase tracking-wider text-white transition-all active:translate-y-1 disabled:opacity-50"
                    >
                      {isLoading ? (
                        <Loader2 className="h-4 w-4 animate-spin text-white" />
                      ) : (
                        <Save className="h-4 w-4 text-white" />
                      )}
                      Save Profile Settings
                    </Button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Announcement editor */}
      <Dialog
        open={isCreatingAnnx}
        onOpenChange={(open) => {
          if (!open) {
            setIsCreatingAnnx(false);
            setEditingAnnx(null);
          }
        }}
      >
        <DialogBackdrop className={adminDialogBackdropClass} />
        <DialogContent className={`${adminDialogContentClass} max-w-lg`}>
          <div className="flex items-center justify-between border-b border-[var(--theme-card-border)] bg-[var(--theme-bg)] px-6 py-4">
            <DialogTitle className="text-lg font-extrabold text-[var(--theme-text)]">
              {editingAnnx
                ? editingAnnx.category === "news"
                  ? "Edit News Item"
                  : "Edit Announcement"
                : annCategory === "news"
                  ? "Create News Item"
                  : "Create Announcement"}
            </DialogTitle>
            <DialogClose
              aria-label="Close announcement editor"
              className="cursor-pointer text-[var(--theme-text)] opacity-60 transition-colors hover:opacity-100"
            >
              <X className="h-5 w-5" />
            </DialogClose>
          </div>
          <form id="ann-form" onSubmit={handleSaveAnnouncement} className="space-y-4 p-6">
            <Field name="ann-title">
              <FieldLabel className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--theme-text)] opacity-80">
                Title
              </FieldLabel>
              <Input
                type="text"
                required
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                className="w-full rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/90 px-3.5 py-2.5 text-sm text-[var(--theme-text)] outline-none backdrop-blur-xl transition-colors focus:border-[var(--theme-primary)]"
                placeholder="e.g. System Maintenance"
              />
            </Field>
            <Field name="ann-message">
              <FieldLabel className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--theme-text)] opacity-80">
                Message
              </FieldLabel>
              <Textarea
                required
                value={annMessage}
                onChange={(e) => setAnnMessage(e.target.value)}
                rows={4}
                className="w-full resize-none rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/90 px-3.5 py-2.5 text-sm text-[var(--theme-text)] outline-none backdrop-blur-xl transition-colors focus:border-[var(--theme-primary)]"
                placeholder="Details of the announcement..."
              />
            </Field>
            <Field name="ann-category">
              <FieldLabel className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--theme-text)] opacity-80">
                Category
              </FieldLabel>
              <Select
                items={ANN_CATEGORY_OPTIONS}
                value={annCategory}
                onValueChange={(value) => {
                  if (value) setAnnCategory(value);
                }}
              >
                <SelectTrigger className="flex h-10 w-full items-center justify-between gap-2 rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/90 px-3.5 text-sm text-[var(--theme-text)] outline-none backdrop-blur-xl focus:border-[var(--theme-primary)]">
                  <SelectValue placeholder="Announcement (Alerts)" />
                  <ChevronDown className="h-4 w-4 opacity-60" />
                </SelectTrigger>
                <SelectContent className={adminSelectContentClass}>
                  {ANN_CATEGORY_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value} className={adminSelectItemClass}>
                      {option.label}
                      <SelectItemIndicator>
                        <Check className="h-3.5 w-3.5" />
                      </SelectItemIndicator>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {annCategory === "news" && (
              <>
                <Field name="ann-image-url">
                  <FieldLabel className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--theme-text)] opacity-80">
                    Image URL (For News)
                  </FieldLabel>
                  <Input
                    type="url"
                    value={annImageUrl}
                    onChange={(e) => setAnnImageUrl(e.target.value)}
                    className="w-full rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/90 px-3.5 py-2.5 text-sm text-[var(--theme-text)] outline-none backdrop-blur-xl transition-colors focus:border-[var(--theme-primary)]"
                    placeholder="https://images.unsplash.com/..."
                  />
                </Field>
                <Field name="ann-tag">
                  <FieldLabel className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--theme-text)] opacity-80">
                    Tag (For News)
                  </FieldLabel>
                  <Input
                    type="text"
                    value={annTag}
                    onChange={(e) => setAnnTag(e.target.value)}
                    className="w-full rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/90 px-3.5 py-2.5 text-sm text-[var(--theme-text)] outline-none backdrop-blur-xl transition-colors focus:border-[var(--theme-primary)]"
                    placeholder="e.g. GRID OPTIMIZATION"
                  />
                </Field>
                <Field name="ann-alert-users" className="flex flex-row items-center gap-2 pb-1 pt-1">
                  <Checkbox
                    aria-label="Alert Users (Broadcast to User Alerts history)"
                    checked={annAlertUsers}
                    onCheckedChange={(checked) => setAnnAlertUsers(checked === true)}
                    className="grid h-4 w-4 shrink-0 place-items-center rounded border border-[var(--theme-card-border)] bg-[var(--theme-bg)] text-[var(--theme-primary)] data-[checked]:bg-[var(--theme-primary)] data-[checked]:text-white"
                  >
                    <CheckboxIndicator>
                      <Check className="h-3 w-3" />
                    </CheckboxIndicator>
                  </Checkbox>
                  <FieldLabel className="cursor-pointer select-none text-xs font-bold text-[var(--theme-text)] opacity-80">
                    Alert Users (Broadcast to User Alerts history)
                  </FieldLabel>
                </Field>
              </>
            )}
            <Field name="ann-link">
              <FieldLabel className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--theme-text)] opacity-80">
                Read More URL (optional)
              </FieldLabel>
              <Input
                type="url"
                value={annLink}
                onChange={(e) => setAnnLink(e.target.value)}
                className="w-full rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/90 px-3.5 py-2.5 text-sm text-[var(--theme-text)] outline-none backdrop-blur-xl transition-colors focus:border-[var(--theme-primary)]"
                placeholder="https://..."
              />
            </Field>
          </form>
          <div className="flex shrink-0 justify-end gap-3 border-t border-[var(--theme-card-border)] bg-[var(--theme-bg)] px-6 py-4">
            <DialogClose className="cursor-pointer px-4 py-2 text-sm font-bold text-[var(--theme-text)] opacity-70 transition-colors hover:opacity-100">
              Cancel
            </DialogClose>
            <Button
              type="submit"
              form="ann-form"
              disabled={isLoading}
              className="btn-3d-primary flex cursor-pointer items-center gap-2 rounded-[var(--theme-radius)] px-6 py-2.5 text-xs font-extrabold text-white shadow-md transition-all active:translate-y-1 disabled:opacity-50"
            >
              {isLoading ? <Loader className="h-4 w-4 animate-spin" /> : editingAnnx ? "Save Changes" : "Publish"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(userToOverride)}
        onOpenChange={(open) => {
          if (!open) setUserToOverride(null);
        }}
      >
        <DialogBackdrop className={adminDialogBackdropClass} />
        <DialogContent className={`${adminDialogContentClass} max-w-sm`}>
          <div className="flex items-center justify-between border-b border-[var(--theme-card-border)] bg-[var(--theme-bg)] px-6 py-4">
            <div>
              <DialogTitle className="text-lg font-extrabold text-[var(--theme-text)]">Reset User Password</DialogTitle>
              <DialogDescription className="mt-1 text-xs text-[var(--theme-text)] opacity-70">
                For {userToOverride?.phone ?? ""}
              </DialogDescription>
            </div>
            <DialogClose
              aria-label="Close reset password dialog"
              className="cursor-pointer text-[var(--theme-text)] opacity-60 transition-colors hover:opacity-100"
            >
              <X className="h-5 w-5" />
            </DialogClose>
          </div>
          <form id="pass-form" onSubmit={handleOverrideUserPassword} className="space-y-4 p-6">
            <Field name="new-override-password">
              <FieldLabel className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--theme-text)] opacity-80">
                New Password
              </FieldLabel>
              <Input
                type="text"
                required
                value={newOverridePassword}
                onChange={(e) => setNewOverridePassword(e.target.value)}
                className="w-full rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/90 px-3 py-2 text-sm text-[var(--theme-text)] outline-none backdrop-blur-xl focus:border-[var(--theme-primary)]"
                placeholder="e.g. 123456"
              />
            </Field>
          </form>
          <div className="flex shrink-0 justify-end gap-3 border-t border-[var(--theme-card-border)] bg-[var(--theme-bg)] px-6 py-4">
            <DialogClose className="cursor-pointer px-4 py-2 text-sm font-medium text-[var(--theme-text)] opacity-70 transition-colors hover:opacity-100">
              Cancel
            </DialogClose>
            <Button
              type="submit"
              form="pass-form"
              disabled={isLoading}
              className="btn-3d-primary cursor-pointer rounded-[var(--theme-radius)] px-5 py-2.5 text-sm font-black text-white shadow-md transition-all active:translate-y-1 disabled:opacity-50"
            >
              Update Password
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(userToAdjust)}
        onOpenChange={(open) => {
          if (!open && !isLoading) setUserToAdjust(null);
        }}
      >
        <DialogBackdrop className={adminDialogBackdropClass} />
        <DialogContent className={`${adminDialogContentClass} max-w-sm`}>
          <div className="flex items-center justify-between border-b border-[var(--theme-card-border)] bg-[var(--theme-bg)] px-6 py-4">
            <div>
              <DialogTitle className="text-lg font-extrabold text-[var(--theme-text)]">Edit Balance</DialogTitle>
              <DialogDescription className="mt-1 text-xs text-[var(--theme-text)] opacity-70">
                {userToAdjust?.phone ?? ""}
                {userToAdjust?.username ? ` \u00b7 ${userToAdjust.username}` : ""}
              </DialogDescription>
            </div>
            <DialogClose
              aria-label="Close edit balance dialog"
              className="cursor-pointer text-[var(--theme-text)] opacity-60 transition-colors hover:opacity-100"
            >
              <X className="h-5 w-5" />
            </DialogClose>
          </div>
          <form id="adjust-balance-form" onSubmit={handleAdjustBalance} className="space-y-4 p-6">
            <div className="rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/90 px-3 py-2">
              <div className="text-[10px] font-black uppercase tracking-wider opacity-60">Balance</div>
              <div className="mt-0.5 text-sm font-extrabold">
                {userToAdjust ? formatCurrency(Number(userToAdjust.points) || 0) : ""}
              </div>
            </div>

            <Field name="adjust-direction">
              <FieldLabel className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--theme-text)] opacity-80">
                Direction
              </FieldLabel>
              <SegmentedControl
                value={adjustDirection}
                onValueChange={(value) => {
                  if (value === "credit" || value === "debit") setAdjustDirection(value);
                }}
                aria-label="Adjustment direction"
                className="relative flex gap-1 rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/40 p-1"
              >
                <SegmentedControlIndicator className="rounded-lg bg-[var(--theme-primary)]" />
                <SegmentedControlItem
                  value="credit"
                  className="relative z-10 flex-1 rounded-lg px-3 py-2 text-sm font-bold text-[var(--theme-text)] opacity-70 data-[checked]:text-white data-[checked]:opacity-100"
                >
                  Credit (+)
                </SegmentedControlItem>
                <SegmentedControlItem
                  value="debit"
                  className="relative z-10 flex-1 rounded-lg px-3 py-2 text-sm font-bold text-[var(--theme-text)] opacity-70 data-[checked]:text-white data-[checked]:opacity-100"
                >
                  Debit (−)
                </SegmentedControlItem>
              </SegmentedControl>
            </Field>

            <Field name="adjust-amount">
              <FieldLabel className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--theme-text)] opacity-80">
                Amount (UGX)
              </FieldLabel>
              <Input
                type="number"
                step="1"
                min="1"
                required
                value={adjustAmount}
                onChange={(e) => setAdjustAmount(e.target.value)}
                className="w-full rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/90 px-3 py-2 text-sm text-[var(--theme-text)] outline-none backdrop-blur-xl focus:border-[var(--theme-primary)]"
                placeholder="e.g. 5000"
              />
            </Field>

            <Field name="adjust-reason">
              <FieldLabel className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--theme-text)] opacity-80">
                Reason (optional)
              </FieldLabel>
              <Input
                type="text"
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                maxLength={200}
                className="w-full rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)]/90 px-3 py-2 text-sm text-[var(--theme-text)] outline-none backdrop-blur-xl focus:border-[var(--theme-primary)]"
                placeholder="Kept in the admin audit trail"
              />
            </Field>
          </form>
          <div className="flex shrink-0 justify-end gap-3 border-t border-[var(--theme-card-border)] bg-[var(--theme-bg)] px-6 py-4">
            <DialogClose className="cursor-pointer px-4 py-2 text-sm font-medium text-[var(--theme-text)] opacity-70 transition-colors hover:opacity-100">
              Cancel
            </DialogClose>
            <Button
              type="submit"
              form="adjust-balance-form"
              disabled={isLoading}
              className="btn-3d-primary cursor-pointer rounded-[var(--theme-radius)] px-5 py-2.5 text-sm font-black text-white shadow-md transition-all active:translate-y-1 disabled:opacity-50"
            >
              {isLoading ? "Applying..." : "Apply Adjustment"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(confirmDialog)}
        onOpenChange={(open) => {
          if (!open && !isLoading) setConfirmDialog(null);
        }}
      >
        <AlertDialogBackdrop className={adminDialogBackdropClass} />
        <AlertDialogContent className={`${adminDialogContentClass} z-[130] max-w-sm`}>
          <AlertDialogTitle className="border-b border-[var(--theme-card-border)] bg-[var(--theme-bg)] px-6 py-4 text-lg font-extrabold text-[var(--theme-text)]">
            {confirmDialog?.title ?? ""}
          </AlertDialogTitle>
          <AlertDialogDescription className="px-6 py-5 text-sm leading-relaxed text-[var(--theme-text)]">
            {confirmDialog?.message ?? ""}
          </AlertDialogDescription>
          <div className="flex shrink-0 justify-end gap-3 border-t border-[var(--theme-card-border)] bg-[var(--theme-bg)] px-6 py-4">
            <AlertDialogClose
              disabled={isLoading}
              className="cursor-pointer px-4 py-2 text-sm font-medium text-[var(--theme-text)] opacity-70 transition-colors hover:opacity-100 disabled:opacity-50"
            >
              Cancel
            </AlertDialogClose>
            <Button
              type="button"
              disabled={isLoading || !confirmDialog}
              onClick={() => {
                if (confirmDialog) void confirmDialog.onConfirm();
              }}
              className="btn-3d-primary flex cursor-pointer items-center gap-2 rounded-[var(--theme-radius)] px-5 py-2.5 text-sm font-black text-white transition-all active:translate-y-1 disabled:opacity-50"
            >
              {isLoading ? <Loader className="h-4 w-4 animate-spin text-white" /> : "Confirm"}
            </Button>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
