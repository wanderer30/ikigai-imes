"use client";

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { DLR_V2_UNAVAILABLE_MESSAGE } from "@/lib/constants/shared-assembly-forms";
import type { AssemblyWorkflowContext } from "@/lib/types/dedicated-form-edit";

export type ReportDefectRequest = {
  lineKey: string | null;
  productionDayKey: string;
  slotLabel: string;
  nonce: number;
};

type AssemblyRecordWorkflowValue = {
  context: AssemblyWorkflowContext;
  /** Null when Report Defect can be used; otherwise the reason shown on the disabled button. */
  reportDefectUnavailableReason: string | null;
  /** Latest PMB Report Defect click, consumed by the in-place Defect Loss Report. */
  reportDefectRequest: ReportDefectRequest | null;
  requestReportDefect: (request: {
    lineKey: string | null;
    productionDayKey: string;
    slotLabel: string;
  }) => void;
  consumeReportDefectRequest: (nonce: number) => void;
  /** Opens a saved report with the existing in-assembly view (`getDefectReportAction`). */
  openDefectReport: (submissionId: string) => void;
  registerDefectReportOpener: (
    opener: ((submissionId: string) => void | Promise<void>) | null,
  ) => void;
};

const AssemblyRecordWorkflowContext = createContext<AssemblyRecordWorkflowValue | null>(null);

export function reportDefectUnavailableReason(
  context: Pick<AssemblyWorkflowContext, "dlrV2Installed" | "dlrV2Error">,
  dlrFormAvailable: boolean,
): string | null {
  if (!context.dlrV2Installed) return DLR_V2_UNAVAILABLE_MESSAGE;
  if (context.dlrV2Error) return context.dlrV2Error;
  if (!dlrFormAvailable) return "Defect Loss Report form is not available";
  return null;
}

export function AssemblyRecordWorkflowProvider({
  context,
  dlrFormAvailable,
  children,
}: {
  context: AssemblyWorkflowContext;
  dlrFormAvailable: boolean;
  children: ReactNode;
}) {
  const [reportDefectRequest, setReportDefectRequest] = useState<ReportDefectRequest | null>(
    null,
  );
  const nonceRef = useRef(0);
  const defectReportOpenerRef = useRef<
    ((submissionId: string) => void | Promise<void>) | null
  >(null);

  const requestReportDefect = useCallback(
    (request: { lineKey: string | null; productionDayKey: string; slotLabel: string }) => {
      nonceRef.current += 1;
      setReportDefectRequest({ ...request, nonce: nonceRef.current });
    },
    [],
  );

  const consumeReportDefectRequest = useCallback((nonce: number) => {
    setReportDefectRequest((current) => (current?.nonce === nonce ? null : current));
  }, []);

  const openDefectReport = useCallback((submissionId: string) => {
    void defectReportOpenerRef.current?.(submissionId);
  }, []);

  const registerDefectReportOpener = useCallback(
    (opener: ((submissionId: string) => void | Promise<void>) | null) => {
      defectReportOpenerRef.current = opener;
    },
    [],
  );

  const value = useMemo<AssemblyRecordWorkflowValue>(
    () => ({
      context,
      reportDefectUnavailableReason: reportDefectUnavailableReason(context, dlrFormAvailable),
      reportDefectRequest,
      requestReportDefect,
      consumeReportDefectRequest,
      openDefectReport,
      registerDefectReportOpener,
    }),
    [
      context,
      dlrFormAvailable,
      reportDefectRequest,
      requestReportDefect,
      consumeReportDefectRequest,
      openDefectReport,
      registerDefectReportOpener,
    ],
  );

  return createElement(AssemblyRecordWorkflowContext.Provider, { value }, children);
}

/** Null outside the Assembly page (Records view/edit, standalone pages). */
export function useAssemblyRecordWorkflow(): AssemblyRecordWorkflowValue | null {
  return useContext(AssemblyRecordWorkflowContext);
}
