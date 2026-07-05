import bcrypt from "bcryptjs";
import { UserStatus } from "@prisma/client";
import { db } from "@/lib/db";
import {
  createUserSchema,
  updateUserSchema,
  type CreateUserInput,
  type UpdateUserInput,
} from "@/lib/validation/user.schema";

export async function listUsers() {
  return db.user.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      fullName: true,
      username: true,
      role: true,
      status: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

export async function getUserById(id: string) {
  return db.user.findUnique({
    where: { id },
    select: {
      id: true,
      fullName: true,
      username: true,
      role: true,
      status: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

export async function createUser(input: CreateUserInput) {
  const data = createUserSchema.parse(input);

  const existing = await db.user.findUnique({
    where: { username: data.username },
  });
  if (existing) {
    throw new Error("Username already exists");
  }

  const passwordHash = await bcrypt.hash(data.password, 12);

  return db.user.create({
    data: {
      fullName: data.fullName,
      username: data.username,
      passwordHash,
      role: data.role,
      status: data.status,
    },
    select: {
      id: true,
      fullName: true,
      username: true,
      role: true,
      status: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

export async function updateUser(id: string, input: UpdateUserInput) {
  const data = updateUserSchema.parse(input);

  const existing = await db.user.findFirst({
    where: { username: data.username, NOT: { id } },
  });
  if (existing) {
    throw new Error("Username already exists");
  }

  const updateData: {
    fullName: string;
    username: string;
    role: typeof data.role;
    status: typeof data.status;
    passwordHash?: string;
  } = {
    fullName: data.fullName,
    username: data.username,
    role: data.role,
    status: data.status,
  };

  if (data.password) {
    updateData.passwordHash = await bcrypt.hash(data.password, 12);
  }

  return db.user.update({
    where: { id },
    data: updateData,
    select: {
      id: true,
      fullName: true,
      username: true,
      role: true,
      status: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

export async function toggleUserStatus(id: string) {
  const user = await db.user.findUnique({ where: { id } });
  if (!user) throw new Error("User not found");

  return db.user.update({
    where: { id },
    data: {
      status:
        user.status === UserStatus.ACTIVE
          ? UserStatus.INACTIVE
          : UserStatus.ACTIVE,
    },
    select: {
      id: true,
      fullName: true,
      username: true,
      role: true,
      status: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}
