/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from "react";
import { UserProfile } from "../types";
import { useCurrency } from "../currency";
import {
  Phone,
  Lock,
  Eye,
  EyeOff,
  User,
  Hash,
  ChevronLeft,
  ChevronDown,
  ArrowRight,
  Gift,
  Link2,
  Mail,
  Send,
  CheckCircle2,
  X,
  Info,
  Bot,
  Activity,
  BarChart3,
  Gauge,
  ShieldCheck,
  AlertTriangle,
  Layers,
  Wallet,
  LineChart,
  Landmark,
  Trophy,
  Vote,
  Globe2
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { toast } from "sonner";
import { BrandLogo } from "./BrandLogo";
import { AvatarDialog, DiceBearAvatar } from "./AvatarPicker";
import { DEFAULT_AVATAR_STYLE, avatarStyleOf, diceBearAvatarUrl } from "../utils/avatar";
import { fixGitHubImageUrl } from "../utils/imageUtils";
import TelegramLoginButton from "./TelegramLoginButton";
import { useTelegramLogin } from "../hooks/useTelegramLogin";
import { useReducedMotion } from "../hooks/useReducedMotion";

interface AuthViewProps {
  onAuthSuccess: (profile: UserProfile) => void;
  siteConfig?: any;
}

type AuthScreen = "welcome" | "login" | "register" | "support";

const PHONE_PATTERN = /^\d{9,10}$/;
// Country selector for the phone field. Flags live in /public/flags (served at
// /flags/* by Vite in dev and copied into dist/ for production). Numbers are
// stored as local digits server-side (PHONE_PATTERN 9-10 digits), so the dial
// code is display context only and never sent in the payload.
const PHONE_COUNTRIES = [
  { code: "UG", name: "Uganda", dialCode: "+256", flag: "/flags/uganda.svg", example: "700 123 456" },
  { code: "RW", name: "Rwanda", dialCode: "+250", flag: "/flags/rwanda.svg", example: "788 123 456" },
  { code: "TZ", name: "Tanzania", dialCode: "+255", flag: "/flags/tanzania.svg", example: "754 123 456" },
  { code: "KE", name: "Kenya", dialCode: "+254", flag: "/flags/kenya.svg", example: "712 345 678" },
  { code: "ZA", name: "South Africa", dialCode: "+27", flag: "/flags/south-africa.svg", example: "71 234 5678" },
  { code: "NG", name: "Nigeria", dialCode: "+234", flag: "/flags/nigeria.png", example: "803 123 4567" }
] as const;

type PhoneCountry = (typeof PHONE_COUNTRIES)[number];

/* ------------------------------------------------------------------ *
 * Landing content
 * ------------------------------------------------------------------ */

const MARKETS = [
  {
    title: "Politics",
    copy: "Elections, policy and public decisions, priced by the crowd.",
    icon: Landmark
  },
  {
    title: "Sports",
    copy: "Match outcomes and season questions, one Yes/No at a time.",
    icon: Trophy
  },
  {
    title: "Economy",
    copy: "Rates, inflation and market calls that move real numbers.",
    icon: LineChart
  },
  {
    title: "Culture",
    copy: "Awards, releases and the stories everyone is arguing about.",
    icon: Globe2
  }
];

const STEPS = [
  {
    title: "Create your account",
    copy: "Sign up with your email and password. No paperwork, no waiting room.",
    icon: User
  },
  {
    title: "Fund your balance",
    copy: "Deposit once. The same balance stakes polls and funds withdrawals.",
    icon: Wallet
  },
  {
    title: "Pick a side",
    copy: "Vote for free, or stake on Yes or No and watch the pool move.",
    icon: Vote
  }
];

const VISIBILITY = [
  {
    title: "Live odds",
    copy: "The percentage is the pool ratio, updated as people stake. Nothing is hidden behind a quote.",
    icon: Gauge
  },
  {
    title: "Payout preview",
    copy: "See the multiplier and what your stake would return if the poll closed right now.",
    icon: Activity
  },
  {
    title: "Your positions",
    copy: "Open, won, lost or refunded. Every stake is a row you can follow to settlement.",
    icon: Layers
  },
  {
    title: "Transparent terms",
    copy: "Rules, resolution source, rake and the settlement receipt are published with the poll.",
    icon: ShieldCheck
  }
];

const NAV_ITEMS = [
  { label: "Markets", id: "markets" },
  { label: "How it works", id: "cycles" },
  { label: "Trust", id: "visibility" },
  { label: "FAQ", id: "faq" }
];

const FAQS = [
  {
    q: "How are the odds set?",
    a: "By the pools themselves. The share of money (or votes) on each side is the implied probability, so 62% on Yes means 62% of the pool backed Yes."
  },
  {
    q: "Can I lose money?",
    a: "On a staked poll, yes. If your side does not win, your stake is gone. Free polls cost nothing and simply count your vote."
  },
  {
    q: "How is the winner decided?",
    a: "After the poll closes, an outcome is resolved. An admin can settle directly, or a resolution is proposed, confirmed, held through a challenge window and finalized. The poll page shows the receipt."
  },
  {
    q: "What happens if a poll is voided?",
    a: "Every open stake is refunded exactly once to the balance, the pools are zeroed, and the poll is marked void with a reason."
  },
  {
    q: "What is a multiplier?",
    a: "What a stake would return if the poll closed now: (1 - rake) x total pool / your side's pool. It moves as others stake, so it is an estimate, not a promise."
  },
  {
    q: "Is there a minimum deposit?",
    a: "Yes. The exact figure is shown on the deposit screen and in the footer of the amount field."
  },
  {
    q: "How do withdrawals work?",
    a: "Request a payout from your balance to Mobile Money or USDT. The minimum, maximum and fee are shown before you confirm."
  }
];

/* ------------------------------------------------------------------ *
 * Primitives
 * ------------------------------------------------------------------ */

function AuthField({
  icon,
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { icon: React.ReactNode }) {
  return (
    <div className="relative">
      <span className="absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 text-[var(--theme-text)] opacity-40 pointer-events-none [&>svg]:w-4 [&>svg]:h-4 sm:[&>svg]:w-5 sm:[&>svg]:h-5">
        {icon}
      </span>
      <input
        {...props}
        className={`w-full pl-10 pr-10 py-3 sm:pl-12 sm:py-3.5 bg-[var(--theme-card-bg)] border border-[var(--theme-card-border)] rounded-[10px] text-[var(--theme-text-muted)] placeholder:text-[var(--theme-text-muted)] placeholder:font-normal placeholder:text-[14px] sm:placeholder:text-[13.5px] text-[14px] sm:text-[13.5px] font-sans font-medium outline-none transition-colors focus:border-[var(--theme-primary)] select-text ${className ?? ""}`}
      />
    </div>
  );
}

function CountrySelect({ value, onChange }: { value: PhoneCountry; onChange: (country: PhoneCountry) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Close on outside click or Escape so the list never traps the form.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    // Lives *inside* the input box: absolutely positioned against the field
    // wrapper, so the flag + dial code read as the start of the input rather
    // than a separate control bolted onto its left edge.
    <div className="absolute left-2.5 top-1/2 -translate-y-1/2 z-10" ref={ref}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Country code ${value.dialCode} ${value.name}`}
        onClick={() => setOpen((o) => !o)}
        className="h-9 flex items-center gap-2 pl-1.5 pr-1.5 rounded-[8px] text-[var(--theme-text)] cursor-pointer hover:bg-[var(--theme-primary)]/10 transition-colors"
      >
        <img src={value.flag} alt="" className="w-6 h-4 rounded-[2px] object-cover" draggable={false} />
        <span className="text-[13.5px] font-sans font-normal tabular-nums">{value.dialCode}</span>
        <ChevronDown className={`w-4 h-4 -ml-2 opacity-50 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open ? (
        <div
          role="listbox"
          aria-label="Country"
          className="absolute left-[-10px] top-[calc(100%+10px)] z-50 w-64 overflow-hidden rounded-xl border border-white/15 bg-black shadow-[0_16px_40px_rgba(0,0,0,0.55)]"
        >
          {PHONE_COUNTRIES.map((c) => (
            <button
              key={c.code}
              type="button"
              role="option"
              aria-selected={c.code === value.code}
              onClick={() => {
                onChange(c);
                setOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-left cursor-pointer transition-colors ${
                c.code === value.code ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10 hover:text-white"
              }`}
            >
              <img src={c.flag} alt="" className="w-6 h-4 rounded-[2px] object-cover" draggable={false} />
              <span className="flex-1 text-[13.5px] font-sans font-normal">{c.name}</span>
              <span className="text-xs font-sans font-normal tabular-nums">{c.dialCode}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Flag + dial-code prefix glued to a local-digits phone input.
 *
 *  This is the whole field: the border, the fill and the focus ring live on the
 *  single wrapper below. The flag + dial code sit inside that wrapper
 *  (absolutely positioned) rather than in a cell of their own, and the digits
 *  box is .phone-input (borderless, transparent — see index.css).
 *
 *  The dial code is display context only: the server stores phone numbers as
 *  local digits, so nothing here is sent to the API. */
function PhoneInput({
  country,
  onCountryChange,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  country: PhoneCountry;
  onCountryChange: (country: PhoneCountry) => void;
}) {
  return (
    <div>
      {/* One field, one shape: the wrapper is the input's border/fill/focus
          ring. The flag + dial code are absolutely positioned inside it, the
          digits box is transparent and borderless (see .phone-input in
          index.css) so nothing repaints as a second box. */}
      <div className="relative w-full rounded-[10px] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] transition-colors focus-within:border-[var(--theme-primary)]">
        <CountrySelect value={country} onChange={onCountryChange} />
        <input
          {...props}
          className="phone-input w-full -ml-4 pl-[124px] pr-3 sm:pr-4 py-3 sm:py-3.5 text-[var(--theme-text-muted)] placeholder:text-[var(--theme-text-muted)] placeholder:font-normal placeholder:text-[14px] sm:placeholder:text-[13.5px] text-[13.5px] sm:text-[13.5px] font-sans font-normal select-text"
        />
      </div>
    </div>
  );
}

function PrimaryButton({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className="w-full py-3 sm:py-3.5 px-5 sm:px-6 rounded-xl sm:rounded-2xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] font-sans font-bold text-[15px] flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed shadow-[0_4px_0_0_var(--theme-primary-shadow)] active:shadow-none active:translate-y-[3px]"
    >
      {children}
    </button>
  );
}

function GhostButton({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className="w-full py-3 sm:py-3.5 px-5 sm:px-6 rounded-xl sm:rounded-2xl border border-[var(--theme-card-border)] text-[var(--theme-text)] font-sans font-semibold text-[15px] flex items-center justify-center gap-2 transition-all active:scale-[0.98] bg-transparent"
    >
      {children}
    </button>
  );
}

/** Section eyebrow + heading + optional lede. Shared by every landing band. */
function SectionHead({ eyebrow, title, lede }: { eyebrow: string; title: string; lede?: string }) {
  return (
    <div className="max-w-2xl">
      <p className="text-[11px] font-sans font-black uppercase tracking-[0.16em] text-[var(--theme-primary)]">
        {eyebrow}
      </p>
      <h2 className="mt-3 font-display font-black text-[30px] leading-[1.1] tracking-tight sm:text-[38px]">{title}</h2>
      {lede ? (
        <p className="mt-4 text-[15px] font-sans leading-relaxed text-[var(--theme-text-muted)] sm:text-base">{lede}</p>
      ) : null}
    </div>
  );
}

/** Scroll-reveal wrapper: opacity + 12px rise, once, skipped for reduced motion. */
function Reveal({
  children,
  delay = 0,
  reduce,
  className
}: {
  children: React.ReactNode;
  delay?: number;
  reduce: boolean;
  className?: string;
}) {
  return (
    <motion.div
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.25 }}
      transition={{ duration: 0.28, ease: [0.23, 1, 0.32, 1], delay }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/* ------------------------------------------------------------------ *
 * P&L bar chart
 * ------------------------------------------------------------------ */

/**
 * Profit curve for a cycle. Bars scale on Y from a 0.02 baseline (never
 * scale(0)) with a 40ms stagger, fire once on scroll-in, and keep the final
 * frame as a static chart for reduced-motion users. Chrome-free on purpose:
 * no card, no legend, just the curve, the total, and the last day.
 */
function PnlBarChart({ reduce, days }: { reduce: boolean; days: number }) {
  // Deterministic curve — same shape every render, upward drift with noise.
  const bars = React.useMemo(() => {
    const count = 14;
    return Array.from({ length: count }, (_, i) => {
      const t = i / (count - 1);
      const trend = 0.34 + t * 0.66;
      const wobble = 1 + Math.sin(i * 1.9) * 0.11 + Math.cos(i * 0.7) * 0.06;
      const value = Math.max(0.08, Math.min(1, trend * wobble));
      return { i, value };
    });
  }, []);

  return (
    <div className="h-full">
      <div className="flex items-baseline justify-between gap-4">
        <span className="font-display font-black text-2xl tracking-tight sm:text-[28px]">+23%</span>
        <span className="text-[10px] font-sans font-bold uppercase tracking-[0.12em] text-[var(--theme-text-muted)]">
          Day {days}
        </span>
      </div>

      {/* Plot */}
      <div className="mt-4">
        <div
          className="pnl-plot relative flex items-end gap-[3px] sm:gap-1.5 h-32 sm:h-40"
          role="group"
          aria-label={`Illustrative profit curve rising to 23 percent over ${days} days`}
        >
          {/* baseline */}
          <div className="absolute inset-x-0 bottom-0 h-px bg-[var(--theme-card-border)]" />

          {bars.map((b, idx) => {
            const dayNumber = Math.round(((idx + 1) / bars.length) * days);
            return (
              <div key={b.i} className="relative flex-1 h-full flex items-end">
                <motion.div
                  className="pnl-bar w-full rounded-t-[4px] bg-[var(--theme-primary)]/35"
                  style={{ height: `${Math.max(3, b.value * 100)}%`, transformOrigin: "bottom" }}
                  initial={reduce ? { opacity: 0 } : { opacity: 0, scaleY: 0.02 }}
                  whileInView={{ opacity: 1, scaleY: 1 }}
                  viewport={{ once: true, amount: 0.4 }}
                  transition={
                    reduce
                      ? { duration: 0.3, delay: idx * 0.02 }
                      : {
                          duration: 0.5,
                          delay: idx * 0.04,
                          ease: [0.23, 1, 0.32, 1] as const
                        }
                  }
                  tabIndex={0}
                  role="img"
                  aria-label={`Day ${dayNumber}`}
                >
                  {/* Value tag: only the hovered/focused bar shows it. */}
                  <span className="pnl-bar-tag pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 rounded-md bg-[var(--theme-text)] px-1.5 py-0.5 text-[10px] font-sans font-bold text-[var(--theme-bg)]">
                    +{(b.value * 23).toFixed(1)}%
                  </span>
                </motion.div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Main
 * ------------------------------------------------------------------ */

export default function AuthView({ onAuthSuccess, siteConfig }: AuthViewProps) {
  const reduce = useReducedMotion();

  const [screen, setScreen] = useState<AuthScreen>("welcome");
  const [faqOpen, setFaqOpen] = useState<number | null>(0);

  const [phone, setPhone] = useState("");
  const [phoneCountry, setPhoneCountry] = useState<PhoneCountry>(PHONE_COUNTRIES[0]);
  const [username, setUsername] = useState("");
  // The account's login identifier. A phone number is only asked for on the
  // deposit and withdraw screens, where the money actually moves.
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [agreedToTerms, setAgreedToTerms] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  // Registration is two steps: the form collects the credentials, then the
  // identity screen collects the username and avatar before the account is
  // created and signed in.
  const [registerStage, setRegisterStage] = useState<"form" | "identity">("form");
  const [avatarUrl, setAvatarUrl] = useState("");

  // Password reset lives on the screen that used to file a support ticket.
  //
  // Flow: email -> code -> new password -> done. Each step is its own screen so
  // the back button and the browser's own affordances stay honest, and so a
  // half-finished reset is never mistaken for a completed one.
  //
  // Two rules drive the copy and the state machine:
  //
  // 1. The request step always advances, even when the address is unknown. The
  //    server answers 202 either way, so the UI must not try to distinguish
  //    them - a "no account found" message here would be an enumeration oracle.
  // 2. The confirm step is where failures become visible, because by then the
  //    user has proved they hold the code. Every failure there uses one message.
  type ResetStep = "request" | "code" | "done";

  const [resetStep, setResetStep] = useState<ResetStep>("request");
  const [resetEmail, setResetEmail] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [resetPassword, setResetPassword] = useState("");
  const [resetConfirm, setResetConfirm] = useState("");
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState("");
  const [resetShowPassword, setResetShowPassword] = useState(false);
  // Seconds left before a new code may be requested. The server throttles per IP
  // anyway, but the countdown makes the wait visible instead of letting the user
  // hammer "resend" and think the app is broken.
  const [resetCooldown, setResetCooldown] = useState(0);

  // Any transition out of the reset flow clears its secrets, so a code or a
  // password never survives into another screen's state.
  // Tick the resend cooldown down once a second. */
  useEffect(() => {
    if (resetCooldown <= 0) return;
    const timer = setInterval(() => {
      setResetCooldown((s) => (s <= 1 ? 0 : s - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resetCooldown]);

  const resetClearSecrets = () => {
    setResetCode("");
    setResetPassword("");
    setResetConfirm("");
    setResetError("");
    setResetShowPassword(false);
    setResetCooldown(0);
  };

  const [localSiteConfig, setLocalSiteConfig] = useState<any>(null);
  const [activeSection, setActiveSection] = useState<string>("markets");

  useEffect(() => {
    fetch("/api/config/site")
      .then((r) => r.json())
      .then((data) => {
        if (!data.error) setLocalSiteConfig(data);
      })
      .catch(() => {});
  }, []);

  const activeConfig = localSiteConfig || siteConfig;

  // Pre-login there is no account, so the country the visitor picked on the form
  // decides: Uganda shows UGX, everywhere else shows USD — the same rule the
  // dashboard applies once the account exists.
  const { formatCurrency } = useCurrency(null, Number(activeConfig?.usdtRate) || null, {
    countryCode: phoneCountry.code
  });

  // Scroll spy for the desktop nav. Picks the section whose top edge has most
  // recently crossed the sticky-header line, so the active pill follows the
  // reading position instead of flickering between neighbours.
  useEffect(() => {
    if (typeof window === "undefined" || typeof IntersectionObserver === "undefined") return;
    const sections = NAV_ITEMS.map((n) => document.getElementById(n.id)).filter((el): el is HTMLElement => !!el);
    if (!sections.length) return;

    // Above the first band (hero) nothing is active yet.
    const clearAtTop = () => {
      if (window.scrollY < 160) setActiveSection("");
    };
    clearAtTop();
    window.addEventListener("scroll", clearAtTop, { passive: true });

    const visible = new Map<string, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          visible.set(entry.target.id, entry.isIntersecting ? entry.intersectionRatio : 0);
        }
        let best = "";
        let bestRatio = 0;
        visible.forEach((ratio, id) => {
          if (ratio > bestRatio) {
            bestRatio = ratio;
            best = id;
          }
        });
        if (best) setActiveSection(best);
      },
      { rootMargin: "-30% 0px -55% 0px", threshold: [0, 0.15, 0.4, 0.75] }
    );

    sections.forEach((el) => observer.observe(el));
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", clearAtTop);
    };
  }, []);

  // Invite-link landing: ?ref=CODE (search or hash) jumps straight to
  // register with the code applied, then cleans the URL.
  useEffect(() => {
    let ref: string | null = null;
    try {
      const searchParams = new URLSearchParams(window.location.search);
      ref = searchParams.get("ref");
      if (!ref) {
        const hashIndex = window.location.hash.indexOf("?");
        if (hashIndex !== -1) {
          const hashParams = new URLSearchParams(window.location.hash.substring(hashIndex));
          ref = hashParams.get("ref");
        }
      }
    } catch (e) {}

    if (ref) {
      setScreen("register");
      setInviteCode(ref.toUpperCase());
      setTimeout(() => {
        toast.success(`Referral code applied: ${ref!.toUpperCase()}`);
      }, 500);

      try {
        const url = new URL(window.location.href);
        let changed = false;
        if (url.searchParams.has("ref")) {
          url.searchParams.delete("ref");
          changed = true;
        }
        const hashQueryIndex = url.hash.indexOf("?");
        if (hashQueryIndex !== -1) {
          const hashPath = url.hash.slice(0, hashQueryIndex);
          const hashParams = new URLSearchParams(url.hash.slice(hashQueryIndex + 1));
          if (hashParams.has("ref")) {
            hashParams.delete("ref");
            url.hash = hashParams.toString() ? `${hashPath}?${hashParams.toString()}` : hashPath;
            changed = true;
          }
        }
        if (changed) window.history.replaceState({}, document.title, `${url.pathname}${url.search}${url.hash}`);
      } catch (error) {
        console.warn("Unable to clean referral URL:", error);
      }
    }
  }, []);

  const goTo = (next: AuthScreen) => {
    setPassword("");
    setShowPassword(false);
    // Leaving the flow drops the half-finished identity step, so an avatar or
    // username from one attempt never leaks into the next.
    setRegisterStage("form");
    setAvatarUrl("");
    // Leaving the reset flow drops any half-typed code or password, so a secret
    // never sits in memory while the user is somewhere else.
    resetClearSecrets();
    setScreen(next);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "auto" });
  };

  const handleSubmit = async (e: React.FormEvent, mode: "login" | "register") => {
    e.preventDefault();

    // The register button is disabled until the Terms are accepted, but a
    // stray Enter keypress can still implicitly submit the form, so the guard
    // lives here too rather than only on the button.
    if (mode === "register" && !agreedToTerms) {
      toast.error("Please agree to the Terms of Service to continue.");
      return;
    }

    const typed = email.trim();
    const looksLikeEmail = typed.includes("@");
    const trimmedEmail = typed.toLowerCase();
    const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
    const phoneDigits = typed.replace(/[^0-9]/g, "");
    const emailOk = EMAIL_PATTERN.test(trimmedEmail) && trimmedEmail.length <= 254;
    const phoneOk = /^\d{9,10}$/.test(phoneDigits);
    if (!typed || !password) {
      toast.error("Please enter your email or phone number and password.");
      return;
    }

    if (mode === "register" ? !emailOk : !(emailOk || phoneOk)) {
      toast.error(
        mode === "register"
          ? "Enter a valid email address."
          : "Enter a valid email address or a 9 or 10 digit phone number."
      );
      return;
    }

    if (password.length < 8 || password.length > 128) {
      toast.error("Password must be between 8 and 128 characters.");
      return;
    }

    if (mode === "register") {
      // Credentials are valid; the identity screen collects the username and
      // avatar next. The account is not created until that screen's Continue.
      setRegisterStage("identity");
      return;
    }

    setIsLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(looksLikeEmail ? { email: trimmedEmail, password } : { phone: phoneDigits, password })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Authentication failed. Try again.");
      }
      onAuthSuccess(data.profile);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  // Final step of registration: create the account with the chosen identity,
  // then sign in with the same credentials so the user lands on the markets
  // without typing anything again.
  const completeRegistration = async () => {
    if (isLoading) return;
    const cleanUsername = username.trim();
    if (cleanUsername.length < 3) {
      toast.error("Pick a username with at least 3 characters.");
      return;
    }
    const avatar = avatarUrl || diceBearAvatarUrl(DEFAULT_AVATAR_STYLE, cleanUsername || email.trim().toLowerCase());

    setIsLoading(true);
    try {
      const registerRes = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
          confirmPassword: password,
          inviteCode: inviteCode.trim().toUpperCase(),
          username: cleanUsername,
          avatarUrl: avatar,
          ...(telegramIdToken ? { id_token: telegramIdToken } : {})
        })
      });
      const registered = await registerRes.json();
      if (!registerRes.ok) {
        throw new Error(registered.error || "Registration failed. Try again.");
      }

      const issuedBonus = Number(registered.profile?.points || 0);
      if (issuedBonus > 0) {
        // One-shot handoff so the dashboard can tell a new account from a
        // returning login and show the welcome bonus once.
        sessionStorage.setItem(
          `pending_welcome_bonus_${registered.profile?.phone || email}`,
          JSON.stringify({ amount: issuedBonus, issuedAt: Date.now() })
        );
      }

      const loginRes = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase(), password })
      });
      const loggedIn = await loginRes.json();
      if (!loginRes.ok) {
        throw new Error(loggedIn.error || "Account created, but sign-in failed. Please log in.");
      }
      onAuthSuccess(loggedIn.profile);
    } catch (err: any) {
      if (err.message === "Telegram verification expired. Tap the pill to reconnect.") {
        setTelegramIdToken(null);
      }
      toast.error(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleTelegramLogin = async (payload: Record<string, unknown>) => {
    setIsLoading(true);
    try {
      const response = await fetch("/api/auth/telegram/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Telegram sign-in failed.");
      onAuthSuccess(data.profile);
    } catch (error: any) {
      toast.error(error.message || "Telegram sign-in failed.");
    } finally {
      setIsLoading(false);
    }
  };

  // Register-pill Telegram state: the verified id_token is held in memory
  // only and attached to the register submit. Nothing is persisted until
  // the account is created.
  const [telegramIdToken, setTelegramIdToken] = useState<string | null>(null);
  const [telegramChecking, setTelegramChecking] = useState(false);
  const [telegramUnlinkOpen, setTelegramUnlinkOpen] = useState(false);

  // Pill tap -> Telegram popup -> DB check via the existing login endpoint:
  // 200 means this Telegram is already connected, so authenticate straight
  // in; 401 means it is free, so the pill flips to Connected and registration
  // continues as usual with the id_token attached at submit.
  const handleTelegramRegisterAuth = async (payload: Record<string, unknown>) => {
    const idToken = payload.id_token;
    if (typeof idToken !== "string" || !idToken) return;
    setTelegramChecking(true);
    try {
      const response = await fetch("/api/auth/telegram/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok) {
        onAuthSuccess(data.profile);
        return;
      }
      if (response.status === 401) {
        setTelegramIdToken(idToken);
        toast.success("Telegram connected. Finish registration to link it.");
        return;
      }
      throw new Error((data as { error?: string }).error || "Telegram verification failed. Please try again.");
    } catch (error: any) {
      toast.error(error.message || "Telegram verification failed. Please try again.");
    } finally {
      setTelegramChecking(false);
    }
  };
  const telegramRegister = useTelegramLogin(handleTelegramRegisterAuth);
  const telegramPillBusy = telegramChecking || telegramRegister.status === "loading";

  const handleTelegramPillClick = () => {
    if (telegramIdToken || telegramChecking || isLoading) return;
    if (telegramRegister.status === "failed") {
      telegramRegister.retry();
      return;
    }
    if (telegramRegister.status !== "ready") return;
    telegramRegister.authenticate();
  };

  // Password-reset request. Always advances to the code step.
  //
  // The server returns 202 whether or not the address is known, so there is
  // nothing to branch on here. Advancing unconditionally is what keeps this
  // screen from becoming an account-enumeration oracle.
  const handleResetRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const mail = resetEmail.trim();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
      setResetError("Enter a valid email address.");
      return;
    }

    setResetBusy(true);
    setResetError("");
    try {
      const res = await fetch("/api/auth/password-reset/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: mail })
      });
      // A non-2xx here is still treated as "check your inbox": the endpoint is
      // specified to answer 202 for every input, so anything else is a server
      // fault rather than a fact about the account.
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error || "Could not send the reset code. Try again.");
      }
      setResetStep("code");
      setResetCooldown(60);
    } catch (err: unknown) {
      setResetError(err instanceof Error ? err.message : "Could not send the reset code. Try again.");
    } finally {
      setResetBusy(false);
    }
  };

  // Resend without leaving the code step. Reuses the request endpoint so the
  // same rate limit and the same neutral response apply.
  const handleResendCode = async () => {
    if (resetCooldown > 0) return;
    setResetBusy(true);
    setResetError("");
    try {
      const res = await fetch("/api/auth/password-reset/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: resetEmail.trim() })
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error || "Could not resend the code.");
      }
      toast.success("A new code is on its way.", { duration: 4000 });
    } catch (err: unknown) {
      setResetError(err instanceof Error ? err.message : "Could not resend the code.");
    } finally {
      setResetBusy(false);
    }
  };

  // Password-reset confirm. This is the only step that can fail for a reason
  // the user can act on, and the server collapses every failure mode into one
  // message, so this screen repeats that one message rather than guessing.
  const handleResetConfirm = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!/^\d{4,8}$/.test(resetCode.trim())) {
      setResetError("Enter the 6-digit code from your email.");
      return;
    }
    if (resetPassword.length < 8 || resetPassword.length > 128) {
      setResetError("Password must be between 8 and 128 characters.");
      return;
    }
    if (resetPassword !== resetConfirm) {
      setResetError("Passwords do not match.");
      return;
    }

    setResetBusy(true);
    setResetError("");
    try {
      const res = await fetch("/api/auth/password-reset/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: resetEmail.trim(),
          code: resetCode.trim(),
          password: resetPassword
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error((data as { error?: string }).error || "That reset code is invalid or has expired.");
      }
      // Clear the code and the passwords the moment they are spent.
      setResetCode("");
      setResetPassword("");
      setResetConfirm("");
      setResetStep("done");
    } catch (err: unknown) {
      setResetError(err instanceof Error ? err.message : "That reset code is invalid or has expired.");
    } finally {
      setResetBusy(false);
    }
  };

  /* ---------------- derived ---------------- */

  const brandName = activeConfig?.brandName || "Loading";
  const inviteBonus = Number(activeConfig?.inviteBonus ?? 0);
  const regBonus = Number(activeConfig?.registrationBonus ?? activeConfig?.welcomeBonus ?? 0);

  // Admin-configured art. authBgImage anchors the hero, authSlideImages[0..3]
  // back the market cards, the next free slide closes the page. Blank slots
  // simply render no image — never a hard-coded fallback.
  const rawBg = String((activeConfig as any)?.authBgImage || "").trim();
  const heroImage = fixGitHubImageUrl(rawBg);
  const rawSlides: string[] = Array.isArray((activeConfig as any)?.authSlideImages)
    ? (activeConfig as any).authSlideImages
    : [];
  const slideImage = (i: number) => fixGitHubImageUrl(String(rawSlides[i] || "").trim());
  const closingImage = slideImage(MARKETS.length) || slideImage(0);

  // No catalog exists any more: the deposit minimum is the only real number
  // the landing page can quote, so the cycle copy uses it and a 30-day ceiling.
  const fromAmount = Number(activeConfig?.minimumDeposit) || 30000;
  const maxDuration = 30;

  /* ---------------- auth screens (login / register / support) ---------------- */

  const authScreen = screen !== "welcome" && (
    <div className="min-h-[100dvh] bg-[var(--theme-bg)] text-[var(--theme-text)] font-[var(--theme-font-family)] transition-colors">
      <div className="w-full max-w-md mx-auto min-h-[100dvh] flex flex-col px-4 min-[380px]:px-5 sm:px-6 pt-5 sm:pt-6 pb-6 sm:pb-8">
        {/* Brand header */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="Back"
            onClick={() => {
              // Inside the signup identity step, back returns to the form with
              // every field still filled in.
              if (screen === "register" && registerStage === "identity") {
                setRegisterStage("form");
                return;
              }
              // Inside the reset flow, back steps through the flow rather than
              // dropping the user out of it - otherwise the code step becomes a
              // dead end with no way to correct the email address.
              if (screen === "support" && resetStep === "code") {
                resetClearSecrets();
                setResetStep("request");
                return;
              }
              goTo(screen === "support" ? "login" : "welcome");
            }}
            className="w-9 h-9 -ml-2 flex items-center justify-center text-[var(--theme-text)] opacity-70 hover:opacity-100 transition-opacity cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <BrandLogo siteConfig={activeConfig} className="w-7 h-7 flex items-center justify-center shrink-0" />
          <span className="font-display font-semibold text-sm tracking-tight">{brandName}</span>
          <div className="flex-1" />
        </div>

        <AnimatePresence mode="wait">
          {/* ============ LOGIN ============ */}
          {screen === "login" && (
            <motion.div
              key="login"
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -12 }}
              transition={{ duration: 0.25 }}
              className="flex-1 flex flex-col pt-7 sm:pt-10"
            >
              <h1 className="text-center font-display font-black text-[30px] min-[380px]:text-[34px] sm:text-[38px] leading-[1.08] tracking-tight">
                Welcome back.
              </h1>
              <p className="mt-2 sm:mt-3 text-center text-sm sm:text-[15px] font-sans text-[var(--theme-text-muted)] leading-relaxed">
                Sign in to continue.
              </p>

              <form
                onSubmit={(e) => handleSubmit(e, "login")}
                className="mt-6 sm:mt-8 space-y-3 sm:space-y-3.5 flex-1 flex flex-col"
              >
                <AuthField
                  icon={<Mail className="w-5 h-5" />}
                  type="text"
                  required
                  autoComplete="username"
                  maxLength={254}
                  aria-label="Email or phone number"
                  placeholder="Email or phone"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <div className="relative">
                  <AuthField
                    icon={<Lock className="w-5 h-5" />}
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    aria-label="Password"
                    placeholder="Password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword(!showPassword)}
                    className="auth-eye absolute right-3 sm:right-4 top-1/2 -translate-y-1/2 text-[var(--theme-text)] opacity-40 hover:opacity-100 transition-opacity cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
                    ) : (
                      <Eye className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
                    )}
                  </button>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => goTo("support")}
                    className="text-[13px] font-sans font-semibold text-[var(--theme-primary)] hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>

                <div className="flex-1" />

                <div className="pt-2">
                  <PrimaryButton type="submit" disabled={isLoading}>
                    {isLoading ? (
                      <>
                        <span className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                        Processing..
                      </>
                    ) : (
                      <>Login</>
                    )}
                  </PrimaryButton>
                </div>
              </form>

              <div className=" mt-5 sm:mt-6 pt-4 sm:pt-5 text-center text-[13px] sm:text-sm font-sans text-[var(--theme-text-muted)]">
                New here?{" "}
                <button
                  type="button"
                  onClick={() => goTo("register")}
                  className="font-bold text-[var(--theme-primary)] hover:underline cursor-pointer"
                >
                  Signup
                </button>
              </div>
            </motion.div>
          )}

          {/* ============ REGISTER ============ */}
          {screen === "register" && registerStage === "identity" && (
            <motion.div
              key="register-identity"
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -12 }}
              transition={{ duration: 0.25 }}
              className="flex-1 flex flex-col pt-7 sm:pt-10"
            >
              <h1 className="text-center font-display font-black text-[30px] min-[380px]:text-[34px] sm:text-[38px] leading-[1.08] tracking-tight">
                Make it yours⚡
              </h1>

              <div className="mt-7 flex flex-col items-center">
                <AvatarDialog
                  seed={email.trim().toLowerCase()}
                  value={avatarUrl}
                  onChange={setAvatarUrl}
                  trigger={(open) => (
                    <button
                      type="button"
                      onClick={open}
                      className="relative h-28 w-28 rounded-full transition active:scale-95"
                      aria-label="Choose an avatar"
                    >
                      <DiceBearAvatar
                        style={avatarStyleOf(avatarUrl)}
                        seed={email.trim().toLowerCase()}
                        size={112}
                        animation="always"
                        className="h-28 w-28 rounded-full bg-[var(--theme-card-bg)]"
                      />
                      <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-[var(--theme-primary)] px-2.5 py-0.5 text-[8px] font-black uppercase tracking-wider text-[var(--theme-on-primary)] shadow">
                        Choose
                      </span>
                    </button>
                  )}
                />
              </div>

              <div className="mt-6">
                <AuthField
                  icon={<Hash className="w-5 h-5" />}
                  type="text"
                  autoComplete="nickname"
                  maxLength={64}
                  aria-label="Username"
                  placeholder="Username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>

              <div className="flex-1" />

              <div className="pt-6">
                <PrimaryButton
                  type="button"
                  onClick={() => void completeRegistration()}
                  disabled={isLoading || username.trim().length < 3}
                >
                  {isLoading ? (
                    <>
                      <span className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                      Creating your account..
                    </>
                  ) : (
                    "Done"
                  )}
                </PrimaryButton>
              </div>
            </motion.div>
          )}

          {screen === "register" && registerStage === "form" && (
            <motion.div
              key="register"
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -12 }}
              transition={{ duration: 0.25 }}
              className="flex-1 flex flex-col pt-7 sm:pt-10"
            >
              <h1 className="text-center font-display font-black text-[30px] min-[380px]:text-[34px] sm:text-[38px] leading-[1.08] tracking-tight">
                Let's get started
              </h1>

              {regBonus > 0 && (
                <div className="relative mt-4 overflow-hidden rounded-xl sm:rounded-2xl bg-[var(--theme-primary)]/10 px-3 py-2 tile-shimmer-5s">
                  <p className="flex items-center gap-1.5 text-xs font-sans text-[var(--theme-text-muted)]">
                    <Gift className="w-9 h-9 shrink-0 text-[var(--theme-primary)]" />
                    {formatCurrency(regBonus)} bonus after registration.
                  </p>
                </div>
              )}

              <form
                onSubmit={(e) => handleSubmit(e, "register")}
                className="mt-6 sm:mt-8 space-y-3 sm:space-y-3.5 flex-1 flex flex-col"
              >
                <AuthField
                  icon={<Mail className="w-5 h-5" />}
                  type="email"
                  required
                  inputMode="email"
                  autoComplete="email"
                  maxLength={254}
                  aria-label="Email address"
                  placeholder="Email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />

                <div className="relative">
                  <AuthField
                    icon={<Lock className="w-5 h-5" />}
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="new-password"
                    aria-label="Password"
                    placeholder="Password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword(!showPassword)}
                    className="auth-eye absolute right-3 sm:right-4 top-1/2 -translate-y-1/2 text-[var(--theme-text)] opacity-40 hover:opacity-100 transition-opacity cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
                    ) : (
                      <Eye className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
                    )}
                  </button>
                </div>
                <div>
                  <AuthField
                    icon={<Link2 className="w-5 h-5" />}
                    type="text"
                    autoComplete="off"
                    aria-label="Invite code"
                    placeholder="Invite code (Optional)"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                  />
                  {inviteBonus > 0 && (
                    <p className="mt-1.5 text-xs font-sans text-[var(--theme-primary)] font-semibold">
                      Invite bonus: {formatCurrency(inviteBonus)}
                    </p>
                  )}
                </div>

                {/* Terms agreement — required before the register button
                     becomes active. The Terms of Service link is a placeholder
                     hashtag until the document is written. */}
                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={agreedToTerms}
                    onChange={(e) => setAgreedToTerms(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[var(--theme-primary)]"
                  />
                  <span className="text-[13px] font-sans text-[var(--theme-text-muted)]">
                    I agree to the{" "}
                    <a
                      href="#"
                      onClick={(e) => e.preventDefault()}
                      className="font-semibold text-[var(--theme-text)] underline underline-offset-2 hover:text-[var(--theme-primary)]"
                    >
                      Terms of Service.
                    </a>
                  </span>
                </label>

                {/* Optional Telegram binding — pill floats right with the
                    info icon outside it and an Optional subtext below. The
                    verified id_token attaches to the register submit; the
                    pill flips to Connected once this Telegram is confirmed
                    unlinked. */}

                <div className="flex-1" />

                <div className="pt-2">
                  {/* Disabled until every required field is filled and the
                       Terms are accepted. */}
                  <PrimaryButton
                    type="submit"
                    disabled={
                      isLoading ||
                      !/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email.trim()) ||
                      password.length === 0 ||
                      !agreedToTerms
                    }
                  >
                    {isLoading ? (
                      <>
                        <span className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                        Processing..
                      </>
                    ) : (
                      <>
                        Continue
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </PrimaryButton>
                </div>
              </form>

              <div className="mt-5 sm:mt-6 pt-4 sm:pt-5 text-center text-[13px] sm:text-sm font-sans text-[var(--theme-text-muted)]">
                Already have an account?{" "}
                <button
                  type="button"
                  onClick={() => goTo("login")}
                  className="font-bold text-[var(--theme-primary)] hover:underline cursor-pointer"
                >
                  Login
                </button>
              </div>
            </motion.div>
          )}

          {/* ============ PASSWORD RESET ============ */}
          {screen === "support" && (
            <motion.div
              key="support"
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0, y: -12 } : { opacity: 0, y: -12 }}
              transition={{ duration: 0.25 }}
              className="flex-1 flex flex-col pt-7 sm:pt-10"
            >
              {resetStep === "done" ? (
                <>
                  <h1 className="font-display font-black text-[30px] min-[380px]:text-[34px] sm:text-[38px] leading-[1.08] tracking-tight">
                    Password
                    <br />
                    updated.
                  </h1>
                  <p className="mt-2 sm:mt-3 text-sm sm:text-[15px] font-sans text-[var(--theme-text-muted)] leading-relaxed">
                    Sign in with your email and your new password.
                  </p>

                  <div className="mt-8 rounded-2xl border border-[var(--theme-primary)]/30 bg-[var(--theme-primary)]/10 px-5 py-6 text-center">
                    <CheckCircle2 className="w-10 h-10 mx-auto text-[var(--theme-primary)]" />
                    <p className="mt-3 font-display font-black text-lg tracking-tight">You're all set.</p>
                    <p className="mt-2 text-[14px] font-sans text-[var(--theme-text-muted)] leading-relaxed">
                      For your security, this reset code can no longer be used.
                    </p>
                  </div>
                </>
              ) : resetStep === "code" ? (
                <>
                  <h1 className="font-display font-black text-[30px] min-[380px]:text-[30px] sm:text-[32px] leading-[1.08] tracking-tight">
                    Enter OTP code.
                  </h1>
                  <p className="mt-2 sm:mt-3 text-xs sm:text-[10px] font-sans text-[var(--theme-text-muted)]">
                    A 6-digit code is on its way. Check your spam folder if you don't see the email.
                  </p>

                  <div className="mt-5 flex items-center gap-2 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] px-4 py-3">
                    <Mail className="w-4 h-4 shrink-0 text-[var(--theme-text)] opacity-40" />
                    <span className="text-[14px] font-sans font-semibold text-[var(--theme-text)] truncate">
                      {resetEmail}
                    </span>
                    <div className="flex-1" />
                    <button
                      type="button"
                      onClick={() => {
                        resetClearSecrets();
                        setResetStep("request");
                      }}
                      className="text-[13px] font-sans font-semibold text-[var(--theme-primary)] hover:underline cursor-pointer shrink-0"
                    >
                      Change
                    </button>
                  </div>

                  <form onSubmit={handleResetConfirm} className="mt-5 space-y-3.5">
                    <AuthField
                      icon={<ShieldCheck className="w-5 h-5" />}
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      required
                      maxLength={8}
                      aria-label="Reset code"
                      placeholder="6-digit code"
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value.replace(/\D/g, "").slice(0, 8))}
                    />

                    <div className="relative">
                      <AuthField
                        icon={<Lock className="w-5 h-5" />}
                        type={resetShowPassword ? "text" : "password"}
                        required
                        autoComplete="new-password"
                        aria-label="New password"
                        placeholder="New password"
                        value={resetPassword}
                        onChange={(e) => setResetPassword(e.target.value)}
                      />
                      <button
                        type="button"
                        aria-label={resetShowPassword ? "Hide password" : "Show password"}
                        onClick={() => setResetShowPassword(!resetShowPassword)}
                        className="auth-eye absolute right-3 sm:right-4 top-1/2 -translate-y-1/2 text-[var(--theme-text)] opacity-40 hover:opacity-100 transition-opacity cursor-pointer"
                      >
                        {resetShowPassword ? (
                          <EyeOff className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
                        ) : (
                          <Eye className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
                        )}
                      </button>
                    </div>

                    <AuthField
                      icon={<Lock className="w-5 h-5" />}
                      type={resetShowPassword ? "text" : "password"}
                      required
                      autoComplete="new-password"
                      aria-label="Confirm new password"
                      placeholder="Confirm new password"
                      value={resetConfirm}
                      onChange={(e) => setResetConfirm(e.target.value)}
                    />

                    {resetError && (
                      <p className="flex items-start gap-2 text-[13px] font-sans font-medium text-red-400">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        {resetError}
                      </p>
                    )}

                    <PrimaryButton type="submit" disabled={resetBusy}>
                      {resetBusy ? (
                        <>
                          <span className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                          Updating..
                        </>
                      ) : (
                        <>
                          Update password <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </PrimaryButton>
                  </form>

                  <div className="mt-4 text-center">
                    <button
                      type="button"
                      onClick={handleResendCode}
                      disabled={resetBusy || resetCooldown > 0}
                      className="text-[13px] font-sans font-semibold text-[var(--theme-primary)] hover:underline cursor-pointer disabled:opacity-50"
                    >
                      {resetCooldown > 0
                        ? `Didn't get it? Resend in 0:${String(resetCooldown).padStart(2, "0")}`
                        : "Didn't get it? Resend code"}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <h1 className="font-display font-black text-[30px] min-[380px]:text-[30px] sm:text-[32px] leading-[1.08] tracking-tight">
                    Reset your password.
                  </h1>
                  <p className="mt-2 sm:mt-3 text-sm sm:text-[15px] font-sans text-[var(--theme-text-muted)] leading-relaxed">
                    Enter the email on your account and we'll send you a reset code.
                  </p>

                  <form onSubmit={handleResetRequest} className="mt-8 space-y-3.5">
                    <AuthField
                      icon={<Mail className="w-5 h-5" />}
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      required
                      aria-label="Email address"
                      placeholder="Email address"
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                    />

                    {resetError && (
                      <p className="flex items-start gap-2 text-[13px] font-sans font-medium text-red-400">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        {resetError}
                      </p>
                    )}

                    <PrimaryButton type="submit" disabled={resetBusy}>
                      {resetBusy ? (
                        <>
                          <span className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                          Sending..
                        </>
                      ) : (
                        <>
                          Send reset code <Send className="w-4 h-4" />
                        </>
                      )}
                    </PrimaryButton>
                  </form>

                  {/* Secondary: external channels. A user who has lost access to
                      their email has no automated path back, so a human has to
                      verify them. Each card renders only when its link is
                      actually configured, so nobody is sent to a dead t.me/#. */}
                  {activeConfig?.whatsappLink || activeConfig?.telegramLink ? (
                    <>
                      <p className="mt-8 mb-2 text-[11px] font-sans font-black uppercase tracking-[0.14em] text-[var(--theme-text-muted)]">
                        Or try a channel
                      </p>
                      <div className="space-y-3 opacity-80">
                        {activeConfig?.whatsappLink ? (
                          <a
                            href={activeConfig.whatsappLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full py-4 px-5 flex items-center gap-3 rounded-2xl bg-[var(--theme-card-bg)] border border-[var(--theme-card-border)] transition-all active:scale-[0.98]"
                          >
                            <svg
                              xmlns="http://www.w3.org/2000/svg"
                              viewBox="0 0 24 24"
                              className="w-6 h-6 shrink-0"
                              style={{ fill: "#25D366" }}
                              aria-hidden="true"
                            >
                              <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
                            </svg>
                            <div className="text-left font-sans flex-1">
                              <div className="font-bold text-[15px]">WhatsApp Support</div>
                              <div className="text-[13px] text-[var(--theme-text-muted)]">Live agent chat</div>
                            </div>
                          </a>
                        ) : null}
                        {activeConfig?.telegramLink ? (
                          <a
                            href={activeConfig.telegramLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full py-4 px-5 flex items-center gap-3 rounded-2xl bg-[var(--theme-card-bg)] border border-[var(--theme-card-border)] transition-all active:scale-[0.98]"
                          >
                            <svg
                              xmlns="http://www.w3.org/2000/svg"
                              viewBox="0 0 24 24"
                              className="w-6 h-6 shrink-0 fill-sky-500"
                              aria-hidden="true"
                            >
                              <path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.894 8.221l-1.97 9.28c-.145.658-.537.818-1.084.508l-3-2.21-1.446 1.394c-.14.18-.357.295-.6.295-.002 0-.003 0-.005 0l.213-3.054 5.56-5.022c.24-.213-.054-.334-.373-.121l-6.869 4.326-2.96-.924c-.64-.203-.658-.64.135-.954l11.566-4.458c.538-.196 1.006.128.832.94z" />
                            </svg>
                            <div className="text-left font-sans flex-1">
                              <div className="font-bold text-[15px]">Telegram Channel</div>
                              <div className="text-[13px] text-[var(--theme-text-muted)]">
                                Official community announcements
                              </div>
                            </div>
                          </a>
                        ) : null}
                      </div>
                    </>
                  ) : null}
                </>
              )}

              <div className="flex-1" />
              <div className="mt-8 pt-5 text-center text-sm font-sans text-[var(--theme-text-muted)]">
                Remembered it?{" "}
                <button
                  type="button"
                  onClick={() => {
                    resetClearSecrets();
                    setResetStep("request");
                    goTo("login");
                  }}
                  className="font-bold text-[var(--theme-primary)] hover:underline cursor-pointer"
                >
                  Login
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Unlink confirm: discards the pending (never persisted) Telegram
            token and drops the pill back to idle. */}
        {telegramUnlinkOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center px-6"
            role="dialog"
            aria-modal="true"
            aria-label="Unlink Telegram account"
          >
            <div className="absolute inset-0 bg-black/60" onClick={() => setTelegramUnlinkOpen(false)} />
            <div className="relative w-full max-w-xs rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-5 text-center">
              <h3 className="font-display font-black text-lg tracking-tight">Unlink Telegram account?</h3>
              <p className="mt-2 text-[14px] font-sans text-[var(--theme-text-muted)] leading-relaxed">
                You can still register and log in with your email and password.
              </p>
              <div className="mt-4 space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setTelegramIdToken(null);
                    setTelegramUnlinkOpen(false);
                    toast.success("Telegram unlinked.");
                  }}
                  className="w-full py-3 px-6 rounded-2xl bg-red-500/15 border border-red-500/30 text-red-400 font-sans font-bold text-[14px] transition-all active:scale-[0.98] cursor-pointer"
                >
                  Unlink
                </button>
                <button
                  type="button"
                  onClick={() => setTelegramUnlinkOpen(false)}
                  className="w-full py-3 px-6 rounded-2xl border border-[var(--theme-card-border)] text-[var(--theme-text)] font-sans font-semibold text-[14px] transition-all active:scale-[0.98] bg-transparent cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  if (authScreen) return authScreen;

  /* ---------------- landing ---------------- */

  const heroStagger = reduce
    ? {}
    : {
        animate: "show",
        initial: "hidden",
        variants: {
          hidden: {},
          show: { transition: { staggerChildren: 0.06 } }
        }
      };

  const rise = (delay: number) =>
    reduce
      ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.3, delay } }
      : {
          initial: { opacity: 0, y: 14 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.45, ease: [0.23, 1, 0.32, 1] as const, delay }
        };

  return (
    <div className="min-h-[100dvh] bg-[var(--theme-bg)] text-[var(--theme-text)] font-[var(--theme-font-family)] transition-colors">
      {/* ---------------- sticky nav ---------------- */}
      <header className="sticky top-0 z-50 border-b border-[var(--theme-card-border)]/60 bg-[var(--theme-bg)]/80 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
        <div className="relative max-w-7xl mx-auto px-5 sm:px-8 h-16 md:h-[72px] flex items-center gap-3">
          <BrandLogo siteConfig={activeConfig} className="w-9 h-9 flex items-center justify-center shrink-0" />
          <span className="min-w-0 max-w-[46vw] font-semibold text-[14px] leading-[1.1] tracking-tight sm:max-w-none sm:text-sm md:text-base">
            {brandName}
          </span>

          <div className="flex-1 hidden md:block" />

          <nav className="hidden md:flex items-center justify-center gap-1 absolute left-1/2 -translate-x-1/2">
            {NAV_ITEMS.map((item) => {
              const active = activeSection === item.id;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  aria-current={active ? "true" : undefined}
                  className={`relative px-3.5 py-2 rounded-full text-[13px] font-sans font-semibold transition-colors duration-200 ${
                    active
                      ? "text-[var(--theme-text)]"
                      : "text-[var(--theme-text-muted)] hover:text-[var(--theme-text)]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="nav-active-pill"
                      aria-hidden="true"
                      className="absolute inset-0 rounded-full bg-[var(--theme-primary)]/12"
                      transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 380, damping: 32 }}
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                </a>
              );
            })}
          </nav>

          <div className="flex-1" />

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => goTo("login")}
              disabled={isLoading}
              className="pressable px-4 py-2.5 rounded-full border border-[var(--theme-card-border)] text-[12px] font-sans font-semibold uppercase tracking-wider text-[var(--theme-text)] hover:border-[var(--theme-primary)]/50 transition-colors cursor-pointer disabled:opacity-60"
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => goTo("register")}
              disabled={isLoading}
              className="pressable px-4 py-2.5 rounded-full bg-[var(--theme-primary)] text-[var(--theme-on-primary)] text-[12px] font-sans font-semibold uppercase tracking-wider cursor-pointer disabled:opacity-60"
            >
              Signup
            </button>
          </div>
        </div>
      </header>

      <main>
        {/* ---------------- hero ---------------- */}
        <section className="relative flex flex-col overflow-hidden md:min-h-[calc(100dvh-4.5rem)]">
          <motion.div
            {...heroStagger}
            className="relative flex-1 grid lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)] gap-y-5 sm:gap-y-8 lg:gap-x-14 lg:gap-y-0 items-center w-full max-w-7xl mx-auto px-5 sm:px-8 pt-4 pb-8 sm:py-16"
          >
            <div className="min-w-0 order-2 lg:order-1">
              <motion.div {...rise(0.06)} className="max-w-3xl">
                <h1 className="font-display font-black text-[30px] leading-[1.06] tracking-tight text-balance sm:text-[50px] sm:leading-[1.02] lg:text-[54px] xl:text-[62px]">
                  Pick a side.
                  <br />
                  <span className="text-[var(--theme-primary)]">Watch the crowd.</span>
                </h1>

                <p className="mt-3.5 max-w-xl text-[15px] font-sans leading-relaxed text-pretty text-[var(--theme-text-muted)] sm:mt-6 sm:text-lg">
                  A Yes/No market on the stories that matter. Vote for free, or stake on the outcome and let the pool
                  price it live.
                </p>
              </motion.div>
            </div>

            {/* Hero art: the admin-configured auth background, shown bare. No
                card, no border, no background - the asset is the visual. The
                catalog's own product image is deliberately not used here; that
                one belongs to the product cards further down. */}
            <motion.div
              {...(reduce
                ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.3, delay: 0.2 } }
                : {
                    initial: { opacity: 0, y: 18 },
                    animate: { opacity: 1, y: 0 },
                    transition: { duration: 0.55, ease: [0.23, 1, 0.32, 1] as const, delay: 0.2 }
                  })}
              className="relative min-w-0 order-1 lg:order-2 -mx-5 sm:mx-0 sm:self-auto"
            >
              {heroImage ? (
                <img
                  src={heroImage}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="hero-art block w-full h-auto max-h-[300px] sm:max-h-[440px] lg:max-h-[480px] object-cover mx-auto drop-shadow-[0_18px_40px_rgba(0,0,0,0.18)]"
                />
              ) : null}
            </motion.div>
          </motion.div>
        </section>

        {/* ---------------- markets + getting started ---------------- */}
        <section id="markets" className="scroll-mt-24 max-w-7xl mx-auto px-5 sm:px-8 py-20 sm:py-28">
          <Reveal reduce={reduce}>
            <SectionHead
              eyebrow="Categories"
              title="Every question has two sides."
              lede="Politics, sports, economy, culture. Each poll is one question with Yes and No, priced by the people who take it seriously."
            />
          </Reveal>

          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {MARKETS.map((m, i) => {
              const img = slideImage(i);
              const Icon = m.icon;
              return (
                <Reveal key={m.title} delay={i * 0.05} reduce={reduce}>
                  <article className="lift-card group relative h-full overflow-hidden rounded-3xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-6">
                    {img ? (
                      <div className="absolute inset-0 pointer-events-none">
                        <img
                          src={img}
                          alt=""
                          aria-hidden="true"
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover opacity-[0.14] transition-opacity duration-200 group-hover:opacity-[0.2]"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[var(--theme-bg)] via-[var(--theme-bg)]/70 to-transparent" />
                      </div>
                    ) : null}

                    <div className="relative">
                      <span className="inline-flex w-11 h-11 items-center justify-center rounded-2xl bg-[var(--theme-primary)]/12 text-[var(--theme-primary)] transition-transform duration-200 group-hover:scale-105">
                        <Icon className="w-5 h-5" />
                      </span>
                      <h3 className="mt-5 font-display font-black text-lg tracking-tight">{m.title}</h3>
                      <p className="mt-2 text-[14px] font-sans leading-relaxed text-[var(--theme-text-muted)]">
                        {m.copy}
                      </p>
                    </div>
                  </article>
                </Reveal>
              );
            })}
          </div>

          {/* Getting started — folded into the same section */}
          <div className="mt-16 sm:mt-20">
            <Reveal reduce={reduce}>
              <SectionHead
                eyebrow="Getting started"
                title="Get started in three simple steps."
                lede="No paperwork and no waiting room. Account, balance, side."
              />
            </Reveal>

            <div className="mt-12 grid gap-4 sm:grid-cols-3">
              {STEPS.map((s, i) => {
                const Icon = s.icon;
                return (
                  <Reveal key={s.title} delay={i * 0.06} reduce={reduce}>
                    <article className="lift-card h-full rounded-3xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-6">
                      <div className="flex items-center gap-3">
                        <span className="inline-flex w-10 h-10 items-center justify-center rounded-2xl bg-[var(--theme-primary)]/12 text-[var(--theme-primary)]">
                          <Icon className="w-5 h-5" />
                        </span>
                        <span className="font-display font-black text-[13px] tracking-[0.14em] text-[var(--theme-text-muted)]">
                          0{i + 1}
                        </span>
                      </div>
                      <h3 className="mt-5 font-display font-black text-lg tracking-tight">{s.title}</h3>
                      <p className="mt-2 text-[14px] font-sans leading-relaxed text-[var(--theme-text-muted)]">
                        {s.copy}
                      </p>
                    </article>
                  </Reveal>
                );
              })}
            </div>
          </div>
        </section>

        {/* ---------------- cycles ---------------- */}
        <section id="cycles" className="scroll-mt-24 max-w-7xl mx-auto px-5 sm:px-8 py-20 sm:py-28">
          <div className="grid gap-12 lg:grid-cols-2 lg:gap-16 lg:items-center">
            <Reveal reduce={reduce}>
              <div>
                <SectionHead
                  eyebrow="How it works"
                  title="The pool sets the price"
                  lede="Your stake joins one side of the pool. The dial shows each side's share, and the multiplier is what the pool would pay if it closed now. No admin sets the odds."
                />

                <div className="mt-8 flex flex-wrap gap-2.5">
                  <span className="rounded-full border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] px-4 py-2 text-[12px] font-sans font-bold text-[var(--theme-text)]">
                    Min deposit {formatCurrency(fromAmount)}
                  </span>
                  <span className="rounded-full border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] px-4 py-2 text-[12px] font-sans font-bold text-[var(--theme-text)]">
                    Yes / No outcomes
                  </span>
                </div>
              </div>
            </Reveal>

            <Reveal delay={0.1} reduce={reduce}>
              <PnlBarChart reduce={reduce} days={maxDuration} />
            </Reveal>
          </div>
        </section>

        {/* ---------------- visibility ---------------- */}
        <section id="visibility" className="max-w-7xl mx-auto px-5 sm:px-8 py-20 sm:py-28">
          <Reveal reduce={reduce}>
            <SectionHead
              eyebrow="Built around trust"
              title="Nothing about a poll is a surprise."
              lede="Before you stake, after you stake, and right up to settlement — the same numbers stay on screen."
            />
          </Reveal>

          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {VISIBILITY.map((f, i) => {
              const Icon = f.icon;
              return (
                <Reveal key={f.title} delay={i * 0.05} reduce={reduce}>
                  <article className="lift-card h-full rounded-3xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-6">
                    <span className="inline-flex w-11 h-11 items-center justify-center rounded-2xl bg-[var(--theme-primary)]/12 text-[var(--theme-primary)]">
                      <Icon className="w-5 h-5" />
                    </span>
                    <h3 className="mt-5 font-display font-black text-base tracking-tight">{f.title}</h3>
                    <p className="mt-2 text-[14px] font-sans leading-relaxed text-[var(--theme-text-muted)]">
                      {f.copy}
                    </p>
                  </article>
                </Reveal>
              );
            })}
          </div>
        </section>

        {/* ---------------- closing CTA ---------------- */}
        <section className="max-w-7xl mx-auto px-5 sm:px-8 pb-20 sm:pb-28">
          <Reveal reduce={reduce}>
            <div className="relative overflow-hidden rounded-[28px] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] px-6 py-16 sm:px-12 sm:py-20">
              {closingImage ? (
                <div className="absolute inset-0 pointer-events-none">
                  <img
                    src={closingImage}
                    alt=""
                    aria-hidden="true"
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover opacity-[0.18]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-[var(--theme-bg)] via-[var(--theme-bg)]/85 to-[var(--theme-bg)]/55" />
                </div>
              ) : null}

              <div className="relative max-w-xl">
                <h2 className="font-display font-black text-[30px] leading-[1.06] tracking-tight sm:text-[44px]">
                  Your first call is one tap away.
                </h2>
                <p className="mt-4 text-[15px] font-sans leading-relaxed text-[var(--theme-text-muted)] sm:text-base">
                  Create an account, fund the balance, and pick a side. Free polls need nothing but an opinion.
                </p>

                <div className="mt-8 flex flex-col sm:flex-row gap-3">
                  <button
                    type="button"
                    onClick={() => goTo("register")}
                    disabled={isLoading}
                    className="pressable group/cta inline-flex items-center justify-center gap-2 px-7 py-4 rounded-2xl bg-[var(--theme-primary)] text-[var(--theme-on-primary)] font-sans font-bold text-[15px] shadow-[0_4px_0_0_var(--theme-primary-shadow)] cursor-pointer disabled:opacity-60"
                  >
                    Create an account
                    <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover/cta:translate-x-0.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => goTo("login")}
                    disabled={isLoading}
                    className="pressable inline-flex items-center justify-center gap-2 px-7 py-4 rounded-2xl border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] font-sans font-semibold text-[15px] text-[var(--theme-text)] cursor-pointer disabled:opacity-60"
                  >
                    Login
                  </button>
                </div>
              </div>
            </div>
          </Reveal>
        </section>

        {/* ---------------- FAQ ---------------- */}
        <section id="faq" className="scroll-mt-24 max-w-3xl mx-auto px-5 sm:px-8 py-20 sm:py-24">
          <Reveal reduce={reduce}>
            <SectionHead eyebrow="FAQ" title="Frequently asked questions." />
          </Reveal>

          <div className="mt-10">
            {FAQS.map((f, i) => {
              const open = faqOpen === i;
              return (
                <div key={f.q}>
                  <button
                    type="button"
                    onClick={() => setFaqOpen(open ? null : i)}
                    aria-expanded={open}
                    className="w-full flex items-center justify-between gap-4 py-4 text-left cursor-pointer group"
                  >
                    <span className="text-[15px] font-display font-black tracking-tight transition-colors group-hover:text-[var(--theme-primary)]">
                      {f.q}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 shrink-0 text-[var(--theme-primary)] transition-transform duration-200 ${open ? "rotate-180" : ""}`}
                    />
                  </button>
                  <AnimatePresence initial={false}>
                    {open && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ type: "spring", damping: 30, stiffness: 320 }}
                        className="overflow-hidden"
                      >
                        <p className="pb-5 pr-8 text-[14px] font-sans leading-relaxed text-[var(--theme-text-muted)]">
                          {f.a}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* ---------------- footer ---------------- */}
      <footer className="border-t border-[var(--theme-card-border)]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-10">
          <div className="flex flex-col gap-8 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <BrandLogo siteConfig={activeConfig} className="w-8 h-8 flex items-center justify-center shrink-0" />
              <span className="font-display font-semibold text-sm tracking-tight">{brandName}</span>
            </div>

            <nav className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <button
                type="button"
                onClick={() => goTo("support")}
                className="text-[13px] font-sans font-semibold text-[var(--theme-text-muted)] hover:text-[var(--theme-text)] transition-colors cursor-pointer"
              >
                Support
              </button>
              <button
                type="button"
                onClick={() => goTo("login")}
                className="text-[13px] font-sans font-semibold text-[var(--theme-text-muted)] hover:text-[var(--theme-text)] transition-colors cursor-pointer"
              >
                Login
              </button>
              <div className="flex items-center gap-3">
                {activeConfig?.telegramLink ? (
                  <a
                    href={activeConfig.telegramLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Telegram"
                    className="text-[var(--theme-text-muted)] hover:text-[var(--theme-text)] transition-colors"
                  >
                    <Send className="w-4 h-4" />
                  </a>
                ) : null}
                {activeConfig?.whatsappLink ? (
                  <a
                    href={activeConfig.whatsappLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="WhatsApp"
                    className="text-[var(--theme-text-muted)] hover:text-[var(--theme-text)] transition-colors"
                  >
                    <Phone className="w-4 h-4" />
                  </a>
                ) : null}
              </div>
            </nav>
          </div>

          <p className="mt-8 text-[12px] font-sans text-[var(--theme-text-muted)]">
            © {new Date().getFullYear()} {brandName}. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}
