"use server";

import { revalidatePath } from "next/cache";
import { UserStatus } from "@prisma/client";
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
  const session = await requireAdmin();
  try {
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
    return { success: true, data: user };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to create user",
    };
  }
}

export async function updateUserAction(id: string, input: UpdateUserInput) {
  const session = await requireAdmin();
  try {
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
    return { success: true, data: user };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to update user",
    };
  }
}

export async function toggleUserStatusAction(id: string) {
  const session = await requireAdmin();
  try {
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
    return { success: true, data: user };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to update status",
    };
  }
}

export async function deleteUserAction(id: string) {
  const session = await requireAdmin();
  try {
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
    return { success: true, data: deleted };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to delete user",
    };
  }
}
