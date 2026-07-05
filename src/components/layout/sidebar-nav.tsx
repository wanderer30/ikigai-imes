"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserRole } from "@prisma/client";
import {
  Building2,
  ClipboardPen,
  LogOut,
  Settings,
  Settings2,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { userRoleLabels } from "@/lib/constants";
import { signOutAction } from "@/lib/actions/auth.actions";

type NavItemColor = "blue" | "violet" | "teal" | "slate";

type NavItemConfig = {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  color: NavItemColor;
  roles: UserRole[];
  activePatterns: RegExp[];
};

const badgeColors: Record<NavItemColor, { icon: string; activeIcon: string }> = {
  blue: {
    icon: "bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400",
    activeIcon: "bg-blue-600 text-white shadow-sm shadow-blue-600/30",
  },
  violet: {
    icon: "bg-violet-50 text-violet-600 dark:bg-violet-950 dark:text-violet-400",
    activeIcon: "bg-violet-600 text-white shadow-sm shadow-violet-600/30",
  },
  teal: {
    icon: "bg-teal-50 text-teal-600 dark:bg-teal-950 dark:text-teal-400",
    activeIcon: "bg-teal-600 text-white shadow-sm shadow-teal-600/30",
  },
  slate: {
    icon: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400",
    activeIcon: "bg-slate-600 text-white shadow-sm shadow-slate-600/30",
  },
};

const allNavItems: NavItemConfig[] = [
  {
    label: "Fill Forms",
    href: "/forms",
    icon: ClipboardPen,
    color: "blue",
    roles: [UserRole.ADMIN, UserRole.STANDARD_USER],
    activePatterns: [/^\/forms$/, /^\/forms\/[^/]+\/fill/],
  },
  {
    label: "Manage Forms",
    href: "/forms/manage",
    icon: Settings2,
    color: "violet",
    roles: [UserRole.ADMIN],
    activePatterns: [
      /^\/forms\/manage/,
      /^\/forms\/new$/,
      /^\/forms\/[^/]+\/records/,
      /^\/forms\/(?!manage)[^/]+$/,
      /^\/submissions\//,
    ],
  },
  {
    label: "Users",
    href: "/users",
    icon: Users,
    color: "teal",
    roles: [UserRole.ADMIN],
    activePatterns: [/^\/users/],
  },
  {
    label: "Settings",
    href: "/settings",
    icon: Settings,
    color: "slate",
    roles: [UserRole.ADMIN, UserRole.STANDARD_USER],
    activePatterns: [/^\/settings/],
  },
];

type SidebarNavProps = {
  userRole: UserRole;
  userName: string;
  collapsed?: boolean;
  onNavigate?: () => void;
  className?: string;
};

function getInitials(name: string) {
  return name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function isNavItemActive(pathname: string, item: NavItemConfig) {
  return item.activePatterns.some((pattern) => pattern.test(pathname));
}

export function SidebarNav({
  userRole,
  userName,
  collapsed = false,
  onNavigate,
  className,
}: SidebarNavProps) {
  const pathname = usePathname();
  const navItems = allNavItems.filter((item) => item.roles.includes(userRole));

  return (
    <div className={cn("flex h-full flex-col", className)}>
      <div
        className={cn(
          "flex h-16 items-center border-b border-gray-200 dark:border-gray-800",
          collapsed ? "justify-center px-2" : "gap-3 px-5",
        )}
      >
        <div
          className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-blue-700 text-white shadow-sm shadow-blue-600/30"
          title={collapsed ? "MES Digital Forms" : undefined}
        >
          <Building2 className="size-5" />
        </div>
        {!collapsed ? (
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold leading-none text-gray-900 dark:text-gray-100">
              MES Digital Forms
            </p>
            <p className="mt-1 truncate text-xs text-gray-400 dark:text-gray-500">
              Local System &middot; On-prem
            </p>
          </div>
        ) : null}
      </div>

      <div className={cn("flex-1 overflow-y-auto py-4", collapsed ? "px-2" : "px-3")}>
        {!collapsed ? (
          <p className="mb-2 px-3 text-xs font-semibold tracking-wide text-gray-400 uppercase dark:text-gray-500">
            Menu
          </p>
        ) : null}
        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isNavItemActive(pathname, item);
            const colors = badgeColors[item.color];

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                title={collapsed ? item.label : undefined}
                className={cn(
                  "flex items-center rounded-xl text-sm transition-colors duration-150",
                  collapsed ? "justify-center p-2" : "gap-3 p-2",
                  active
                    ? "bg-gray-100 font-medium text-gray-900 dark:bg-gray-800 dark:text-gray-100"
                    : "text-gray-600 hover:bg-gray-50 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800/60 dark:hover:text-gray-100",
                )}
              >
                <span
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors duration-150",
                    active ? colors.activeIcon : colors.icon,
                  )}
                >
                  <Icon className="size-4" />
                </span>
                {collapsed ? (
                  <span className="sr-only">{item.label}</span>
                ) : (
                  item.label
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className={cn("border-t border-gray-200 dark:border-gray-800", collapsed ? "p-2" : "p-4")}>
        <div
          className={cn(
            "flex items-center rounded-xl bg-gray-50 p-2 dark:bg-gray-800/50",
            collapsed ? "flex-col gap-2" : "gap-2.5",
          )}
        >
          <div
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700 dark:bg-blue-950 dark:text-blue-400"
            title={collapsed ? userName : undefined}
          >
            {getInitials(userName)}
          </div>
          {!collapsed ? (
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-gray-900 dark:text-gray-100">
                {userName}
              </p>
              <span
                className={cn(
                  "mt-0.5 inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
                  userRole === UserRole.ADMIN
                    ? "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400"
                    : "bg-gray-200 text-gray-600 dark:bg-gray-700 dark:text-gray-400",
                )}
              >
                {userRoleLabels[userRole]}
              </span>
            </div>
          ) : null}
          <form action={signOutAction}>
            <button
              type="submit"
              title="Log out"
              aria-label="Log out"
              className="flex size-8 shrink-0 items-center justify-center rounded-lg text-gray-400 transition-colors duration-150 hover:bg-gray-200 hover:text-red-600 dark:text-gray-500 dark:hover:bg-gray-700 dark:hover:text-red-400"
            >
              <LogOut className="size-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export function getPageTitle(pathname: string): string {
  if (pathname === "/forms") return "Fill Forms";
  if (pathname === "/forms/manage") return "Manage Forms";
  if (pathname === "/forms/new") return "New Form";
  if (pathname === "/users") return "Users";
  if (pathname === "/settings") return "Settings";
  if (pathname.match(/^\/forms\/[^/]+\/records/)) return "Records";
  if (pathname.match(/^\/forms\/[^/]+\/fill/)) return "Fill Form";
  if (pathname.match(/^\/forms\/(?!manage)[^/]+$/)) return "Form Builder";
  if (pathname.startsWith("/submissions/")) return "Edit Submission";
  return "MES Digital Forms";
}
