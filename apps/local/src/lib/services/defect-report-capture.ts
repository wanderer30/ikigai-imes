import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import {
  getProductionDayEnd,
  getProductionDayKey,
  getProductionWallClock,
} from "@mes/shared";
import {
  isProductionSlot,
  normalizeLineKey,
  shiftForSlot,
  type ShiftOptionValue,
} from "@/lib/assembly/shared-records";
import { mapTimestampToSlotLabel } from "@/lib/management-board/slot-time";

/** Server-captured identity of one Report Defect click. */
export type DefectReportCapture = {
  reportId: string;
  /** ISO 8601 in Asia/Manila (+08:00). */
  reportedAt: string;
  productionDayKey: string;
  slotLabel: string;
  shift: ShiftOptionValue;
  lineKey: string | null;
};

export type SignedDefectReportCapture = {
  capture: DefectReportCapture;
  captureToken: string;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Tolerated forward drift when checking "not in the future". */
const FUTURE_TOLERANCE_MS = 5_000;

function pad(n: number, width = 2): string {
  return String(n).padStart(width, "0");
}

/** "2026-10-02T14:05:31+08:00" for the instant, independent of host timezone. */
export function formatManilaIso(date: Date): string {
  const w = getProductionWallClock(date);
  return `${w.year}-${pad(w.month)}-${pad(w.day)}T${pad(w.hour)}:${pad(w.minute)}:${pad(w.second)}+08:00`;
}

/** Day, slot and shift all derive from the captured instant. */
export function deriveCaptureFields(reportedAt: Date): {
  productionDayKey: string;
  slotLabel: string;
  shift: ShiftOptionValue;
} {
  const slotLabel = mapTimestampToSlotLabel(reportedAt);
  return {
    productionDayKey: getProductionDayKey(reportedAt),
    slotLabel,
    shift: shiftForSlot(slotLabel),
  };
}

const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function buildDefectReportCapture(input: {
  now: Date;
  lineKey: string | null | undefined;
  reportId?: string;
  /** Selected board day. With `slotLabel`, the hour is not taken from `now`. */
  productionDayKey?: string;
  /** Selected hourly row. With `productionDayKey`, the hour is not taken from `now`. */
  slotLabel?: string;
}): DefectReportCapture {
  const lineKey = normalizeLineKey(input.lineKey);
  const explicit = input.productionDayKey !== undefined || input.slotLabel !== undefined;
  if (explicit) {
    const productionDayKey = input.productionDayKey ?? "";
    const slotLabel = input.slotLabel ?? "";
    if (!DAY_KEY_RE.test(productionDayKey) || !isProductionSlot(slotLabel)) {
      throw new Error("A defect report needs a production day and hourly slot.");
    }
    return {
      reportId: input.reportId ?? randomUUID(),
      reportedAt: formatManilaIso(input.now),
      productionDayKey,
      slotLabel,
      shift: shiftForSlot(slotLabel),
      lineKey,
    };
  }
  return {
    reportId: input.reportId ?? randomUUID(),
    reportedAt: formatManilaIso(input.now),
    ...deriveCaptureFields(input.now),
    lineKey,
  };
}

function resolveSecret(secret?: string): string {
  const value = secret ?? process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!value) {
    throw new Error("AUTH_SECRET is not configured; defect report capture is unavailable.");
  }
  return value;
}

function tokenPayload(
  capture: Pick<DefectReportCapture, "reportId" | "reportedAt" | "lineKey" | "productionDayKey" | "slotLabel">,
  userId: string,
) {
  return `${capture.reportId}|${capture.reportedAt}|${capture.lineKey ?? ""}|${capture.productionDayKey}|${capture.slotLabel}|${userId}`;
}

export function signDefectReportCapture(
  capture: DefectReportCapture,
  userId: string,
  secret?: string,
): string {
  return createHmac("sha256", resolveSecret(secret))
    .update(tokenPayload(capture, userId))
    .digest("hex");
}

export type CaptureVerification =
  | { ok: true; capture: DefectReportCapture }
  | { ok: false; reason: "invalid" | "future" | "expired" };

/**
 * Verify the capture token. The signed production day and slot are kept:
 * a row action does not let the current time choose the hour.
 * Rejects tampering, a changed line or user, a future filing time, and a capture
 * older than the end of the next production day.
 */
export function verifyDefectReportCapture(input: {
  capture: Pick<
    DefectReportCapture,
    "reportId" | "reportedAt" | "lineKey" | "productionDayKey" | "slotLabel"
  >;
  captureToken: string;
  userId: string;
  now: Date;
  secret?: string;
}): CaptureVerification {
  const { capture, captureToken, userId, now } = input;
  if (!capture || typeof capture.reportId !== "string" || !UUID_RE.test(capture.reportId)) {
    return { ok: false, reason: "invalid" };
  }
  if (typeof capture.reportedAt !== "string" || typeof captureToken !== "string") {
    return { ok: false, reason: "invalid" };
  }
  const lineKey = normalizeLineKey(capture.lineKey);
  if ((capture.lineKey ?? null) !== lineKey) return { ok: false, reason: "invalid" };

  const expected = Buffer.from(
    signDefectReportCapture(
      { ...capture, lineKey } as DefectReportCapture,
      userId,
      input.secret,
    ),
    "hex",
  );
  const given = Buffer.from(captureToken, "hex");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return { ok: false, reason: "invalid" };
  }

  const reportedAt = new Date(capture.reportedAt);
  if (Number.isNaN(reportedAt.getTime())) return { ok: false, reason: "invalid" };
  if (reportedAt.getTime() > now.getTime() + FUTURE_TOLERANCE_MS) {
    return { ok: false, reason: "future" };
  }
  const expiresAt = getProductionDayEnd(reportedAt).getTime() + DAY_MS;
  if (now.getTime() > expiresAt) return { ok: false, reason: "expired" };
  if (!DAY_KEY_RE.test(capture.productionDayKey) || !isProductionSlot(capture.slotLabel)) {
    return { ok: false, reason: "invalid" };
  }

  return {
    ok: true,
    capture: {
      reportId: capture.reportId,
      reportedAt: capture.reportedAt,
      productionDayKey: capture.productionDayKey,
      slotLabel: capture.slotLabel,
      shift: shiftForSlot(capture.slotLabel),
      lineKey,
    },
  };
}
