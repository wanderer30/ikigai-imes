/**
 * Seed a demo Raspberry Pi device for local/dev testing.
 *
 * Token plaintext is written to tools/pi-simulator/.env.example only as a
 * documented default for the simulator — rotate before any real deployment.
 */
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

/** Documented demo token — change in production. */
export const DEMO_DEVICE_CODE = "PI-LINE-01";
export const DEMO_DEVICE_TOKEN = "pi-demo-token-change-me";

async function main() {
  const owner =
    (await prisma.user.findUnique({ where: { username: "admin" } })) ??
    (await prisma.user.findFirst({ orderBy: { createdAt: "asc" } }));

  if (!owner) {
    throw new Error("No users found. Run prisma/seed.ts first.");
  }

  const tokenHash = await bcrypt.hash(DEMO_DEVICE_TOKEN, 12);

  await prisma.device.upsert({
    where: { deviceCode: DEMO_DEVICE_CODE },
    update: {
      name: "Demo Line 01 Raspberry Pi",
      ownerUserId: owner.id,
      lineCode: null,
      tokenHash,
      isActive: true,
    },
    create: {
      deviceCode: DEMO_DEVICE_CODE,
      name: "Demo Line 01 Raspberry Pi",
      ownerUserId: owner.id,
      lineCode: null,
      tokenHash,
      isActive: true,
    },
  });

  console.log("Device seed completed.");
  console.log(`  deviceCode: ${DEMO_DEVICE_CODE}`);
  console.log(`  ownerUser:  ${owner.username} (${owner.id})`);
  console.log(`  token:      (see tools/pi-simulator/.env.example)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
