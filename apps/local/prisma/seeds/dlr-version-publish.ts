import type { Prisma } from "@prisma/client";
import type { DefectLossFieldDef } from "./defect-loss-report-fields";

export type DlrSeedTx = Pick<Prisma.TransactionClient, "formVersion" | "formField">;

/** Long enough for ~100 nested field creates on a slow factory PC. */
export const DLR_SEED_TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 120_000 } as const;

export async function createDefectLossFields(
  tx: DlrSeedTx,
  formVersionId: string,
  fields: DefectLossFieldDef[],
): Promise<void> {
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i]!;
    await tx.formField.create({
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

/**
 * Creates the version unpublished, adds every field, and only then sets
 * `publishedAt`. Run inside one transaction so the DLR v2 cutover (anchored to
 * the first published version carrying the v2 marker) never sees a published
 * version without its fields.
 */
export async function createPublishedDlrVersion(
  tx: DlrSeedTx,
  input: { formId: string; versionNumber: number; fields: DefectLossFieldDef[]; publishedAt: Date },
): Promise<{ id: string }> {
  const version = await tx.formVersion.create({
    data: { formId: input.formId, versionNumber: input.versionNumber, publishedAt: null },
  });
  await createDefectLossFields(tx, version.id, input.fields);
  await tx.formVersion.update({
    where: { id: version.id },
    data: { publishedAt: input.publishedAt },
  });
  return { id: version.id };
}
