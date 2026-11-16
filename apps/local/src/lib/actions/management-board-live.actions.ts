"use server";

import { UserRole } from "@prisma/client";
import { getProductionDayKey } from "@mes/shared";
import { actionFailure, actionOk } from "@/lib/actions/action-result";
import { normalizeLineKey } from "@/lib/assembly/shared-records";
import { db } from "@/lib/db";
import { getAvailableLines } from "@/lib/services/assembly-shared-records.service";
import {
  visibleLineDevice,
  type VisibleLineDevice,
} from "@/lib/services/line-device-visibility";
import { ensureActiveManagementBoard } from "@/lib/services/active-management-board.service";
import {
  getDlrV2Context,
  isReportOwnedBoard,
} from "@/lib/services/pmb-defect-projection.service";
import { requireAuth } from "@/lib/session";

export type ActiveManagementBoardLiveSnapshot = {
  submissionId: string;
  updatedAt: string;
  productionDayKey: string;
  lineKey: string | null;
  /** Defective Qty cells are projected from Defect Loss Reports (read-only). */
  defectsDerived: boolean;
  valuesByLabel: Record<string, string>;
  device: VisibleLineDevice | null;
};

/**
 * Lightweight snapshot for Assembly polling: the shared ACTIVE board for the line
 * (Actual and Defective Qty fields) + the line's production counter as any user
 * may see it (device code only for its owner and administrators).
 */
export async function getActiveManagementBoardLiveSnapshotAction(lineKey?: string | null) {
  try {
    const session = await requireAuth();
    const normalized = normalizeLineKey(lineKey);
    const lines = await getAvailableLines(getProductionDayKey());
    if (!lines.some((line) => line.lineKey === normalized)) {
      throw new Error("That production line is not available today.");
    }
    const [board, context] = await Promise.all([
      ensureActiveManagementBoard(session.user.id, { lineCode: normalized }),
      getDlrV2Context(),
    ]);

    const valuesByLabel: Record<string, string> = {};
    for (const row of board.values) {
      valuesByLabel[row.field.label] = row.value ?? "";
    }

    const devices = await db.device.findMany({
      select: {
        deviceCode: true,
        name: true,
        isActive: true,
        lastSeenAt: true,
        lineCode: true,
        ownerUserId: true,
      },
    });
    const device = visibleLineDevice(devices, board.productionLineKey, {
      userId: session.user.id,
      isAdmin: session.user.role === UserRole.ADMIN,
    });

    const snapshot: ActiveManagementBoardLiveSnapshot = {
      submissionId: board.id,
      updatedAt: board.updatedAt.toISOString(),
      productionDayKey: board.productionDayKey,
      lineKey: board.productionLineKey,
      defectsDerived: isReportOwnedBoard(board, context),
      valuesByLabel,
      device,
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
