/**
 * Create today's Management Board for admin so Pi counting can be tested.
 * Run from apps/local:
 *   dotenv -e .env.local -e .env -- tsx tools/pi-simulator/ensure-test-board.ts
 */
import { getProductionDayKey, isSubmissionForProductionDay } from "@mes/shared";
import { FormStatus, PrismaClient, SubmissionStatus } from "@prisma/client";

const MANAGEMENT_BOARD_FORM_NAME = "Production Management Board";
const HEADER = {
  date: "Date",
  lineNo: "Line No.",
  process: "Process",
  partName: "Part Name",
  partNo: "Part No.",
} as const;

const SHIFT_1_SLOTS = [
  "6:15-7:00",
  "7:00-8:00",
  "8:15-9:00",
  "9:00-10:00",
  "10:00-10:30",
  "11:30-12:00",
  "12:00-13:00",
  "13:15-14:00",
  "14:00-15:00",
  "15:10-16:00",
  "16:00-17:00",
  "17:00-18:00",
] as const;

const SHIFT_2_SLOTS = [
  "18:00-19:00",
  "19:00-20:00",
  "20:15-21:00",
  "21:00-22:00",
  "22:00-22:30",
  "23:30-00:00",
  "00:00-1:00",
  "1:15-2:00",
  "2:00-3:00",
  "3:10-4:00",
  "4:00-5:00",
  "5:00-6:00",
] as const;

const prisma = new PrismaClient();

async function main() {
  const admin = await prisma.user.findUnique({ where: { username: "admin" } });
  if (!admin) throw new Error("admin user missing — run db:seed");

  const dayKey = getProductionDayKey();

  const form = await prisma.form.findFirst({
    where: { name: MANAGEMENT_BOARD_FORM_NAME, status: FormStatus.PUBLISHED },
    select: { id: true },
  });
  if (!form) throw new Error("Management Board form not published — run db:seed");

  const recent = await prisma.formSubmission.findMany({
    where: {
      createdBy: admin.id,
      formVersion: { formId: form.id },
    },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: {
      id: true,
      createdAt: true,
      values: { select: { value: true, field: { select: { label: true } } } },
    },
  });

  const existing = recent.find((s) =>
    isSubmissionForProductionDay(s.values, s.createdAt, dayKey),
  );
  if (existing) {
    console.log(`Board already exists for ${dayKey}: ${existing.id}`);
    return;
  }

  const version = await prisma.formVersion.findFirst({
    where: { formId: form.id },
    orderBy: { versionNumber: "desc" },
    include: { fields: true },
  });
  if (!version) throw new Error("Management Board has no versions");

  const fieldId = (label: string) => {
    const f = version.fields.find((x) => x.label === label);
    if (!f) throw new Error(`Missing field: ${label}`);
    return f.id;
  };

  const values: { fieldId: string; value: string }[] = [
    { fieldId: fieldId(HEADER.date), value: dayKey },
    { fieldId: fieldId(HEADER.lineNo), value: "LINE-01" },
    { fieldId: fieldId(HEADER.process), value: "Assembly" },
    { fieldId: fieldId(HEADER.partName), value: "Test Part" },
    { fieldId: fieldId(HEADER.partNo), value: "TP-001" },
  ];

  for (const slot of [...SHIFT_1_SLOTS, ...SHIFT_2_SLOTS]) {
    values.push(
      { fieldId: fieldId(`${slot} — Plan Quantity`), value: "100" },
      { fieldId: fieldId(`${slot} — Actual Quantity`), value: "0" },
      { fieldId: fieldId(`${slot} — Difference`), value: "-100" },
    );
  }

  const submission = await prisma.formSubmission.create({
    data: {
      formVersionId: version.id,
      status: SubmissionStatus.PENDING,
      createdBy: admin.id,
      updatedBy: admin.id,
      values: { create: values },
    },
  });

  console.log(`Created Management Board for ${dayKey}: ${submission.id}`);
  console.log("  Plan Qty=100, Actual Qty=0 on all slots");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
