import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  PACKAGED_DEVICE_CODE,
  PACKAGED_DEVICE_NAME,
  deviceTokenMatches,
  provisionDefaultPiDevice,
  type DeviceProvisionPrisma,
  type DeviceProvisionRecord,
} from "./device-provision";

function createMemoryPrisma(options?: {
  adminId?: string;
}): {
  prisma: DeviceProvisionPrisma;
  devices: Map<string, DeviceProvisionRecord & { name: string; ownerUserId: string; isActive: boolean; lineCode: null }>;
} {
  const admin = {
    id: options?.adminId ?? "admin-user-id",
    username: "admin",
  };
  const devices = new Map<
    string,
    DeviceProvisionRecord & {
      name: string;
      ownerUserId: string;
      isActive: boolean;
      lineCode: null;
    }
  >();

  const prisma: DeviceProvisionPrisma = {
    user: {
      findUnique: async ({ where }) =>
        where.username === "admin" ? admin : null,
      findFirst: async () => admin,
    },
    device: {
      findUnique: async ({ where }) => devices.get(where.deviceCode) ?? null,
      create: async ({ data }) => {
        const row = {
          id: "device-1",
          deviceCode: data.deviceCode,
          name: data.name,
          ownerUserId: data.ownerUserId,
          lineCode: data.lineCode,
          tokenHash: data.tokenHash,
          isActive: data.isActive,
        };
        devices.set(data.deviceCode, row);
        return row;
      },
      update: async ({ where, data }) => {
        const existing = devices.get(where.deviceCode);
        if (!existing) throw new Error("missing device");
        const next = {
          ...existing,
          name: data.name,
          ownerUserId: data.ownerUserId,
          lineCode: data.lineCode,
          isActive: data.isActive,
        };
        devices.set(where.deviceCode, next);
        return next;
      },
    },
  };

  return { prisma, devices };
}

describe("provisionDefaultPiDevice", () => {
  it("creates PI-LINE-01 for admin with hashed token only", async () => {
    const { prisma, devices } = createMemoryPrisma();
    const plaintext = "packaged-install-token";
    const result = await provisionDefaultPiDevice(prisma, plaintext);

    assert.equal(result.created, true);
    assert.equal(result.deviceCode, PACKAGED_DEVICE_CODE);
    assert.equal(result.name, PACKAGED_DEVICE_NAME);
    assert.equal(result.ownerUsername, "admin");
    assert.equal(result.ownerUserId, "admin-user-id");
    assert.equal(result.isActive, true);

    const stored = devices.get(PACKAGED_DEVICE_CODE);
    assert.ok(stored);
    assert.notEqual(stored.tokenHash, plaintext);
    assert.equal(JSON.stringify(stored).includes(plaintext), false);
    assert.equal(await deviceTokenMatches(stored.tokenHash, plaintext), true);
    assert.equal(await deviceTokenMatches(stored.tokenHash, "wrong-token"), false);
  });

  it("does not rotate tokenHash on a fresh-client re-seed", async () => {
    const { prisma, devices } = createMemoryPrisma();
    const first = await provisionDefaultPiDevice(prisma, "original-token");
    const storedHash = devices.get(PACKAGED_DEVICE_CODE)!.tokenHash;

    const second = await provisionDefaultPiDevice(prisma, "different-token-must-not-apply");
    assert.equal(second.created, false);
    assert.equal(devices.get(PACKAGED_DEVICE_CODE)!.tokenHash, storedHash);
    assert.equal(await deviceTokenMatches(storedHash, "original-token"), true);
    assert.equal(
      await deviceTokenMatches(storedHash, "different-token-must-not-apply"),
      false,
    );
    assert.equal(first.tokenHash, storedHash);
  });

  it("rejects an empty token", async () => {
    const { prisma } = createMemoryPrisma();
    await assert.rejects(
      () => provisionDefaultPiDevice(prisma, "   "),
      /empty/i,
    );
  });
});
