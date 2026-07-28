import { FieldType, FormStatus, PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const FORM_NAME = "Parts Manufacturing Control Record (Molding)";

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

const HEADER_FIELDS: FieldDef[] = [
  { label: "M.O. No.", fieldType: FieldType.TEXT, isRequired: false },
  { label: "Production Date", fieldType: FieldType.DATE, isRequired: true },
  { label: "Production Instruction", fieldType: FieldType.TEXTAREA, isRequired: false },
  { label: "Date Prepared", fieldType: FieldType.DATE, isRequired: false },
  { label: "Production Quantity", fieldType: FieldType.NUMBER, isRequired: false },
  { label: "Part Name", fieldType: FieldType.TEXT, isRequired: true },
  { label: "Part Number", fieldType: FieldType.TEXT, isRequired: true },
  { label: "Production Planner", fieldType: FieldType.TEXT, isRequired: false },
  { label: "Supervisor", fieldType: FieldType.TEXT, isRequired: false },
];

const SHIFT_SUFFIXES = [
  "Production Operator",
  "Technician",
  "Start Time",
  "End Time",
  "Setup Time (min)",
  "Loss Time (min)",
  "Break Time (min)",
  "Shots Count",
  "OK Quantity",
  "Defect Quantity",
  "Molding Temp Start (°C)",
  "Molding Temp End (°C)",
  "Standard Molding Temp (°C)",
] as const;

const NUMBER_SHIFT_SUFFIXES = new Set([
  "Setup Time (min)",
  "Loss Time (min)",
  "Break Time (min)",
  "Shots Count",
  "OK Quantity",
  "Defect Quantity",
  "Molding Temp Start (°C)",
  "Molding Temp End (°C)",
  "Standard Molding Temp (°C)",
]);

function buildShiftFields(shiftNumber: 1 | 2 | 3): FieldDef[] {
  return SHIFT_SUFFIXES.map((suffix) => ({
    label: `Shift ${shiftNumber} — ${suffix}`,
    fieldType: NUMBER_SHIFT_SUFFIXES.has(suffix) ? FieldType.NUMBER : FieldType.TEXT,
    isRequired: false,
    minValue: NUMBER_SHIFT_SUFFIXES.has(suffix) ? 0 : undefined,
  }));
}

const MATERIAL_SUFFIXES = [
  "Material Name",
  "Start Lot No.",
  "End Lot No.",
  "Molding Weight (g)",
  "Standard Molding Weight (g)",
] as const;

function buildMaterialFields(materialNumber: 1 | 2 | 3): FieldDef[] {
  return MATERIAL_SUFFIXES.map((suffix) => ({
    label: `Material ${materialNumber} — ${suffix}`,
    fieldType: suffix.includes("Weight") ? FieldType.NUMBER : FieldType.TEXT,
    isRequired: false,
    minValue: suffix.includes("Weight") ? 0 : undefined,
  }));
}

const FOURM_ITEMS = ["Man", "Machine", "Method", "Material"] as const;

function buildFourMFields(): FieldDef[] {
  const fields: FieldDef[] = [];
  for (const item of FOURM_ITEMS) {
    for (const shift of [1, 2, 3] as const) {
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

const FOOTER_FIELDS: FieldDef[] = [
  {
    label: "Description of Concessions",
    fieldType: FieldType.DROPDOWN,
    isRequired: true,
    options: YES_NO_OPTIONS,
  },
  { label: "Concession Details", fieldType: FieldType.TEXTAREA, isRequired: false },
  {
    label: "First Article Content (when 4M Change)",
    fieldType: FieldType.DROPDOWN,
    isRequired: false,
    options: YES_NO_OPTIONS,
  },
  { label: "Confirmed By (Supervisor)", fieldType: FieldType.TEXT, isRequired: false },
  { label: "Approved By (Manager)", fieldType: FieldType.TEXT, isRequired: false },
];

const ALL_FIELDS: FieldDef[] = [
  ...HEADER_FIELDS,
  ...buildShiftFields(1),
  ...buildShiftFields(2),
  ...buildShiftFields(3),
  ...buildMaterialFields(1),
  ...buildMaterialFields(2),
  ...buildMaterialFields(3),
  ...buildFourMFields(),
  ...FOOTER_FIELDS,
];

async function createFields(
  formVersionId: string,
  fields: FieldDef[],
  startOrder: number,
  sectionName: string,
): Promise<number> {
  try {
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
  } catch (error) {
    console.error(`  ✗ ${sectionName} failed:`, error);
    throw error;
  }
}

async function main() {
  console.log(`Seeding "${FORM_NAME}"...\n`);

  const admin = await prisma.user.findUnique({ where: { username: "admin" } });
  if (!admin) {
    throw new Error('Admin user not found. Run "npm run db:seed" first.');
  }
  console.log(`  ✓ Found admin user: ${admin.fullName}`);

  const existing = await prisma.form.findFirst({ where: { name: FORM_NAME } });
  if (existing) {
    console.log(`\n  ⚠ Form "${FORM_NAME}" already exists (id: ${existing.id}). Skipping.`);
    return;
  }

  let formId: string;
  let formVersionId: string;

  try {
    const form = await prisma.form.create({
      data: {
        name: FORM_NAME,
        department: "Molding",
        description:
          "Parts manufacturing control record for molding production with shift results, traceability, and 4M change tracking.",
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
    formVersionId = form.versions[0].id;
    console.log(`  ✓ Form and version 1 created (form id: ${formId})`);
  } catch (error) {
    console.error("  ✗ Failed to create form record:", error);
    throw error;
  }

  try {
    await createFields(formVersionId, ALL_FIELDS, 1, "All sections");
  } catch {
    console.error("\n  Rolling back form due to field creation failure...");
    await prisma.form.delete({ where: { id: formId } });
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
