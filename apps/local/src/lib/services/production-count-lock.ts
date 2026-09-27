/**
 * Serialize concurrent production-count writes on the ACTIVE Management Board.
 *
 * MySQL: SELECT … FOR UPDATE (row lock, existing dev/Docker behavior).
 * SQLite: no FOR UPDATE — Prisma $transaction begins DEFERRED, so a SELECT
 * does not take a write lock. A no-op UPDATE upgrades to a reserved lock
 * before Actual is read, so a second writer waits instead of lost-update.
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
