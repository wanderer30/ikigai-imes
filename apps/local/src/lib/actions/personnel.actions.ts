"use server";

import { PersonnelCategory } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { actionFailure, actionOk } from "@/lib/actions/action-result";
import { requireAdmin } from "@/lib/session";
import {
  addPersonnelName,
  deletePersonnelName,
} from "@/lib/services/personnel.service";

export async function addPersonnelNameAction(category: PersonnelCategory, name: string) {
  try {
    await requireAdmin();
    await addPersonnelName(category, name);
    revalidatePath("/configure/personnel");
    return actionOk();
  } catch (error) {
    return actionFailure(error, {
      module: "personnel.actions",
      operation: "addPersonnelName",
      fallback: "Failed to add name",
      context: { category },
    });
  }
}

export async function deletePersonnelNameAction(id: string) {
  try {
    await requireAdmin();
    await deletePersonnelName(id);
    revalidatePath("/configure/personnel");
    return actionOk();
  } catch (error) {
    return actionFailure(error, {
      module: "personnel.actions",
      operation: "deletePersonnelName",
      fallback: "Failed to remove name",
      context: { id },
    });
  }
}
