"use server";

import { revalidatePath } from "next/cache";
import { UserRole } from "@prisma/client";
import { actionFailure, actionOk } from "@/lib/actions/action-result";
import { generateDemoAllLines } from "@/lib/services/generate-demo-all-lines.service";
import { requireAuth } from "@/lib/session";

/** Persist demo Plan/Actual for Assembly Lines 1–3 on the current production day. */
export async function generateDemoAllLinesAction() {
  try {
    const session = await requireAuth();
    const result = await generateDemoAllLines(
      session.user.id,
      session.user.role === UserRole.ADMIN ? UserRole.ADMIN : UserRole.STANDARD_USER,
    );
    revalidatePath("/forms");
    revalidatePath("/forms/assembly");
    revalidatePath("/dashboard");
    revalidatePath("/records");
    return actionOk(result);
  } catch (error) {
    return actionFailure(error, {
      module: "generate-demo-all-lines.actions",
      operation: "generateDemoAllLines",
      fallback: "Unable to generate demo data for all assembly lines.",
    });
  }
}
