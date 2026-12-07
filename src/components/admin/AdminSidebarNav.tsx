import {
  Activity,
  Bell,
  ChevronDown,
  ChevronRight,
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
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
  NavigationMenuViewport
} from "@ui-sdk/react/navigation-menu";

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

  return (
    <NavigationMenu
      aria-label="Admin"
      orientation="vertical"
      defaultValue={inPolls ? "polls" : null}
      className="w-full"
    >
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

        <NavigationMenuItem value="polls">
          <NavigationMenuTrigger className={triggerClass(inPolls, dark)}>
            <Compass className="h-4 w-4 shrink-0" />
            Polls
            {inPolls ? (
              <ChevronDown className="ml-auto h-3.5 w-3.5 shrink-0" />
            ) : (
              <ChevronRight className="ml-auto h-3.5 w-3.5 shrink-0" />
            )}
          </NavigationMenuTrigger>
          <NavigationMenuContent side="right" align="start" sideOffset={6}>
            <NavigationMenu orientation="vertical" className="w-44">
              <NavigationMenuList className="flex flex-col gap-0.5">
                <NavigationMenuItem>
                  <NavigationMenuLink
                    href="#/admin/polls"
                    current={pollPathNorm === "admin/polls" || pollPathNorm === "admin/polls/"}
                    className={linkClass(pollPathNorm === "admin/polls" || pollPathNorm === "admin/polls/", dark, true)}
                  >
                    <ListChecks className="h-3.5 w-3.5 shrink-0" />
                    Polls
                  </NavigationMenuLink>
                </NavigationMenuItem>
                <NavigationMenuItem>
                  <NavigationMenuLink
                    href="#/admin/polls/new"
                    current={pollPathNorm === "admin/polls/new"}
                    className={linkClass(pollPathNorm === "admin/polls/new", dark, true)}
                  >
                    <PlusIcon className="h-3.5 w-3.5 shrink-0" />
                    New poll
                  </NavigationMenuLink>
                </NavigationMenuItem>
                <NavigationMenuItem>
                  <NavigationMenuLink
                    href="#/admin/polls/analytics"
                    current={pollPathNorm === "admin/polls/analytics"}
                    className={linkClass(pollPathNorm === "admin/polls/analytics", dark, true)}
                  >
                    <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                    Analytics
                  </NavigationMenuLink>
                </NavigationMenuItem>
                <NavigationMenuItem>
                  <NavigationMenuLink
                    href="#/admin/polls/settings"
                    current={pollPathNorm === "admin/polls/settings"}
                    className={linkClass(pollPathNorm === "admin/polls/settings", dark, true)}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
                    Settings
                  </NavigationMenuLink>
                </NavigationMenuItem>
              </NavigationMenuList>
            </NavigationMenu>
          </NavigationMenuContent>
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
        <NavigationMenuLink
          href="#/admin/profile"
          current={activeTab === "profile"}
          className={linkClass(activeTab === "profile", dark)}
        >
          <User className="h-4 w-4 shrink-0" />
          Profile
        </NavigationMenuLink>
        <button
          type="button"
          onClick={onLogout}
          className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-bold transition-colors ${
            dark ? "text-rose-300 hover:bg-rose-500/10" : "text-rose-500 hover:bg-rose-500/10"
          }`}
        >
          <LogOut className="h-4 w-4 shrink-0" />
          Sign Out
        </button>
      </div>

      <NavigationMenuViewport sideOffset={6} />
    </NavigationMenu>
  );
}
