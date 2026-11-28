import { useState, useEffect, useMemo } from "react";
import { NavLink, useLocation, useNavigate } from "react-router";
import {
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sun,
  Moon,
  ArrowRight,
} from "lucide-react";
import {
  AnimatedAnalyticsIcon,
  AnimatedDashboardIcon,
  AnimatedPapersIcon,
  AnimatedRedemptionIcon,
  AnimatedSettingsIcon,
  AnimatedSolveIcon,
  AnimatedVaultIcon,
  type AnimatedIconProps,
} from "@/components/layout/AnimatedNavIcons.tsx";
import { cn } from "@/lib/utils.ts";
import { ThemeToggle } from "@/components/ThemeToggle.tsx";
import { AuthModal } from "@/components/auth/AuthModal.tsx";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip.tsx";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog.tsx";
import { Input } from "@/components/ui/input.tsx";
import { useTheme } from "@/theme/ThemeContext.tsx";
import { apiClient } from "@/lib/apiClient.ts";

interface NavItem {
  name: string;
  mobileLabel: string;
  href: string;
  icon: (props: AnimatedIconProps) => React.ReactElement;
  exact?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    name: "Dashboard",
    mobileLabel: "Home",
    href: "/",
    icon: AnimatedDashboardIcon,
    exact: true,
  },
  {
    name: "Past Papers",
    mobileLabel: "Papers",
    href: "/papers",
    icon: AnimatedPapersIcon,
  },
  {
    name: "Solve Workspace",
    mobileLabel: "Solve",
    href: "/solve",
    icon: AnimatedSolveIcon,
  },
  {
    name: "Mistake Vault",
    mobileLabel: "Vault",
    href: "/vault",
    icon: AnimatedVaultIcon,
  },
  {
    name: "Redemption",
    mobileLabel: "Retry",
    href: "/redemption",
    icon: AnimatedRedemptionIcon,
  },
  {
    name: "Gap Analytics",
    mobileLabel: "Analytics",
    href: "/analytics",
    icon: AnimatedAnalyticsIcon,
  },
  {
    name: "Settings",
    mobileLabel: "Settings",
    href: "/settings",
    icon: AnimatedSettingsIcon,
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("markgrid.sidebar.collapsed") === "true";
    } catch {
      return false;
    }
  });

  const [apiOffline, setApiOffline] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState("");
  const location = useLocation();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();

  const isSolvingActivePaper = useMemo(() => {
    if (location.pathname.startsWith("/solve/")) return true;
    if (location.pathname === "/solve") {
      return new URLSearchParams(location.search).has("paperId");
    }
    return false;
  }, [location.pathname, location.search]);

  useEffect(() => {
    let mounted = true;
    const checkHealth = async () => {
      try {
        await apiClient.get<{ status: string }>("/api/health");
        if (mounted) setApiOffline(false);
      } catch {
        if (mounted) setApiOffline(true);
      }
    };
    checkHealth();
    const interval = setInterval(checkHealth, 30000);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandQuery("");
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const filteredCommands = useMemo(() => {
    const q = commandQuery.trim().toLowerCase();
    const navMatches = NAV_ITEMS.filter(
      (item) =>
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.href.toLowerCase().includes(q),
    );
    const showTheme =
      !q ||
      "theme".includes(q) ||
      "dark".includes(q) ||
      "light".includes(q) ||
      "paper desk".includes(q) ||
      "obsidian studio".includes(q);
    return { navMatches, showTheme };
  }, [commandQuery]);

  const setSidebarCollapsed = (next: boolean) => {
    setCollapsed(next);
    try {
      localStorage.setItem("markgrid.sidebar.collapsed", String(next));
    } catch {
      // ignore
    }
  };

  const isNavItemActive = (item: NavItem) =>
    item.exact ? location.pathname === item.href : location.pathname.startsWith(item.href);

  const currentNav = NAV_ITEMS.find(isNavItemActive);

  return (
    <TooltipProvider delayDuration={150}>
      <div className="flex h-dvh w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
        {/* DESKTOP FIXED SIDEBAR (>= 768px) */}
        <aside
          className={cn(
            "group/sidebar hidden md:flex h-full min-h-0 shrink-0 flex-col border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] transition-[width] duration-150 ease-out z-30 select-none",
            collapsed ? "w-14" : "w-52 lg:w-56",
          )}
        >
          {/* Brand Header */}
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--border-hairline)] px-2.5">
            {!collapsed ? (
              <>
                <div className="flex items-center gap-2 overflow-hidden pl-0.5">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] font-mono text-xs font-semibold">
                    M
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold tracking-tight text-[var(--ink-primary)]">
                      MarkGrid
                    </span>
                    {apiOffline && (
                      <span
                        className="rounded border border-[var(--mark-warn-border)] bg-[var(--mark-warn-bg)] px-1 py-0.5 font-mono text-[9px] text-[var(--mark-warn-fg)]"
                        title="Connection interrupted"
                      >
                        Offline
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSidebarCollapsed(true)}
                  className="group/toggle rounded p-2 text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)] transition-colors"
                  aria-label="Collapse sidebar"
                  title="Collapse sidebar"
                >
                  <PanelLeftClose
                    className="h-4 w-4 transition-transform duration-300 ease-out group-hover/toggle:-translate-x-0.5"
                    strokeWidth={1.5}
                  />
                </button>
              </>
            ) : (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => setSidebarCollapsed(false)}
                    aria-label="Expand sidebar"
                    className="mx-auto flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] transition-colors hover:bg-[var(--btn-primary-hover)]"
                  >
                    <span className="font-mono text-xs font-semibold group-hover/sidebar:hidden">
                      M
                    </span>
                    <PanelLeftOpen
                      className="hidden h-4 w-4 group-hover/sidebar:block transition-transform duration-150"
                      strokeWidth={1.5}
                    />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right">
                  <p className="text-xs">Open sidebar</p>
                </TooltipContent>
              </Tooltip>
            )}
          </div>

          {/* Quick Jump Trigger (Cmd+K) */}
          <div className="shrink-0 px-2 pt-2.5">
            {!collapsed ? (
              <button
                type="button"
                onClick={() => {
                  setCommandQuery("");
                  setCommandOpen(true);
                }}
                className="group/search flex w-full items-center justify-between rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] transition-colors"
              >
                <span className="flex items-center gap-1.5">
                  <Search
                    className="h-3.5 w-3.5 transition-transform duration-300 ease-out group-hover/search:scale-110"
                    strokeWidth={1.5}
                  />
                  <span>Quick jump...</span>
                </span>
                <kbd className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1 py-0.5 font-mono text-[10px] text-[var(--ink-muted)]">
                  ⌘K
                </kbd>
              </button>
            ) : (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => {
                      setCommandQuery("");
                      setCommandOpen(true);
                    }}
                    aria-label="Quick jump (Cmd+K)"
                    className="group/search mx-auto flex h-9 w-9 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] transition-colors"
                  >
                    <Search
                      className="h-4 w-4 transition-transform duration-300 ease-out group-hover/search:scale-110"
                      strokeWidth={1.5}
                    />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right">
                  <p className="text-xs">Quick jump (⌘K)</p>
                </TooltipContent>
              </Tooltip>
            )}
          </div>

          {/* Navigation Links */}
          <nav className="flex flex-col gap-1 p-2 shrink-0 min-h-0 max-h-full overflow-y-auto">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = isNavItemActive(item);

              if (collapsed) {
                return (
                  <Tooltip key={item.href}>
                    <TooltipTrigger asChild>
                      <NavLink
                        to={item.href}
                        end={item.exact}
                        aria-label={item.name}
                        className={cn(
                          "group/nav mx-auto flex h-9 w-9 items-center justify-center rounded-md border transition-colors",
                          isActive
                            ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)] border-[var(--border-hairline)]"
                            : "border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]",
                        )}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                      </NavLink>
                    </TooltipTrigger>
                    <TooltipContent side="right">
                      <p className="text-xs">{item.name}</p>
                    </TooltipContent>
                  </Tooltip>
                );
              }

              return (
                <NavLink
                  key={item.href}
                  to={item.href}
                  end={item.exact}
                  className={cn(
                    "group/nav flex items-center gap-2.5 rounded-md border px-2.5 py-2 text-xs font-medium transition-colors min-h-[36px]",
                    isActive
                      ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)] font-semibold border-[var(--border-hairline)]"
                      : "border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.name}</span>
                </NavLink>
              );
            })}
          </nav>

          {/* Empty Rail Space: Hovering/clicking here when collapsed opens the sidebar */}
          {collapsed ? (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              aria-label="Hover or click empty space to open sidebar"
              title="Open sidebar"
              className="group/rail flex flex-1 w-full flex-col items-center justify-center text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)]/60 hover:text-[var(--ink-primary)] transition-colors cursor-e-resize focus:outline-none"
            >
              <div className="flex flex-col items-center gap-1 opacity-0 group-hover/rail:opacity-100 transition-opacity duration-150">
                <PanelLeftOpen className="h-4 w-4" strokeWidth={1.5} />
                <span className="font-mono text-[9px] uppercase tracking-wider">Open</span>
              </div>
            </button>
          ) : (
            <div className="flex-1" />
          )}

          {/* Footer Area: Auth, Theme Toggle, Expand Button */}
          <div className="shrink-0 border-t border-[var(--border-hairline)] p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
            <div className="flex flex-col gap-1.5">
              {/* Auth Control in Sidebar */}
              <div className={cn(collapsed && "flex justify-center")}>
                <AuthModal compact={collapsed} />
              </div>

              {/* Theme toggle & expand button */}
              <div
                className={cn(
                  "flex items-center",
                  collapsed ? "flex-col gap-1 justify-center" : "justify-between px-1",
                )}
              >
                <ThemeToggle variant="ghost" />
                {collapsed && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => setSidebarCollapsed(false)}
                        className="group/expand flex h-8 w-8 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)] transition-colors"
                        aria-label="Open sidebar"
                      >
                        <PanelLeftOpen
                          className="h-4 w-4 transition-transform duration-300 ease-out group-hover/expand:translate-x-0.5"
                          strokeWidth={1.5}
                        />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="right">
                      <p className="text-xs">Open sidebar</p>
                    </TooltipContent>
                  </Tooltip>
                )}
              </div>
            </div>
          </div>
        </aside>

        {/* MAIN CONTENT WRAPPER */}
        <div className="flex flex-1 min-w-0 min-h-0 flex-col overflow-hidden">
          {/* MOBILE TOP BAR (< 768px, hidden while solving an active paper) */}
          {!isSolvingActivePaper && (
            <header className="flex min-h-12 shrink-0 items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[max(0.375rem,env(safe-area-inset-top))] pb-1.5 md:hidden">
              <div className="flex items-center gap-2 min-w-0">
                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] font-mono text-[11px] font-semibold">
                  M
                </div>
                <span className="truncate text-xs font-semibold tracking-tight text-[var(--ink-primary)]">
                  {currentNav?.name ?? "MarkGrid"}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <AuthModal />
                <ThemeToggle variant="ghost" />
              </div>
            </header>
          )}

          {/* INDEPENDENTLY SCROLLABLE PAGE CONTENT */}
          <main
            className={cn(
              "flex-1 min-h-0 overflow-y-auto md:pb-0",
              !isSolvingActivePaper && "pb-[calc(4.5rem+env(safe-area-inset-bottom,0px))]",
            )}
          >
            {children}
          </main>

          {/* MOBILE BOTTOM NAVIGATION BAR (< 768px, hidden during active solving) */}
          {!isSolvingActivePaper && (
            <nav
              aria-label="Mobile Navigation"
              className="fixed bottom-0 left-0 right-0 z-40 flex min-h-14 items-center justify-around border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)] md:hidden overflow-x-auto"
            >
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = isNavItemActive(item);
                return (
                  <NavLink
                    key={item.href}
                    to={item.href}
                    end={item.exact}
                    className={cn(
                      "group/mnav flex flex-col items-center justify-center min-w-[44px] min-h-[44px] px-1 text-[10px] font-medium transition-colors touch-target",
                      isActive
                        ? "text-[var(--ink-primary)] font-semibold"
                        : "text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]",
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    <span className="mt-0.5 text-[9px] truncate max-w-[52px]">
                      {item.mobileLabel}
                    </span>
                  </NavLink>
                );
              })}
            </nav>
          )}
        </div>
      </div>

      {/* Cmd+K Quick Jump Palette */}
      <Dialog open={commandOpen} onOpenChange={setCommandOpen}>
        <DialogContent className="sm:max-w-md p-0 gap-0 overflow-hidden">
          <DialogHeader className="sr-only">
            <DialogTitle>Quick Jump</DialogTitle>
            <DialogDescription>Navigate rapidly across MarkGrid workspaces.</DialogDescription>
          </DialogHeader>
          <div className="flex items-center border-b border-[var(--border-hairline)] px-3">
            <Search className="h-4 w-4 text-[var(--ink-muted)] shrink-0" strokeWidth={1.5} />
            <Input
              autoFocus
              value={commandQuery}
              onChange={(e) => setCommandQuery(e.target.value)}
              placeholder="Jump to workspace or action..."
              className="border-0 focus-visible:ring-0 h-11 text-xs bg-transparent"
            />
          </div>
          <div className="max-h-72 overflow-y-auto p-1.5 space-y-0.5">
            {filteredCommands.navMatches.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.href}
                  type="button"
                  onClick={() => {
                    navigate(item.href);
                    setCommandOpen(false);
                  }}
                  className="group/nav flex w-full items-center justify-between rounded px-2.5 py-2 text-xs text-[var(--ink-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 text-[var(--ink-secondary)]" />
                    <span className="font-medium">{item.name}</span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-[var(--ink-muted)]" strokeWidth={1.5} />
                </button>
              );
            })}
            {filteredCommands.showTheme && (
              <button
                type="button"
                onClick={() => {
                  toggleTheme();
                  setCommandOpen(false);
                }}
                className="flex w-full items-center justify-between rounded px-2.5 py-2 text-xs text-[var(--ink-primary)] hover:bg-[var(--bg-elevated)] transition-colors border-t border-[var(--border-hairline)] mt-1 pt-2"
              >
                <span className="flex items-center gap-2.5">
                  {theme === "dark" ? (
                    <Sun className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.5} />
                  ) : (
                    <Moon className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.5} />
                  )}
                  <span className="font-medium">
                    Switch to {theme === "dark" ? "Paper Desk (Light)" : "Obsidian Studio (Dark)"}
                  </span>
                </span>
              </button>
            )}
            {filteredCommands.navMatches.length === 0 && !filteredCommands.showTheme && (
              <p className="py-6 text-center text-xs text-[var(--ink-muted)]">
                No matching workspace found.
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </TooltipProvider>
  );
}
