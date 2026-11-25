"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserRole } from "@prisma/client";
import {
  BarChart2,
  ClipboardList,
  ClipboardPen,
  Cpu,
  Factory,
  LayoutDashboard,
  LogOut,
  ScrollText,
  Settings2,
  UserCog,
  Users,
  Wrench,
} from "lucide-react";
import {
  DEPARTMENT_ROUTE_SLUGS,
  type FormDepartment,
} from "@/lib/constants/form-departments";
import { REPORTS_ENABLED } from "@/lib/constants/feature-flags";
import { CollapsibleNavItem } from "@/components/layout/CollapsibleNavItem";
import { useIsClient } from "@/hooks/use-is-client";
import { cn } from "@/lib/utils";
import { userRoleLabels } from "@/lib/constants";
import { signOutAction } from "@/lib/actions/auth.actions";
import { BrandLogo } from "@/components/brand/BrandLogo";

type NavItemConfig = {
  label: string;
  href?: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
  activePatterns: RegExp[];
  disabled?: boolean;
  comingSoon?: boolean;
};

const fillFormsChildConfig: Record<
  FormDepartment,
  {
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    activePatterns: RegExp[];
  }
> = {
  Assembly: {
    label: "Assembly",
    icon: Wrench,
    activePatterns: [/^\/forms\/assembly/],
  },
  Molding: {
    label: "Molding",
    icon: Factory,
    activePatterns: [/^\/forms\/molding/],
  },
  General: {
    label: "Other Forms",
    icon: ClipboardList,
    activePatterns: [/^\/forms\/general/],
  },
};

const primaryNavItems: NavItemConfig[] = [
  {
    label: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboard,
    roles: [UserRole.ADMIN, UserRole.STANDARD_USER],
    activePatterns: [/^\/dashboard/],
  },
  {
    label: "Records",
    href: "/records",
    icon: ClipboardList,
    roles: [UserRole.ADMIN, UserRole.STANDARD_USER],
    activePatterns: [/^\/records/],
  },
];

const adminNavItems: NavItemConfig[] = [
  {
    label: "Manage Forms",
    href: "/forms/manage",
    icon: Settings2,
    roles: [UserRole.ADMIN],
    activePatterns: [
      /^\/forms\/new/,
      /^\/forms\/(?!assembly|molding|general|manage|new)[^/]+$/,
      /^\/forms\/[^/]+\/records/,
      /^\/forms\/manage/,
    ],
  },
  {
    label: "Users",
    href: "/users",
    icon: Users,
    roles: [UserRole.ADMIN],
    activePatterns: [/^\/users/],
  },
  {
    label: "Devices",
    href: "/devices",
    icon: Cpu,
    roles: [UserRole.ADMIN],
    activePatterns: [/^\/devices/],
  },
  {
    label: "Audit Log",
    href: "/audit-log",
    icon: ScrollText,
    roles: [UserRole.ADMIN],
    activePatterns: [/^\/audit-log/],
  },
  {
    label: "Reports",
    href: "/reports",
    icon: BarChart2,
    roles: [UserRole.ADMIN],
    activePatterns: [/^\/reports/],
  },
];

const fillFormsParentActivePatterns = [
  /^\/forms\/(assembly|molding|general)/,
  /^\/forms\/[^/]+\/fill/,
];

type SidebarNavProps = {
  userRole: UserRole;
  userName: string;
  isDeveloper?: boolean;
  availableDepartments?: FormDepartment[];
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
  isDeveloper = false,
  availableDepartments = ["Assembly"],
  collapsed = false,
  onNavigate,
  className,
}: SidebarNavProps) {
  const pathname = usePathname();

  const fillFormsChildren = availableDepartments.map((department) => {
    const config = fillFormsChildConfig[department];
    return {
      ...config,
      href: `/forms/${DEPARTMENT_ROUTE_SLUGS[department]}`,
    };
  });

  const primaryItems = primaryNavItems.filter((item) => item.roles.includes(userRole));
  const adminItems = adminNavItems
    .filter((item) => item.roles.includes(userRole))
    .filter((item) => item.label !== "Manage Forms" || isDeveloper)
    .filter((item) => item.label !== "Reports" || REPORTS_ENABLED);
  const configureItems: NavItemConfig[] =
    userRole === UserRole.ADMIN
      ? [
          {
            label: "Configure Names",
            href: "/configure/personnel",
            icon: UserCog,
            roles: [UserRole.ADMIN],
            activePatterns: [/^\/configure\/personnel/],
          },
        ]
      : [];
  const showFillForms = [UserRole.ADMIN, UserRole.STANDARD_USER].includes(userRole);
  const dashboardItem = primaryItems.find((item) => item.label === "Dashboard");
  const recordsItem = primaryItems.find((item) => item.label === "Records");

  return (
    <div className={cn("flex h-full flex-col text-white", className)}>
      <div
        className={cn(
          "flex h-14 shrink-0 items-center border-b border-white/10",
          collapsed ? "justify-center px-2" : "gap-3 px-4",
        )}
      >
        {collapsed ? (
          <div title="IKIGAI MES">
            <BrandLogo markOnly markSize={28} priority />
          </div>
        ) : (
          <BrandLogo variant="on-dark" markSize={28} priority className="min-w-0" />
        )}
      </div>

      <nav className={cn("flex-1 overflow-y-auto py-4", collapsed ? "px-2" : "px-3")}>
        <div className="space-y-1">
          {dashboardItem ? (
            <NavLinkItem
              item={dashboardItem}
              pathname={pathname}
              collapsed={collapsed}
              onNavigate={onNavigate}
            />
          ) : null}

          {showFillForms && fillFormsChildren.length > 0 ? (
            <CollapsibleNavItem
              label="Fill Forms"
              icon={ClipboardPen}
              subItems={fillFormsChildren}
              pathname={pathname}
              parentActivePatterns={fillFormsParentActivePatterns}
              collapsed={collapsed}
              onNavigate={onNavigate}
              fallbackHref={fillFormsChildren[0]?.href ?? "/forms/assembly"}
            />
          ) : null}

          {recordsItem ? (
            <NavLinkItem
              item={recordsItem}
              pathname={pathname}
              collapsed={collapsed}
              onNavigate={onNavigate}
            />
          ) : null}

          {adminItems.length > 0 ? (
            <div className="my-2 border-t border-white/10" aria-hidden />
          ) : null}

          {adminItems.map((item) => (
            <NavLinkItem
              key={item.label}
              item={item}
              pathname={pathname}
              collapsed={collapsed}
              onNavigate={onNavigate}
            />
          ))}

          {configureItems.map((item) => (
            <NavLinkItem
              key={item.label}
              item={item}
              pathname={pathname}
              collapsed={collapsed}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      </nav>

      <div className="shrink-0 border-t border-white/10 p-3">
        <div
          className={cn(
            "flex items-center rounded-md bg-white/5 p-2",
            collapsed ? "flex-col gap-2" : "gap-2.5",
          )}
        >
          <div
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/20 text-xs font-semibold text-white"
            title={collapsed ? userName : undefined}
          >
            {getInitials(userName)}
          </div>
          {!collapsed ? (
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-white/90">{userName}</p>
              <span className="mt-0.5 inline-flex items-center rounded border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-medium text-white/60">
                {userRoleLabels[userRole]}
              </span>
            </div>
          ) : null}
          <form action={signOutAction}>
            <button
              type="submit"
              title="Log out"
              aria-label="Log out"
              className="flex size-8 shrink-0 items-center justify-center rounded-md text-white/60 transition-colors duration-150 hover:bg-white/10 hover:text-white"
            >
              <LogOut className="size-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

function NavLinkItem({
  item,
  pathname,
  collapsed,
  onNavigate,
}: {
  item: NavItemConfig;
  pathname: string;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const isClient = useIsClient();
  const Icon = item.icon;
  const active = isClient && !item.disabled && isNavItemActive(pathname, item);

  const itemClass = cn(
    "flex items-center rounded-md text-sm transition-colors duration-150",
    collapsed ? "justify-center p-2.5" : "gap-3 px-3 py-2.5",
    item.disabled
      ? "cursor-not-allowed text-white/35"
      : active
        ? "bg-white/15 font-medium text-white"
        : "text-white/75 hover:bg-white/10 hover:text-white",
  );

  const content = (
    <>
      <Icon className="size-4 shrink-0" />
      {collapsed ? <span className="sr-only">{item.label}</span> : item.label}
    </>
  );

  if (item.disabled || !item.href) {
    return (
      <span title={item.comingSoon ? "Coming Soon" : item.label} className={itemClass}>
        {content}
      </span>
    );
  }

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      title={collapsed ? item.label : undefined}
      className={itemClass}
    >
      {content}
    </Link>
  );
}

export function getPageTitle(pathname: string): string {
  if (pathname === "/dashboard") return "Dashboard";
  if (pathname === "/forms/assembly") return "Assembly Forms";
  if (pathname === "/forms/molding") return "Molding Forms";
  if (pathname === "/forms/general") return "Other Forms";
  if (pathname === "/forms") return "Fill Forms";
  if (pathname === "/forms/manage") return "Manage Forms";
  if (pathname === "/forms/new") return "New Form";
  if (pathname.startsWith("/forms/new/simple")) return "Simple Form Wizard";
  if (pathname.startsWith("/forms/new/advanced")) return "Advanced Form Builder";
  if (pathname === "/records") return "Records";
  if (pathname.match(/^\/records\/[^/]+\/edit/)) return "Edit Submission";
  if (pathname.match(/^\/records\/[^/]+/)) return "Submission Detail";
  if (pathname === "/users") return "Users";
  if (pathname === "/audit-log") return "Audit Log";
  if (pathname === "/reports") return "Reports";
  if (pathname === "/configure/personnel") return "Configure Names";
  if (pathname.match(/^\/forms\/[^/]+\/records/)) return "Records";
  if (pathname.match(/^\/forms\/[^/]+\/fill/)) return "Fill Form";
  if (pathname.match(/^\/forms\/(?!manage)[^/]+$/)) return "Form Builder";
  if (pathname.startsWith("/submissions/")) return "Edit Submission";
  return "IKIGAI MES";
}
