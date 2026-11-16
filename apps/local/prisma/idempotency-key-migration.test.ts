import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const MIGRATION = "20261001000000_add_submission_idempotency_key";
const root = process.cwd();

function read(relative: string): string {
  return readFileSync(path.join(root, relative), "utf8");
}

function migrationDirs(relative: string): string[] {
  const full = path.join(root, relative);
  return readdirSync(full)
    .filter((name) => statSync(path.join(full, name)).isDirectory())
    .sort();
}

function statements(sql: string): string[] {
  return sql
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n")
    .split(";")
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

describe("idempotencyKey migration SQL", () => {
  it("MySQL adds a nullable column and a unique index, nothing else", () => {
    const sql = statements(read(`prisma/migrations/${MIGRATION}/migration.sql`));
    assert.deepEqual(sql, [
      "ALTER TABLE `FormSubmission` ADD COLUMN `idempotencyKey` VARCHAR(191) NULL",
      "CREATE UNIQUE INDEX `FormSubmission_idempotencyKey_key` ON `FormSubmission`(`idempotencyKey`)",
    ]);
  });

  it("SQLite adds a nullable column and a unique index, nothing else", () => {
    const sql = statements(read(`prisma-sqlite/migrations/${MIGRATION}/migration.sql`));
    assert.deepEqual(sql, [
      'ALTER TABLE "FormSubmission" ADD COLUMN "idempotencyKey" TEXT',
      'CREATE UNIQUE INDEX "FormSubmission_idempotencyKey_key" ON "FormSubmission"("idempotencyKey")',
    ]);
  });

  it("both schemas declare the optional unique column", () => {
    for (const schema of ["prisma/schema.prisma", "prisma-sqlite/schema.prisma"]) {
      assert.match(read(schema), /idempotencyKey\s+String\?\s+@unique/, schema);
    }
  });

  it("the migration sorts after every existing migration", () => {
    for (const dir of ["prisma/migrations", "prisma-sqlite/migrations"]) {
      assert.equal(migrationDirs(dir).at(-1), MIGRATION, dir);
    }
  });
});
