import { FieldType, FormStatus, PrismaClient } from "@prisma/client";
import {
  FG_ROWS,
  HEADER_FIELD_LABELS,
  IP_ROWS,
  SHIFT_OPTIONS,
} from "../../src/lib/constants/defect-loss-report";

const prisma = new PrismaClient();

const FORM_NAME = "Production Daily Defect Loss Report";

type FieldDef = {
  label: string;
  fieldType: FieldType;
  isRequired: boolean;
  minValue?: number;
  options?: { value: string; label: string }[];
};

const HEADER_FIELDS: FieldDef[] = [
  { label: HEADER_FIELD_LABELS.contractNo, fieldType: FieldType.TEXT, isRequired: false },
  { label: HEADER_FIELD_LABELS.datePrepared, fieldType: FieldType.DATE, isRequired: true },
  { label: HEADER_FIELD_LABELS.partName, fieldType: FieldType.TEXT, isRequired: true },
  { label: HEADER_FIELD_LABELS.model, fieldType: FieldType.TEXT, isRequired: false },
  { label: HEADER_FIELD_LABELS.partNumber, fieldType: FieldType.TEXT, isRequired: true },
  { label: HEADER_FIELD_LABELS.lineNo, fieldType: FieldType.TEXT, isRequired: true },
  { label: HEADER_FIELD_LABELS.productionDate, fieldType: FieldType.DATE, isRequired: true },
  {
    label: HEADER_FIELD_LABELS.shift,
    fieldType: FieldType.DROPDOWN,
    isRequired: true,
    options: [...SHIFT_OPTIONS],
  },
];

function buildFgFields(): FieldDef[] {
  const fields: FieldDef[] = [];
  for (let n = 1; n <= FG_ROWS; n++) {
    fields.push(
      { label: `FG ${n} Defect Code/Name`, fieldType: FieldType.TEXT, isRequired: false },
      { label: `FG ${n} Process Name`, fieldType: FieldType.TEXT, isRequired: false },
      {
        label: `FG ${n} Operator/Inspector In-charge`,
        fieldType: FieldType.TEXT,
        isRequired: false,
      },
      {
        label: `FG ${n} Defect Quantity`,
        fieldType: FieldType.NUMBER,
        isRequired: false,
        minValue: 0,
      },
      { label: `FG ${n} Total`, fieldType: FieldType.NUMBER, isRequired: false },
    );
  }
  fields.push({
    label: HEADER_FIELD_LABELS.fgOverallTotal,
    fieldType: FieldType.NUMBER,
    isRequired: false,
  });
  return fields;
}

function buildIpFields(): FieldDef[] {
  const fields: FieldDef[] = [];
  for (let n = 1; n <= IP_ROWS; n++) {
    fields.push(
      { label: `IP ${n} Defect Code/Name`, fieldType: FieldType.TEXT, isRequired: false },
      { label: `IP ${n} Process Name`, fieldType: FieldType.TEXT, isRequired: false },
      {
        label: `IP ${n} Operator/Inspector In-charge`,
        fieldType: FieldType.TEXT,
        isRequired: false,
      },
      {
        label: `IP ${n} Defect Quantity`,
        fieldType: FieldType.NUMBER,
        isRequired: false,
        minValue: 0,
      },
      { label: `IP ${n} Total`, fieldType: FieldType.NUMBER, isRequired: false },
    );
  }
  fields.push({
    label: HEADER_FIELD_LABELS.ipOverallTotal,
    fieldType: FieldType.NUMBER,
    isRequired: false,
  });
  return fields;
}

const SIGN_OFF_FIELDS: FieldDef[] = [
  { label: HEADER_FIELD_LABELS.preparedBy, fieldType: FieldType.TEXT, isRequired: false },
  { label: HEADER_FIELD_LABELS.preparedByDate, fieldType: FieldType.DATE, isRequired: false },
  { label: HEADER_FIELD_LABELS.checkedBy, fieldType: FieldType.TEXT, isRequired: false },
  { label: HEADER_FIELD_LABELS.checkedByDate, fieldType: FieldType.DATE, isRequired: false },
  {
    label: HEADER_FIELD_LABELS.reportReceivedBy,
    fieldType: FieldType.TEXT,
    isRequired: false,
  },
  {
    label: HEADER_FIELD_LABELS.reportReceivedByDate,
    fieldType: FieldType.DATE,
    isRequired: false,
  },
];

const ALL_FIELDS: FieldDef[] = [
  ...HEADER_FIELDS,
  ...buildFgFields(),
  ...buildIpFields(),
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

  const existing = await prisma.form.findFirst({ where: { name: FORM_NAME } });
  if (existing) {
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
          "Daily defect and loss tracking for finished goods and in-process parts with sign-off.",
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
