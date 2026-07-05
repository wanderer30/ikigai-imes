"use client";

import { useEffect, useState } from "react";
import { UserRole } from "@prisma/client";
import { ChevronLeft, ChevronRight, Menu } from "lucide-react";
import { usePathname } from "next/navigation";
import { SidebarNav, getPageTitle } from "@/components/layout/sidebar-nav";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { surfaces } from "@/lib/ui/theme";
import {
  Sheet,
  SheetContent,
  SheetTitle,
} from "@/components/ui/sheet";

const SIDEBAR_COLLAPSED_KEY = "sidebar-collapsed";

type AppShellProps = {
  children: React.ReactNode;
  userRole: UserRole;
  userName: string;
};

function getInitials(name: string) {
  return name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function AppShell({ children, userRole, userName }: AppShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [mounted, setMounted] = useState(false);
  const pageTitle = getPageTitle(pathname);
  const isFullBleed =
    pathname.includes("/fill/molding-tally-sheet") ||
    pathname.includes("/fill/parts-manufacturing-control-record");

  useEffect(() => {
    setMounted(true);
    try {
      setCollapsed(localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true");
    } catch {
      // ignore
    }
  }, []);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  const desktopCollapsed = mounted && collapsed;
  const panelClass = cn(surfaces.panel, "border-slate-200 dark:border-slate-800");

  return (
    <div className={cn("flex h-screen overflow-hidden", surfaces.shell)}>
      {/* Desktop sidebar — full height, same surface as topbar */}
      <aside
        className={cn(
          "relative hidden shrink-0 flex-col border-r lg:flex",
          panelClass,
          "transition-[width] duration-200 ease-in-out",
          desktopCollapsed ? "w-[4.5rem]" : "w-64",
        )}
      >
        <SidebarNav
          userRole={userRole}
          userName={userName}
          collapsed={desktopCollapsed}
          className="flex h-full w-full flex-col"
        />
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={desktopCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={desktopCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          className={cn(
            "absolute top-[1.125rem] -right-3 flex size-6 items-center justify-center rounded-full border",
            surfaces.panelBorder,
            surfaces.panel,
            "text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400",
          )}
        >
          {desktopCollapsed ? (
            <ChevronRight className="size-3.5" />
          ) : (
            <ChevronLeft className="size-3.5" />
          )}
        </button>
      </aside>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className={cn("w-64 p-0", surfaces.panel)}>
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SidebarNav
            userRole={userRole}
            userName={userName}
            onNavigate={() => setMobileOpen(false)}
            className="h-full w-full"
          />
        </SheetContent>
      </Sheet>

      {/* Main column — topbar + content share one connected block */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header
          className={cn(
            "no-print flex h-14 shrink-0 items-center justify-between border-b px-4 lg:px-6",
            panelClass,
          )}
        >
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="text-slate-600 lg:hidden dark:text-slate-400"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="size-5" />
            </Button>
            <h1 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {pageTitle}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <div className="hidden items-center gap-2 sm:flex">
              <div className="flex size-8 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">
                {getInitials(userName)}
              </div>
              <span className="max-w-[140px] truncate text-sm text-slate-700 dark:text-slate-300">
                {userName}
              </span>
            </div>
          </div>
        </header>

        <main className={cn("flex min-h-0 flex-1 flex-col overflow-hidden", surfaces.shell)}>
          {isFullBleed ? children : children}
        </main>
      </div>
    </div>
  );
}
