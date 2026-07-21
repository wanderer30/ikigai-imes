"use server";

import { revalidatePath } from "next/cache";
import { resetDemoData } from "@/lib/db";

export async function resetDemoAction() {
  await resetDemoData();
  revalidatePath("/", "layout");
  return { ok: true as const };
}
