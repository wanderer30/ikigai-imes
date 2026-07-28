"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export type CollapsibleNavChild = {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  activePatterns: RegExp[];
};

type CollapsibleNavItemProps = {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  subItems: CollapsibleNavChild[];
  pathname: string;
  parentActivePatterns: RegExp[];
  collapsed?: boolean;
  onNavigate?: () => void;
  storageKey?: string;
  defaultOpen?: boolean;
  fallbackHref?: string;
};

function isPatternActive(pathname: string, patterns: RegExp[]) {
  return patterns.some((pattern) => pattern.test(pathname));
}

export function CollapsibleNavItem({
  label,
  icon: Icon,
  subItems,
  pathname,
  parentActivePatterns,
  collapsed = false,
  onNavigate,
  storageKey = "sidebar-fill-forms-open",
  defaultOpen = true,
  fallbackHref = "/forms/assembly",
}: CollapsibleNavItemProps) {
  const parentActive = isPatternActive(pathname, parentActivePatterns);
  const childActive = subItems.some((child) =>
    isPatternActive(pathname, child.activePatterns),
  );
  const isActive = parentActive || childActive;

  const [open, setOpen] = useState(defaultOpen);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored !== null) {
        setOpen(stored === "true");
      }
    } catch {
      // ignore
    }
  }, [storageKey]);

  useEffect(() => {
    if (childActive) {
      setOpen(true);
    }
  }, [childActive]);

  function toggleOpen() {
    setOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(storageKey, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  const parentClass = cn(
    "flex w-full items-center rounded-md text-sm transition-colors duration-150",
    collapsed ? "justify-center p-2.5" : "gap-3 px-3 py-2.5",
    isActive
      ? "bg-white/15 font-medium text-white"
      : "text-white/75 hover:bg-white/10 hover:text-white",
  );

  if (collapsed) {
    return (
      <Link
        href={subItems[0]?.href ?? fallbackHref}
        onClick={onNavigate}
        title={label}
        className={parentClass}
      >
        <Icon className="size-4 shrink-0" />
        <span className="sr-only">{label}</span>
      </Link>
    );
  }

  const showChildren = mounted ? open : defaultOpen;

  return (
    <div>
      <button
        type="button"
        onClick={toggleOpen}
        aria-expanded={showChildren}
        className={parentClass}
      >
        <Icon className="size-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate text-left">{label}</span>
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-white/60 transition-transform duration-150",
            showChildren ? "rotate-180" : "",
          )}
        />
      </button>

      {showChildren ? (
        <div className="mt-1 space-y-0.5 pl-3">
          {subItems.map((child) => {
            const ChildIcon = child.icon;
            const active = isPatternActive(pathname, child.activePatterns);

            return (
              <Link
                key={child.href}
                href={child.href}
                onClick={onNavigate}
                className={cn(
                  "flex items-center gap-2.5 rounded-md py-2 pr-3 pl-5 text-sm transition-colors duration-150",
                  active
                    ? "border-r-2 border-white bg-white/10 font-medium text-white"
                    : "text-white/60 hover:bg-white/10 hover:text-white",
                )}
              >
                <ChildIcon className="size-3.5 shrink-0" />
                <span className="truncate">{child.label}</span>
              </Link>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
