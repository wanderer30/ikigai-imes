import { FormStatus, PrismaClient } from "@prisma/client";
import { DLR_V2_MARKER_FIELD } from "../../src/lib/constants/defect-loss-report";
import { buildDefectLossReportV2Fields } from "./defect-loss-report-fields";
import { DLR_SEED_TRANSACTION_OPTIONS, createPublishedDlrVersion } from "./dlr-version-publish";

const prisma = new PrismaClient();

const FORM_NAME = "Production Daily Defect Loss Report";

const ALL_V2_FIELDS = buildDefectLossReportV2Fields();

async function versionHasV2Schema(formVersionId: string): Promise<boolean> {
  const marker = await prisma.formField.findFirst({
    where: { formVersionId, label: DLR_V2_MARKER_FIELD },
  });
  return marker != null;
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
    include: { versions: { orderBy: { versionNumber: "desc" } } },
  });

  if (!existing) {
    try {
      const formId = await prisma.$transaction(async (tx) => {
        const form = await tx.form.create({
          data: {
            name: FORM_NAME,
            department: "Assembly",
            description:
              "Daily defect and loss tracking for finished goods and in-process parts with sign-off.",
            status: FormStatus.PUBLISHED,
            createdBy: admin.id,
          },
        });
        await createPublishedDlrVersion(tx, {
          formId: form.id,
          versionNumber: 1,
          fields: ALL_V2_FIELDS,
          publishedAt: new Date(),
        });
        return form.id;
      }, DLR_SEED_TRANSACTION_OPTIONS);
      console.log(`  ✓ Form and version 1 created (id: ${formId})`);
      console.log(`  ✓ All sections: ${ALL_V2_FIELDS.length} field(s) created`);
    } catch (error) {
      console.error("\n  Form creation rolled back due to failure...", error);
      throw new Error("Seed aborted — form rolled back");
    }

    console.log(`\n✓ "${FORM_NAME}" seeded successfully with ${ALL_V2_FIELDS.length} fields.`);
    return;
  }

  const latest = existing.versions[0];
  if (latest && (await versionHasV2Schema(latest.id))) {
    console.log(`\n  ⚠ "${FORM_NAME}" already has the latest schema. Skipping.`);
    return;
  }

  const nextVersionNumber = latest ? latest.versionNumber + 1 : 1;
  try {
    await prisma.$transaction(
      (tx) =>
        createPublishedDlrVersion(tx, {
          formId: existing.id,
          versionNumber: nextVersionNumber,
          fields: ALL_V2_FIELDS,
          publishedAt: new Date(),
        }),
      DLR_SEED_TRANSACTION_OPTIONS,
    );
  } catch (error) {
    console.error("\n  Version creation rolled back due to failure...", error);
    throw new Error("Seed aborted — rolled back");
  }
  console.log(`  ✓ Form version ${nextVersionNumber} created and published`);

  console.log(
    `\n✓ "${FORM_NAME}" upgraded to version ${nextVersionNumber} (${ALL_V2_FIELDS.length} fields).`,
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
