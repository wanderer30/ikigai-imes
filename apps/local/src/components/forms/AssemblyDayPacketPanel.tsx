"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { FileStack } from "lucide-react";
import { getAssemblyDayPacketAction } from "@/lib/actions/assembly-packet.actions";
import type { AssemblyDayPacket } from "@/lib/services/assembly-day-packet.service";
import { ASSEMBLY_PACKET_REFRESH_EVENT } from "@/lib/utils/assembly-packet-refresh";
import { cn } from "@/lib/utils";

type AssemblyDayPacketPanelProps = {
  initialPacket: AssemblyDayPacket;
};

export function AssemblyDayPacketPanel({ initialPacket }: AssemblyDayPacketPanelProps) {
  const [packet, setPacket] = useState(initialPacket);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const refreshPacket = useCallback((dayKey: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) return;
    setError(null);
    startTransition(async () => {
      const result = await getAssemblyDayPacketAction(dayKey);
      if (!result.success) {
        setError(result.error);
        return;
      }
      setPacket(result.data);
    });
  }, []);

  const onDateChange = useCallback(
    (value: string) => {
      refreshPacket(value);
    },
    [refreshPacket],
  );

  // Keep packet in sync after a form is submitted on this page (no full reload).
  useEffect(() => {
    const onRefresh = () => {
      refreshPacket(packet.productionDayKey);
    };
    window.addEventListener(ASSEMBLY_PACKET_REFRESH_EVENT, onRefresh);
    return () => window.removeEventListener(ASSEMBLY_PACKET_REFRESH_EVENT, onRefresh);
  }, [packet.productionDayKey, refreshPacket]);

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-900">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <FileStack className="size-4 text-slate-500" aria-hidden />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Today&apos;s packet
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Board / Defect / PCR for one production day (day flips at 6:00 AM)
          </span>
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          Production day
          <input
            type="date"
            value={packet.productionDayKey}
            onChange={(e) => onDateChange(e.target.value)}
            className="rounded border border-gray-300 bg-white px-2 py-1 text-sm dark:border-gray-600 dark:bg-gray-800"
            disabled={pending}
          />
        </label>
      </div>

      {error ? (
        <p className="mb-2 text-xs text-red-600 dark:text-red-400">{error}</p>
      ) : null}

      <ul
        className={cn(
          "grid gap-2 sm:grid-cols-3",
          pending && "opacity-60",
        )}
      >
        {packet.slots.map((slot) => (
          <li
            key={slot.formName}
            className="rounded-md border border-gray-200 px-3 py-2 dark:border-gray-700"
          >
            <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
              {slot.shortLabel}
            </p>
            {slot.submissionId ? (
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded bg-green-100 px-1.5 py-0.5 font-medium text-green-800 dark:bg-green-950 dark:text-green-200">
                  Submitted
                </span>
                <Link
                  href={`/records/${slot.submissionId}`}
                  className="text-blue-600 underline-offset-2 hover:underline dark:text-blue-400"
                >
                  View
                </Link>
                <Link
                  href={`/records/${slot.submissionId}/edit`}
                  className="text-blue-600 underline-offset-2 hover:underline dark:text-blue-400"
                >
                  Edit
                </Link>
                {slot.extraCount > 0 ? (
                  <span className="text-slate-500 dark:text-slate-400">
                    +{slot.extraCount} more
                  </span>
                ) : null}
              </div>
            ) : (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Missing</p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
