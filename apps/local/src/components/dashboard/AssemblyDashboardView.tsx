"use client";

import { useEffect, useState } from "react";
import { Menu } from "lucide-react";
import { getProductionDayKey } from "@mes/shared";
import { AdminDashboard } from "@/components/dashboard/AdminDashboard";
import { UserDashboard } from "@/components/dashboard/UserDashboard";
import { formatManilaClock, formatProductionDay } from "@/components/dashboard/board-format";
import { useShellMenu } from "@/components/layout/app-shell";
import type { LiveDashboardStats } from "@/lib/services/dashboard.service";
import { cn } from "@/lib/utils";

/** Three missed 4 s polls. */
const DELAYED_AFTER_MS = 12_000;

type AssemblyDashboardViewProps = {
  stats: LiveDashboardStats | null;
  isAdmin: boolean;
  /** Client time of the last successful stats load; drives the delayed-data notice. */
  receivedAt?: Date | null;
  /** Freeze the header clock and relative timestamps (sample preview). */
  fixedNow?: Date;
  /** Show the SAMPLE DATA tag and disable links to live records (dev-only preview). */
  sample?: boolean;
};

/** Ticks every second after mount; null during SSR so the markup hydrates cleanly. */
function useNow(fixedNow?: Date): Date | null {
  const [now, setNow] = useState<Date | null>(fixedNow ?? null);
  useEffect(() => {
    if (fixedNow) return;
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1_000);
    return () => clearInterval(id);
  }, [fixedNow]);
  return now;
}

export function AssemblyDashboardView({
  stats,
  isAdmin,
  receivedAt = null,
  fixedNow,
  sample = false,
}: AssemblyDashboardViewProps) {
  const now = useNow(fixedNow);
  const openMenu = useShellMenu();

  const productionDayKey = now
    ? getProductionDayKey(now)
    : (stats?.assemblyBoard?.productionDayKey ?? "");
  const delayed =
    !sample && now !== null && receivedAt !== null
      ? now.getTime() - receivedAt.getTime() > DELAYED_AFTER_MS
      : false;
  const delayedText = receivedAt
    ? `Data delayed · last update ${formatManilaClock(receivedAt)}`
    : "Data delayed";

  return (
    <div
      data-dashboard-scroll
      className="dark assembly-board flex min-h-0 flex-1 flex-col gap-1.5 overflow-x-hidden overflow-y-auto bg-black text-white"
    >
      <header className="relative flex h-[52px] shrink-0 items-stretch gap-2 portrait:h-14 2xl:h-[88px]">
        {openMenu ? (
          <button
            type="button"
            onClick={openMenu}
            aria-label="Open menu"
            className="flex w-9 shrink-0 items-center justify-center self-center rounded text-[#D9D9D9] hover:text-white focus-visible:ring-2 focus-visible:ring-[#00B0F0] focus-visible:outline-none 2xl:w-12"
          >
            <Menu className="size-5 2xl:size-7" />
          </button>
        ) : null}
        <h1 className="flex min-w-0 flex-1 items-center justify-center truncate text-xl font-normal tracking-wide text-[#C6EFCE] portrait:text-lg 2xl:text-[40px]">
          ASSEMBLY LINE PRODUCTION REPORT DASHBOARD
        </h1>
        <div
          className={cn(
            "flex w-[240px] shrink-0 flex-col items-center justify-center border-2 border-[#00B0F0] portrait:w-[220px] 2xl:w-[360px]",
            delayed && "border-[#FFC000]",
          )}
          title={delayed ? delayedText : undefined}
        >
          <p className="text-base leading-5 font-semibold text-[#FFC000] 2xl:text-[28px] 2xl:leading-8">
            {formatProductionDay(productionDayKey)}
          </p>
          <p
            className={cn(
              "text-lg leading-6 tabular-nums 2xl:text-[32px] 2xl:leading-9",
              delayed ? "text-[#FFC000]" : "text-white",
            )}
          >
            {delayed ? (
              <span aria-hidden className="mr-1 2xl:hidden">
                ●
              </span>
            ) : null}
            {now ? formatManilaClock(now) : "\u00a0"}
          </p>
          {delayed ? (
            <p role="status" className="hidden text-xs leading-4 text-[#FFC000] 2xl:block">
              {delayedText}
            </p>
          ) : null}
          {delayed ? (
            <span role="status" className="sr-only 2xl:hidden">
              {delayedText}
            </span>
          ) : null}
        </div>
        {sample ? (
          <span className="absolute top-0 left-1/2 -translate-x-1/2 bg-[#FFC000] px-2 text-xs leading-4 font-bold text-black">
            SAMPLE DATA · NOT LIVE
          </span>
        ) : null}
      </header>
      {stats ? (
        isAdmin ? (
          <AdminDashboard stats={stats} referenceNow={now} recordLinks={!sample} />
        ) : (
          <UserDashboard stats={stats} referenceNow={now} recordLinks={!sample} />
        )
      ) : null}
    </div>
  );
}
