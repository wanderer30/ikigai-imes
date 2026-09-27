/**
 * Seed a demo Raspberry Pi device for local/dev testing.
 *
 * Token plaintext is written to tools/pi-simulator/.env.example only as a
 * documented default for the simulator — rotate before any real deployment.
 * Packaged installs use prisma/seeds/seed-device.ts + launcher token file.
 */
import { PrismaClient } from "@prisma/client";
import {
  PACKAGED_DEVICE_CODE,
  provisionDefaultPiDevice,
} from "../../src/lib/services/device-provision";

const prisma = new PrismaClient();

/** Documented demo token — change in production. */
export const DEMO_DEVICE_CODE = PACKAGED_DEVICE_CODE;
export const DEMO_DEVICE_TOKEN = "pi-demo-token-change-me";

async function main() {
  const token = process.env.MES_DEVICE_TOKEN?.trim() || DEMO_DEVICE_TOKEN;
  const result = await provisionDefaultPiDevice(prisma, token);
  console.log("Device seed completed.");
  console.log(`  deviceCode: ${result.deviceCode}`);
  console.log(`  ownerUser:  ${result.ownerUsername} (${result.ownerUserId})`);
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
