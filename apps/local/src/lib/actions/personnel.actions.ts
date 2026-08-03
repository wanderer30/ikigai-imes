"use server";

import { PersonnelCategory } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/session";
import {
  addPersonnelName,
  deletePersonnelName,
} from "@/lib/services/personnel.service";

export async function addPersonnelNameAction(category: PersonnelCategory, name: string) {
  await requireAdmin();
  await addPersonnelName(category, name);
  revalidatePath("/configure/personnel");
}

export async function deletePersonnelNameAction(id: string) {
  await requireAdmin();
  await deletePersonnelName(id);
  revalidatePath("/configure/personnel");
}
