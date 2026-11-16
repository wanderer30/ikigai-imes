"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { UserRole } from "@prisma/client";
import { AlertTriangle, Info } from "lucide-react";
import { toast } from "sonner";
import { getProductionDayKey } from "@mes/shared";
import {
  getPcrLinePrefillAction,
  getSharedPcrForLineAction,
  submitPcrAssemblyAction,
} from "@/lib/actions/assembly-companion.actions";
import type { AvailableLine } from "@/lib/assembly/shared-records";
import { toStandardAssemblyLineKey } from "@/lib/assembly/standard-assembly-lines";
import { PCR_ASSEMBLY_FORM_NAME } from "@/lib/constants/production-control-record-assembly";
import type { SharedPcrRecord } from "@/lib/services/assembly-shared-records.service";
import type { PcrLinePrefill } from "@/lib/services/pcr-assembly-prefill.service";
import { canEditSubmission } from "@/lib/submission-access";
import { getDraftStorageKey } from "@/lib/utils/form-draft-keys";
import type { AssemblyWorkflowContext } from "@/lib/types/dedicated-form-edit";
import type { FormFieldRef } from "@/lib/utils/dedicated-form-helpers";
import {
  LineSelect,
  assemblyFormLineOptions,
  describeLine,
  rememberedLine,
  rememberLine,
  type LineSelection,
} from "@/components/forms/assembly-record/LineSelect";
import { PCRAssemblyForm } from "@/components/forms/production-control-record-assembly/PCRAssemblyForm";
import {
  PcrSourcePanel,
  infoBannerClass,
  warnBannerClass,
} from "@/components/forms/production-control-record-assembly/PcrSourcePanel";
import type { PcrSubmissionValue } from "@/components/forms/production-control-record-assembly/usePCRAssembly";
import { prefillBannerMessage } from "@/components/forms/production-control-record-assembly/pcr-prefill-message";
import { Button } from "@/components/ui/button";

export const SELECT_SOURCE_LINE_MESSAGE =
  "Select the assembly line for this Production Control Record";

const LINE_MEMORY_PREFIX = "assembly-pcr-line";

function lineSourceKey(lineKey: string | null): string {
  return `line:${lineKey ?? ""}`;
}

function formatBoardTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-PH", {
    timeZone: "Asia/Manila",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function PrefillSourceBanner({
  linePrefill,
  line,
}: {
  linePrefill: PcrLinePrefill;
  line: AvailableLine | undefined;
}) {
  const { source } = linePrefill;
  const message = prefillBannerMessage(linePrefill, line);
  if (message.kind === "warn") {
    return (
      <div className={warnBannerClass}>
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <span>{message.text}</span>
      </div>
    );
  }
  return (
    <div className={infoBannerClass}>
      <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <span>
        {message.text} · production day {source.productionDayKey}
        {source.boardUpdatedAt ? ` · board updated ${formatBoardTime(source.boardUpdatedAt)}` : ""}
        {" · "}
        <Link href={`/records/${source.boardId}`} className="underline" target="_blank">
          Open PMB
        </Link>
      </span>
    </div>
  );
}

type PcrAssemblyWorkflowProps = {
  formId: string;
  formVersionId: string;
  fields: FormFieldRef[];
  workerNames?: string[];
  nurseNames?: string[];
  context: AssemblyWorkflowContext;
  /** False while the PCR tab is hidden. */
  active?: boolean;
  /** Assembly tabs reload shift defect inputs when PCR is shown. */
  syncShiftDefectsOnActivate?: boolean;
};

/**
 * One PCR per (production day, assembly line). The Production line selector is
 * always visible. Legacy / unassigned PCRs stay readable in Records until reviewed.
 */
export function PcrAssemblyWorkflow({
  formId,
  formVersionId,
  fields,
  workerNames = [],
  nurseNames = [],
  context,
  active = true,
  syncShiftDefectsOnActivate = false,
}: PcrAssemblyWorkflowProps) {
  const lines =
    context.availableLines.length >= 3
      ? context.availableLines
      : assemblyFormLineOptions(context.availableLines.map((line) => line.lineKey));
  const role = context.isAdmin ? UserRole.ADMIN : UserRole.STANDARD_USER;

  const [selected, setSelected] = useState<LineSelection>(undefined);
  const [shared, setShared] = useState<SharedPcrRecord | null>(null);
  const [loadingLine, setLoadingLine] = useState(false);
  const [mode, setMode] = useState<"view" | "edit">("view");
  const [conflictNotice, setConflictNotice] = useState(false);
  const [createEditing, setCreateEditing] = useState(false);
  const [createFormKey, setCreateFormKey] = useState(0);
  const [linePrefill, setLinePrefill] = useState<PcrLinePrefill | null>(null);
  const [lostCreateRace, setLostCreateRace] = useState(false);

  const openLine = useCallback(async (lineKey: string) => {
    const standard = toStandardAssemblyLineKey(lineKey);
    if (!standard) {
      toast.error("Select Assembly Line 1, 2, or 3.");
      return;
    }
    setSelected(standard);
    setLoadingLine(true);
    setLostCreateRace(false);
    setConflictNotice(false);
    setCreateEditing(false);
    setMode("view");
    setShared(null);
    setLinePrefill(null);
    try {
      rememberLine(LINE_MEMORY_PREFIX, getProductionDayKey(), standard);
      const [pcrResult, prefillResult] = await Promise.all([
        getSharedPcrForLineAction(standard),
        getPcrLinePrefillAction(standard),
      ]);
      if (!pcrResult.success) {
        toast.error(pcrResult.error ?? "Unable to load the Production Control Record.");
        return;
      }
      if (!prefillResult.success) {
        toast.error(prefillResult.error ?? "Unable to load PMB totals for that line.");
      } else {
        setLinePrefill(prefillResult.data);
      }
      setShared(pcrResult.data ?? null);
    } finally {
      setLoadingLine(false);
    }
  }, []);

  const restoredRef = useRef(false);
  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    const remembered = rememberedLine(LINE_MEMORY_PREFIX, getProductionDayKey(), lines);
    if (remembered !== undefined) void openLine(remembered);
  }, [lines, openLine]);

  const handleCreate = useCallback(
    async (values: PcrSubmissionValue[]) => {
      if (selected === undefined) {
        toast.error(SELECT_SOURCE_LINE_MESSAGE);
        return false;
      }
      const result = await submitPcrAssemblyAction({
        submission: { formVersionId, values },
        sourceLineKey: selected,
      });
      if (!result.success) {
        toast.error(result.error ?? "Submission failed");
        return false;
      }
      if (result.data.status === "exists") {
        setLostCreateRace(true);
        toast.warning(
          `Another user already created today's Production Control Record for ${describeLine(selected)}. Your entries were not saved but are still on this page.`,
        );
        return false;
      }
      toast.success(`${PCR_ASSEMBLY_FORM_NAME} saved`);
      setCreateEditing(false);
      await openLine(selected);
      return true;
    },
    [formVersionId, openLine, selected],
  );

  const cancelCreate = useCallback(() => {
    const draftKey = getDraftStorageKey(PCR_ASSEMBLY_FORM_NAME, formId);
    try {
      if (draftKey) localStorage.removeItem(draftKey);
    } catch {
      // ignore private mode errors
    }
    setCreateEditing(false);
    setCreateFormKey((key) => key + 1);
  }, [formId]);

  const lineSelector = (
    <div className="no-print flex flex-wrap items-center gap-3 border-b border-gray-200 bg-white px-4 py-2 dark:border-gray-800 dark:bg-gray-900">
      <LineSelect
        lines={lines}
        value={selected}
        onChange={(lineKey) => void openLine(lineKey)}
        disabled={loadingLine}
        label="Production line"
      />
      {loadingLine ? <span className="text-xs text-gray-500">Loading…</span> : null}
    </div>
  );

  if (selected === undefined) {
    return (
      <div className="flex flex-1 flex-col">
        {lineSelector}
        <p className="p-8 text-center text-sm text-gray-500 dark:text-gray-400">
          Select an assembly line to open or create its Production Control Record.
        </p>
      </div>
    );
  }

  if (shared) {
    const editable = canEditSubmission(
      { createdBy: shared.createdBy, status: shared.status, formName: PCR_ASSEMBLY_FORM_NAME },
      context.currentUserId,
      role,
    );

    return (
      <div className="flex flex-1 flex-col">
        {lineSelector}
        <PCRAssemblyForm
          key={`${shared.id}-${mode}-${shared.updatedAt}`}
          formId={formId}
          formVersionId={formVersionId}
          fields={fields}
          workerNames={workerNames}
          nurseNames={nurseNames}
          mode={mode}
          submissionId={shared.id}
          initialStatus={shared.status}
          initialValuesByLabel={shared.valuesByLabel}
          expectedUpdatedAt={shared.updatedAt}
          active={active}
          syncShiftDefectsOnActivate={syncShiftDefectsOnActivate}
          defectRefreshSource={{
            productionDayKey: shared.productionDayKey,
            sourceLineKey: shared.sourceLineKey,
          }}
          onSaved={() => void openLine(selected)}
          sourcePanel={
            <PcrSourcePanel
              mode={mode}
              conflictNotice={conflictNotice}
              source={{
                sourceLineKey: shared.sourceLineKey,
                productionDayKey: shared.productionDayKey,
                availableLines: lines,
              }}
            />
          }
          recordActions={{
            editing: mode === "edit",
            canEdit: editable,
            onEdit: () => {
              setConflictNotice(false);
              setMode("edit");
            },
            onCancel: () => setMode("view"),
          }}
        />
      </div>
    );
  }

  const submitDisabledReason = lostCreateRace
    ? `Today's Production Control Record for ${describeLine(selected)} already exists`
    : null;
  const chosenLine = lines.find((line) => line.lineKey === selected);
  const sourcePanel = ({ draftKeptOverPrefill }: { draftKeptOverPrefill: boolean }) => (
    <>
      {lostCreateRace ? (
        <div className={warnBannerClass}>
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span className="flex-1">
            Another user created today&apos;s Production Control Record for{" "}
            {describeLine(selected)} first, so your entries weren&apos;t saved. Your entries are
            still shown below; note anything you need, then open that line&apos;s record and use
            Edit to add it.
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7"
            onClick={() => {
              setConflictNotice(true);
              void openLine(selected);
            }}
          >
            Open this line&apos;s record
          </Button>
        </div>
      ) : null}
      {createEditing ? (
        <div className="no-print mx-3 mb-2 rounded-md border border-gray-200 p-2 text-xs text-gray-600 dark:border-gray-700 dark:text-gray-300">
          Creating PCR for {describeLine(selected)}. Shift totals come from that line&apos;s PMB.
        </div>
      ) : null}
      {linePrefill ? (
        draftKeptOverPrefill ? (
          <div className={infoBannerClass}>
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
              Shift totals are from your unsaved draft, not refreshed from the PMB for{" "}
              {describeLine(selected)}.
            </span>
          </div>
        ) : (
          <PrefillSourceBanner linePrefill={linePrefill} line={chosenLine} />
        )
      ) : null}
    </>
  );

  return (
    <div className="flex flex-1 flex-col">
      {lineSelector}
      <PCRAssemblyForm
        key={`${createFormKey}-${selected}`}
        formId={formId}
        formVersionId={formVersionId}
        fields={fields}
        workerNames={workerNames}
        nurseNames={nurseNames}
        shiftPrefill={linePrefill?.prefill ?? null}
        pmbMetadata={linePrefill?.metadata ?? null}
        active={active}
        syncShiftDefectsOnActivate={syncShiftDefectsOnActivate}
        defectRefreshSource={{
          productionDayKey: context.productionDayKey,
          sourceLineKey: selected,
        }}
        prefillSourceKey={
          linePrefill ? lineSourceKey(linePrefill.source.lineKey) : undefined
        }
        onCreate={handleCreate}
        persistDraft={false}
        submitDisabledReason={submitDisabledReason}
        sourcePanel={sourcePanel}
        recordActions={{
          editing: createEditing,
          canEdit: true,
          onEdit: () => setCreateEditing(true),
          onCancel: cancelCreate,
        }}
      />
    </div>
  );
}
