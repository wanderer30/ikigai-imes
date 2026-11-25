/** Devices Online window: lastSeenAt within this age (ms). */
export const DEVICE_ONLINE_WINDOW_MS = 90_000;

export type DevicePresenceStatus = "online" | "offline" | "never_connected";

/**
 * Map Device.lastSeenAt to admin Devices presence.
 * - never_connected: null
 * - online: age within 90 seconds (inclusive)
 * - offline: older than 90 seconds
 */
export function devicePresenceStatus(
  lastSeenAt: Date | string | null | undefined,
  now: Date = new Date(),
): DevicePresenceStatus {
  if (lastSeenAt == null) return "never_connected";
  const seen =
    lastSeenAt instanceof Date ? lastSeenAt : new Date(lastSeenAt);
  if (Number.isNaN(seen.getTime())) return "never_connected";
  const age = now.getTime() - seen.getTime();
  if (age >= 0 && age <= DEVICE_ONLINE_WINDOW_MS) return "online";
  return "offline";
}

export function devicePresenceLabel(status: DevicePresenceStatus): string {
  switch (status) {
    case "online":
      return "Online";
    case "offline":
      return "Offline";
    case "never_connected":
      return "Never connected";
  }
}
