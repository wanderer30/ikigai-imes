/**
 * Packaged first-launch Device seed. Requires MES_DEVICE_TOKEN (plaintext)
 * from the launcher; SQLite stores only bcrypt tokenHash.
 */
import { PrismaClient } from "@prisma/client";
import { provisionDefaultPiDevice } from "../../src/lib/services/device-provision";

const prisma = new PrismaClient();

async function main() {
  const token = process.env.MES_DEVICE_TOKEN?.trim();
  if (!token) {
    throw new Error(
      "MES_DEVICE_TOKEN is required to provision PI-LINE-01. The packaged launcher writes data/pi-device-token.txt and passes this env only into this seed.",
    );
  }

  const result = await provisionDefaultPiDevice(prisma, token);
  console.log("Device seed completed.");
  console.log(`  deviceCode: ${result.deviceCode}`);
  console.log(`  ownerUser:  ${result.ownerUsername} (${result.ownerUserId})`);
  console.log(`  created:    ${result.created}`);
  console.log("  token:      (plaintext not stored; packaged installs use data/pi-device-token.txt)");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
