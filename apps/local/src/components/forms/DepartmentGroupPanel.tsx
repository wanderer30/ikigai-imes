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
import type { DedicatedFormEditProps } from "@/lib/types/dedicated-form-edit";
import { MANAGEMENT_BOARD_FORM_NAME } from "@/lib/constants/management-board";
import type { PCRAssemblyShiftPrefill } from "@/lib/services/pcr-assembly-prefill.service";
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
}

function TabStatusDot({ submitted, hasDraft }: { submitted: boolean; hasDraft: boolean }) {
  if (submitted) {
    return (
      <span
        className="size-2 shrink-0 rounded-full bg-green-500"
        title="Submitted this session"
        aria-hidden
      />
    );
  }
  if (hasDraft) {
    return (
      <span
        className="size-2 shrink-0 rounded-full bg-yellow-400"
        title="Unsaved draft"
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
}: DepartmentGroupPanelProps) {
  const [activeFormId, setActiveFormId] = useState(forms[0]?.id ?? "");
  const [statusTick, setStatusTick] = useState(0);
  const [compactTabs, setCompactTabs] = useState(false);
  // Draft/submitted status lives in localStorage/sessionStorage, which the
  // server can't see. Reading it during the first render would make the client
  // render status dots the server never did → hydration mismatch. Defer until
  // after mount so the initial client render matches the server (no dots), then
  // recompute.
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (forms.length === 0) return;
    if (!forms.some((form) => form.id === activeFormId)) {
      setActiveFormId(forms[0]!.id);
    }
  }, [forms, activeFormId]);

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
      return forms.map(() => ({ submitted: false, hasDraft: false }));
    }
    return forms.map((form) => ({
      submitted: hasFormSubmittedInSession(form.id),
      hasDraft: hasFormDraft(form.name, form.id),
    }));
  }, [forms, statusTick, mounted]);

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

  if (forms.length === 0) return null;

  const activeForm = forms.find((form) => form.id === activeFormId);
  const isActiveManagementBoard =
    Boolean(managementBoardEdit) &&
    activeForm?.name === MANAGEMENT_BOARD_FORM_NAME;
  // ACTIVE board chrome uses "Board status" inside ManagementBoardForm; keep
  // session draft/submitted legend for companion forms (and Molding).
  const showSessionStatusLegend = !isActiveManagementBoard;

  return (
    <section>
      {showHeader ? (
        <DepartmentSectionHeader department={department} formCount={forms.length} />
      ) : null}

      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-900">
        {showSessionStatusLegend ? <FormTabStatusLegend /> : null}
        <div
          className={cn(
            "flex gap-1 overflow-x-auto border-b border-gray-200 bg-white px-4 pt-3 dark:border-gray-700 dark:bg-gray-900",
            "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          )}
        >
          {forms.map((form, index) => {
            const isActive = activeFormId === form.id;
            const status = tabStatuses[index];
            const skipSessionDot =
              Boolean(managementBoardEdit) &&
              form.name === MANAGEMENT_BOARD_FORM_NAME;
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
                {!skipSessionDot && status ? (
                  <TabStatusDot submitted={status.submitted} hasDraft={status.hasDraft} />
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="min-h-[calc(100dvh-14rem)]">
          {forms.map((form) => (
            <div
              key={form.id}
              className={cn(
                "min-h-[calc(100dvh-14rem)]",
                activeFormId === form.id ? "block" : "hidden",
              )}
            >
              <DedicatedFormRenderer
                formId={form.id}
                formName={form.name}
                formVersionId={form.latestVersion.id}
                fields={form.fields}
                prefillValues={defectLossPrefillValues}
                workerNames={workerNames}
                nurseNames={nurseNames}
                pcrShiftPrefill={pcrShiftPrefill}
                {...(form.name === MANAGEMENT_BOARD_FORM_NAME && managementBoardEdit
                  ? managementBoardEdit
                  : {})}
              />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
