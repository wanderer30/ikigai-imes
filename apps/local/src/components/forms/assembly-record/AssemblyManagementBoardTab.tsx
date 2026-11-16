"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { getProductionDayKey } from "@mes/shared";
import { getManagementBoardForLineAction } from "@/lib/actions/assembly-companion.actions";
import type { AvailableLine } from "@/lib/assembly/shared-records";
import {
  toStandardAssemblyLineKey,
  type StandardAssemblyLineKey,
} from "@/lib/assembly/standard-assembly-lines";
import type { DedicatedFormEditProps } from "@/lib/types/dedicated-form-edit";
import type { FormFieldRef } from "@/lib/utils/dedicated-form-helpers";
import { ManagementBoardForm } from "@/components/forms/management-board/ManagementBoardForm";
import {
  LineSelect,
  assemblyFormLineOptions,
  rememberedLine,
  rememberLine,
  type LineSelection,
} from "@/components/forms/assembly-record/LineSelect";

const LINE_MEMORY_PREFIX = "assembly-pmb-line";

/**
 * Assembly PMB tab: shared board for (today, standard line 1|2|3).
 * The Production line selector is always visible; opening a line creates the board once if needed.
 */
export function AssemblyManagementBoardTab({
  formId,
  formVersionId,
  fields,
  workerNames,
  lines,
  initialBoard,
  onBoardOpened,
}: {
  formId: string;
  formVersionId: string;
  fields: FormFieldRef[];
  workerNames: string[];
  lines: AvailableLine[];
  initialBoard: DedicatedFormEditProps | null;
  onBoardOpened: (lineKey: string) => void;
}) {
  const options = lines.length >= 3 ? lines : assemblyFormLineOptions(lines.map((l) => l.lineKey));
  const [board, setBoard] = useState<DedicatedFormEditProps | null>(initialBoard);
  const [selected, setSelected] = useState<LineSelection>(() => {
    const fromBoard = toStandardAssemblyLineKey(initialBoard?.lineKey);
    return fromBoard ?? undefined;
  });
  const [loading, setLoading] = useState(false);

  const openLine = useCallback(
    async (lineKey: string) => {
      const standard = toStandardAssemblyLineKey(lineKey);
      if (!standard) {
        toast.error("Select Assembly Line 1, 2, or 3.");
        return;
      }
      setSelected(standard);
      setLoading(true);
      try {
        const result = await getManagementBoardForLineAction(standard);
        if (!result.success) {
          toast.error(result.error ?? "Unable to open the Production Management Board.");
          return;
        }
        const data = result.data;
        const savedKey = (toStandardAssemblyLineKey(data.lineKey) ?? standard) as StandardAssemblyLineKey;
        rememberLine(LINE_MEMORY_PREFIX, getProductionDayKey(), savedKey);
        onBoardOpened(savedKey);
        setSelected(savedKey);
        setBoard({
          mode: "edit",
          submissionId: data.submissionId,
          initialStatus: data.status,
          initialValuesByLabel: data.valuesByLabel,
          expectedUpdatedAt: data.updatedAt,
          stayOnPageAfterSave: true,
          lockProductionDate: true,
          lockProductionLine: true,
          defectsDerived: data.defectsDerived,
          lineKey: savedKey,
        });
      } finally {
        setLoading(false);
      }
    },
    [onBoardOpened],
  );

  const restoredRef = useRef(false);
  useEffect(() => {
    if (restoredRef.current || board) return;
    restoredRef.current = true;
    const remembered = rememberedLine(LINE_MEMORY_PREFIX, getProductionDayKey(), options);
    if (remembered !== undefined) void openLine(remembered);
  }, [board, options, openLine]);

  return (
    <div className="flex flex-1 flex-col">
      <div className="no-print flex flex-wrap items-center gap-3 border-b border-gray-200 bg-white px-4 py-2 dark:border-gray-800 dark:bg-gray-900">
        <LineSelect
          lines={options}
          value={selected}
          onChange={(lineKey) => void openLine(lineKey)}
          disabled={loading}
        />
        {loading ? <span className="text-xs text-gray-500">Opening board…</span> : null}
      </div>
      {board ? (
        <ManagementBoardForm
          key={board.submissionId}
          formId={formId}
          formVersionId={formVersionId}
          fields={fields}
          workerNames={workerNames}
          {...board}
          onLineKeyChange={(nextLineKey) => {
            const standard = toStandardAssemblyLineKey(nextLineKey);
            if (!standard) return;
            rememberLine(LINE_MEMORY_PREFIX, getProductionDayKey(), standard);
            onBoardOpened(standard);
            setSelected(standard);
            setBoard((current) => (current ? { ...current, lineKey: standard } : current));
          }}
        />
      ) : (
        <p className="p-8 text-center text-sm text-gray-500 dark:text-gray-400">
          Select a production line to open its Production Management Board.
        </p>
      )}
    </div>
  );
}
