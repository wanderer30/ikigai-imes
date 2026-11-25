import bcrypt from "bcryptjs";
import { Prisma, type PrismaClient } from "@prisma/client";
import { ZodError } from "zod";
import { getProductionDayKey, parseQuantityValue } from "@mes/shared";
import { AuditAction } from "@/lib/constants/audit-actions";
import {
  HEADER_FIELD_LABELS,
  MANAGEMENT_BOARD_FORM_NAME,
  SHIFT_1_SLOTS,
  SHIFT_2_SLOTS,
  getSlotFieldLabel,
} from "@/lib/constants/management-board";
import { db } from "@/lib/db";
import {
  calcShiftSlotsClean,
  toSlotNumber,
  type SlotCalcRow,
} from "@/lib/management-board/slot-calculations";
import { mapTimestampToSlotLabel } from "@/lib/management-board/slot-time";
import {
  ensureActiveManagementBoard,
  type ActiveManagementBoard,
  type EnsureActiveBoardOptions,
} from "@/lib/services/active-management-board.service";
import { logEvent } from "@/lib/services/audit.service";
import { lockActiveBoardRow } from "@/lib/services/production-count-lock";
import type { ProductionCountBody } from "@/lib/validation/device-production-count.schema";

/** Injectable seams for unit and disposable-DB tests. Production uses defaults. */
export type ProductionCountDeps = {
  db: PrismaClient;
  ensureActiveManagementBoard: (
    userId: string,
    options?: EnsureActiveBoardOptions,
  ) => Promise<ActiveManagementBoard>;
  lockActiveBoardRow: typeof lockActiveBoardRow;
  logEvent: typeof logEvent;
  now: () => Date;
};

export function createProductionCountDeps(
  overrides: Partial<ProductionCountDeps> = {},
): ProductionCountDeps {
  return {
    db: overrides.db ?? db,
    ensureActiveManagementBoard:
      overrides.ensureActiveManagementBoard ?? ensureActiveManagementBoard,
    lockActiveBoardRow: overrides.lockActiveBoardRow ?? lockActiveBoardRow,
    logEvent: overrides.logEvent ?? logEvent,
    now: overrides.now ?? (() => new Date()),
  };
}

/**
 * Stable machine-readable codes for the Pi retry queue. HTTP status is kept for
 * compatibility; the Pi should branch on `code`, not status alone.
 *
 * Retryable: BOARD_NOT_ACTIVE, INTERNAL_ERROR.
 * Permanent for automatic processing: HISTORICAL_DAY, LINE_MISMATCH, INVALID_INPUT,
 * EVENT_ID_CONFLICT.
 * Configuration: UNAUTHORIZED, DEVICE_INACTIVE.
 */
export type ProductionCountErrorCode =
  | "BOARD_NOT_ACTIVE"
  | "HISTORICAL_DAY"
  | "LINE_MISMATCH"
  | "INVALID_INPUT"
  | "EVENT_ID_CONFLICT"
  | "UNAUTHORIZED"
  | "DEVICE_INACTIVE"
  | "INTERNAL_ERROR";

export class DeviceAuthError extends Error {
  readonly status: number;
  readonly code: "UNAUTHORIZED" | "DEVICE_INACTIVE";

  constructor(
    message: string,
    status: number,
    code: "UNAUTHORIZED" | "DEVICE_INACTIVE",
  ) {
    super(message);
    this.name = "DeviceAuthError";
    this.status = status;
    this.code = code;
  }
}

export class ProductionCountError extends Error {
  readonly status: number;
  readonly code: ProductionCountErrorCode;

  constructor(message: string, status: number, code: ProductionCountErrorCode) {
    super(message);
    this.name = "ProductionCountError";
    this.status = status;
    this.code = code;
  }
}

export type ProductionCountResult = {
  success: true;
  eventId: string;
  acceptedQuantity: number;
  duplicate?: true;
  code?: "DUPLICATE";
  slotLabel?: string;
  submissionId?: string;
  newActualQty?: number;
  productionDayKey?: string;
};

export type ProductionCountErrorBody = {
  success: false;
  error: string;
  code: ProductionCountErrorCode;
};

/**
 * Map any thrown value from the production-count route to HTTP status + body.
 * Unknown errors are INTERNAL_ERROR (retryable) — never a permanent code.
 */
export function toProductionCountErrorResponse(error: unknown): {
  status: number;
  body: ProductionCountErrorBody;
} {
  if (error instanceof ZodError) {
    return {
      status: 400,
      body: {
        success: false,
        error: error.issues.map((issue) => issue.message).join("; "),
        code: "INVALID_INPUT",
      },
    };
  }
  if (error instanceof DeviceAuthError || error instanceof ProductionCountError) {
    return {
      status: error.status,
      body: { success: false, error: error.message, code: error.code },
    };
  }
  return {
    status: 500,
    body: {
      success: false,
      error: "Failed to record production count",
      code: "INTERNAL_ERROR",
    },
  };
}

type ValueRow = {
  id: string;
  fieldId: string;
  value: string | null;
  field: { id: string; label: string };
};

function valueByLabel(values: ValueRow[]): Map<string, ValueRow> {
  const map = new Map<string, ValueRow>();
  for (const row of values) {
    map.set(row.field.label, row);
  }
  return map;
}

function buildShiftRows(
  slotLabels: readonly string[],
  byLabel: Map<string, ValueRow>,
): SlotCalcRow[] {
  return slotLabels.map((slot) => {
    const plan = byLabel.get(getSlotFieldLabel(slot, "Plan Quantity"))?.value;
    const actual = byLabel.get(getSlotFieldLabel(slot, "Actual Quantity"))?.value;
    const defective = byLabel.get(getSlotFieldLabel(slot, "Defective Qty"))?.value;
    return {
      planQty: plan != null && plan !== "" ? parseQuantityValue(plan) : "",
      actualQty: actual != null && actual !== "" ? parseQuantityValue(actual) : "",
      defectiveQty:
        defective != null && defective !== "" ? parseQuantityValue(defective) : "",
    };
  });
}

function serializeQty(value: number | string | "" | undefined): string {
  if (value === "" || value === undefined) return "";
  return String(value);
}

async function authenticateDeviceWith(
  client: PrismaClient,
  deviceCode: string,
  bearerToken: string | null,
) {
  if (!bearerToken) {
    throw new DeviceAuthError("Missing device authentication token", 401, "UNAUTHORIZED");
  }

  const device = await client.device.findUnique({
    where: { deviceCode },
  });

  if (!device) {
    throw new DeviceAuthError("Unknown device", 401, "UNAUTHORIZED");
  }

  if (!device.isActive) {
    throw new DeviceAuthError("Device is inactive", 403, "DEVICE_INACTIVE");
  }

  const ok = await bcrypt.compare(bearerToken, device.tokenHash);
  if (!ok) {
    throw new DeviceAuthError("Invalid device credentials", 401, "UNAUTHORIZED");
  }

  return device;
}

export async function authenticateDevice(
  deviceCode: string,
  bearerToken: string | null,
) {
  return authenticateDeviceWith(db, deviceCode, bearerToken);
}

/**
 * Record a Pi production count by incrementing Management Board Actual Qty
 * for the matching production-day time slot. Idempotent on (deviceId, eventId).
 * Always targets the ACTIVE board for the current production day.
 *
 * Production entry point — same three arguments and route integration as before.
 */
export async function recordProductionCount(
  input: ProductionCountBody,
  bearerToken: string | null,
  ipAddress?: string,
): Promise<ProductionCountResult> {
  return recordProductionCountWith(
    createProductionCountDeps(),
    input,
    bearerToken,
    ipAddress,
  );
}

/**
 * Shared counting implementation used by {@link recordProductionCount} and tests.
 * Every DB/service call goes through `deps` — no silent global fallbacks here.
 */
export async function recordProductionCountWith(
  deps: ProductionCountDeps,
  input: ProductionCountBody,
  bearerToken: string | null,
  ipAddress?: string,
): Promise<ProductionCountResult> {
  const device = await authenticateDeviceWith(deps.db, input.deviceCode, bearerToken);

  const occurredAt = new Date(input.timestamp);
  if (Number.isNaN(occurredAt.getTime())) {
    throw new ProductionCountError("Invalid timestamp", 400, "INVALID_INPUT");
  }

  // Idempotency before day/line/board work: identical retries ack as DUPLICATE;
  // same eventId with a different quantity/timestamp is a permanent conflict.
  const existing = await deps.db.productionCountEvent.findUnique({
    where: {
      deviceId_eventId: {
        deviceId: device.id,
        eventId: input.eventId,
      },
    },
  });

  if (existing) {
    const sameQuantity = existing.quantity === input.quantity;
    const sameTimestamp =
      existing.occurredAt.getTime() === occurredAt.getTime();
    if (!sameQuantity || !sameTimestamp) {
      throw new ProductionCountError(
        `eventId ${input.eventId} was already accepted with a different quantity or timestamp`,
        409,
        "EVENT_ID_CONFLICT",
      );
    }
    return {
      success: true,
      duplicate: true,
      code: "DUPLICATE",
      eventId: input.eventId,
      acceptedQuantity: existing.acceptedQuantity,
      slotLabel: existing.slotLabel,
      submissionId: existing.submissionId,
      productionDayKey: existing.productionDayKey,
    };
  }

  const productionDayKey = getProductionDayKey(occurredAt);
  const currentDayKey = getProductionDayKey(deps.now());
  if (productionDayKey !== currentDayKey) {
    throw new ProductionCountError(
      `Event production day ${productionDayKey} is not the current ACTIVE day (${currentDayKey}). Historical days cannot receive device counts.`,
      409,
      "HISTORICAL_DAY",
    );
  }

  const slotLabel = mapTimestampToSlotLabel(occurredAt);

  const active = await deps.ensureActiveManagementBoard(device.ownerUserId, {
    lineCode: device.lineCode,
    referenceDate: occurredAt,
  });

  if (device.lineCode) {
    const lineValue = active.values.find(
      (v) => v.field.label === HEADER_FIELD_LABELS.lineNo,
    )?.value;
    if (
      (lineValue ?? "").trim() &&
      (lineValue ?? "").trim() !== device.lineCode.trim()
    ) {
      throw new ProductionCountError(
        `Management Board Line No. does not match device lineCode (${device.lineCode})`,
        409,
        "LINE_MISMATCH",
      );
    }
  }

  const shift1Slots = SHIFT_1_SLOTS as readonly string[];
  const shift2Slots = SHIFT_2_SLOTS as readonly string[];
  const inShift1 = (shift1Slots as readonly string[]).includes(slotLabel);
  const slotLabels = inShift1 ? shift1Slots : shift2Slots;
  const slotIndex = slotLabels.indexOf(slotLabel);
  if (slotIndex < 0) {
    throw new ProductionCountError(`Unknown slot label: ${slotLabel}`, 500, "INTERNAL_ERROR");
  }

  let previousActual = 0;
  let nextActual = 0;

  try {
    await deps.db.$transaction(async (tx) => {
      await deps.lockActiveBoardRow(tx, active.id);

      const submission = await tx.formSubmission.findUnique({
        where: { id: active.id },
        include: {
          formVersion: {
            include: {
              form: { select: { name: true } },
              fields: { select: { id: true, label: true } },
            },
          },
          values: {
            include: { field: { select: { id: true, label: true } } },
          },
        },
      });

      if (!submission) {
        throw new ProductionCountError(
          "Management Board submission not found",
          404,
          "BOARD_NOT_ACTIVE",
        );
      }
      if (submission.lifecycleStatus !== "ACTIVE") {
        throw new ProductionCountError(
          "Board is no longer ACTIVE; refresh and retry",
          409,
          "BOARD_NOT_ACTIVE",
        );
      }
      if (submission.formVersion.form.name !== MANAGEMENT_BOARD_FORM_NAME) {
        throw new ProductionCountError(
          "Target submission is not a Management Board",
          409,
          "INTERNAL_ERROR",
        );
      }

      const fieldIdByLabel = new Map(
        submission.formVersion.fields.map((f) => [f.label, f.id]),
      );
      const byLabel = valueByLabel(submission.values);
      const rows = buildShiftRows(slotLabels, byLabel);
      previousActual = toSlotNumber(rows[slotIndex]!.actualQty);
      nextActual = previousActual + input.quantity;
      rows[slotIndex] = {
        ...rows[slotIndex]!,
        actualQty: nextActual,
      };
      const recalculated = calcShiftSlotsClean(rows);

      await tx.productionCountEvent.create({
        data: {
          deviceId: device.id,
          eventId: input.eventId,
          quantity: input.quantity,
          occurredAt,
          productionDayKey,
          slotLabel,
          submissionId: submission.id,
          acceptedQuantity: input.quantity,
        },
      });

      for (let i = 0; i < slotLabels.length; i++) {
        const slot = slotLabels[i]!;
        const row = recalculated[i]!;
        const writes: Array<{ label: string; value: string }> = [
          {
            label: getSlotFieldLabel(slot, "Actual Quantity"),
            value: serializeQty(row.actualQty),
          },
          {
            label: getSlotFieldLabel(slot, "Actual Sum"),
            value: serializeQty(row.actualSum),
          },
          {
            label: getSlotFieldLabel(slot, "Difference"),
            value: serializeQty(row.difference),
          },
          {
            label: getSlotFieldLabel(slot, "Difference Sum"),
            value: serializeQty(row.differenceSum),
          },
        ];
        for (const { label, value } of writes) {
          const fieldId = fieldIdByLabel.get(label);
          if (!fieldId) {
            throw new ProductionCountError(
              `Management Board is missing field: ${label}`,
              500,
              "INTERNAL_ERROR",
            );
          }
          await tx.submissionValue.upsert({
            where: {
              submissionId_fieldId: {
                submissionId: submission.id,
                fieldId,
              },
            },
            create: {
              submissionId: submission.id,
              fieldId,
              value,
            },
            update: {
              value,
              updatedAt: deps.now(),
            },
          });
        }
      }

      await tx.formSubmission.update({
        where: { id: submission.id },
        data: {
          updatedAt: deps.now(),
          updatedBy: device.ownerUserId,
        },
      });

      await tx.device.update({
        where: { id: device.id },
        data: { lastSeenAt: deps.now() },
      });
    });
  } catch (error) {
    if (error instanceof ProductionCountError) throw error;
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const raced = await deps.db.productionCountEvent.findUnique({
        where: {
          deviceId_eventId: {
            deviceId: device.id,
            eventId: input.eventId,
          },
        },
      });
      if (raced) {
        const sameQuantity = raced.quantity === input.quantity;
        const sameTimestamp =
          raced.occurredAt.getTime() === occurredAt.getTime();
        if (!sameQuantity || !sameTimestamp) {
          throw new ProductionCountError(
            `eventId ${input.eventId} was already accepted with a different quantity or timestamp`,
            409,
            "EVENT_ID_CONFLICT",
          );
        }
        return {
          success: true,
          duplicate: true,
          code: "DUPLICATE",
          eventId: input.eventId,
          acceptedQuantity: raced.acceptedQuantity,
          slotLabel: raced.slotLabel,
          submissionId: raced.submissionId,
          productionDayKey: raced.productionDayKey,
        };
      }
    }
    throw error;
  }

  await deps.logEvent({
    action: AuditAction.DEVICE_PRODUCTION_COUNT,
    entityType: "FormSubmission",
    entityId: active.id,
    entityName: MANAGEMENT_BOARD_FORM_NAME,
    actorId: device.ownerUserId,
    actorName: device.deviceCode,
    actorRole: "DEVICE",
    details: {
      eventId: input.eventId,
      quantity: input.quantity,
      slotLabel,
      productionDayKey,
      previousActual,
      newActualQty: nextActual,
    },
    ipAddress,
  });

  return {
    success: true,
    eventId: input.eventId,
    acceptedQuantity: input.quantity,
    slotLabel,
    submissionId: active.id,
    newActualQty: nextActual,
    productionDayKey,
  };
}
