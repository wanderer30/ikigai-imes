"use server";

import { signOut } from "@/lib/auth";
import { getActorFromSession } from "@/lib/audit-helpers";
import { AuditAction } from "@/lib/constants/audit-actions";
import { logEvent } from "@/lib/services/audit.service";
import { requireAuth } from "@/lib/session";

export async function logLoginAction() {
  const session = await requireAuth().catch(() => null);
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
  const session = await requireAuth().catch(() => null);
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
