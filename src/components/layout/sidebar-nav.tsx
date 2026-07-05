"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserRole } from "@prisma/client";
import {
  Building2,
  FileText,
  LogOut,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { userRoleLabels } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { signOutAction } from "@/lib/actions/auth.actions";

type NavItem = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
  match?: (pathname: string) => boolean;
};

const navItems: NavItem[] = [
  {
    href: "/forms",
    label: "Forms",
    icon: FileText,
    match: (p) => p === "/forms" || (p.startsWith("/forms/") && !p.includes("/records")),
  },
  {
    href: "/users",
    label: "Users",
    icon: Users,
    adminOnly: true,
  },
];

type SidebarNavProps = {
  userRole: UserRole;
  userName: string;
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

export function SidebarNav({
  userRole,
  userName,
  onNavigate,
  className,
}: SidebarNavProps) {
  const pathname = usePathname();
  const visibleItems = navItems.filter(
    (item) => !item.adminOnly || userRole === UserRole.ADMIN,
  );

  return (
    <div className={cn("flex h-full flex-col", className)}>
      <div className="flex h-14 items-center gap-3 border-b border-gray-200 px-5 dark:border-gray-800">
        <div className="flex size-9 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-blue-700 text-white shadow-sm shadow-blue-600/30">
          <Building2 className="size-5" />
        </div>
        <div>
          <p className="text-sm font-bold leading-none text-gray-900 dark:text-gray-100">
            MES Digital Forms
          </p>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">Local System</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 p-3">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const active = item.match
            ? item.match(pathname)
            : pathname === item.href || pathname.startsWith(`${item.href}/`);

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-200",
                active
                  ? "bg-blue-600 text-white shadow-sm shadow-blue-600/30 dark:bg-blue-600"
                  : "text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100",
              )}
            >
              <Icon className="size-4 shrink-0" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-gray-200 p-4 dark:border-gray-800">
        <div className="mb-3 flex items-center gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700 dark:bg-blue-950 dark:text-blue-400">
            {getInitials(userName)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-gray-900 dark:text-gray-100">
              {userName}
            </p>
            <span
              className={cn(
                "mt-1 inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
                userRole === UserRole.ADMIN
                  ? "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400"
                  : "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300",
              )}
            >
              {userRoleLabels[userRole]}
            </span>
          </div>
        </div>
        <form action={signOutAction}>
          <Button
            type="submit"
            variant="outline"
            size="sm"
            className="w-full transition-colors duration-200"
          >
            <LogOut className="mr-2 size-4" />
            Log out
          </Button>
        </form>
      </div>
    </div>
  );
}

export function getPageTitle(pathname: string): string {
  if (pathname === "/forms") return "Forms";
  if (pathname === "/forms/new") return "New Form";
  if (pathname === "/users") return "Users";
  if (pathname.match(/^\/forms\/[^/]+\/records/)) return "Records";
  if (pathname.match(/^\/forms\/[^/]+\/fill/)) return "Fill Form";
  if (pathname.match(/^\/forms\/[^/]+$/)) return "Form Builder";
  if (pathname.startsWith("/submissions/")) return "Edit Submission";
  return "MES Digital Forms";
}
