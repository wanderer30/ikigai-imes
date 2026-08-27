"use server";

import { actionFailure, actionOk } from "@/lib/actions/action-result";
import { getTabletAccessUrl } from "@/lib/utils/tablet-access-url";

export async function getTabletAccessUrlAction() {
  try {
    const url = getTabletAccessUrl();
    return actionOk(url);
  } catch (error) {
    return actionFailure(error, {
      module: "tablet-access.actions",
      operation: "getTabletAccessUrl",
      fallback: "Failed to resolve tablet access URL",
    });
  }
}
