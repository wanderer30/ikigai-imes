import { db } from "@/lib/db";
import {
  STANDARD_ASSEMBLY_LINE_KEYS,
  type StandardAssemblyLineKey,
  isStandardAssemblyLineKey,
} from "@/lib/assembly/standard-assembly-lines";
import {
  DEVICE_TOKEN_BCRYPT_COST,
  generateDevicePlaintextToken,
  hashDeviceToken,
} from "@/lib/services/device-provision";

export type DeviceAdminRow = {
  id: string;
  deviceCode: string;
  name: string;
  ownerUserId: string;
  lineCode: string | null;
  isActive: boolean;
  lastSeenAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type CreateDeviceInput = {
  deviceCode: string;
  name: string;
  ownerUserId: string;
  lineCode: StandardAssemblyLineKey;
};

export type UpdateDeviceInput = {
  name?: string;
  lineCode?: StandardAssemblyLineKey;
  isActive?: boolean;
};

type DeviceSelectRow = DeviceAdminRow & { tokenHash?: string };

export type DeviceAdminDb = {
  user: {
    findUnique: (args: {
      where: { id: string };
      select: { id: true };
    }) => Promise<{ id: string } | null>;
  };
  device: {
    findMany: (args: {
      orderBy: Array<{ deviceCode: "asc" }>;
      select: Record<string, boolean>;
    }) => Promise<DeviceAdminRow[]>;
    findUnique: (args: {
      where: { id?: string; deviceCode?: string };
      select: Record<string, boolean>;
    }) => Promise<DeviceSelectRow | null>;
    create: (args: {
      data: {
        deviceCode: string;
        name: string;
        ownerUserId: string;
        lineCode: string;
        tokenHash: string;
        isActive: true;
      };
      select: Record<string, boolean>;
    }) => Promise<DeviceAdminRow>;
    update: (args: {
      where: { id: string };
      data: {
        name?: string;
        lineCode?: string;
        isActive?: boolean;
        tokenHash?: string;
      };
      select: Record<string, boolean>;
    }) => Promise<DeviceSelectRow>;
  };
};

function normalizeDeviceCode(raw: string): string {
  const code = raw.trim();
  if (!code || code.length > 64) {
    throw new Error("deviceCode must be 1–64 characters");
  }
  return code;
}

function normalizeName(raw: string): string {
  const name = raw.trim();
  if (!name || name.length > 120) {
    throw new Error("name must be 1–120 characters");
  }
  return name;
}

function requireStandardLine(lineCode: string): StandardAssemblyLineKey {
  if (!isStandardAssemblyLineKey(lineCode)) {
    throw new Error(
      `lineCode must be one of ${STANDARD_ASSEMBLY_LINE_KEYS.join(", ")}`,
    );
  }
  return lineCode;
}

function toAdminRow(row: DeviceAdminRow): DeviceAdminRow {
  return {
    id: row.id,
    deviceCode: row.deviceCode,
    name: row.name,
    ownerUserId: row.ownerUserId,
    lineCode: row.lineCode,
    isActive: row.isActive,
    lastSeenAt: row.lastSeenAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

const listSelect = {
  id: true,
  deviceCode: true,
  name: true,
  ownerUserId: true,
  lineCode: true,
  isActive: true,
  lastSeenAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

/** List devices for admin UI — never includes tokenHash. */
export async function listDevices(
  client: DeviceAdminDb = db as unknown as DeviceAdminDb,
): Promise<DeviceAdminRow[]> {
  const rows = await client.device.findMany({
    orderBy: [{ deviceCode: "asc" }],
    select: listSelect,
  });
  return rows.map(toAdminRow);
}

/**
 * Register a Pi device, assign a standard assembly line, hash a new unique token.
 * Returns plaintextToken once for copying into the Pi env file.
 */
export async function createDevice(
  input: CreateDeviceInput,
  client: DeviceAdminDb = db as unknown as DeviceAdminDb,
): Promise<{ device: DeviceAdminRow; plaintextToken: string }> {
  const deviceCode = normalizeDeviceCode(input.deviceCode);
  const name = normalizeName(input.name);
  const lineCode = requireStandardLine(input.lineCode);
  const ownerUserId = input.ownerUserId.trim();
  if (!ownerUserId) {
    throw new Error("ownerUserId is required");
  }

  const owner = await client.user.findUnique({
    where: { id: ownerUserId },
    select: { id: true },
  });
  if (!owner) {
    throw new Error("Owner user not found");
  }

  const existing = await client.device.findUnique({
    where: { deviceCode },
    select: { id: true },
  });
  if (existing) {
    throw new Error(`Device ${deviceCode} already exists`);
  }

  const plaintextToken = generateDevicePlaintextToken();
  const tokenHash = await hashDeviceToken(plaintextToken, DEVICE_TOKEN_BCRYPT_COST);

  const created = await client.device.create({
    data: {
      deviceCode,
      name,
      ownerUserId,
      lineCode,
      tokenHash,
      isActive: true,
    },
    select: listSelect,
  });

  return { device: toAdminRow(created), plaintextToken };
}

/**
 * Update name, line assignment, and/or active flag.
 * Never rotates or rewrites tokenHash.
 */
export async function updateDevice(
  id: string,
  input: UpdateDeviceInput,
  client: DeviceAdminDb = db as unknown as DeviceAdminDb,
): Promise<DeviceAdminRow> {
  const before = await client.device.findUnique({
    where: { id },
    select: {
      id: true,
      tokenHash: true,
      name: true,
      lineCode: true,
      isActive: true,
    },
  });
  if (!before) {
    throw new Error("Device not found");
  }
  const tokenBefore = before.tokenHash;
  if (!tokenBefore) {
    throw new Error("Device tokenHash missing");
  }

  const data: {
    name?: string;
    lineCode?: string;
    isActive?: boolean;
  } = {};
  if (input.name !== undefined) {
    data.name = normalizeName(input.name);
  }
  if (input.lineCode !== undefined) {
    data.lineCode = requireStandardLine(input.lineCode);
  }
  if (input.isActive !== undefined) {
    data.isActive = input.isActive;
  }
  if (Object.keys(data).length === 0) {
    throw new Error("No device fields to update");
  }

  const updated = await client.device.update({
    where: { id },
    data,
    select: { ...listSelect, tokenHash: true },
  });

  if (updated.tokenHash !== tokenBefore) {
    throw new Error("Device tokenHash changed unexpectedly");
  }

  return toAdminRow(updated);
}

/**
 * Rotate token for an existing device. Returns plaintext once.
 * Does not change lineCode, name, owner, or isActive.
 */
export async function rotateDeviceToken(
  id: string,
  client: DeviceAdminDb = db as unknown as DeviceAdminDb,
): Promise<{ device: DeviceAdminRow; plaintextToken: string }> {
  const before = await client.device.findUnique({
    where: { id },
    select: { id: true, deviceCode: true },
  });
  if (!before) {
    throw new Error("Device not found");
  }

  const plaintextToken = generateDevicePlaintextToken();
  const tokenHash = await hashDeviceToken(plaintextToken, DEVICE_TOKEN_BCRYPT_COST);

  const updated = await client.device.update({
    where: { id },
    data: { tokenHash },
    select: listSelect,
  });

  return { device: toAdminRow(updated), plaintextToken };
}
