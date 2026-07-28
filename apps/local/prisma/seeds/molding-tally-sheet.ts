import { FieldType, FormStatus, PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const FORM_NAME = "Molding Tally Sheet";

type FieldDef = {
  label: string;
  fieldType: FieldType;
  isRequired: boolean;
  minValue?: number;
};

const HEADER_FIELDS: FieldDef[] = [
  { label: "Date & Shift", fieldType: FieldType.TEXT, isRequired: true },
  { label: "L.D. No.", fieldType: FieldType.TEXT, isRequired: false },
  { label: "Machine No.", fieldType: FieldType.TEXT, isRequired: true },
  { label: "Model Name", fieldType: FieldType.TEXT, isRequired: true },
  { label: "Part Number", fieldType: FieldType.TEXT, isRequired: true },
  { label: "Part Name", fieldType: FieldType.TEXT, isRequired: true },
  { label: "Start Time", fieldType: FieldType.TEXT, isRequired: true },
  { label: "End Time", fieldType: FieldType.TEXT, isRequired: true },
  { label: "Machine Start Count", fieldType: FieldType.NUMBER, isRequired: false },
  { label: "Machine End Count", fieldType: FieldType.NUMBER, isRequired: false },
  { label: "Total Good Parts (PCS)", fieldType: FieldType.NUMBER, isRequired: true },
];

const DEFECT_FIELDS: FieldDef[] = [
  { label: "Colorless Dots", fieldType: FieldType.NUMBER, isRequired: false, minValue: 0 },
  { label: "Same Color Dots", fieldType: FieldType.NUMBER, isRequired: false, minValue: 0 },
  { label: "Burn Marks", fieldType: FieldType.NUMBER, isRequired: false, minValue: 0 },
  { label: "Silver Streaks", fieldType: FieldType.NUMBER, isRequired: false, minValue: 0 },
  { label: "Scratches", fieldType: FieldType.NUMBER, isRequired: false, minValue: 0 },
  { label: "Crack", fieldType: FieldType.NUMBER, isRequired: false, minValue: 0 },
  { label: "Dirty Parts", fieldType: FieldType.NUMBER, isRequired: false, minValue: 0 },
  { label: "Flow Lines", fieldType: FieldType.NUMBER, isRequired: false, minValue: 0 },
  { label: "Short Shots", fieldType: FieldType.NUMBER, isRequired: false, minValue: 0 },
  { label: "Burr", fieldType: FieldType.NUMBER, isRequired: false, minValue: 0 },
  { label: "Weld", fieldType: FieldType.NUMBER, isRequired: false, minValue: 0 },
  { label: "Operator/Self-Damage (Dirt)", fieldType: FieldType.NUMBER, isRequired: false, minValue: 0 },
  { label: "Wavy Surface", fieldType: FieldType.NUMBER, isRequired: false, minValue: 0 },
  { label: "Bubbles", fieldType: FieldType.NUMBER, isRequired: false, minValue: 0 },
  { label: "Thread", fieldType: FieldType.NUMBER, isRequired: false, minValue: 0 },
  { label: "Moist/Grease", fieldType: FieldType.NUMBER, isRequired: false, minValue: 0 },
  { label: "Parting Line (Crack)", fieldType: FieldType.NUMBER, isRequired: false, minValue: 0 },
  { label: "Foreign Material", fieldType: FieldType.NUMBER, isRequired: false, minValue: 0 },
  { label: "Lens Gate", fieldType: FieldType.NUMBER, isRequired: false, minValue: 0 },
  { label: "Flashing", fieldType: FieldType.NUMBER, isRequired: false, minValue: 0 },
  { label: "Black Dots", fieldType: FieldType.NUMBER, isRequired: false, minValue: 0 },
  { label: "White Marks", fieldType: FieldType.NUMBER, isRequired: false, minValue: 0 },
  { label: "Others 1", fieldType: FieldType.NUMBER, isRequired: false, minValue: 0 },
  { label: "Others 2", fieldType: FieldType.NUMBER, isRequired: false, minValue: 0 },
  { label: "Others 3", fieldType: FieldType.NUMBER, isRequired: false, minValue: 0 },
];

const TOTALS_FIELDS: FieldDef[] = [
  { label: "Total No Good Parts (PCS)", fieldType: FieldType.NUMBER, isRequired: true },
  { label: "Total Parts Produced (PCS)", fieldType: FieldType.NUMBER, isRequired: true },
  { label: "Total Start-Up Rejects (PCS)", fieldType: FieldType.NUMBER, isRequired: false },
];

const SIGN_OFF_FIELDS: FieldDef[] = [
  { label: "Operator Name", fieldType: FieldType.TEXT, isRequired: true },
  { label: "Checked By (Technician)", fieldType: FieldType.TEXT, isRequired: true },
  {
    label: "Approved By (Plant Manufacturing/Section Manager/Group Head)",
    fieldType: FieldType.TEXT,
    isRequired: false,
  },
];

const WASTAGE_FIELDS: FieldDef[] = [
  { label: "Total Purge (kg)", fieldType: FieldType.NUMBER, isRequired: false },
];

const ADDITIONAL_FIELDS: FieldDef[] = [
  { label: "Additional Remarks", fieldType: FieldType.TEXTAREA, isRequired: false },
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
        description: "In-process molding production tally sheet with defect tracking and sign-off.",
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

  let order = 1;

  try {
    order = await createFields(formVersionId, HEADER_FIELDS, order, "Header Section");
    order = await createFields(formVersionId, DEFECT_FIELDS, order, "Defects Section");
    order = await createFields(formVersionId, TOTALS_FIELDS, order, "Totals Section");
    order = await createFields(formVersionId, SIGN_OFF_FIELDS, order, "Sign-off Section");
    order = await createFields(formVersionId, WASTAGE_FIELDS, order, "Wastage Details");
    order = await createFields(formVersionId, ADDITIONAL_FIELDS, order, "Additional");
  } catch {
    console.error("\n  Rolling back form due to field creation failure...");
    await prisma.form.delete({ where: { id: formId } });
    throw new Error("Seed aborted — form rolled back");
  }

  console.log(`\n✓ "${FORM_NAME}" seeded successfully with ${order - 1} fields.`);
}

main()
  .catch((error) => {
    console.error("\n✗ Seed failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
