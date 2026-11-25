"use server";

import { revalidatePath } from "next/cache";
import { actionFailure, actionOk } from "@/lib/actions/action-result";
import { getActorFromSession } from "@/lib/audit-helpers";
import { AuditAction } from "@/lib/constants/audit-actions";
import { logEvent } from "@/lib/services/audit.service";
import {
  createDevice,
  rotateDeviceToken,
  updateDevice,
  type CreateDeviceInput,
  type UpdateDeviceInput,
} from "@/lib/services/device-admin.service";
import { requireAdmin } from "@/lib/session";
import type { StandardAssemblyLineKey } from "@/lib/assembly/standard-assembly-lines";

export async function createDeviceAction(input: {
  deviceCode: string;
  name: string;
  lineCode: StandardAssemblyLineKey;
}) {
  try {
    const session = await requireAdmin();
    const result = await createDevice({
      deviceCode: input.deviceCode,
      name: input.name,
      lineCode: input.lineCode,
      ownerUserId: session.user.id,
    } satisfies CreateDeviceInput);
    const actor = getActorFromSession(session);
    await logEvent({
      action: AuditAction.DEVICE_CREATED,
      entityType: "Device",
      entityId: result.device.id,
      entityName: result.device.deviceCode,
      ...actor,
      details: {
        deviceCode: result.device.deviceCode,
        lineCode: result.device.lineCode,
      },
    });
    revalidatePath("/devices");
    revalidatePath("/audit-log");
    return actionOk({
      device: result.device,
      plaintextToken: result.plaintextToken,
    });
  } catch (error) {
    return actionFailure(error, {
      module: "device-admin.actions",
      operation: "createDevice",
      fallback: "Unable to register device. Please try again.",
      context: { deviceCode: input.deviceCode },
    });
  }
}

export async function updateDeviceAction(id: string, input: UpdateDeviceInput) {
  try {
    const session = await requireAdmin();
    const device = await updateDevice(id, input);
    const actor = getActorFromSession(session);
    await logEvent({
      action: AuditAction.DEVICE_UPDATED,
      entityType: "Device",
      entityId: device.id,
      entityName: device.deviceCode,
      ...actor,
      details: {
        lineCode: device.lineCode,
        isActive: device.isActive,
        name: device.name,
      },
    });
    revalidatePath("/devices");
    revalidatePath("/audit-log");
    return actionOk(device);
  } catch (error) {
    return actionFailure(error, {
      module: "device-admin.actions",
      operation: "updateDevice",
      fallback: "Unable to update device. Please try again.",
      context: { deviceId: id },
    });
  }
}

export async function rotateDeviceTokenAction(id: string) {
  try {
    const session = await requireAdmin();
    const result = await rotateDeviceToken(id);
    const actor = getActorFromSession(session);
    await logEvent({
      action: AuditAction.DEVICE_TOKEN_ROTATED,
      entityType: "Device",
      entityId: result.device.id,
      entityName: result.device.deviceCode,
      ...actor,
      details: { deviceCode: result.device.deviceCode },
    });
    revalidatePath("/devices");
    revalidatePath("/audit-log");
    return actionOk({
      device: result.device,
      plaintextToken: result.plaintextToken,
    });
  } catch (error) {
    return actionFailure(error, {
      module: "device-admin.actions",
      operation: "rotateDeviceToken",
      fallback: "Unable to rotate device token. Please try again.",
      context: { deviceId: id },
    });
  }
}
