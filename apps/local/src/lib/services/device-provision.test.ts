import assert from "node:assert/strict";
import { describe, it } from "node:test";
import bcrypt from "bcryptjs";
import {
  PACKAGED_DEVICE_CODE,
  PACKAGED_DEVICE_NAME,
  deviceTokenMatches,
  provisionDefaultPiDevice,
  restoreDeviceTokenHash,
  rotateDeviceTokenHash,
  type DeviceProvisionPrisma,
  type DeviceProvisionRecord,
  type DeviceTokenBackup,
  type DeviceTokenClient,
  type DeviceTokenRow,
} from "./device-provision";

function createMemoryPrisma(options?: {
  adminId?: string;
}): {
  prisma: DeviceProvisionPrisma;
  devices: Map<
    string,
    DeviceProvisionRecord & {
      name: string;
      ownerUserId: string;
      isActive: boolean;
      lineCode: string | null;
    }
  >;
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
      lineCode: string | null;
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
    assert.equal(stored.lineCode, null);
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

  it("preserves an existing lineCode on re-seed (does not reset to null)", async () => {
    const { prisma, devices } = createMemoryPrisma();
    await provisionDefaultPiDevice(prisma, "original-token");
    const row = devices.get(PACKAGED_DEVICE_CODE)!;
    assert.equal(row.lineCode, null);
    row.lineCode = "1";

    await provisionDefaultPiDevice(prisma, "different-token-must-not-apply");
    assert.equal(devices.get(PACKAGED_DEVICE_CODE)!.lineCode, "1");
  });

  it("rejects an empty token", async () => {
    const { prisma } = createMemoryPrisma();
    await assert.rejects(
      () => provisionDefaultPiDevice(prisma, "   "),
      /empty/i,
    );
  });
});

const DEMO_TOKEN = "pi-demo-token-change-me";
const NEW_TOKEN = "Zk3v9Qm2Lx8Rt5Wy1Np7Hc4Ja6Bd0Fe-Gu_Si2Ko9Mq";
const TEST_COST = 4;

async function createTokenStore(options?: {
  updateTokenHash?: DeviceTokenClient["updateTokenHash"];
}) {
  const row: DeviceTokenRow = {
    id: "device-1",
    deviceCode: PACKAGED_DEVICE_CODE,
    ownerUserId: "owner-1",
    lineCode: "LINE-A",
    isActive: true,
    tokenHash: await bcrypt.hash(DEMO_TOKEN, TEST_COST),
  };
  const originalHash = row.tokenHash;
  const updateCalls: Array<{ id: string; currentHash: string; nextHash: string }> = [];
  const client: DeviceTokenClient = {
    findDevice: async (deviceCode) => (deviceCode === row.deviceCode ? { ...row } : null),
    updateTokenHash:
      options?.updateTokenHash ??
      (async (args) => {
        updateCalls.push(args);
        if (row.id === args.id && row.tokenHash === args.currentHash) {
          row.tokenHash = args.nextHash;
          return 1;
        }
        return 0;
      }),
    countEvents: async (deviceId) => (deviceId === row.id ? 17 : 0),
  };
  return { row, client, originalHash, updateCalls };
}

function rotateOptions(backups: DeviceTokenBackup[], overrides?: { newToken?: string; expectedCurrentToken?: string }) {
  return {
    deviceCode: PACKAGED_DEVICE_CODE,
    expectedCurrentToken: overrides?.expectedCurrentToken ?? DEMO_TOKEN,
    newToken: overrides?.newToken ?? NEW_TOKEN,
    saveBackup: (backup: DeviceTokenBackup) => {
      backups.push(backup);
    },
    bcryptCost: TEST_COST,
  };
}

describe("rotateDeviceTokenHash", () => {
  it("replaces only tokenHash and saves the old hash before updating", async () => {
    const { row, client, originalHash, updateCalls } = await createTokenStore();
    const backups: DeviceTokenBackup[] = [];

    const result = await rotateDeviceTokenHash(client, rotateOptions(backups));

    assert.equal(result.status, "UPDATED_AND_VERIFIED");
    assert.equal(row.id, "device-1");
    assert.equal(row.ownerUserId, "owner-1");
    assert.equal(row.lineCode, "LINE-A");
    assert.equal(row.isActive, true);
    assert.equal(await deviceTokenMatches(row.tokenHash, NEW_TOKEN), true);
    assert.equal(await deviceTokenMatches(row.tokenHash, DEMO_TOKEN), false);
    assert.deepEqual(updateCalls, [
      { id: "device-1", currentHash: originalHash, nextHash: row.tokenHash },
    ]);
    assert.deepEqual(backups, [
      { deviceId: "device-1", deviceCode: PACKAGED_DEVICE_CODE, oldHash: originalHash, newHash: row.tokenHash },
    ]);
    assert.equal(JSON.stringify(backups).includes(NEW_TOKEN), false);
    assert.equal(JSON.stringify(result).includes(NEW_TOKEN), false);
  });

  it("refuses when the current hash does not verify the expected token", async () => {
    const { row, client, originalHash, updateCalls } = await createTokenStore();
    const backups: DeviceTokenBackup[] = [];

    const result = await rotateDeviceTokenHash(
      client,
      rotateOptions(backups, { expectedCurrentToken: "some-other-token" }),
    );

    assert.equal(result.status, "NOT_CHANGED");
    assert.equal(row.tokenHash, originalHash);
    assert.equal(updateCalls.length, 0);
    assert.equal(backups.length, 0);
  });

  it("refuses an empty token or one equal to the current token", async () => {
    const { client, updateCalls } = await createTokenStore();
    for (const newToken of ["   ", DEMO_TOKEN]) {
      const result = await rotateDeviceTokenHash(client, rotateOptions([], { newToken }));
      assert.equal(result.status, "NOT_CHANGED");
    }
    assert.equal(updateCalls.length, 0);
  });

  it("does not update when the backup cannot be saved", async () => {
    const { row, client, originalHash, updateCalls } = await createTokenStore();

    const result = await rotateDeviceTokenHash(client, {
      ...rotateOptions([]),
      saveBackup: () => {
        throw new Error("disk full");
      },
    });

    assert.equal(result.status, "NOT_CHANGED");
    assert.match(result.message, /before update/);
    assert.equal(row.tokenHash, originalHash);
    assert.equal(updateCalls.length, 0);
  });

  it("reports NOT_CHANGED when the conditional update matches no rows", async () => {
    const { row, client, originalHash } = await createTokenStore({
      updateTokenHash: async () => 0,
    });

    const result = await rotateDeviceTokenHash(client, rotateOptions([]));

    assert.equal(result.status, "NOT_CHANGED");
    assert.match(result.message, /matched 0 rows/);
    assert.equal(row.tokenHash, originalHash);
  });

  it("reports STATE_UNKNOWN when the update call itself fails", async () => {
    const { client } = await createTokenStore({
      updateTokenHash: async () => {
        throw new Error("connection lost\nstack detail");
      },
    });

    const result = await rotateDeviceTokenHash(client, rotateOptions([]));

    assert.equal(result.status, "STATE_UNKNOWN");
    assert.match(result.message, /may have been changed: connection lost$/);
  });

  it("reports UPDATED_VERIFICATION_FAILED when the re-read differs", async () => {
    const store = await createTokenStore();
    const client: DeviceTokenClient = {
      ...store.client,
      updateTokenHash: async (args) => {
        const count = await store.client.updateTokenHash(args);
        store.row.ownerUserId = "someone-else";
        return count;
      },
    };

    const result = await rotateDeviceTokenHash(client, rotateOptions([]));

    assert.equal(result.status, "UPDATED_VERIFICATION_FAILED");
    assert.deepEqual(result.failedChecks, ["ownerSame"]);
    assert.match(result.message, /WAS changed/);
  });
});

describe("restoreDeviceTokenHash", () => {
  async function rotatedStore() {
    const store = await createTokenStore();
    const backups: DeviceTokenBackup[] = [];
    const rotated = await rotateDeviceTokenHash(store.client, rotateOptions(backups));
    assert.equal(rotated.status, "UPDATED_AND_VERIFIED");
    store.updateCalls.length = 0;
    return { ...store, backup: backups[0] };
  }

  it("restores the pre-rotation hash when the rotated hash is still current", async () => {
    const { row, client, originalHash, backup } = await rotatedStore();

    const result = await restoreDeviceTokenHash(client, backup);

    assert.equal(result.status, "UPDATED_AND_VERIFIED");
    assert.equal(row.tokenHash, originalHash);
    assert.equal(await deviceTokenMatches(row.tokenHash, DEMO_TOKEN), true);
    assert.equal(row.ownerUserId, "owner-1");
    assert.equal(row.lineCode, "LINE-A");
    assert.equal(row.isActive, true);
  });

  it("does nothing when the original hash is already in place", async () => {
    const { row, client, originalHash, backup, updateCalls } = await rotatedStore();
    row.tokenHash = originalHash;

    const result = await restoreDeviceTokenHash(client, backup);

    assert.equal(result.status, "ALREADY_ORIGINAL");
    assert.equal(updateCalls.length, 0);
  });

  it("refuses when the current hash is neither the rotated nor the original hash", async () => {
    const { row, client, backup, updateCalls } = await rotatedStore();
    row.tokenHash = await bcrypt.hash("third-token", TEST_COST);
    const foreignHash = row.tokenHash;

    const result = await restoreDeviceTokenHash(client, backup);

    assert.equal(result.status, "NOT_CHANGED");
    assert.equal(row.tokenHash, foreignHash);
    assert.equal(updateCalls.length, 0);
  });

  it("refuses when the backup belongs to a different device id", async () => {
    const { client, backup, updateCalls } = await rotatedStore();

    const result = await restoreDeviceTokenHash(client, { ...backup, deviceId: "device-2" });

    assert.equal(result.status, "NOT_CHANGED");
    assert.equal(updateCalls.length, 0);
  });
});
