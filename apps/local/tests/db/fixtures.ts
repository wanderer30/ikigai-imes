/**
 * Synthetic records created only inside a disposable database: users, the PMB,
 * PCR and DLR forms with minimal versions, and two devices on different lines.
 */
import {
  DEFECT_LOSS_REPORT_FORM_NAME,
  DLR_V2_FIELD_LABELS,
  HEADER_FIELD_LABELS as DLR_LABELS,
  fgFieldLabel,
  ipFieldLabel,
} from "../../src/lib/constants/defect-loss-report";
import {
  HEADER_FIELD_LABELS as PMB_LABELS,
  MANAGEMENT_BOARD_FORM_NAME,
  SHIFT_1_SLOTS,
  SHIFT_2_SLOTS,
  SLOT_FIELDS,
  getSlotFieldLabel,
} from "../../src/lib/constants/management-board";
import {
  ASSEMBLY_PROCESSES,
  DAY_SUMMARY_FIELD_LABELS,
  PCR_ASSEMBLY_FIELD_LABELS,
  PCR_ASSEMBLY_FORM_NAME,
  getProcessFieldLabel,
} from "../../src/lib/constants/production-control-record-assembly";
import type { AnyPrismaClient } from "./disposable-db";

/** Production day used by the tests (derived: after the v2 cutover). */
export const TEST_DAY = "2026-10-05";
export const TEST_NOW = new Date("2026-10-05T09:00:00+08:00");
/** v2 published the day before, so the cutover is TEST_DAY. */
export const DLR_V2_PUBLISHED_AT = new Date("2026-10-04T10:00:00+08:00");

const SLOTS = [...SHIFT_1_SLOTS, ...SHIFT_2_SLOTS] as readonly string[];

const DLR_V1_LABELS: string[] = [
  DLR_LABELS.datePrepared,
  DLR_LABELS.partName,
  DLR_LABELS.partNumber,
  DLR_LABELS.lineNo,
  DLR_LABELS.productionDate,
  DLR_LABELS.shift,
  ...[1, 2, 3].flatMap((n) => [fgFieldLabel(n, "defectQty"), fgFieldLabel(n, "total")]),
  ipFieldLabel(1, "defectQty"),
  ipFieldLabel(1, "total"),
  DLR_LABELS.fgOverallTotal,
  DLR_LABELS.ipOverallTotal,
];

const DLR_V2_LABELS: string[] = [
  ...DLR_V1_LABELS.slice(0, 6),
  DLR_V2_FIELD_LABELS.reportedAt,
  DLR_V2_FIELD_LABELS.pmbSlot,
  ...DLR_V1_LABELS.slice(6),
];

const PMB_LABELS_LIST: string[] = [
  PMB_LABELS.date,
  PMB_LABELS.lineNo,
  PMB_LABELS.partName,
  ...SLOTS.flatMap((slot) => SLOT_FIELDS.map((field) => getSlotFieldLabel(slot, field))),
];

const PCR_LABELS_LIST: string[] = [
  "Date",
  PCR_ASSEMBLY_FIELD_LABELS.productionDate,
  "Remarks",
  PCR_ASSEMBLY_FIELD_LABELS.productionPlanQuantity,
  ...[ASSEMBLY_PROCESSES[0], ASSEMBLY_PROCESSES[1]].flatMap((process) =>
    (
      ["completedQuantity", "defectQuantity", "totalCompletedQuantity", "totalDefectQuantity", "breakTimeMinutes"] as const
    ).map((key) => getProcessFieldLabel(process, key)),
  ),
  DAY_SUMMARY_FIELD_LABELS.totalCompleted,
  DAY_SUMMARY_FIELD_LABELS.totalDefectQuantity,
];

function fieldCreates(labels: string[]) {
  return labels.map((label, index) => ({ label, fieldType: "TEXT" as const, order: index + 1 }));
}

export type Fixtures = Awaited<ReturnType<typeof createFixtures>>;

export async function createFixtures(
  client: AnyPrismaClient,
  options: { dlrV2PublishedAt?: Date | null } = {},
) {
  const user = (username: string, role: "ADMIN" | "STANDARD_USER" = "STANDARD_USER") =>
    client.user.create({
      data: { username, fullName: `Test ${username}`, passwordHash: "not-a-real-hash", role },
    });
  const userA = await user("test-user-a");
  const userB = await user("test-user-b");
  const owner = await user("test-device-owner");
  const admin = await user("test-admin", "ADMIN");

  const form = async (name: string, versions: Array<{ versionNumber: number; publishedAt: Date; labels: string[] }>) =>
    client.form.create({
      data: {
        name,
        department: "Assembly",
        status: "PUBLISHED",
        createdBy: admin.id,
        versions: {
          create: versions.map((v) => ({
            versionNumber: v.versionNumber,
            publishedAt: v.publishedAt,
            fields: { create: fieldCreates(v.labels) },
          })),
        },
      },
      include: { versions: { include: { fields: true }, orderBy: { versionNumber: "asc" } } },
    });

  const early = new Date("2026-01-01T00:00:00Z");
  const pmb = await form(MANAGEMENT_BOARD_FORM_NAME, [{ versionNumber: 1, publishedAt: early, labels: PMB_LABELS_LIST }]);
  const pcr = await form(PCR_ASSEMBLY_FORM_NAME, [{ versionNumber: 1, publishedAt: early, labels: PCR_LABELS_LIST }]);
  const v2PublishedAt = options.dlrV2PublishedAt === undefined ? DLR_V2_PUBLISHED_AT : options.dlrV2PublishedAt;
  const dlr = await form(DEFECT_LOSS_REPORT_FORM_NAME, [
    { versionNumber: 1, publishedAt: early, labels: DLR_V1_LABELS },
    ...(v2PublishedAt ? [{ versionNumber: 2, publishedAt: v2PublishedAt, labels: DLR_V2_LABELS }] : []),
  ]);

  const device = (deviceCode: string, lineCode: string) =>
    client.device.create({
      data: { deviceCode, name: deviceCode, ownerUserId: owner.id, lineCode, tokenHash: "not-a-real-token-hash" },
    });
  const device1 = await device("TEST-PI-1", "1");
  const device2 = await device("TEST-PI-2", "2");

  const fieldIdOf = (version: { fields: Array<{ id: string; label: string }> }, label: string) => {
    const field = version.fields.find((f) => f.label === label);
    if (!field) throw new Error(`fixture field not found: ${label}`);
    return field.id;
  };

  return {
    users: { userA, userB, owner, admin },
    forms: { pmb, pcr, dlr },
    devices: { device1, device2 },
    pmbVersion: pmb.versions[0]!,
    pcrVersion: pcr.versions[0]!,
    dlrV1: dlr.versions[0]!,
    dlrV2: dlr.versions[1] ?? null,
    fieldIdOf,
  };
}

/** Insert a board directly (for legacy-duplicate scenarios). */
export async function insertBoard(
  client: AnyPrismaClient,
  fixtures: Fixtures,
  input: { dayKey: string | null; lineKey: string | null; createdBy: string; lifecycleStatus?: "ACTIVE" | "ARCHIVED"; values?: Record<string, string> },
) {
  return client.formSubmission.create({
    data: {
      formVersionId: fixtures.pmbVersion.id,
      status: "PENDING",
      productionDayKey: input.dayKey,
      productionLineKey: input.lineKey,
      lifecycleStatus: input.lifecycleStatus ?? "ACTIVE",
      createdBy: input.createdBy,
      updatedBy: input.createdBy,
      values: {
        create: Object.entries(input.values ?? {}).map(([label, value]) => ({
          fieldId: fixtures.fieldIdOf(fixtures.pmbVersion, label),
          value,
        })),
      },
    },
  });
}

export function defectCellLabel(slot: string): string {
  return getSlotFieldLabel(slot, "Defective Qty");
}

export async function readCell(client: AnyPrismaClient, fixtures: Fixtures, boardId: string, slot: string) {
  const row = await client.submissionValue.findUnique({
    where: {
      submissionId_fieldId: {
        submissionId: boardId,
        fieldId: fixtures.fieldIdOf(fixtures.pmbVersion, defectCellLabel(slot)),
      },
    },
    select: { value: true },
  });
  return row?.value ?? "";
}
