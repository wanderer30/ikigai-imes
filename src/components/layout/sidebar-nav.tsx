"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserRole } from "@prisma/client";
import {
  Building2,
  ClipboardPen,
  LogOut,
  Settings2,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { userRoleLabels } from "@/lib/constants";
import { surfaces, statusBadge } from "@/lib/ui/theme";
import { signOutAction } from "@/lib/actions/auth.actions";

type NavItemConfig = {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
  activePatterns: RegExp[];
};

const allNavItems: NavItemConfig[] = [
  {
    label: "Fill Forms",
    href: "/forms",
    icon: ClipboardPen,
    roles: [UserRole.ADMIN, UserRole.STANDARD_USER],
    activePatterns: [/^\/forms$/, /^\/forms\/[^/]+\/fill/],
  },
  {
    label: "Manage Forms",
    href: "/forms/manage",
    icon: Settings2,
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
    roles: [UserRole.ADMIN],
    activePatterns: [/^\/users/],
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
      {/* Brand — h-14 matches topbar */}
      <div
        className={cn(
          "flex h-14 shrink-0 items-center border-b",
          surfaces.panelBorder,
          collapsed ? "justify-center px-2" : "gap-3 px-4",
        )}
      >
        <div
          className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white"
          title={collapsed ? "MES Digital Forms" : undefined}
        >
          <Building2 className="size-4" />
        </div>
        {!collapsed ? (
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
              MES Digital Forms
            </p>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">Local System</p>
          </div>
        ) : null}
      </div>

      <nav className={cn("flex-1 overflow-y-auto py-3", collapsed ? "px-2" : "px-3")}>
        <div className="space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isNavItemActive(pathname, item);

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                title={collapsed ? item.label : undefined}
                className={cn(
                  "flex items-center rounded-lg text-sm transition-colors duration-150",
                  collapsed ? "justify-center p-2.5" : "gap-3 px-3 py-2",
                  active
                    ? "bg-blue-600 font-medium text-white"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100",
                )}
              >
                <Icon className="size-4 shrink-0" />
                {collapsed ? (
                  <span className="sr-only">{item.label}</span>
                ) : (
                  item.label
                )}
              </Link>
            );
          })}
        </div>
      </nav>

      <div className={cn("shrink-0 border-t p-3", surfaces.panelBorder)}>
        <div
          className={cn(
            "flex items-center rounded-lg p-2",
            surfaces.muted,
            collapsed ? "flex-col gap-2" : "gap-2.5",
          )}
        >
          <div
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white"
            title={collapsed ? userName : undefined}
          >
            {getInitials(userName)}
          </div>
          {!collapsed ? (
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                {userName}
              </p>
              <span
                className={statusBadge(
                  userRole === UserRole.ADMIN ? "soft" : "muted",
                  "mt-0.5",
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
              className="flex size-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors duration-150 hover:bg-slate-200 hover:text-blue-600 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-blue-400"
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
