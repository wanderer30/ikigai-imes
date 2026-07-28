import { FieldType, FormStatus, PrismaClient } from "@prisma/client";
import {
  HEADER_FIELD_LABELS,
  SHIFT_1_SLOTS,
  SHIFT_2_SLOTS,
  SLOT_FIELDS,
  V2_MARKER_FIELD,
} from "../../src/lib/constants/management-board";

const prisma = new PrismaClient();

const FORM_NAME = "Production Management Board";
const LEGACY_FORM_NAME = "Parts Manufacturing Management Board";
const V2_MARKER = V2_MARKER_FIELD;

const HOT_MELT_OPTIONS = [
  { value: "Yes", label: "Yes" },
  { value: "No", label: "No" },
  { value: "N/A", label: "N/A" },
];

type FieldDef = {
  label: string;
  fieldType: FieldType;
  isRequired: boolean;
  minValue?: number;
  options?: { value: string; label: string }[];
};

const HEADER_FIELDS: FieldDef[] = [
  { label: HEADER_FIELD_LABELS.date, fieldType: FieldType.DATE, isRequired: true },
  { label: HEADER_FIELD_LABELS.lineNo, fieldType: FieldType.TEXT, isRequired: true },
  {
    label: HEADER_FIELD_LABELS.cycleTime,
    fieldType: FieldType.TEXT,
    isRequired: false,
  },
  { label: HEADER_FIELD_LABELS.process, fieldType: FieldType.TEXT, isRequired: true },
  { label: HEADER_FIELD_LABELS.partName, fieldType: FieldType.TEXT, isRequired: true },
  {
    label: HEADER_FIELD_LABELS.targetEfficiency,
    fieldType: FieldType.NUMBER,
    isRequired: false,
  },
  {
    label: HEADER_FIELD_LABELS.workerName1st,
    fieldType: FieldType.TEXT,
    isRequired: false,
  },
  {
    label: HEADER_FIELD_LABELS.workerName2nd,
    fieldType: FieldType.TEXT,
    isRequired: false,
  },
  { label: HEADER_FIELD_LABELS.partNo, fieldType: FieldType.TEXT, isRequired: true },
  {
    label: HEADER_FIELD_LABELS.targetDefect,
    fieldType: FieldType.NUMBER,
    isRequired: false,
  },
  { label: HEADER_FIELD_LABELS.technician, fieldType: FieldType.TEXT, isRequired: false },
  { label: HEADER_FIELD_LABELS.model, fieldType: FieldType.TEXT, isRequired: false },
  {
    label: HEADER_FIELD_LABELS.contractNo,
    fieldType: FieldType.TEXT,
    isRequired: false,
  },
];

const NUMBER_SLOT_FIELDS = new Set([
  "Plan Quantity",
  "Plan Sum",
  "Actual Quantity",
  "Actual Sum",
  "Difference",
  "Difference Sum",
  "Defective Qty",
]);

function buildShiftSlotFields(slots: readonly string[]): FieldDef[] {
  const fields: FieldDef[] = [];
  for (const slot of slots) {
    for (const suffix of SLOT_FIELDS) {
      const isNumber = NUMBER_SLOT_FIELDS.has(suffix);
      const isHotMelt = suffix === "Hot Melt Check/Refill";
      fields.push({
        label: `${slot} — ${suffix}`,
        fieldType: isHotMelt ? FieldType.DROPDOWN : isNumber ? FieldType.NUMBER : FieldType.TEXT,
        isRequired: false,
        minValue:
          isNumber && !suffix.includes("Difference") && suffix !== "Defective Qty"
            ? 0
            : isNumber && suffix === "Defective Qty"
              ? 0
              : undefined,
        options: isHotMelt ? HOT_MELT_OPTIONS : undefined,
      });
    }
  }
  return fields;
}

const SIGN_OFF_FIELDS: FieldDef[] = [
  {
    label: HEADER_FIELD_LABELS.approvedBy,
    fieldType: FieldType.TEXT,
    isRequired: false,
  },
  {
    label: HEADER_FIELD_LABELS.endShiftNotes,
    fieldType: FieldType.TEXTAREA,
    isRequired: false,
  },
];

const ALL_V2_FIELDS: FieldDef[] = [
  ...HEADER_FIELDS,
  ...buildShiftSlotFields(SHIFT_1_SLOTS),
  ...buildShiftSlotFields(SHIFT_2_SLOTS),
  ...SIGN_OFF_FIELDS,
];

async function createFields(
  formVersionId: string,
  fields: FieldDef[],
  startOrder: number,
  sectionName: string,
): Promise<number> {
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i];
    await prisma.formField.create({
      data: {
        formVersionId,
        label: field.label,
        fieldType: field.fieldType,
        order: startOrder + i,
        isRequired: field.isRequired,
        validationRules:
          field.minValue !== undefined
            ? {
                create: {
                  minValue: field.minValue,
                  errorMessage: "Value cannot be negative",
                },
              }
            : undefined,
        options: field.options
          ? {
              create: field.options.map((opt, order) => ({
                value: opt.value,
                label: opt.label,
                order,
              })),
            }
          : undefined,
      },
    });
  }
  console.log(`  ✓ ${sectionName}: ${fields.length} field(s) created`);
  return startOrder + fields.length;
}

async function versionHasV2Schema(formVersionId: string): Promise<boolean> {
  const marker = await prisma.formField.findFirst({
    where: { formVersionId, label: V2_MARKER },
  });
  return marker != null;
}

async function resolveForm(adminId: string) {
  let form = await prisma.form.findFirst({
    where: { name: FORM_NAME },
    include: { versions: { orderBy: { versionNumber: "desc" } } },
  });

  if (!form) {
    const legacy = await prisma.form.findFirst({
      where: { name: LEGACY_FORM_NAME },
      include: { versions: { orderBy: { versionNumber: "desc" } } },
    });
    if (legacy) {
      form = await prisma.form.update({
        where: { id: legacy.id },
        data: {
          name: FORM_NAME,
          department: "Assembly",
          description:
            "Two-shift production output monitor with plan vs actual tracking, defective qty, hot melt checks, and manager sign-off.",
          status: FormStatus.PUBLISHED,
        },
        include: { versions: { orderBy: { versionNumber: "desc" } } },
      });
      console.log(`  ✓ Renamed legacy form to "${FORM_NAME}" (id: ${form.id})`);
    }
  }

  if (!form) {
    form = await prisma.form.create({
      data: {
        name: FORM_NAME,
        department: "Assembly",
        description:
          "Two-shift production output monitor with plan vs actual tracking, defective qty, hot melt checks, and manager sign-off.",
        status: FormStatus.PUBLISHED,
        createdBy: adminId,
        versions: {
          create: {
            versionNumber: 1,
            publishedAt: new Date(),
          },
        },
      },
      include: { versions: { orderBy: { versionNumber: "desc" } } },
    });
    console.log(`  ✓ Form and version 1 created (id: ${form.id})`);
    return { form, targetVersionNumber: 1, isNewForm: true };
  }

  await prisma.form.update({
    where: { id: form.id },
    data: { department: "Assembly", status: FormStatus.PUBLISHED },
  });

  const latest = form.versions[0];
  if (latest && (await versionHasV2Schema(latest.id))) {
    return { form, targetVersionNumber: null, isNewForm: false };
  }

  const nextVersionNumber = latest ? latest.versionNumber + 1 : 1;
  return { form, targetVersionNumber: nextVersionNumber, isNewForm: false };
}

async function main() {
  console.log(`Seeding "${FORM_NAME}"...\n`);

  const admin = await prisma.user.findUnique({ where: { username: "admin" } });
  if (!admin) {
    throw new Error('Admin user not found. Run "npm run db:seed" first.');
  }
  console.log(`  ✓ Found admin user: ${admin.fullName}`);

  const { form, targetVersionNumber, isNewForm } = await resolveForm(admin.id);

  if (targetVersionNumber === null) {
    console.log(`\n  ⚠ "${FORM_NAME}" already has the latest schema. Skipping.`);
    return;
  }

  let formVersionId: string;

  if (isNewForm) {
    formVersionId = form.versions[0]!.id;
  } else {
    const version = await prisma.formVersion.create({
      data: {
        formId: form.id,
        versionNumber: targetVersionNumber,
        publishedAt: new Date(),
      },
    });
    formVersionId = version.id;
    console.log(`  ✓ Form version ${targetVersionNumber} created`);
  }

  try {
    await createFields(formVersionId, ALL_V2_FIELDS, 1, "All sections");
  } catch (error) {
    if (isNewForm) {
      console.error("\n  Rolling back form due to field creation failure...", error);
      await prisma.form.delete({ where: { id: form.id } });
    } else {
      console.error("\n  Rolling back version due to field creation failure...", error);
      await prisma.formVersion.delete({ where: { id: formVersionId } });
    }
    throw new Error("Seed aborted — rolled back");
  }

  console.log(
    `\n✓ "${FORM_NAME}" seeded successfully (version ${targetVersionNumber}, ${ALL_V2_FIELDS.length} fields).`,
  );
  console.log("  Existing submissions on older versions were not modified.");
}

main()
  .catch((error) => {
    console.error("\n✗ Seed failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
