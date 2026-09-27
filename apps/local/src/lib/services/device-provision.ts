import bcrypt from "bcryptjs";

/** Default Raspberry Pi identity for local seed and packaged first-launch. */
export const PACKAGED_DEVICE_CODE = "PI-LINE-01";
export const PACKAGED_DEVICE_NAME = "Demo Line 01 Raspberry Pi";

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
        lineCode: null;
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
        lineCode: null,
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
