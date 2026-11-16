import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import { describe, it } from "node:test";
import {
  addMigrationUnderTest,
  createDisposableDatabase,
  migrationDrift,
  type AnyPrismaClient,
  type DisposableDatabase,
  type Provider,
} from "./disposable-db";
import { createFixtures } from "./fixtures";

const INDEX_NAME = "FormSubmission_idempotencyKey_key";

async function withDatabase(
  provider: Provider,
  options: { withoutLatest?: boolean },
  fn: (db: DisposableDatabase) => Promise<void>,
): Promise<void> {
  const db = await createDisposableDatabase(provider, options);
  try {
    await fn(db);
  } catch (error) {
    await db.cleanup().catch((cleanupError: unknown) => {
      throw new AggregateError([error, cleanupError], "Test failed, and so did database cleanup");
    });
    throw error;
  }
  await db.cleanup();
}

async function assertColumnAndIndex(provider: Provider, client: AnyPrismaClient): Promise<void> {
  if (provider === "sqlite") {
    const columns = (await client.$queryRawUnsafe("PRAGMA table_info('FormSubmission')")) as Array<{
      name: string;
      notnull: number | bigint;
    }>;
    const column = columns.find((c) => c.name === "idempotencyKey");
    assert.ok(column, "idempotencyKey column exists");
    assert.equal(Number(column.notnull), 0, "idempotencyKey is nullable");

    const indexes = (await client.$queryRawUnsafe("PRAGMA index_list('FormSubmission')")) as Array<{
      name: string;
      unique: number | bigint;
    }>;
    const index = indexes.find((i) => i.name === INDEX_NAME);
    assert.ok(index, "unique index exists");
    assert.equal(Number(index.unique), 1);
    const indexColumns = (await client.$queryRawUnsafe(`PRAGMA index_info('${INDEX_NAME}')`)) as Array<{
      name: string;
    }>;
    assert.deepEqual(
      indexColumns.map((c) => c.name),
      ["idempotencyKey"],
    );
    return;
  }

  const columns = (await client.$queryRawUnsafe(
    "SELECT IS_NULLABLE AS nullable FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'FormSubmission' AND COLUMN_NAME = 'idempotencyKey'",
  )) as Array<{ nullable: string }>;
  assert.equal(columns[0]?.nullable, "YES");
  const stats = (await client.$queryRawUnsafe(
    `SELECT NON_UNIQUE AS nonUnique, COLUMN_NAME AS columnName FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'FormSubmission' AND INDEX_NAME = '${INDEX_NAME}'`,
  )) as Array<{ nonUnique: number | bigint; columnName: string }>;
  assert.equal(stats.length, 1);
  assert.equal(Number(stats[0]!.nonUnique), 0);
  assert.equal(stats[0]!.columnName, "idempotencyKey");
}

/** Pre-upgrade rows inserted with SQL only (the generated client already expects the new column). */
async function insertPreUpgradeRows(client: AnyPrismaClient) {
  const now = new Date("2026-09-30T08:00:00Z");
  const ids = {
    user: randomUUID(),
    form: randomUUID(),
    version: randomUUID(),
    field: randomUUID(),
    submissions: [randomUUID(), randomUUID(), randomUUID()],
  };
  await client.$executeRawUnsafe(
    "INSERT INTO `User` (`id`, `fullName`, `username`, `passwordHash`, `role`, `status`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ids.user, "Upgrade User", "upgrade-user", "not-a-real-hash", "STANDARD_USER", "ACTIVE", now, now,
  );
  await client.$executeRawUnsafe(
    "INSERT INTO `Form` (`id`, `name`, `department`, `status`, `createdBy`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ids.form, "Upgrade Form", "Assembly", "PUBLISHED", ids.user, now, now,
  );
  await client.$executeRawUnsafe(
    "INSERT INTO `FormVersion` (`id`, `formId`, `versionNumber`, `publishedAt`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, ?, ?)",
    ids.version, ids.form, 1, now, now, now,
  );
  await client.$executeRawUnsafe(
    "INSERT INTO `FormField` (`id`, `formVersionId`, `label`, `fieldType`, `order`, `isRequired`, `columnSpan`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ids.field, ids.version, "Date", "TEXT", 1, false, 1, now, now,
  );
  for (const [index, id] of ids.submissions.entries()) {
    await client.$executeRawUnsafe(
      "INSERT INTO `FormSubmission` (`id`, `formVersionId`, `status`, `productionDayKey`, `productionLineKey`, `createdBy`, `updatedBy`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      id, ids.version, "PENDING", `2026-09-2${index}`, index === 0 ? null : String(index), ids.user, ids.user, now, now,
    );
    await client.$executeRawUnsafe(
      "INSERT INTO `SubmissionValue` (`id`, `submissionId`, `fieldId`, `value`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, ?, ?)",
      randomUUID(), id, ids.field, `value-${index}`, now, now,
    );
  }
  return ids;
}

function isP2002(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: string }).code === "P2002";
}

export function defineMigrationSuite(provider: Provider): void {
  describe(`idempotencyKey migration (${provider})`, () => {
    it("fresh install: all migrations deploy; nullable column and unique index exist", async () => {
      await withDatabase(provider, {}, async (db) => {
        await assertColumnAndIndex(provider, db.client());
      });
    });

    it("upgrade path: existing rows and values are intact and keys are NULL", async () => {
      await withDatabase(provider, { withoutLatest: true }, async (db) => {
        const ids = await insertPreUpgradeRows(db.client());
        await db.client().$disconnect();

        addMigrationUnderTest(provider, db.dir);
        db.deploy();

        const client = db.newClient();
        const rows = (await client.$queryRawUnsafe(
          "SELECT `id`, `idempotencyKey`, `productionDayKey`, `productionLineKey` FROM `FormSubmission` ORDER BY `productionDayKey`",
        )) as Array<{ id: string; idempotencyKey: string | null; productionDayKey: string; productionLineKey: string | null }>;
        assert.deepEqual(
          rows.map((r) => r.id),
          ids.submissions,
        );
        assert.ok(rows.every((r) => r.idempotencyKey === null));
        assert.deepEqual(
          rows.map((r) => r.productionLineKey),
          [null, "1", "2"],
        );
        const values = (await client.$queryRawUnsafe(
          "SELECT `value` FROM `SubmissionValue` ORDER BY `value`",
        )) as Array<{ value: string }>;
        assert.deepEqual(
          values.map((v) => v.value),
          ["value-0", "value-1", "value-2"],
        );
        await assertColumnAndIndex(provider, client);
      });
    });

    it("harness: a failing test still deletes its database and keeps its own error", async () => {
      let dir = "";
      const failure = new Error("deliberate failure inside the test body");
      await assert.rejects(
        withDatabase(provider, {}, async (db) => {
          dir = db.dir;
          await db.client().$queryRawUnsafe("SELECT 1");
          await migrationDrift(db);
          throw failure;
        }),
        (error) => error === failure,
      );
      assert.ok(dir, "the test body ran");
      assert.equal(fs.existsSync(dir), false, "database directory removed");
    });

    it("drift check: migrations match the schema", async () => {
      await withDatabase(provider, {}, async (db) => {
        const { drift, output } = await migrationDrift(db);
        assert.equal(drift, false, output);
      });
    });

    it("unique behavior: many NULLs, one row per non-null key across forms", async () => {
      await withDatabase(provider, {}, async (db) => {
        const client = db.client();
        const fixtures = await createFixtures(client);
        const create = (formVersionId: string, idempotencyKey: string | null) =>
          client.formSubmission.create({
            data: {
              formVersionId,
              idempotencyKey,
              createdBy: fixtures.users.userA.id,
              updatedBy: fixtures.users.userA.id,
            },
          });

        await create(fixtures.dlrV1.id, null);
        await create(fixtures.dlrV1.id, null);
        await create(fixtures.pcrVersion.id, null);
        const keyed = await create(fixtures.dlrV2!.id, "dlr:unique-test");

        await assert.rejects(create(fixtures.dlrV2!.id, "dlr:unique-test"), isP2002);
        await assert.rejects(create(fixtures.pcrVersion.id, "dlr:unique-test"), isP2002);

        const other = await create(fixtures.dlrV2!.id, null);
        await assert.rejects(
          client.formSubmission.update({ where: { id: other.id }, data: { idempotencyKey: "dlr:unique-test" } }),
          isP2002,
        );
        const stored = await client.formSubmission.findUnique({ where: { idempotencyKey: "dlr:unique-test" } });
        assert.equal(stored?.id, keyed.id);
      });
    });
  });
}
