import assert from "node:assert/strict";
import { describe, it } from "node:test";
import bcrypt from "bcryptjs";
import {
  createDevice,
  listDevices,
  rotateDeviceToken,
  updateDevice,
  type DeviceAdminDb,
  type DeviceAdminRow,
} from "./device-admin.service";

type StoreRow = DeviceAdminRow & { tokenHash: string };

function createMemoryDb() {
  const users = new Map([["owner-1", { id: "owner-1" }]]);
  const devices = new Map<string, StoreRow>();
  let seq = 0;

  const client: DeviceAdminDb = {
    user: {
      findUnique: async ({ where }) => users.get(where.id) ?? null,
    },
    device: {
      findMany: async () =>
        [...devices.values()]
          .sort((a, b) => a.deviceCode.localeCompare(b.deviceCode))
          .map(({ tokenHash: _t, ...row }) => row),
      findUnique: async ({ where, select }) => {
        const row = where.id
          ? [...devices.values()].find((d) => d.id === where.id)
          : where.deviceCode
            ? devices.get(where.deviceCode)
            : undefined;
        if (!row) return null;
        if (select.tokenHash) return row;
        const { tokenHash: _t, ...rest } = row;
        return rest;
      },
      create: async ({ data }) => {
        seq += 1;
        const row: StoreRow = {
          id: `dev-${seq}`,
          deviceCode: data.deviceCode,
          name: data.name,
          ownerUserId: data.ownerUserId,
          lineCode: data.lineCode,
          tokenHash: data.tokenHash,
          isActive: true,
          lastSeenAt: null,
          createdAt: new Date(0),
          updatedAt: new Date(0),
        };
        devices.set(row.deviceCode, row);
        const { tokenHash: _t, ...publicRow } = row;
        return publicRow;
      },
      update: async ({ where, data, select }) => {
        const existing = [...devices.values()].find((d) => d.id === where.id);
        if (!existing) throw new Error("missing");
        const next: StoreRow = {
          ...existing,
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.lineCode !== undefined ? { lineCode: data.lineCode } : {}),
          ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
          ...(data.tokenHash !== undefined ? { tokenHash: data.tokenHash } : {}),
          updatedAt: new Date(1),
        };
        devices.set(next.deviceCode, next);
        if (select.tokenHash) return next;
        const { tokenHash: _t, ...publicRow } = next;
        return publicRow;
      },
    },
  };

  return { client, devices };
}

describe("device-admin.service", () => {
  it("creates a device with standard lineCode and returns plaintext token once", async () => {
    const { client, devices } = createMemoryDb();
    const result = await createDevice(
      {
        deviceCode: "PI-LINE-02",
        name: "Line 2 Pi",
        ownerUserId: "owner-1",
        lineCode: "2",
      },
      client,
    );

    assert.equal(result.device.deviceCode, "PI-LINE-02");
    assert.equal(result.device.lineCode, "2");
    assert.equal(result.device.isActive, true);
    assert.ok(result.plaintextToken.length >= 24);
    assert.equal("tokenHash" in result.device, false);

    const stored = devices.get("PI-LINE-02");
    assert.ok(stored);
    assert.ok(await bcrypt.compare(result.plaintextToken, stored.tokenHash));
  });

  it("rejects non-standard lineCode on create", async () => {
    const { client } = createMemoryDb();
    await assert.rejects(
      () =>
        createDevice(
          {
            deviceCode: "PI-X",
            name: "X",
            ownerUserId: "owner-1",
            // @ts-expect-error intentional invalid key
            lineCode: "6",
          },
          client,
        ),
      /lineCode must be one of/,
    );
  });

  it("updates line/active/name without changing tokenHash", async () => {
    const { client, devices } = createMemoryDb();
    const created = await createDevice(
      {
        deviceCode: "PI-LINE-01",
        name: "Line 1 Pi",
        ownerUserId: "owner-1",
        lineCode: "1",
      },
      client,
    );
    const hashBefore = devices.get("PI-LINE-01")!.tokenHash;

    const updated = await updateDevice(
      created.device.id,
      { name: "Assembly Pi 1", lineCode: "1", isActive: false },
      client,
    );

    assert.equal(updated.name, "Assembly Pi 1");
    assert.equal(updated.isActive, false);
    assert.equal(devices.get("PI-LINE-01")!.tokenHash, hashBefore);
  });

  it("rotateDeviceToken replaces hash and returns a new plaintext token", async () => {
    const { client, devices } = createMemoryDb();
    const created = await createDevice(
      {
        deviceCode: "PI-LINE-03",
        name: "Line 3 Pi",
        ownerUserId: "owner-1",
        lineCode: "3",
      },
      client,
    );
    const oldHash = devices.get("PI-LINE-03")!.tokenHash;

    const rotated = await rotateDeviceToken(created.device.id, client);
    assert.notEqual(rotated.plaintextToken, created.plaintextToken);
    assert.notEqual(devices.get("PI-LINE-03")!.tokenHash, oldHash);
    assert.ok(
      await bcrypt.compare(
        rotated.plaintextToken,
        devices.get("PI-LINE-03")!.tokenHash,
      ),
    );
    assert.equal(rotated.device.lineCode, "3");
  });

  it("listDevices never exposes tokenHash", async () => {
    const { client } = createMemoryDb();
    await createDevice(
      {
        deviceCode: "PI-LINE-01",
        name: "Line 1 Pi",
        ownerUserId: "owner-1",
        lineCode: "1",
      },
      client,
    );
    const rows = await listDevices(client);
    assert.equal(rows.length, 1);
    assert.equal("tokenHash" in rows[0]!, false);
  });
});
