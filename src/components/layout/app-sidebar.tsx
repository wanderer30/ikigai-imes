"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserRole } from "@prisma/client";
import {
  FileText,
  LayoutDashboard,
  LogOut,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { signOutAction } from "@/lib/actions/auth.actions";

type NavItem = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
};

const navItems: NavItem[] = [
  { href: "/forms", label: "Forms", icon: FileText },
  { href: "/users", label: "Users", icon: Users, adminOnly: true },
];

type AppSidebarProps = {
  userRole: UserRole;
  userName: string;
};

export function AppSidebar({ userRole, userName }: AppSidebarProps) {
  const pathname = usePathname();
  const visibleItems = navItems.filter(
    (item) => !item.adminOnly || userRole === UserRole.ADMIN,
  );

  return (
    <aside className="flex h-full w-64 flex-col border-r bg-card">
      <div className="flex h-16 items-center gap-2 border-b px-6">
        <LayoutDashboard className="h-6 w-6 text-primary" />
        <div>
          <p className="text-sm font-semibold leading-none">Digital Paperwork</p>
          <p className="text-xs text-muted-foreground">Local System</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 p-4">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const active =
            pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t p-4">
        <p className="mb-2 truncate text-sm font-medium">{userName}</p>
        <p className="mb-3 text-xs text-muted-foreground capitalize">
          {userRole.replace("_", " ").toLowerCase()}
        </p>
        <Separator className="mb-3" />
        <form action={signOutAction}>
          <Button type="submit" variant="outline" size="sm" className="w-full">
            <LogOut className="mr-2 h-4 w-4" />
            Log out
          </Button>
        </form>
      </div>
    </aside>
  );
}
