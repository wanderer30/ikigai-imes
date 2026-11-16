"use server";

import { signOut } from "@/lib/auth";
import { getActorFromSession } from "@/lib/audit-helpers";
import { AuditAction } from "@/lib/constants/audit-actions";
import { logEvent } from "@/lib/services/audit.service";
import { requireAuthAllowPasswordChange } from "@/lib/session";

export async function logLoginAction() {
  // Login audit must work even when the user is forced to change password.
  const session = await requireAuthAllowPasswordChange().catch(() => null);
  if (!session) return;
  const actor = getActorFromSession(session);
  await logEvent({
    action: AuditAction.USER_LOGIN,
    entityType: "User",
    entityId: actor.actorId,
    entityName: actor.actorName,
    ...actor,
  });
}

export async function signOutAction() {
  // Allow sign-out while a forced password change is pending.
  const session = await requireAuthAllowPasswordChange().catch(() => null);
  if (session) {
    const actor = getActorFromSession(session);
    await logEvent({
      action: AuditAction.USER_LOGOUT,
      entityType: "User",
      entityId: actor.actorId,
      entityName: actor.actorName,
      ...actor,
    });
  }
  await signOut({ redirectTo: "/login" });
}
