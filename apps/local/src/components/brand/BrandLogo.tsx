"use client";

import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

type BrandLogoProps = {
  /** Text color: auto follows theme; on-dark forces light text (sidebar) */
  variant?: "auto" | "on-dark" | "on-light";
  /** Icon only */
  markOnly?: boolean;
  className?: string;
  markSize?: number;
  priority?: boolean;
};

/**
 * Transparent mark + text only — no square/background box.
 */
export function BrandLogo({
  variant = "auto",
  markOnly = false,
  className,
  markSize = 32,
  priority = false,
}: BrandLogoProps) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDark =
    variant === "on-dark"
      ? true
      : variant === "on-light"
        ? false
        : mounted
          ? resolvedTheme === "dark"
          : false;

  const mark = (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/logo-mark.png"
      alt={markOnly ? "IKIGAI MES" : ""}
      width={markSize}
      height={markSize}
      className={cn("shrink-0 object-contain", markOnly && className)}
      decoding="async"
      {...(priority ? { fetchPriority: "high" as const } : {})}
      aria-hidden={markOnly ? undefined : true}
    />
  );

  if (markOnly) return mark;

  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      {mark}
      <span
        className={cn(
          "font-heading text-base font-semibold tracking-wide sm:text-lg",
          isDark || variant === "on-dark" ? "text-white" : "text-foreground",
        )}
      >
        IKIGAI <span className="font-normal opacity-80">MES</span>
      </span>
    </span>
  );
}
