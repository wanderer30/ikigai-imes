"use client";

import { useEffect, useState } from "react";
import { getDashboardLiveStatsAction } from "@/lib/actions/dashboard.actions";
import { AssemblyDashboardView } from "@/components/dashboard/AssemblyDashboardView";
import { isAssemblyBoardLayout } from "@/lib/dashboard/assembly-board-layout";
import type { DashboardStats, LiveDashboardStats } from "@/lib/services/dashboard.service";

/** Same cadence as Assembly's Management Board live poll. */
const DASHBOARD_POLL_MS = 4_000;

type DashboardLiveRefreshProps = {
  initialStats?: DashboardStats | null;
  isAdmin: boolean;
};

function asDate(value: Date | string | null | undefined): Date | null {
  if (value == null || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function isDashboardStats(value: unknown): value is DashboardStats {
  if (!value || typeof value !== "object") return false;
  const stats = value as Partial<DashboardStats>;
  return Array.isArray(stats.productionCounters) && Array.isArray(stats.productionOutputSeries);
}

/** Server actions JSON-serialize Dates; keep the existing dashboard components on Date. */
function reviveDashboardStats(stats: unknown): LiveDashboardStats | null {
  if (!isDashboardStats(stats)) return null;
  return {
    ...stats,
    assemblyBoard: isAssemblyBoardLayout(stats.assemblyBoard) ? stats.assemblyBoard : null,
    lastUpdated: asDate(stats.lastUpdated) ?? new Date(),
    productionCounters: stats.productionCounters.map((counter) => ({
      ...counter,
      lastSeenAt: asDate(counter.lastSeenAt),
    })),
    counterActivity: (stats.counterActivity ?? []).map((item) => ({
      ...item,
      timestamp: asDate(item.timestamp) ?? new Date(0),
    })),
    formActivity: (stats.formActivity ?? []).map((item) => ({
      ...item,
      timestamp: asDate(item.timestamp) ?? new Date(0),
    })),
  };
}

function unwrapLiveStats(result: unknown): unknown {
  if (!result || typeof result !== "object") return null;
  const payload = result as { success?: boolean; data?: unknown };
  if (payload.success === false) return null;
  if ("data" in payload) return payload.data;
  return result;
}

export function DashboardLiveRefresh({ initialStats, isAdmin }: DashboardLiveRefreshProps) {
  const [stats, setStats] = useState<LiveDashboardStats | null>(() =>
    reviveDashboardStats(initialStats),
  );
  const [receivedAt, setReceivedAt] = useState<Date | null>(null);

  useEffect(() => {
    setReceivedAt(new Date());
  }, []);

  useEffect(() => {
    let cancelled = false;
    let inFlight = false;

    const poll = async () => {
      if (cancelled || inFlight) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      inFlight = true;
      try {
        const result = await getDashboardLiveStatsAction();
        if (cancelled) return;
        const next = reviveDashboardStats(unwrapLiveStats(result));
        if (next) {
          setStats(next);
          setReceivedAt(new Date());
        }
      } finally {
        inFlight = false;
      }
    };

    void poll();
    const id = setInterval(() => {
      void poll();
    }, DASHBOARD_POLL_MS);
    const onVisibility = () => {
      if (document.visibilityState === "visible") void poll();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return <AssemblyDashboardView stats={stats} isAdmin={isAdmin} receivedAt={receivedAt} />;
}
