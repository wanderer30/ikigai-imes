import bcrypt from "bcryptjs";
import { PrismaClient, UserRole, UserStatus } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  await prisma.role.upsert({
    where: { name: "ADMIN" },
    update: { description: "Full system access including user management" },
    create: {
      name: "ADMIN",
      description: "Full system access including user management",
    },
  });

  await prisma.role.upsert({
    where: { name: "STANDARD_USER" },
    update: { description: "Can fill forms and view records" },
    create: {
      name: "STANDARD_USER",
      description: "Can fill forms and view records",
    },
  });

  const adminPassword = await bcrypt.hash("admin123", 12);
  await prisma.user.upsert({
    where: { username: "admin" },
    update: {},
    create: {
      fullName: "System Administrator",
      username: "admin",
      passwordHash: adminPassword,
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
    },
  });

  const userPassword = await bcrypt.hash("user123", 12);
  await prisma.user.upsert({
    where: { username: "user" },
    update: {},
    create: {
      fullName: "Standard User",
      username: "user",
      passwordHash: userPassword,
      role: UserRole.STANDARD_USER,
      status: UserStatus.ACTIVE,
    },
  });

  console.log("Seed completed.");
  console.log("  Default accounts ensured (admin, user).");
  console.log("  Change default passwords immediately after first login.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
