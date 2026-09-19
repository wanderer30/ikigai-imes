"use server";

import { actionFailure, actionOk } from "@/lib/actions/action-result";
import { db } from "@/lib/db";
import { ensureActiveManagementBoard } from "@/lib/services/active-management-board.service";
import { requireAuth } from "@/lib/session";

export type ActiveManagementBoardLiveSnapshot = {
  submissionId: string;
  updatedAt: string;
  productionDayKey: string;
  valuesByLabel: Record<string, string>;
  device: {
    deviceCode: string;
    name: string;
    isActive: boolean;
    lastSeenAt: string | null;
  } | null;
};

/**
 * Lightweight snapshot for Assembly polling: ACTIVE board Actual fields + device lastSeenAt.
 */
export async function getActiveManagementBoardLiveSnapshotAction() {
  try {
    const session = await requireAuth();
    const board = await ensureActiveManagementBoard(session.user.id);

    const valuesByLabel: Record<string, string> = {};
    for (const row of board.values) {
      valuesByLabel[row.field.label] = row.value ?? "";
    }

    const device = await db.device.findFirst({
      where: {
        ownerUserId: session.user.id,
        isActive: true,
      },
      orderBy: [{ lastSeenAt: "desc" }, { updatedAt: "desc" }],
      select: {
        deviceCode: true,
        name: true,
        isActive: true,
        lastSeenAt: true,
      },
    });

    const snapshot: ActiveManagementBoardLiveSnapshot = {
      submissionId: board.id,
      updatedAt: board.updatedAt.toISOString(),
      productionDayKey: board.productionDayKey,
      valuesByLabel,
      device: device
        ? {
            deviceCode: device.deviceCode,
            name: device.name,
            isActive: device.isActive,
            lastSeenAt: device.lastSeenAt?.toISOString() ?? null,
          }
        : null,
    };

    return actionOk(snapshot);
  } catch (error) {
    return actionFailure(error, {
      module: "management-board-live.actions",
      operation: "getActiveManagementBoardLiveSnapshot",
      fallback: "Unable to refresh the management board.",
    });
  }
}
