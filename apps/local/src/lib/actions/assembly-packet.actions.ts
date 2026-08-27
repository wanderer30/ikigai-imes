"use server";

import { getProductionDayKey } from "@mes/shared";
import { actionFailure, actionOk } from "@/lib/actions/action-result";
import { requireAuth } from "@/lib/session";
import {
  findSameProductionDaySubmission,
  getAssemblyDayPacket,
  type AssemblyDayPacket,
} from "@/lib/services/assembly-day-packet.service";

export async function getAssemblyDayPacketAction(
  productionDayKey?: string,
): Promise<{ success: true; data: AssemblyDayPacket } | { success: false; error: string }> {
  try {
    const session = await requireAuth();
    const dayKey = productionDayKey?.trim() || getProductionDayKey();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) {
      return { success: false, error: "Invalid production day" };
    }
    const data = await getAssemblyDayPacket(session.user.id, dayKey);
    return actionOk(data);
  } catch (error) {
    return actionFailure(error, {
      module: "assembly-packet.actions",
      operation: "getAssemblyDayPacket",
      fallback: "Failed to load day packet",
    });
  }
}

export async function findSameProductionDaySubmissionAction(input: {
  formId: string;
  productionDayKey: string;
}): Promise<
  | { success: true; data: { id: string } | null }
  | { success: false; error: string }
> {
  try {
    const session = await requireAuth();
    const dayKey = input.productionDayKey.trim();
    if (!input.formId || !/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) {
      return { success: false, error: "Invalid form or production day" };
    }
    const data = await findSameProductionDaySubmission(
      session.user.id,
      input.formId,
      dayKey,
    );
    return actionOk(data);
  } catch (error) {
    return actionFailure(error, {
      module: "assembly-packet.actions",
      operation: "findSameProductionDaySubmission",
      fallback: "Failed to check existing submissions",
      context: { formId: input.formId },
    });
  }
}
