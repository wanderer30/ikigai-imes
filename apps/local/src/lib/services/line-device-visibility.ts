import { lineKeysMatch } from "@/lib/assembly/shared-records";

export type LineDeviceRow = {
  deviceCode: string;
  name: string;
  isActive: boolean;
  lastSeenAt: Date | null;
  lineCode: string | null;
  ownerUserId: string | null;
};

/** What any signed-in user may see about a line's production counter. */
export type VisibleLineDevice = {
  /** Only for the device owner and administrators. */
  deviceCode: string | null;
  name: string;
  isActive: boolean;
  lastSeenAt: string | null;
  /** Other counters registered on the same line. */
  otherDeviceCount: number;
};

/**
 * The line's most relevant counter (active first, then most recently seen).
 * Tokens and credentials are never part of the input; the device code is
 * withheld unless the viewer owns the device or is an administrator.
 */
export function visibleLineDevice(
  devices: LineDeviceRow[],
  lineKey: string | null,
  viewer: { userId: string; isAdmin: boolean },
): VisibleLineDevice | null {
  const onLine = devices
    .filter((d) => lineKeysMatch(d.lineCode, lineKey))
    .sort(
      (a, b) =>
        Number(b.isActive) - Number(a.isActive) ||
        (b.lastSeenAt?.getTime() ?? 0) - (a.lastSeenAt?.getTime() ?? 0),
    );
  const device = onLine[0];
  if (!device) return null;
  const maySeeCode = viewer.isAdmin || device.ownerUserId === viewer.userId;
  return {
    deviceCode: maySeeCode ? device.deviceCode : null,
    name: device.name,
    isActive: device.isActive,
    lastSeenAt: device.lastSeenAt?.toISOString() ?? null,
    otherDeviceCount: onLine.length - 1,
  };
}
