import { FieldType, FormStatus, PrismaClient } from "@prisma/client";
import {
  ASSEMBLY_PROCESSES,
  DAY_SUMMARY_FIELD_LABELS,
  DEFECT_CATEGORIES,
  FOURM_ITEMS,
  PARTS_COUNT,
  PCR_ASSEMBLY_FIELD_LABELS,
  PCR_ASSEMBLY_LEGACY_FIELD_LABELS,
  PROCESS_FIELD_SUFFIXES,
  PART_FIELD_SUFFIXES,
  SHIFT_INDICES,
} from "../../src/lib/constants/production-control-record-assembly";

const prisma = new PrismaClient();

const FORM_NAME = "Production Control Record (Assembly)";

const YES_NO_OPTIONS = [
  { value: "Yes", label: "Yes" },
  { value: "No", label: "No" },
];

type FieldDef = {
  label: string;
  fieldType: FieldType;
  isRequired: boolean;
  minValue?: number;
  options?: { value: string; label: string }[];
};

const NUMBER_PROCESS_SUFFIXES = new Set([
  "Number of Workers",
  "Break Time (minutes)",
  "Completed Quantity",
  "Defect Quantity",
  "Total Completed Quantity",
  "Total Defect Quantity",
]);

const HEADER_FIELDS: FieldDef[] = [
  { label: PCR_ASSEMBLY_FIELD_LABELS.moNo, fieldType: FieldType.TEXT, isRequired: false },
  {
    label: PCR_ASSEMBLY_FIELD_LABELS.creationDate,
    fieldType: FieldType.DATE,
    isRequired: false,
  },
  {
    label: PCR_ASSEMBLY_FIELD_LABELS.productionDate,
    fieldType: FieldType.DATE,
    isRequired: true,
  },
  {
    label: PCR_ASSEMBLY_FIELD_LABELS.productionInstruction,
    fieldType: FieldType.TEXTAREA,
    isRequired: false,
  },
  {
    label: PCR_ASSEMBLY_FIELD_LABELS.productionPlanQuantity,
    fieldType: FieldType.NUMBER,
    isRequired: false,
    minValue: 0,
  },
  { label: PCR_ASSEMBLY_FIELD_LABELS.partName, fieldType: FieldType.TEXT, isRequired: true },
  { label: PCR_ASSEMBLY_FIELD_LABELS.partNumber, fieldType: FieldType.TEXT, isRequired: true },
];

function buildProcessFields(): FieldDef[] {
  const fields: FieldDef[] = [];
  for (const process of ASSEMBLY_PROCESSES) {
    for (const suffix of PROCESS_FIELD_SUFFIXES) {
      const isNumber = NUMBER_PROCESS_SUFFIXES.has(suffix);
      fields.push({
        label: `${process} ${suffix}`,
        fieldType: isNumber ? FieldType.NUMBER : FieldType.TEXT,
        isRequired: false,
        minValue: isNumber && !suffix.includes("Total") ? 0 : undefined,
      });
    }
  }
  return fields;
}

function buildDefectCategoryFields(): FieldDef[] {
  const fields: FieldDef[] = [];
  for (const category of DEFECT_CATEGORIES) {
    for (const shift of SHIFT_INDICES) {
      fields.push({
        label: `${category} — Shift ${shift}`,
        fieldType: FieldType.NUMBER,
        isRequired: false,
        minValue: 0,
      });
    }
  }
  return fields;
}

function buildPartFields(): FieldDef[] {
  const fields: FieldDef[] = [];
  for (let n = 1; n <= PARTS_COUNT; n++) {
    for (const suffix of PART_FIELD_SUFFIXES) {
      const isNumber = suffix === "Quantity" || suffix === "Loss Quantity";
      fields.push({
        label: `Part ${n} ${suffix}`,
        fieldType: isNumber ? FieldType.NUMBER : FieldType.TEXT,
        isRequired: false,
        minValue: isNumber ? 0 : undefined,
      });
    }
  }
  return fields;
}

function buildFourMFields(): FieldDef[] {
  const fields: FieldDef[] = [];
  for (const item of FOURM_ITEMS) {
    for (const shift of SHIFT_INDICES) {
      fields.push({
        label: `4M — ${item} — Shift ${shift}`,
        fieldType: FieldType.DROPDOWN,
        isRequired: false,
        options: YES_NO_OPTIONS,
      });
    }
  }
  return fields;
}

const DAY_SUMMARY_FIELDS: FieldDef[] = [
  {
    label: DAY_SUMMARY_FIELD_LABELS.totalCompleted,
    fieldType: FieldType.NUMBER,
    isRequired: false,
    minValue: 0,
  },
  {
    label: DAY_SUMMARY_FIELD_LABELS.totalDefectQuantity,
    fieldType: FieldType.NUMBER,
    isRequired: false,
    minValue: 0,
  },
  {
    label: DAY_SUMMARY_FIELD_LABELS.startTimeDay,
    fieldType: FieldType.TEXT,
    isRequired: false,
  },
  {
    label: DAY_SUMMARY_FIELD_LABELS.endTimeDay,
    fieldType: FieldType.TEXT,
    isRequired: false,
  },
];

const SIGN_OFF_FIELDS: FieldDef[] = [
  {
    label: PCR_ASSEMBLY_FIELD_LABELS.descriptionOfConcessions,
    fieldType: FieldType.DROPDOWN,
    isRequired: true,
    options: YES_NO_OPTIONS,
  },
  {
    label: PCR_ASSEMBLY_FIELD_LABELS.concessionDetails,
    fieldType: FieldType.TEXTAREA,
    isRequired: false,
  },
  {
    label: PCR_ASSEMBLY_FIELD_LABELS.firstArticleContent,
    fieldType: FieldType.TEXTAREA,
    isRequired: false,
  },
  {
    label: PCR_ASSEMBLY_FIELD_LABELS.signOffRemarks,
    fieldType: FieldType.TEXTAREA,
    isRequired: false,
  },
  { label: PCR_ASSEMBLY_FIELD_LABELS.confirmedBy, fieldType: FieldType.TEXT, isRequired: false },
  { label: PCR_ASSEMBLY_FIELD_LABELS.approvedBy, fieldType: FieldType.TEXT, isRequired: false },
  { label: PCR_ASSEMBLY_FIELD_LABELS.issuedBy, fieldType: FieldType.TEXT, isRequired: false },
];

const ALL_FIELDS: FieldDef[] = [
  ...HEADER_FIELDS,
  ...buildProcessFields(),
  ...DAY_SUMMARY_FIELDS,
  ...buildDefectCategoryFields(),
  ...buildPartFields(),
  ...buildFourMFields(),
  ...SIGN_OFF_FIELDS,
];

async function createFields(formVersionId: string, fields: FieldDef[]): Promise<void> {
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i];
    await prisma.formField.create({
      data: {
        formVersionId,
        label: field.label,
        fieldType: field.fieldType,
        order: i + 1,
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
}

async function main() {
  console.log(`Seeding "${FORM_NAME}"...\n`);

  const admin = await prisma.user.findUnique({ where: { username: "admin" } });
  if (!admin) {
    throw new Error('Admin user not found. Run "npm run db:seed" first.');
  }
  console.log(`  ✓ Found admin user: ${admin.fullName}`);

  const existing = await prisma.form.findFirst({
    where: { name: FORM_NAME },
    include: {
      versions: { orderBy: { versionNumber: "desc" }, take: 1 },
    },
  });
  if (existing) {
    const formVersionId = existing.versions[0]?.id;
    if (formVersionId) {
      const legacyLabel = PCR_ASSEMBLY_LEGACY_FIELD_LABELS.firstArticleContent;
      const currentLabel = PCR_ASSEMBLY_FIELD_LABELS.firstArticleContent;
      const legacyField = await prisma.formField.findFirst({
        where: { formVersionId, label: legacyLabel },
      });
      if (legacyField) {
        await prisma.formField.update({
          where: { id: legacyField.id },
          data: { label: currentLabel },
        });
        console.log(`  ✓ Renamed field "${legacyLabel}" → "${currentLabel}"`);
      }
    }
    console.log(`\n  ⚠ Form "${FORM_NAME}" already exists (id: ${existing.id}). Skipping.`);
    return;
  }

  let formId: string | undefined;

  try {
    const form = await prisma.form.create({
      data: {
        name: FORM_NAME,
        department: "Assembly",
        description:
          "Assembly production control record with process results, in-process defects, parts traceability, 4M changes, and sign-off.",
        status: FormStatus.PUBLISHED,
        createdBy: admin.id,
        versions: {
          create: {
            versionNumber: 1,
            publishedAt: new Date(),
          },
        },
      },
      include: { versions: true },
    });
    formId = form.id;
    const formVersionId = form.versions[0]!.id;
    console.log(`  ✓ Form and version 1 created (id: ${formId})`);

    await createFields(formVersionId, ALL_FIELDS);
    console.log(`  ✓ All sections: ${ALL_FIELDS.length} field(s) created`);
  } catch (error) {
    console.error("\n  Rolling back form due to failure...", error);
    if (formId) {
      await prisma.form.delete({ where: { id: formId } }).catch(() => {});
    }
    throw new Error("Seed aborted — form rolled back");
  }

  console.log(`\n✓ "${FORM_NAME}" seeded successfully with ${ALL_FIELDS.length} fields.`);
}

main()
  .catch((error) => {
    console.error("\n✗ Seed failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
