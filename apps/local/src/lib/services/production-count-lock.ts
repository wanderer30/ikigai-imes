/**
 * Serialize writes to one Management Board row: Pi production counts, PMB
 * edits (per-field merge) and DLR defect projections all take this lock
 * before reading the values they update.
 *
 * MySQL: SELECT … FOR UPDATE row lock, held until the transaction ends.
 * SQLite: there is no FOR UPDATE; Prisma already opens interactive
 * transactions with BEGIN IMMEDIATE, so writers are serialized for the whole
 * database. The no-op UPDATE keeps the same call shape and also takes the
 * write lock if a transaction was started some other way.
 */

export type ProductionCountLockClient = {
  $executeRaw: (
    query: TemplateStringsArray,
    ...values: unknown[]
  ) => Promise<unknown>;
};

export function isSqliteDatabaseUrl(
  databaseUrl: string | undefined | null,
): boolean {
  if (!databaseUrl) return false;
  const value = databaseUrl.trim().toLowerCase();
  return value.startsWith("file:") || value.startsWith("sqlite:");
}

export async function lockActiveBoardRow(
  tx: ProductionCountLockClient,
  submissionId: string,
  databaseUrl: string | undefined | null = process.env.DATABASE_URL,
): Promise<void> {
  if (isSqliteDatabaseUrl(databaseUrl)) {
    await tx.$executeRaw`
      UPDATE FormSubmission SET updatedAt = updatedAt WHERE id = ${submissionId}
    `;
    return;
  }

  await tx.$executeRaw`
    SELECT id FROM FormSubmission WHERE id = ${submissionId} FOR UPDATE
  `;
}
