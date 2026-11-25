import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";

/** Default Raspberry Pi identity for local seed and packaged first-launch. */
export const PACKAGED_DEVICE_CODE = "PI-LINE-01";
export const PACKAGED_DEVICE_NAME = "Demo Line 01 Raspberry Pi";

export const DEVICE_TOKEN_BCRYPT_COST = 12;

/** Cryptographically random plaintext token for a Pi Bearer credential. */
export function generateDevicePlaintextToken(): string {
  return randomBytes(32).toString("base64url");
}

/** bcrypt hash for a device token (cost 12 in production paths). */
export async function hashDeviceToken(
  plaintextToken: string,
  cost: number = DEVICE_TOKEN_BCRYPT_COST,
): Promise<string> {
  const token = plaintextToken.trim();
  if (!token) {
    throw new Error("Device token is empty");
  }
  return bcrypt.hash(token, cost);
}

export type DeviceProvisionOwner = {
  id: string;
  username: string;
};

export type DeviceProvisionRecord = {
  id: string;
  deviceCode: string;
  tokenHash: string;
};

export type DeviceProvisionPrisma = {
  user: {
    findUnique: (args: {
      where: { username: string };
    }) => Promise<DeviceProvisionOwner | null>;
    findFirst: (args: {
      orderBy: { createdAt: "asc" };
    }) => Promise<DeviceProvisionOwner | null>;
  };
  device: {
    findUnique: (args: {
      where: { deviceCode: string };
    }) => Promise<DeviceProvisionRecord | null>;
    create: (args: {
      data: {
        deviceCode: string;
        name: string;
        ownerUserId: string;
        lineCode: null;
        tokenHash: string;
        isActive: true;
      };
    }) => Promise<DeviceProvisionRecord>;
    update: (args: {
      where: { deviceCode: string };
      data: {
        name: string;
        ownerUserId: string;
        isActive: true;
      };
    }) => Promise<DeviceProvisionRecord>;
  };
};

export type DeviceProvisionResult = {
  deviceCode: string;
  name: string;
  ownerUserId: string;
  ownerUsername: string;
  isActive: true;
  created: boolean;
  /** Hash is written only on create. Re-seed never rotates it. */
  tokenHash: string;
};

/**
 * Upsert PI-LINE-01 onto the seeded admin (or first user). Stores bcrypt
 * tokenHash only — plaintext belongs on the Pi / token file, never SQLite.
 *
 * Re-seed refreshes name/owner/active and never rotates the token. It does
 * **not** rewrite `lineCode`, so an operator assignment (e.g. Assembly Line
 * `"1"`) survives packaged re-launch / `seed:devices`. New creates still
 * start with `lineCode: null` until assigned explicitly.
 */
export async function provisionDefaultPiDevice(
  prisma: DeviceProvisionPrisma,
  plaintextToken: string,
): Promise<DeviceProvisionResult> {
  const token = plaintextToken.trim();
  if (!token) {
    throw new Error("Device token is empty");
  }

  const owner =
    (await prisma.user.findUnique({ where: { username: "admin" } })) ??
    (await prisma.user.findFirst({ orderBy: { createdAt: "asc" } }));

  if (!owner) {
    throw new Error("No users found. Run prisma/seed.ts first.");
  }

  const existing = await prisma.device.findUnique({
    where: { deviceCode: PACKAGED_DEVICE_CODE },
  });

  if (existing) {
    await prisma.device.update({
      where: { deviceCode: PACKAGED_DEVICE_CODE },
      data: {
        name: PACKAGED_DEVICE_NAME,
        ownerUserId: owner.id,
        isActive: true,
      },
    });
    return {
      deviceCode: PACKAGED_DEVICE_CODE,
      name: PACKAGED_DEVICE_NAME,
      ownerUserId: owner.id,
      ownerUsername: owner.username,
      isActive: true,
      created: false,
      tokenHash: existing.tokenHash,
    };
  }

  const tokenHash = await bcrypt.hash(token, 12);
  await prisma.device.create({
    data: {
      deviceCode: PACKAGED_DEVICE_CODE,
      name: PACKAGED_DEVICE_NAME,
      ownerUserId: owner.id,
      lineCode: null,
      tokenHash,
      isActive: true,
    },
  });

  return {
    deviceCode: PACKAGED_DEVICE_CODE,
    name: PACKAGED_DEVICE_NAME,
    ownerUserId: owner.id,
    ownerUsername: owner.username,
    isActive: true,
    created: true,
    tokenHash,
  };
}

export async function deviceTokenMatches(
  tokenHash: string,
  plaintextToken: string,
): Promise<boolean> {
  return bcrypt.compare(plaintextToken, tokenHash);
}

export type DeviceTokenRow = {
  id: string;
  deviceCode: string;
  ownerUserId: string;
  lineCode: string | null;
  isActive: boolean;
  tokenHash: string;
};

/**
 * The only write is a conditional tokenHash swap keyed on id + current hash,
 * so owner, line, active flag and production events cannot be touched.
 */
export type DeviceTokenClient = {
  findDevice: (deviceCode: string) => Promise<DeviceTokenRow | null>;
  updateTokenHash: (args: {
    id: string;
    currentHash: string;
    nextHash: string;
  }) => Promise<number>;
  countEvents: (deviceId: string) => Promise<number>;
};

export type DeviceTokenBackup = {
  deviceId: string;
  deviceCode: string;
  oldHash: string;
  newHash: string;
};

/**
 * NOT_CHANGED is returned only when the database is certainly unchanged.
 * STATE_UNKNOWN means the update call failed and may or may not have applied.
 */
export type DeviceTokenChangeStatus =
  | "UPDATED_AND_VERIFIED"
  | "NOT_CHANGED"
  | "ALREADY_ORIGINAL"
  | "STATE_UNKNOWN"
  | "UPDATED_VERIFICATION_FAILED";

export type DeviceTokenChangeResult = {
  status: DeviceTokenChangeStatus;
  message: string;
  failedChecks?: string[];
};

function firstLine(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.split("\n").find((line) => line.trim())?.trim() ?? "unknown error";
}

function failedCheckNames(checks: Record<string, boolean>): string[] {
  return Object.entries(checks)
    .filter(([, ok]) => !ok)
    .map(([name]) => name);
}

/**
 * Replace the tokenHash of an existing device, only if its current hash still
 * verifies `expectedCurrentToken`. `saveBackup` runs before the update so the
 * old hash can always be restored with restoreDeviceTokenHash.
 */
export async function rotateDeviceTokenHash(
  client: DeviceTokenClient,
  options: {
    deviceCode: string;
    expectedCurrentToken: string;
    newToken: string;
    saveBackup: (backup: DeviceTokenBackup) => Promise<void> | void;
    bcryptCost?: number;
  },
): Promise<DeviceTokenChangeResult> {
  let before: DeviceTokenRow;
  let eventsBefore: number;
  let newHash: string;
  try {
    const newToken = options.newToken.trim();
    if (!newToken) {
      return { status: "NOT_CHANGED", message: "new token is empty" };
    }
    if (newToken === options.expectedCurrentToken.trim()) {
      return { status: "NOT_CHANGED", message: "new token equals the current token" };
    }
    const found = await client.findDevice(options.deviceCode);
    if (!found) {
      return { status: "NOT_CHANGED", message: `device ${options.deviceCode} not found` };
    }
    before = found;
    if (!(await bcrypt.compare(options.expectedCurrentToken, before.tokenHash))) {
      return {
        status: "NOT_CHANGED",
        message: "current tokenHash does not verify the expected current token",
      };
    }
    eventsBefore = await client.countEvents(before.id);
    newHash = await bcrypt.hash(newToken, options.bcryptCost ?? DEVICE_TOKEN_BCRYPT_COST);
    await options.saveBackup({
      deviceId: before.id,
      deviceCode: before.deviceCode,
      oldHash: before.tokenHash,
      newHash,
    });
  } catch (error) {
    return { status: "NOT_CHANGED", message: `failed before update: ${firstLine(error)}` };
  }

  let updated: number;
  try {
    updated = await client.updateTokenHash({
      id: before.id,
      currentHash: before.tokenHash,
      nextHash: newHash,
    });
  } catch (error) {
    return {
      status: "STATE_UNKNOWN",
      message: `update call failed; the database may have been changed: ${firstLine(error)}`,
    };
  }
  if (updated !== 1) {
    return {
      status: "NOT_CHANGED",
      message: `conditional update matched ${updated} rows (tokenHash changed concurrently)`,
    };
  }

  try {
    const after = await client.findDevice(options.deviceCode);
    if (!after) {
      return {
        status: "UPDATED_VERIFICATION_FAILED",
        message: "database WAS changed; device not found on re-read",
        failedChecks: ["deviceFound"],
      };
    }
    const eventsAfter = await client.countEvents(after.id);
    const failedChecks = failedCheckNames({
      idSame: after.id === before.id,
      ownerSame: after.ownerUserId === before.ownerUserId,
      lineSame: after.lineCode === before.lineCode,
      activeSame: after.isActive === before.isActive,
      eventsNotReduced: eventsAfter >= eventsBefore,
      newTokenMatches: await bcrypt.compare(options.newToken.trim(), after.tokenHash),
      oldTokenRejected: !(await bcrypt.compare(options.expectedCurrentToken, after.tokenHash)),
    });
    if (failedChecks.length > 0) {
      return {
        status: "UPDATED_VERIFICATION_FAILED",
        message: "database WAS changed; verification failed",
        failedChecks,
      };
    }
    return { status: "UPDATED_AND_VERIFIED", message: "tokenHash replaced and verified" };
  } catch (error) {
    return {
      status: "UPDATED_VERIFICATION_FAILED",
      message: `database WAS changed; verification failed: ${firstLine(error)}`,
    };
  }
}

/**
 * Put back the pre-rotation hash, only while the device still holds exactly
 * the hash written by rotateDeviceTokenHash.
 */
export async function restoreDeviceTokenHash(
  client: DeviceTokenClient,
  backup: DeviceTokenBackup,
): Promise<DeviceTokenChangeResult> {
  let current: DeviceTokenRow;
  let eventsBefore: number;
  try {
    const found = await client.findDevice(backup.deviceCode);
    if (!found || found.id !== backup.deviceId) {
      return { status: "NOT_CHANGED", message: "device not found or id differs from backup" };
    }
    current = found;
    if (current.tokenHash === backup.oldHash) {
      return { status: "ALREADY_ORIGINAL", message: "device already has the pre-rotation hash" };
    }
    if (current.tokenHash !== backup.newHash) {
      return {
        status: "NOT_CHANGED",
        message: "current tokenHash is neither the rotated nor the original hash",
      };
    }
    eventsBefore = await client.countEvents(current.id);
  } catch (error) {
    return { status: "NOT_CHANGED", message: `failed before update: ${firstLine(error)}` };
  }

  let updated: number;
  try {
    updated = await client.updateTokenHash({
      id: current.id,
      currentHash: backup.newHash,
      nextHash: backup.oldHash,
    });
  } catch (error) {
    return {
      status: "STATE_UNKNOWN",
      message: `update call failed; the database may have been changed: ${firstLine(error)}`,
    };
  }
  if (updated !== 1) {
    return {
      status: "NOT_CHANGED",
      message: `conditional update matched ${updated} rows (tokenHash changed concurrently)`,
    };
  }

  try {
    const after = await client.findDevice(backup.deviceCode);
    if (!after) {
      return {
        status: "UPDATED_VERIFICATION_FAILED",
        message: "database WAS changed; device not found on re-read",
        failedChecks: ["deviceFound"],
      };
    }
    const eventsAfter = await client.countEvents(after.id);
    const failedChecks = failedCheckNames({
      idSame: after.id === current.id,
      ownerSame: after.ownerUserId === current.ownerUserId,
      lineSame: after.lineCode === current.lineCode,
      activeSame: after.isActive === current.isActive,
      eventsNotReduced: eventsAfter >= eventsBefore,
      originalHashRestored: after.tokenHash === backup.oldHash,
    });
    if (failedChecks.length > 0) {
      return {
        status: "UPDATED_VERIFICATION_FAILED",
        message: "database WAS changed; verification failed",
        failedChecks,
      };
    }
    return { status: "UPDATED_AND_VERIFIED", message: "pre-rotation tokenHash restored and verified" };
  } catch (error) {
    return {
      status: "UPDATED_VERIFICATION_FAILED",
      message: `database WAS changed; verification failed: ${firstLine(error)}`,
    };
  }
}
