"use client";

import { useEffect, useState } from "react";
import { UserRole } from "@prisma/client";
import { Bell, ChevronLeft, ChevronRight, HelpCircle, Menu } from "lucide-react";
import { usePathname } from "next/navigation";
import { SidebarNav, getPageTitle } from "@/components/layout/sidebar-nav";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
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
  const isFullBleed = pathname.includes("/fill/molding-tally-sheet");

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

  return (
    <div className="flex h-screen overflow-hidden bg-gray-100 dark:bg-gray-950">
      <aside
        className={cn(
          "relative hidden shrink-0 border-r border-gray-200 bg-white transition-[width] duration-200 ease-in-out dark:border-gray-800 dark:bg-gray-900 lg:flex",
          desktopCollapsed ? "w-[4.5rem]" : "w-64",
        )}
      >
        <SidebarNav
          userRole={userRole}
          userName={userName}
          collapsed={desktopCollapsed}
          className="w-full"
        />
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={desktopCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={desktopCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="absolute top-6 -right-3 flex size-6 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 shadow-sm transition-colors duration-150 hover:bg-gray-50 hover:text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"
        >
          {desktopCollapsed ? (
            <ChevronRight className="size-3.5" />
          ) : (
            <ChevronLeft className="size-3.5" />
          )}
        </button>
      </aside>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-64 p-0">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SidebarNav
            userRole={userRole}
            userName={userName}
            onNavigate={() => setMobileOpen(false)}
            className="w-full"
          />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="no-print flex h-14 shrink-0 items-center justify-between border-b border-gray-200 bg-white px-4 shadow-sm dark:border-gray-800 dark:bg-gray-900 lg:px-6">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="size-5" />
            </Button>
            <h1 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
              {pageTitle}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              title="Help and Support"
              aria-label="Help and Support"
              className="flex size-8 items-center justify-center rounded-lg text-gray-400 transition-colors duration-150 hover:bg-gray-100 hover:text-gray-600 dark:text-gray-500 dark:hover:bg-gray-800 dark:hover:text-gray-300"
            >
              <HelpCircle className="size-4" />
            </button>
            <button
              type="button"
              title="Notifications"
              aria-label="Notifications"
              className="relative flex size-8 items-center justify-center rounded-lg text-gray-400 transition-colors duration-150 hover:bg-gray-100 hover:text-gray-600 dark:text-gray-500 dark:hover:bg-gray-800 dark:hover:text-gray-300"
            >
              <Bell className="size-4" />
              <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-red-500" />
            </button>
            <ThemeToggle />
            <div className="hidden items-center gap-2 sm:flex">
              <div className="flex size-8 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700 dark:bg-blue-950 dark:text-blue-400">
                {getInitials(userName)}
              </div>
              <span className="max-w-[140px] truncate text-sm text-gray-700 dark:text-gray-300">
                {userName}
              </span>
            </div>
          </div>
        </header>

        <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {isFullBleed ? (
            children
          ) : (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
          )}
        </main>
      </div>
    </div>
  );
}
