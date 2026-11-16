"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { UserRole } from "@prisma/client";
import { ChevronLeft, ChevronRight, Menu } from "lucide-react";
import { usePathname } from "next/navigation";
import type { FormDepartment } from "@/lib/constants/form-departments";
import { SidebarNav, getPageTitle } from "@/components/layout/sidebar-nav";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { TabletAccessHeaderButton } from "@/components/layout/TabletAccessQr";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { surfaces } from "@/lib/ui/theme";
import {
  Sheet,
  SheetContent,
  SheetTitle,
} from "@/components/ui/sheet";

const SIDEBAR_COLLAPSED_KEY = "sidebar-collapsed";

/** Routes that render the single-screen assembly board without the app header or persistent sidebar. */
const DASHBOARD_BOARD_PATHS = new Set(["/dashboard", "/dashboard/preview"]);

const ShellMenuContext = createContext<(() => void) | null>(null);

/** Opens the overlay navigation; null outside the app shell. */
export function useShellMenu(): (() => void) | null {
  return useContext(ShellMenuContext);
}

type AppShellProps = {
  children: React.ReactNode;
  userRole: UserRole;
  userName: string;
  isDeveloper?: boolean;
  availableDepartments?: FormDepartment[];
};

function getInitials(name: string) {
  return name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function AppShell({
  children,
  userRole,
  userName,
  isDeveloper = false,
  availableDepartments,
}: AppShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [mounted, setMounted] = useState(false);
  const pageTitle = getPageTitle(pathname);
  /** Single-screen board: no app header, sidebar only as the overlay menu. */
  const isDashboardBoard = DASHBOARD_BOARD_PATHS.has(pathname);
  const openMenu = useCallback(() => setMobileOpen(true), []);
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
  const panelClass = cn(surfaces.panel, surfaces.panelBorder);

  return (
    <div className={cn("flex h-screen overflow-hidden", surfaces.shell)}>
      {/* Desktop sidebar */}
      <aside
        className={cn(
          "papyrus-sidebar relative hidden shrink-0 flex-col",
          !isDashboardBoard && "lg:flex",
          "transition-[width] duration-200 ease-in-out",
          desktopCollapsed ? "w-[4.5rem]" : "w-64",
        )}
      >
        <SidebarNav
          userRole={userRole}
          userName={userName}
          isDeveloper={isDeveloper}
          availableDepartments={availableDepartments}
          collapsed={desktopCollapsed}
          className="flex h-full w-full flex-col"
        />
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={desktopCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={desktopCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          className={cn(
            "absolute top-[1.125rem] -right-3 z-40 flex size-6 items-center justify-center rounded-full border",
            "border-white/20 bg-[#1a365d] text-white/70 hover:text-white",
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
        <SheetContent
          side="left"
          className="w-64 border-none bg-[#1a365d] p-0 text-white"
        >
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SidebarNav
            userRole={userRole}
            userName={userName}
            isDeveloper={isDeveloper}
            availableDepartments={availableDepartments}
            onNavigate={() => setMobileOpen(false)}
            className="h-full w-full"
          />
        </SheetContent>
      </Sheet>

      {/* Main column */}
      <div className="papyrus-main-panel flex flex-col overflow-hidden">
        {isDashboardBoard ? null : (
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
                className="text-foreground/70 lg:hidden dark:text-muted-foreground"
                onClick={() => setMobileOpen(true)}
                aria-label="Open menu"
              >
                <Menu className="size-5" />
              </Button>
              <h1 className="font-heading text-base font-semibold text-foreground">
                {pageTitle}
              </h1>
            </div>
            <div className="flex items-center gap-2">
              <TabletAccessHeaderButton />
              <ThemeToggle />
              <div className="hidden items-center gap-2 sm:flex">
                <div className="flex size-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                  {getInitials(userName)}
                </div>
                <span className="text-sm whitespace-nowrap text-foreground/80 dark:text-muted-foreground">
                  {userName}
                </span>
              </div>
            </div>
          </header>
        )}

        <main
          className={cn(
            "flex min-h-0 flex-1 flex-col overflow-hidden",
            isFullBleed ? "bg-white dark:bg-slate-950" : "",
            isDashboardBoard ? "bg-black" : "",
          )}
        >
          <ShellMenuContext.Provider value={openMenu}>{children}</ShellMenuContext.Provider>
        </main>
      </div>
    </div>
  );
}
