import { FieldType, FormStatus, PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const FORM_NAME = "Parts Manufacturing Management Board";

const HOUR_SLOTS = [
  "18:00-19:00",
  "19:00-20:00",
  "20:00-21:00",
  "21:00-22:00",
  "22:00-23:00",
  "23:00-24:00",
  "24:00-1:00",
  "1:00-2:00",
  "2:00-3:00",
  "3:00-4:00",
  "4:00-5:00",
  "5:00-6:00",
];

const SLOT_FIELDS = [
  "Part Name",
  "Part Number",
  "Plan RH Qty",
  "Plan LH Qty",
  "Plan Sum",
  "Actual RH Qty",
  "Actual LH Qty",
  "Actual Sum",
  "Difference RH",
  "Difference LH",
  "Difference Sum",
  "Reason for Delay/Advance",
  "Checked By",
];

const NUMBER_SLOT_FIELDS = new Set([
  "Plan RH Qty",
  "Plan LH Qty",
  "Plan Sum",
  "Actual RH Qty",
  "Actual LH Qty",
  "Actual Sum",
  "Difference RH",
  "Difference LH",
  "Difference Sum",
]);

type FieldDef = {
  label: string;
  fieldType: FieldType;
  isRequired: boolean;
  minValue?: number;
};

const HEADER_FIELDS: FieldDef[] = [
  { label: "Date", fieldType: FieldType.DATE, isRequired: true },
  { label: "Machine No. / Line No.", fieldType: FieldType.TEXT, isRequired: true },
  { label: "Process", fieldType: FieldType.TEXT, isRequired: true },
  { label: "Cycle Time", fieldType: FieldType.TEXT, isRequired: false },
  { label: "Worker Name", fieldType: FieldType.TEXT, isRequired: true },
  { label: "Part Name", fieldType: FieldType.TEXT, isRequired: true },
  { label: "Target Efficiency", fieldType: FieldType.TEXT, isRequired: false },
  { label: "Technician", fieldType: FieldType.TEXT, isRequired: true },
  { label: "Part No.", fieldType: FieldType.TEXT, isRequired: true },
  { label: "Target Defect", fieldType: FieldType.TEXT, isRequired: false },
  { label: "Material Name / Lot No.", fieldType: FieldType.TEXT, isRequired: false },
  { label: "Standard Molding Weight", fieldType: FieldType.TEXT, isRequired: false },
];

function buildSlotFields(): FieldDef[] {
  const fields: FieldDef[] = [];
  for (const slot of HOUR_SLOTS) {
    for (const suffix of SLOT_FIELDS) {
      const isNumber = NUMBER_SLOT_FIELDS.has(suffix);
      fields.push({
        label: `${slot} — ${suffix}`,
        fieldType: isNumber ? FieldType.NUMBER : FieldType.TEXT,
        isRequired: false,
        minValue: isNumber && !suffix.includes("Difference") ? 0 : undefined,
      });
    }
  }
  return fields;
}

const SUMMARY_FIELDS: FieldDef[] = [
  { label: "Start Count", fieldType: FieldType.NUMBER, isRequired: false },
  { label: "End Count", fieldType: FieldType.NUMBER, isRequired: false },
];

const SIGN_OFF_FIELDS: FieldDef[] = [
  { label: "Approved By (Manager)", fieldType: FieldType.TEXT, isRequired: false },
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
      },
    });
  }
  console.log(`  ✓ ${sectionName}: ${fields.length} field(s) created`);
  return startOrder + fields.length;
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

  const form = await prisma.form.create({
    data: {
      name: FORM_NAME,
      description:
        "Hourly production output monitor with plan vs actual tracking and manager sign-off.",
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

  let order = 1;

  try {
    order = await createFields(formVersionId, HEADER_FIELDS, order, "Header Section");
    order = await createFields(formVersionId, buildSlotFields(), order, "Production Output Monitor");
    order = await createFields(formVersionId, SUMMARY_FIELDS, order, "Summary Section");
    order = await createFields(formVersionId, SIGN_OFF_FIELDS, order, "Sign-off Section");
  } catch (error) {
    console.error("\n  Rolling back form due to field creation failure...", error);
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
