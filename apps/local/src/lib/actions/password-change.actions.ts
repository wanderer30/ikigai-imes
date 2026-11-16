"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { actionFailure, actionOk } from "@/lib/actions/action-result";
import { getActorFromSession } from "@/lib/audit-helpers";
import { removeUsernameFromPasswordChangeMarker } from "@/lib/auth/password-change-marker";
import { unstable_update } from "@/lib/auth";
import { AuditAction } from "@/lib/constants/audit-actions";
import { db } from "@/lib/db";
import { createLogger } from "@/lib/logger";
import { logEvent } from "@/lib/services/audit.service";
import { requireAuthAllowPasswordChange } from "@/lib/session";
import {
  changeOwnPasswordSchema,
  type ChangeOwnPasswordInput,
} from "@/lib/validation/password-change.schema";

const log = createLogger("password-change");

export async function changeOwnPasswordAction(input: ChangeOwnPasswordInput) {
  try {
    const session = await requireAuthAllowPasswordChange();
    const data = changeOwnPasswordSchema.parse(input);

    const user = await db.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, username: true, fullName: true, passwordHash: true },
    });
    if (!user) {
      throw new Error("User not found");
    }

    const currentOk = await bcrypt.compare(
      data.currentPassword,
      user.passwordHash,
    );
    if (!currentOk) {
      throw new Error("Current password is incorrect");
    }

    const passwordHash = await bcrypt.hash(data.newPassword, 12);
    await db.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    try {
      removeUsernameFromPasswordChangeMarker(user.username);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log.error("Password updated but recovery marker could not be updated", {
        username: user.username,
        userId: user.id,
        errorMessage: message,
      });
      throw new Error(
        "Password was updated, but the recovery marker could not be updated. Contact your vendor before retrying login.",
      );
    }

    await unstable_update({
      user: {
        mustChangePassword: false,
        passwordGateError: false,
      },
    });

    const actor = getActorFromSession(session);
    await logEvent({
      action: AuditAction.USER_PASSWORD_CHANGED,
      entityType: "User",
      entityId: user.id,
      entityName: user.fullName,
      ...actor,
      details: { selfService: true },
    });

    revalidatePath("/change-password");
    revalidatePath("/dashboard");
    return actionOk({ username: user.username });
  } catch (error) {
    return actionFailure(error, {
      module: "password-change.actions",
      operation: "changeOwnPassword",
      fallback: "Unable to change password. Please try again.",
    });
  }
}
