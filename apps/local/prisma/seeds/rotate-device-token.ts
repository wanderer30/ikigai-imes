/**
 * One-time rotation of the PI-LINE-01 bearer token away from the public demo
 * token. Only Device.tokenHash is written; the device, its owner, line,
 * active flag and production events are never modified.
 *
 * Modes (see package.json device-token:*):
 *   check     read-only state report
 *   generate  create a new random token file (never printed)
 *   rotate    demo token hash -> token-file hash, backup written first
 *   rollback  restore the pre-rotation hash from the backup
 *
 * The token and backup live outside the repository in ~/mes-secrets.
 */
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import {
  PACKAGED_DEVICE_CODE,
  deviceTokenMatches,
  restoreDeviceTokenHash,
  rotateDeviceTokenHash,
  type DeviceTokenBackup,
  type DeviceTokenChangeResult,
  type DeviceTokenClient,
} from "../../src/lib/services/device-provision";

/** Publicly documented demo token (prisma/seeds/devices.ts). */
const PUBLIC_DEMO_TOKEN = "pi-demo-token-change-me";
const SECRETS_DIR = join(homedir(), "mes-secrets");
const TOKEN_FILE = join(SECRETS_DIR, "pi-line-01.token");
const BACKUP_FILE = join(SECRETS_DIR, "pi-line-01.rotation.json");
const TOKEN_FORMAT = /^[A-Za-z0-9_-]{43}$/;

const EXIT_CODES: Record<DeviceTokenChangeResult["status"], number> = {
  UPDATED_AND_VERIFIED: 0,
  ALREADY_ORIGINAL: 0,
  NOT_CHANGED: 2,
  STATE_UNKNOWN: 4,
  UPDATED_VERIFICATION_FAILED: 5,
};

function createClient(prisma: PrismaClient): DeviceTokenClient {
  return {
    findDevice: (deviceCode) =>
      prisma.device.findUnique({
        where: { deviceCode },
        select: {
          id: true,
          deviceCode: true,
          ownerUserId: true,
          lineCode: true,
          isActive: true,
          tokenHash: true,
        },
      }),
    updateTokenHash: async ({ id, currentHash, nextHash }) => {
      const result = await prisma.device.updateMany({
        where: { id, tokenHash: currentHash },
        data: { tokenHash: nextHash },
      });
      return result.count;
    },
    countEvents: (deviceId) => prisma.productionCountEvent.count({ where: { deviceId } }),
  };
}

function readTokenFile(): string {
  const token = readFileSync(TOKEN_FILE, "utf8").trim();
  if (!TOKEN_FORMAT.test(token)) {
    throw new Error(`${TOKEN_FILE} is not a 43-character base64url token`);
  }
  return token;
}

function readBackup(): DeviceTokenBackup {
  const parsed = JSON.parse(readFileSync(BACKUP_FILE, "utf8")) as Partial<DeviceTokenBackup>;
  const { deviceId, deviceCode, oldHash, newHash } = parsed;
  if (!deviceId || !deviceCode || !oldHash || !newHash) {
    throw new Error(`${BACKUP_FILE} is incomplete`);
  }
  return { deviceId, deviceCode, oldHash, newHash };
}

function report(result: DeviceTokenChangeResult): number {
  const checks = result.failedChecks?.length ? ` (failed: ${result.failedChecks.join(", ")})` : "";
  console.log(`RESULT: ${result.status} - ${result.message}${checks}`);
  return EXIT_CODES[result.status];
}

function generate(): number {
  mkdirSync(SECRETS_DIR, { recursive: true, mode: 0o700 });
  if (existsSync(TOKEN_FILE)) {
    console.log(`RESULT: NOT_CHANGED - ${TOKEN_FILE} already exists; not overwritten`);
    return 2;
  }
  writeFileSync(TOKEN_FILE, randomBytes(32).toString("base64url"), { flag: "wx", mode: 0o600 });
  console.log(`RESULT: GENERATED - ${TOKEN_FILE} (43 characters; token not displayed)`);
  return 0;
}

async function check(client: DeviceTokenClient): Promise<number> {
  const device = await client.findDevice(PACKAGED_DEVICE_CODE);
  if (!device) {
    console.log(`RESULT: NOT_FOUND - ${PACKAGED_DEVICE_CODE} does not exist`);
    return 1;
  }
  const demoTokenMatches = await deviceTokenMatches(device.tokenHash, PUBLIC_DEMO_TOKEN);
  const tokenFileMatches = existsSync(TOKEN_FILE)
    ? await deviceTokenMatches(device.tokenHash, readTokenFile())
    : null;
  console.log(
    JSON.stringify({
      id: device.id,
      deviceCode: device.deviceCode,
      ownerUserId: device.ownerUserId,
      lineCode: device.lineCode,
      isActive: device.isActive,
      events: await client.countEvents(device.id),
      demoTokenMatches,
      tokenFileMatches,
      tokenFileExists: existsSync(TOKEN_FILE),
      backupFileExists: existsSync(BACKUP_FILE),
    }),
  );
  const state = demoTokenMatches
    ? "ORIGINAL (demo token active)"
    : tokenFileMatches
      ? "ROTATED (token file active)"
      : "UNKNOWN (neither the demo token nor the token file verifies)";
  console.log(`STATE: ${state}`);
  return 0;
}

async function rotate(client: DeviceTokenClient): Promise<number> {
  if (existsSync(BACKUP_FILE)) {
    console.log(`RESULT: NOT_CHANGED - ${BACKUP_FILE} already exists; run check before retrying`);
    return 2;
  }
  const newToken = readTokenFile();
  let backupWritten = false;
  const result = await rotateDeviceTokenHash(client, {
    deviceCode: PACKAGED_DEVICE_CODE,
    expectedCurrentToken: PUBLIC_DEMO_TOKEN,
    newToken,
    saveBackup: (backup) => {
      writeFileSync(BACKUP_FILE, JSON.stringify(backup, null, 2), { flag: "wx", mode: 0o600 });
      backupWritten = true;
    },
  });
  if (result.status === "NOT_CHANGED" && backupWritten) {
    const unused = `${BACKUP_FILE}.unused-${Date.now()}`;
    renameSync(BACKUP_FILE, unused);
    console.log(`backup from this attempt moved to ${unused}`);
  }
  return report(result);
}

async function rollback(client: DeviceTokenClient): Promise<number> {
  return report(await restoreDeviceTokenHash(client, readBackup()));
}

async function main(): Promise<number> {
  const mode = process.argv[2];
  if (mode === "generate") return generate();
  if (mode !== "check" && mode !== "rotate" && mode !== "rollback") {
    console.log("Usage: rotate-device-token.ts check|generate|rotate|rollback");
    return 1;
  }
  const prisma = new PrismaClient();
  try {
    const client = createClient(prisma);
    if (mode === "check") return await check(client);
    if (mode === "rotate") return await rotate(client);
    return await rollback(client);
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message.split("\n")[0] : String(error);
    console.log(`RESULT: FAILED - ${message}`);
    process.exitCode = 1;
  });
