"use server";

import { UserRole } from "@prisma/client";
import { actionFailure, actionOk } from "@/lib/actions/action-result";
import {
  getAdminDashboardStats,
  getUserDashboardStats,
} from "@/lib/services/dashboard.service";
import { requireAuth } from "@/lib/session";

/**
 * Authenticated live poll for the dashboard. Same stats as the RSC page.
 * Admin sees all owners; standard users see only their own.
 */
export async function getDashboardLiveStatsAction() {
  try {
    const session = await requireAuth();
    const stats =
      session.user.role === UserRole.ADMIN
        ? await getAdminDashboardStats()
        : await getUserDashboardStats(session.user.id);
    return actionOk(stats);
  } catch (error) {
    return actionFailure(error, {
      module: "dashboard.actions",
      operation: "getDashboardLiveStats",
      fallback: "Unable to refresh the dashboard.",
    });
  }
}
