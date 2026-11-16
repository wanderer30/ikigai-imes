"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { FormTabStatusLegend } from "@/components/forms/FormTabStatusLegend";
import { DepartmentSectionHeader } from "@/components/forms/DepartmentSectionHeader";
import {
  DedicatedFormRenderer,
  type FormFieldRef,
} from "@/components/forms/DedicatedFormRenderer";
import {
  getFormTabLabel,
  hasFormDraft,
  hasFormSubmittedInSession,
} from "@/lib/utils/form-draft-keys";
import type {
  AssemblyWorkflowContext,
  DedicatedFormEditProps,
} from "@/lib/types/dedicated-form-edit";
import { MANAGEMENT_BOARD_FORM_NAME } from "@/lib/constants/management-board";
import { DEFECT_LOSS_REPORT_FORM_NAME } from "@/lib/constants/defect-loss-report";
import { PCR_ASSEMBLY_FORM_NAME } from "@/lib/constants/production-control-record-assembly";
import { assemblyTabForms, resolveInitialFormId } from "@/lib/assembly/assembly-forms-ui";
import type { PCRAssemblyShiftPrefill } from "@/lib/services/pcr-assembly-prefill.service";
import { AssemblyManagementBoardTab } from "@/components/forms/assembly-record/AssemblyManagementBoardTab";
import { AssemblyRecordWorkflowProvider } from "@/components/forms/assembly-record/useAssemblyRecordWorkflow";
import { DefectReportWorkflow } from "@/components/forms/defect-loss-report/DefectReportWorkflow";
import { cn } from "@/lib/utils";

export type DepartmentPanelForm = {
  id: string;
  name: string;
  department: string;
  latestVersion: {
    id: string;
    versionNumber: number;
  };
  fields: FormFieldRef[];
};

interface DepartmentGroupPanelProps {
  department: "Molding" | "Assembly";
  forms: DepartmentPanelForm[];
  showHeader?: boolean;
  defectLossPrefillValues?: Record<string, string>;
  workerNames?: string[];
  nurseNames?: string[];
  pcrShiftPrefill?: PCRAssemblyShiftPrefill | null;
  /** When set, Management Board tab opens this ACTIVE board in save mode. */
  managementBoardEdit?: DedicatedFormEditProps | null;
  /** Assembly page: shared PMB / PCR / DLR records for the production day. */
  assemblyContext?: AssemblyWorkflowContext | null;
  /** Tab to open first (ignored when it is not one of the tabs). */
  initialFormId?: string | null;
}

type TabDot = "draft" | "submitted" | null;

/** One dot per tab; unsaved work outranks an earlier submission. */
function tabDot(status: { submitted: boolean; hasDraft: boolean } | undefined): TabDot {
  if (status?.hasDraft) return "draft";
  if (status?.submitted) return "submitted";
  return null;
}

function TabStatusDot({ dot }: { dot: TabDot }) {
  if (dot === "draft") {
    return (
      <span
        className="size-2 shrink-0 rounded-full bg-yellow-400"
        title="Unsaved draft on this device"
        aria-hidden
      />
    );
  }
  if (dot === "submitted") {
    return (
      <span
        className="size-2 shrink-0 rounded-full bg-green-500"
        title="Submitted this session"
        aria-hidden
      />
    );
  }
  return null;
}

export function DepartmentGroupPanel({
  department,
  forms,
  showHeader = true,
  defectLossPrefillValues,
  workerNames = [],
  nurseNames = [],
  pcrShiftPrefill = null,
  managementBoardEdit = null,
  assemblyContext: serverAssemblyContext = null,
  initialFormId = null,
}: DepartmentGroupPanelProps) {
  // Boards opened (and possibly created) on the PMB tab since the page loaded.
  const [openedLineKeys, setOpenedLineKeys] = useState<Array<string | null>>([]);
  const markBoardOpened = useCallback((lineKey: string | null) => {
    setOpenedLineKeys((current) => (current.includes(lineKey) ? current : [...current, lineKey]));
  }, []);
  const assemblyContext = useMemo(() => {
    if (!serverAssemblyContext || openedLineKeys.length === 0) return serverAssemblyContext;
    return {
      ...serverAssemblyContext,
      availableLines: serverAssemblyContext.availableLines.map((line) =>
        !line.hasBoard && openedLineKeys.includes(line.lineKey) ? { ...line, hasBoard: true } : line,
      ),
    };
  }, [serverAssemblyContext, openedLineKeys]);
  const hasSharedBoard = Boolean(managementBoardEdit || assemblyContext);
  const dlrForm = forms.find((form) => form.name === DEFECT_LOSS_REPORT_FORM_NAME);
  const tabForms = useMemo(
    () => (serverAssemblyContext ? assemblyTabForms(forms) : forms),
    [forms, serverAssemblyContext],
  );
  const [activeFormId, setActiveFormId] = useState(() =>
    resolveInitialFormId(tabForms, initialFormId),
  );
  const [defectReportOpen, setDefectReportOpen] = useState(false);
  const [statusTick, setStatusTick] = useState(0);
  const [compactTabs, setCompactTabs] = useState(false);
  // Draft/submitted status lives in localStorage/sessionStorage, which the
  // server can't see. Reading it during the first render would make the client
  // render status dots the server never did → hydration mismatch. Defer until
  // after mount so the initial client render matches the server (no dots), then
  // recompute.
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (tabForms.length === 0) return;
    if (!tabForms.some((form) => form.id === activeFormId)) {
      setActiveFormId(tabForms[0]!.id);
    }
  }, [tabForms, activeFormId]);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 640px)");
    const update = () => setCompactTabs(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const refreshStatuses = useCallback(() => {
    setStatusTick((tick) => tick + 1);
  }, []);

  const tabStatuses = useMemo(() => {
    void statusTick;
    // Before mount, mirror the server (which has no storage access): no dots.
    if (!mounted) {
      return tabForms.map(() => ({ submitted: false, hasDraft: false }));
    }
    return tabForms.map((form) => ({
      submitted: hasFormSubmittedInSession(form.id),
      hasDraft: hasFormDraft(form.name, form.id),
    }));
  }, [tabForms, statusTick, mounted]);

  const handleTabClick = useCallback(
    (formId: string) => {
      setActiveFormId(formId);
      refreshStatuses();
    },
    [refreshStatuses],
  );

  useEffect(() => {
    const onFocus = () => refreshStatuses();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refreshStatuses]);

  if (tabForms.length === 0) return null;

  const activeForm = tabForms.find((form) => form.id === activeFormId);
  const isActiveManagementBoard =
    hasSharedBoard && activeForm?.name === MANAGEMENT_BOARD_FORM_NAME;
  // ACTIVE board chrome uses "Board status" inside ManagementBoardForm; keep
  // session draft/submitted legend for companion forms (and Molding).
  const showSessionStatusLegend = !isActiveManagementBoard && !defectReportOpen;
  const tabDots = tabForms.map((form, index) =>
    (hasSharedBoard && form.name === MANAGEMENT_BOARD_FORM_NAME) ||
    (assemblyContext && form.name === PCR_ASSEMBLY_FORM_NAME)
      ? null
      : tabDot(tabStatuses[index]),
  );
  const showDefectReportWorkflow = Boolean(assemblyContext?.dlrV2Installed && dlrForm);

  const panel = (
    <section>
      {showHeader ? (
        <DepartmentSectionHeader department={department} formCount={forms.length} />
      ) : null}

      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-900">
        {showSessionStatusLegend ? (
          <FormTabStatusLegend
            showSubmitted={tabDots.includes("submitted")}
            showDraft={tabDots.includes("draft")}
          />
        ) : null}
        {showDefectReportWorkflow && assemblyContext && dlrForm ? (
          <div className={defectReportOpen ? "min-h-[calc(100dvh-14rem)]" : undefined}>
            <DefectReportWorkflow
              formId={dlrForm.id}
              formVersionId={dlrForm.latestVersion.id}
              fields={dlrForm.fields}
              nurseNames={nurseNames}
              context={assemblyContext}
              onOpenChange={setDefectReportOpen}
            />
          </div>
        ) : null}
        <div
          className={cn(
            "flex gap-1 overflow-x-auto border-b border-gray-200 bg-white px-4 pt-3 dark:border-gray-700 dark:bg-gray-900",
            "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
            defectReportOpen && "hidden",
          )}
        >
          {tabForms.map((form, index) => {
            const isActive = activeFormId === form.id;
            return (
              <button
                key={form.id}
                type="button"
                onClick={() => handleTabClick(form.id)}
                className={cn(
                  "-mb-px flex shrink-0 items-center gap-2 whitespace-nowrap px-4 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "border-b-2 border-blue-600 bg-transparent text-blue-600 dark:border-blue-400 dark:text-blue-400"
                    : "rounded-t-lg border-b-2 border-transparent text-gray-500 hover:bg-gray-50 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200",
                )}
              >
                <span>{getFormTabLabel(form.name, compactTabs)}</span>
                <TabStatusDot dot={tabDots[index] ?? null} />
              </button>
            );
          })}
        </div>

        <div className={cn("min-h-[calc(100dvh-14rem)]", defectReportOpen && "hidden")}>
          {tabForms.map((form) => (
            <div
              key={form.id}
              className={cn(
                "min-h-[calc(100dvh-14rem)]",
                activeFormId === form.id ? "block" : "hidden",
              )}
            >
              {assemblyContext && form.name === MANAGEMENT_BOARD_FORM_NAME ? (
                <AssemblyManagementBoardTab
                  formId={form.id}
                  formVersionId={form.latestVersion.id}
                  fields={form.fields}
                  workerNames={workerNames}
                  lines={assemblyContext.availableLines}
                  initialBoard={managementBoardEdit}
                  onBoardOpened={markBoardOpened}
                />
              ) : (
                <DedicatedFormRenderer
                  formId={form.id}
                  formName={form.name}
                  formVersionId={form.latestVersion.id}
                  fields={form.fields}
                  prefillValues={defectLossPrefillValues}
                  workerNames={workerNames}
                  nurseNames={nurseNames}
                  pcrShiftPrefill={pcrShiftPrefill}
                  assemblyContext={assemblyContext}
                  panelActive={activeFormId === form.id}
                  syncShiftDefectsOnActivate
                  {...(form.name === MANAGEMENT_BOARD_FORM_NAME && managementBoardEdit
                    ? managementBoardEdit
                    : {})}
                />
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );

  if (!assemblyContext) return panel;
  return (
    <AssemblyRecordWorkflowProvider
      context={assemblyContext}
      dlrFormAvailable={Boolean(dlrForm)}
    >
      {panel}
    </AssemblyRecordWorkflowProvider>
  );
}
