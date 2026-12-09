import {
  Activity,
  Bell,
  ChevronDown,
  Compass,
  Home,
  ListChecks,
  LogOut,
  MessageSquare,
  Plus as PlusIcon,
  Settings as SettingsIcon,
  SlidersHorizontal,
  TrendingUp,
  User,
  Users
} from "lucide-react";
import {
  NavigationMenu,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList
} from "@ui-sdk/react/navigation-menu";
import { Button } from "@ui-sdk/react/button";
import { Separator } from "@ui-sdk/react/separator";
import { useEffect, useState } from "react";

type AdminSidebarNavProps = {
  activeTab: string;
  pollPath: string;
  onLogout: () => void;
  dark?: boolean;
};

const linkClass = (active: boolean, dark = false, nested = false) =>
  [
    "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-bold transition-colors",
    nested ? "!flex-row !items-center !justify-start !px-2 !py-1.5 !text-left text-[13px]" : "",
    dark
      ? "text-slate-300 hover:bg-white/10 hover:text-white"
      : "text-[var(--theme-text)] opacity-80 hover:bg-[var(--theme-primary)]/10 hover:opacity-100",
    active ? (dark ? "bg-white/10 text-white" : "bg-[var(--theme-primary)]/10 text-[var(--theme-primary)]") : ""
  ].join(" ");

const triggerClass = (active: boolean, dark = false) =>
  [
    "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-bold transition-colors",
    dark
      ? "text-slate-200 hover:bg-white/10 hover:text-white"
      : "text-[var(--theme-text)] opacity-80 hover:bg-[var(--theme-primary)]/10 hover:opacity-100",
    active ? "bg-[var(--theme-primary)] text-white shadow-sm" : ""
  ].join(" ");

export default function AdminSidebarNav({ activeTab, pollPath, onLogout, dark = false }: AdminSidebarNavProps) {
  const inPolls = activeTab === "markets";
  const pollPathNorm = pollPath.replace(/^\//, "");
  // Inline collapsible section: the Polls group opens in place instead of a
  // hover flyout, so every child is a plain link with no popup state to lose.
  const [pollsOpen, setPollsOpen] = useState(inPolls);
  useEffect(() => {
    if (inPolls) setPollsOpen(true);
  }, [inPolls]);

  return (
    <NavigationMenu aria-label="Admin" orientation="vertical" className="w-full">
      <NavigationMenuList className="flex w-full flex-col gap-0.5">
        <NavigationMenuItem>
          <NavigationMenuLink
            href="#/admin"
            current={activeTab === "home"}
            className={linkClass(activeTab === "home", dark)}
          >
            <Home className="h-4 w-4 shrink-0" />
            Home
          </NavigationMenuLink>
        </NavigationMenuItem>

        <NavigationMenuItem>
          <button
            type="button"
            onClick={() => setPollsOpen((open) => !open)}
            aria-expanded={pollsOpen}
            className={triggerClass(inPolls, dark)}
          >
            <Compass className="h-4 w-4 shrink-0" />
            Polls
            <ChevronDown
              className={`ml-auto h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${
                pollsOpen ? "rotate-180" : ""
              }`}
            />
          </button>
          {pollsOpen && (
            <div className="mt-0.5 flex flex-col gap-0.5 border-l border-[var(--theme-card-border)] pl-2">
              <NavigationMenuLink
                href="#/admin/polls"
                current={pollPathNorm === "admin/polls" || pollPathNorm === "admin/polls/"}
                className={linkClass(pollPathNorm === "admin/polls" || pollPathNorm === "admin/polls/", dark, true)}
              >
                <ListChecks className="h-3.5 w-3.5 shrink-0" />
                Polls
              </NavigationMenuLink>
              <NavigationMenuLink
                href="#/admin/polls/new"
                current={pollPathNorm === "admin/polls/new"}
                className={linkClass(pollPathNorm === "admin/polls/new", dark, true)}
              >
                <PlusIcon className="h-3.5 w-3.5 shrink-0" />
                New poll
              </NavigationMenuLink>
              <NavigationMenuLink
                href="#/admin/polls/analytics"
                current={pollPathNorm === "admin/polls/analytics"}
                className={linkClass(pollPathNorm === "admin/polls/analytics", dark, true)}
              >
                <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                Analytics
              </NavigationMenuLink>
              <NavigationMenuLink
                href="#/admin/polls/settings"
                current={pollPathNorm === "admin/polls/settings"}
                className={linkClass(pollPathNorm === "admin/polls/settings", dark, true)}
              >
                <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
                Settings
              </NavigationMenuLink>
            </div>
          )}
        </NavigationMenuItem>

        <NavigationMenuItem>
          <NavigationMenuLink
            href="#/admin/users"
            current={activeTab === "users"}
            className={linkClass(activeTab === "users", dark)}
          >
            <Users className="h-4 w-4 shrink-0" />
            User Management
          </NavigationMenuLink>
        </NavigationMenuItem>

        <NavigationMenuItem>
          <NavigationMenuLink
            href="#/admin/transactions"
            current={activeTab === "transactions"}
            className={linkClass(activeTab === "transactions", dark)}
          >
            <Activity className="h-4 w-4 shrink-0" />
            Transactions
          </NavigationMenuLink>
        </NavigationMenuItem>

        <NavigationMenuItem>
          <NavigationMenuLink
            href="#/admin/announcements"
            current={activeTab === "announcements"}
            className={linkClass(activeTab === "announcements", dark)}
          >
            <Bell className="h-4 w-4 shrink-0" />
            Announcements
          </NavigationMenuLink>
        </NavigationMenuItem>

        <NavigationMenuItem>
          <NavigationMenuLink
            href="#/admin/chat"
            current={activeTab === "chat"}
            className={linkClass(activeTab === "chat", dark)}
          >
            <MessageSquare className="h-4 w-4 shrink-0" />
            Support Desk
          </NavigationMenuLink>
        </NavigationMenuItem>

        <NavigationMenuItem>
          <NavigationMenuLink
            href="#/admin/config"
            current={activeTab === "config"}
            className={linkClass(activeTab === "config", dark)}
          >
            <SettingsIcon className="h-4 w-4 shrink-0" />
            Site Config
          </NavigationMenuLink>
        </NavigationMenuItem>
      </NavigationMenuList>

      <div className="mt-auto space-y-0.5 pt-4">
        <Separator className="mb-3 bg-[var(--theme-card-border)] opacity-60" />
        <NavigationMenuLink
          href="#/admin/profile"
          current={activeTab === "profile"}
          className={linkClass(activeTab === "profile", dark)}
        >
          <User className="h-4 w-4 shrink-0" />
          Profile
        </NavigationMenuLink>
        <Button
          type="button"
          onClick={onLogout}
          className={`flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-bold transition-colors ${
            dark ? "text-rose-300 hover:bg-rose-500/10" : "text-rose-500 hover:bg-rose-500/10"
          }`}
        >
          <LogOut className="h-4 w-4 shrink-0" />
          Sign Out
        </Button>
      </div>
    </NavigationMenu>
  );
}
