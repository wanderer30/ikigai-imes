import { db } from "@/lib/db";
import {
  DeviceAuthError,
  authenticateDevice,
} from "@/lib/services/device-production-count.service";

export type DeviceHeartbeatResult = {
  ok: true;
  deviceCode: string;
  lastSeenAt: string;
};

export type DeviceHeartbeatDeps = {
  authenticate: typeof authenticateDevice;
  updateLastSeen: (deviceId: string, lastSeenAt: Date) => Promise<void>;
  now: () => Date;
};

const defaultDeps: DeviceHeartbeatDeps = {
  authenticate: authenticateDevice,
  updateLastSeen: async (deviceId, lastSeenAt) => {
    await db.device.update({
      where: { id: deviceId },
      data: { lastSeenAt },
    });
  },
  now: () => new Date(),
};

/**
 * Authenticated gateway heartbeat. Updates Device.lastSeenAt with MES server
 * time only — never creates ProductionCountEvent or AuditLog rows.
 */
export async function recordDeviceHeartbeat(
  deviceCode: string,
  bearerToken: string | null,
  deps: DeviceHeartbeatDeps = defaultDeps,
): Promise<DeviceHeartbeatResult> {
  const device = await deps.authenticate(deviceCode, bearerToken);
  const lastSeenAt = deps.now();
  await deps.updateLastSeen(device.id, lastSeenAt);
  return {
    ok: true,
    deviceCode: device.deviceCode,
    lastSeenAt: lastSeenAt.toISOString(),
  };
}

export { DeviceAuthError };
