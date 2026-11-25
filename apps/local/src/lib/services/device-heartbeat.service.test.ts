import assert from "node:assert/strict";
import { describe, it } from "node:test";
import bcrypt from "bcryptjs";
import {
  DeviceAuthError,
  recordDeviceHeartbeat,
  type DeviceHeartbeatDeps,
} from "./device-heartbeat.service";

const TOKEN = "pi-heartbeat-token";
const TOKEN_HASH = bcrypt.hashSync(TOKEN, 4);
const DEVICE_CODE = "PI-LINE-01";
const FIXED_NOW = new Date("2026-11-25T08:00:00.000Z");

function createWorld(options?: { isActive?: boolean; tokenHash?: string }) {
  const device = {
    id: "device-1",
    deviceCode: DEVICE_CODE,
    name: "Line 01 Pi",
    ownerUserId: "owner-1",
    lineCode: "1" as string | null,
    tokenHash: options?.tokenHash ?? TOKEN_HASH,
    isActive: options?.isActive ?? true,
    lastSeenAt: null as Date | null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  };

  const sideEffects = {
    productionEvents: 0,
    auditLogs: 0,
    lastSeenUpdates: [] as Date[],
  };

  const authenticate: DeviceHeartbeatDeps["authenticate"] = async (
    deviceCode,
    bearerToken,
  ) => {
    if (!bearerToken) {
      throw new DeviceAuthError(
        "Missing device authentication token",
        401,
        "UNAUTHORIZED",
      );
    }
    if (deviceCode !== device.deviceCode) {
      throw new DeviceAuthError("Unknown device", 401, "UNAUTHORIZED");
    }
    if (!device.isActive) {
      throw new DeviceAuthError("Device is inactive", 403, "DEVICE_INACTIVE");
    }
    const ok = await bcrypt.compare(bearerToken, device.tokenHash);
    if (!ok) {
      throw new DeviceAuthError(
        "Invalid device credentials",
        401,
        "UNAUTHORIZED",
      );
    }
    return device;
  };

  const deps: DeviceHeartbeatDeps = {
    authenticate,
    updateLastSeen: async (deviceId, lastSeenAt) => {
      assert.equal(deviceId, device.id);
      device.lastSeenAt = lastSeenAt;
      sideEffects.lastSeenUpdates.push(lastSeenAt);
    },
    now: () => FIXED_NOW,
  };

  return { device, deps, sideEffects };
}

describe("recordDeviceHeartbeat", () => {
  it("updates lastSeenAt with MES server time on a valid heartbeat", async () => {
    const world = createWorld();
    const result = await recordDeviceHeartbeat(DEVICE_CODE, TOKEN, world.deps);
    assert.equal(result.ok, true);
    assert.equal(result.deviceCode, DEVICE_CODE);
    assert.equal(result.lastSeenAt, FIXED_NOW.toISOString());
    assert.equal(world.device.lastSeenAt?.toISOString(), FIXED_NOW.toISOString());
    assert.deepEqual(world.sideEffects.lastSeenUpdates, [FIXED_NOW]);
  });

  it("rejects an invalid token as UNAUTHORIZED (401)", async () => {
    const world = createWorld();
    await assert.rejects(
      () => recordDeviceHeartbeat(DEVICE_CODE, "wrong-token", world.deps),
      (error: unknown) => {
        assert.ok(error instanceof DeviceAuthError);
        assert.equal(error.status, 401);
        assert.equal(error.code, "UNAUTHORIZED");
        return true;
      },
    );
    assert.equal(world.device.lastSeenAt, null);
    assert.equal(world.sideEffects.lastSeenUpdates.length, 0);
  });

  it("rejects an inactive device as DEVICE_INACTIVE (403)", async () => {
    const world = createWorld({ isActive: false });
    await assert.rejects(
      () => recordDeviceHeartbeat(DEVICE_CODE, TOKEN, world.deps),
      (error: unknown) => {
        assert.ok(error instanceof DeviceAuthError);
        assert.equal(error.status, 403);
        assert.equal(error.code, "DEVICE_INACTIVE");
        return true;
      },
    );
    assert.equal(world.device.lastSeenAt, null);
    assert.equal(world.sideEffects.lastSeenUpdates.length, 0);
  });

  it("does not create a production event or audit record", async () => {
    const world = createWorld();
    await recordDeviceHeartbeat(DEVICE_CODE, TOKEN, world.deps);
    assert.equal(world.sideEffects.productionEvents, 0);
    assert.equal(world.sideEffects.auditLogs, 0);
    assert.equal(world.sideEffects.lastSeenUpdates.length, 1);
  });
});
