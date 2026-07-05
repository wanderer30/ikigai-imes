"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin, requireAuth } from "@/lib/session";
import {
  createUser,
  toggleUserStatus,
  updateUser,
} from "@/lib/services/user.service";
import type { CreateUserInput, UpdateUserInput } from "@/lib/validation/user.schema";

export async function createUserAction(input: CreateUserInput) {
  await requireAdmin();
  try {
    const user = await createUser(input);
    revalidatePath("/users");
    return { success: true, data: user };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to create user",
    };
  }
}

export async function updateUserAction(id: string, input: UpdateUserInput) {
  await requireAdmin();
  try {
    const user = await updateUser(id, input);
    revalidatePath("/users");
    return { success: true, data: user };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to update user",
    };
  }
}

export async function toggleUserStatusAction(id: string) {
  await requireAdmin();
  try {
    const user = await toggleUserStatus(id);
    revalidatePath("/users");
    return { success: true, data: user };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to update status",
    };
  }
}

export async function getCurrentUserId() {
  const session = await requireAuth();
  return session.user.id;
}
