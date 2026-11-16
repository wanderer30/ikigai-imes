import { UserRole, type PrismaClient } from "@prisma/client";
import { getProductionDayKey } from "@mes/shared";
import {
  HEADER_FIELD_LABELS,
  SHIFT_1_SLOTS,
  SHIFT_2_SLOTS,
  getSlotFieldLabel,
} from "@/lib/constants/management-board";
import {
  DEMO_PLAN_QTY,
  demoActualProfileForLine,
  generateDemoQuantities,
  isAcceptableDemoActualWrite,
  randomDemoActualQty,
} from "@/lib/management-board/generate-demo-quantities";
import {
  STANDARD_ASSEMBLY_LINES,
  standardAssemblyLineLabel,
  toStandardAssemblyLineKey,
  type StandardAssemblyLineKey,
} from "@/lib/assembly/standard-assembly-lines";
import { normalizeLineKey } from "@/lib/assembly/shared-records";
import { db } from "@/lib/db";
import {
  ensureActiveManagementBoard,
  type ActiveManagementBoard,
} from "@/lib/services/active-management-board.service";
import {
  createPmbUpdateDeps,
  updateManagementBoard,
} from "@/lib/services/pmb-update.service";
import {
  getDlrV2Context,
  isReportOwnedBoard,
} from "@/lib/services/pmb-defect-projection.service";

const METADATA_LABELS = [
  HEADER_FIELD_LABELS.process,
  HEADER_FIELD_LABELS.partName,
  HEADER_FIELD_LABELS.partNo,
] as const;

export type DemoLineResult = {
  lineKey: StandardAssemblyLineKey;
  label: string;
  ok: boolean;
  submissionId?: string;
  error?: string;
  warnings?: string[];
};

export type GenerateDemoAllLinesResult = {
  productionDayKey: string;
  lines: DemoLineResult[];
  failed: DemoLineResult[];
};

function valueMap(board: ActiveManagementBoard): Map<string, string> {
  const map = new Map<string, string>();
  for (const row of board.values) {
    map.set(row.field.label, row.value ?? "");
  }
  return map;
}

/** Fields for the board's own form version (avoids writing ids from a newer published revision). */
async function loadBoardFieldIds(
  client: PrismaClient,
  formVersionId: string,
): Promise<Array<{ id: string; label: string }>> {
  const version = await client.formVersion.findUnique({
    where: { id: formVersionId },
    select: { fields: { select: { id: true, label: true } } },
  });
  return version?.fields ?? [];
}

/**
 * Whether Line 1 Actual Qty must preserve non-empty stored values because a Pi
 * counter is explicitly on Assembly Line 1, or this board already has count events.
 */
async function line1ProtectsNonEmptyActual(
  client: PrismaClient,
  boardId: string,
): Promise<{ protect: boolean; warnings: string[] }> {
  const warnings: string[] = [];
  const devices = await client.device.findMany({
    where: { isActive: true },
    select: { id: true, deviceCode: true, lineCode: true },
  });

  const unverified = devices.filter((device) => {
    const raw = normalizeLineKey(device.lineCode);
    if (raw === null) return true;
    return toStandardAssemblyLineKey(raw) === null;
  });
  if (unverified.length > 0) {
    warnings.push(
      `Active device(s) ${unverified.map((d) => d.deviceCode).join(", ")} do not have a verified Assembly Line 1–3 assignment. Device line codes were not changed. Line 1 non-empty Actual Qty will be preserved.`,
    );
  }

  const line1Devices = devices.filter(
    (device) => toStandardAssemblyLineKey(device.lineCode) === "1",
  );
  const hasCountEvents =
    (await client.productionCountEvent.findFirst({
      where: { submissionId: boardId },
      select: { id: true },
    })) !== null;
  const protect = line1Devices.length > 0 || hasCountEvents || unverified.length > 0;
  return { protect, warnings };
}

/** Build Plan/Actual demo writes for one line (exported for unit tests). */
export function buildDemoIncoming(input: {
  fields: Array<{ id: string; label: string }>;
  storedByLabel: Map<string, string>;
  productionDayKey: string;
  protectNonEmptyActual: boolean;
  /** Standard line key — selects steady (2) vs variable (3) Actual profiles. */
  lineKey?: StandardAssemblyLineKey | string | null;
  metadataSeed?: Map<string, string>;
  now: Date;
  randomInt?: (min: number, max: number) => number;
}): Array<{ fieldId: string; value: string }> {
  const idByLabel = new Map(input.fields.map((f) => [f.label, f.id]));
  const incoming: Array<{ fieldId: string; value: string }> = [];

  const push = (label: string, value: string) => {
    const fieldId = idByLabel.get(label);
    if (!fieldId) return;
    incoming.push({ fieldId, value });
  };

  if (input.metadataSeed) {
    for (const label of METADATA_LABELS) {
      const current = (input.storedByLabel.get(label) ?? "").trim();
      if (current !== "") continue;
      const seed = (input.metadataSeed.get(label) ?? "").trim();
      if (seed) push(label, seed);
    }
  }

  const allSlots = [...SHIFT_1_SLOTS, ...SHIFT_2_SLOTS];
  for (const slot of allSlots) {
    push(getSlotFieldLabel(slot, "Plan Quantity"), String(DEMO_PLAN_QTY));
  }

  // Generate Actual eligibility the same way as the form helper, then apply protections.
  const shift1 = allSlots.slice(0, SHIFT_1_SLOTS.length).map(() => ({
    planQty: DEMO_PLAN_QTY,
    actualQty: "" as number | "",
  }));
  const shift2 = allSlots.slice(SHIFT_1_SLOTS.length).map(() => ({
    planQty: DEMO_PLAN_QTY,
    actualQty: "" as number | "",
  }));
  const generated = generateDemoQuantities({
    shift1Slots: shift1,
    shift2Slots: shift2,
    formDate: input.productionDayKey,
    now: input.now,
    randomInt: input.randomInt,
    actualProfile: demoActualProfileForLine(input.lineKey),
  });

  const applyActual = (slots: typeof SHIFT_1_SLOTS | typeof SHIFT_2_SLOTS, rows: typeof shift1) => {
    slots.forEach((slot, index) => {
      const label = getSlotFieldLabel(slot, "Actual Quantity");
      const next = rows[index]?.actualQty;
      if (next === "" || next === undefined || next === null) return;
      const value = String(next);
      if (
        !isAcceptableDemoActualWrite({
          fieldLabel: label,
          value,
          productionDayKey: input.productionDayKey,
          now: input.now,
        })
      ) {
        return;
      }
      const stored = (input.storedByLabel.get(label) ?? "").trim();
      if (input.protectNonEmptyActual && stored !== "") return;
      push(label, value);
    });
  };
  applyActual(SHIFT_1_SLOTS, generated.shift1Slots);
  applyActual(SHIFT_2_SLOTS, generated.shift2Slots);

  return incoming;
}

async function applyDemoToLine(input: {
  client: PrismaClient;
  userId: string;
  userRole: UserRole;
  lineKey: StandardAssemblyLineKey;
  metadataSeed?: Map<string, string>;
  now: Date;
}): Promise<DemoLineResult> {
  const label = standardAssemblyLineLabel(input.lineKey);
  const warnings: string[] = [];
  try {
    const board = await ensureActiveManagementBoard(input.userId, {
      lineCode: input.lineKey,
      referenceDate: input.now,
    });
    const fields = await loadBoardFieldIds(input.client, board.formVersionId);
    if (fields.length === 0) {
      return { lineKey: input.lineKey, label, ok: false, error: "Published PMB fields not found." };
    }

    let protectNonEmptyActual = false;
    if (input.lineKey === "1") {
      const gate = await line1ProtectsNonEmptyActual(input.client, board.id);
      protectNonEmptyActual = gate.protect;
      warnings.push(...gate.warnings);
    }

    const storedByLabel = valueMap(board);
    // Ensure field ids exist for slots that may not have submission values yet.
    const idByLabel = new Map(fields.map((f) => [f.label, f.id]));
    for (const [labelKey, id] of idByLabel) {
      if (!storedByLabel.has(labelKey)) storedByLabel.set(labelKey, "");
      void id;
    }

    const context = await getDlrV2Context(input.client);
    const derivedDefects = isReportOwnedBoard(board, context);
    const incoming = buildDemoIncoming({
      fields,
      storedByLabel,
      productionDayKey: board.productionDayKey,
      protectNonEmptyActual,
      lineKey: input.lineKey,
      metadataSeed: input.metadataSeed,
      now: input.now,
    });

    // Include every field currently stored so base matches the merge contract.
    const base = fields.map((field) => ({
      fieldId: field.id,
      value: storedByLabel.get(field.label) ?? "",
    }));
    // Also send current stored values for fields we are not changing so required checks pass.
    const incomingById = new Map(incoming.map((row) => [row.fieldId, row.value]));
    const fullIncoming = fields.map((field) => ({
      fieldId: field.id,
      value: incomingById.get(field.id) ?? storedByLabel.get(field.label) ?? "",
    }));

    await updateManagementBoard(
      {
        submissionId: board.id,
        fields,
        incoming: fullIncoming,
        base,
        status: board.status,
        baseStatus: board.status,
        derivedDefects,
        actorId: input.userId,
        actorRole: input.userRole,
      },
      createPmbUpdateDeps(input.client, { now: () => input.now }),
    );

    return {
      lineKey: input.lineKey,
      label,
      ok: true,
      submissionId: board.id,
      warnings: warnings.length > 0 ? warnings : undefined,
    };
  } catch (error) {
    return {
      lineKey: input.lineKey,
      label,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
      warnings: warnings.length > 0 ? warnings : undefined,
    };
  }
}

/**
 * Generate and persist demo Plan/Actual for Assembly Lines 1–3 on the current
 * production day. Never creates duplicate boards. Never changes Device.lineCode
 * or ProductionCountEvent history. Does not touch defect reports or PCRs.
 */
export async function generateDemoAllLines(
  userId: string,
  userRole: UserRole,
  client: PrismaClient = db,
  now: Date = new Date(),
): Promise<GenerateDemoAllLinesResult> {
  const productionDayKey = getProductionDayKey(now);
  const results: DemoLineResult[] = [];

  // Ensure Line 1 first so Lines 2–3 can copy metadata from it on first create.
  const line1 = await applyDemoToLine({
    client,
    userId,
    userRole,
    lineKey: "1",
    now,
  });
  results.push(line1);

  let metadataSeed: Map<string, string> | undefined;
  if (line1.ok && line1.submissionId) {
    const board = await ensureActiveManagementBoard(userId, {
      lineCode: "1",
      referenceDate: now,
    });
    const byLabel = valueMap(board);
    metadataSeed = new Map(
      METADATA_LABELS.map((label) => [label, byLabel.get(label) ?? ""] as const),
    );
  }

  for (const line of STANDARD_ASSEMBLY_LINES) {
    if (line.lineKey === "1") continue;
    results.push(
      await applyDemoToLine({
        client,
        userId,
        userRole,
        lineKey: line.lineKey,
        metadataSeed,
        now,
      }),
    );
  }

  return {
    productionDayKey,
    lines: results,
    failed: results.filter((row) => !row.ok),
  };
}

/** Exported for unit tests: Actual write decision under Pi protection. */
export function shouldWriteDemoActual(input: {
  fieldLabel: string;
  value: string;
  stored: string;
  productionDayKey: string;
  protectNonEmptyActual: boolean;
  now?: Date;
}): boolean {
  if (
    !isAcceptableDemoActualWrite({
      fieldLabel: input.fieldLabel,
      value: input.value,
      productionDayKey: input.productionDayKey,
      now: input.now,
    })
  ) {
    return false;
  }
  if (input.protectNonEmptyActual && input.stored.trim() !== "") return false;
  return true;
}

export { randomDemoActualQty };
