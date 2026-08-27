"use server";

import { revalidatePath } from "next/cache";
import { UserStatus } from "@prisma/client";
import { actionFailure, actionOk } from "@/lib/actions/action-result";
import { getActorFromSession } from "@/lib/audit-helpers";
import { AuditAction } from "@/lib/constants/audit-actions";
import { logEvent } from "@/lib/services/audit.service";
import {
  createUser,
  deleteUser,
  getUserById,
  toggleUserStatus,
  updateUser,
} from "@/lib/services/user.service";
import { requireAdmin } from "@/lib/session";
import type { CreateUserInput, UpdateUserInput } from "@/lib/validation/user.schema";

export async function createUserAction(input: CreateUserInput) {
  try {
    const session = await requireAdmin();
    const user = await createUser(input);
    const actor = getActorFromSession(session);
    await logEvent({
      action: AuditAction.USER_CREATED,
      entityType: "User",
      entityId: user.id,
      entityName: user.fullName,
      ...actor,
      details: { username: user.username, role: user.role },
    });
    revalidatePath("/users");
    revalidatePath("/audit-log");
    return actionOk(user);
  } catch (error) {
    return actionFailure(error, {
      module: "user.actions",
      operation: "createUser",
      fallback: "Unable to create user. Please try again.",
      context: { username: input.username },
    });
  }
}

export async function updateUserAction(id: string, input: UpdateUserInput) {
  try {
    const session = await requireAdmin();
    const before = await getUserById(id);
    const user = await updateUser(id, input);
    const actor = getActorFromSession(session);

    const changedFields: string[] = [];
    if (before) {
      if (before.fullName !== user.fullName) changedFields.push("fullName");
      if (before.username !== user.username) changedFields.push("username");
      if (before.role !== user.role) changedFields.push("role");
      if (before.status !== user.status) changedFields.push("status");
    }

    if (changedFields.length > 0) {
      await logEvent({
        action: AuditAction.USER_UPDATED,
        entityType: "User",
        entityId: user.id,
        entityName: user.fullName,
        ...actor,
        details: { changedFields },
      });
    }

    if (input.password) {
      await logEvent({
        action: AuditAction.USER_PASSWORD_CHANGED,
        entityType: "User",
        entityId: user.id,
        entityName: user.fullName,
        ...actor,
      });
    }

    revalidatePath("/users");
    revalidatePath("/audit-log");
    return actionOk(user);
  } catch (error) {
    return actionFailure(error, {
      module: "user.actions",
      operation: "updateUser",
      fallback: "Unable to update user. Please try again.",
      context: { userId: id },
    });
  }
}

export async function toggleUserStatusAction(id: string) {
  try {
    const session = await requireAdmin();
    const user = await toggleUserStatus(id);
    const actor = getActorFromSession(session);
    await logEvent({
      action:
        user.status === UserStatus.ACTIVE
          ? AuditAction.USER_ACTIVATED
          : AuditAction.USER_DEACTIVATED,
      entityType: "User",
      entityId: user.id,
      entityName: user.fullName,
      ...actor,
    });
    revalidatePath("/users");
    revalidatePath("/audit-log");
    return actionOk(user);
  } catch (error) {
    return actionFailure(error, {
      module: "user.actions",
      operation: "toggleUserStatus",
      fallback: "Unable to update status. Please try again.",
      context: { userId: id },
    });
  }
}

export async function deleteUserAction(id: string) {
  try {
    const session = await requireAdmin();
    const deleted = await deleteUser(id, session.user.id);
    const actor = getActorFromSession(session);
    await logEvent({
      action: AuditAction.USER_DELETED,
      entityType: "User",
      entityId: deleted.id,
      entityName: deleted.fullName,
      ...actor,
      details: { username: deleted.username, role: deleted.role },
    });
    revalidatePath("/users");
    revalidatePath("/audit-log");
    return actionOk(deleted);
  } catch (error) {
    return actionFailure(error, {
      module: "user.actions",
      operation: "deleteUser",
      fallback: "Unable to delete user. Please try again.",
      context: { userId: id },
    });
  }
}
