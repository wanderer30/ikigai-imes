/**
 * Compares MySQL vs SQLite Prisma schemas for model/enum parity
 * (ignores provider-specific @db.* attributes and datasource blocks).
 *
 * Usage: pnpm --filter @mes/local schema:check
 */
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const mysqlPath = path.join(root, "prisma", "schema.prisma");
const sqlitePath = path.join(root, "prisma-sqlite", "schema.prisma");

function normalize(schema: string): string {
  return schema
    .replace(/\/\/.*$/gm, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/@db\.\w+(\([^)]*\))?/g, "")
    .replace(/datasource\s+\w+\s*\{[\s\S]*?\}/g, "")
    .replace(/generator\s+\w+\s*\{[\s\S]*?\}/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractNames(schema: string, kind: "model" | "enum"): string[] {
  const re = new RegExp(`^\\s*${kind}\\s+(\\w+)`, "gm");
  const names: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(schema)) !== null) {
    names.push(m[1]);
  }
  return names.sort();
}

const mysql = readFileSync(mysqlPath, "utf8");
const sqlite = readFileSync(sqlitePath, "utf8");

const mysqlModels = extractNames(mysql, "model");
const sqliteModels = extractNames(sqlite, "model");
const mysqlEnums = extractNames(mysql, "enum");
const sqliteEnums = extractNames(sqlite, "enum");

let failed = false;

function diff(label: string, a: string[], b: string[]) {
  const onlyA = a.filter((x) => !b.includes(x));
  const onlyB = b.filter((x) => !a.includes(x));
  if (onlyA.length || onlyB.length) {
    failed = true;
    console.error(`[schema:check] ${label} mismatch`);
    if (onlyA.length) console.error(`  only in MySQL: ${onlyA.join(", ")}`);
    if (onlyB.length) console.error(`  only in SQLite: ${onlyB.join(", ")}`);
  }
}

diff("models", mysqlModels, sqliteModels);
diff("enums", mysqlEnums, sqliteEnums);

const mysqlNorm = normalize(mysql);
const sqliteNorm = normalize(sqlite);
if (mysqlNorm !== sqliteNorm) {
  // Soft warning: attribute/order differences after stripping @db may remain.
  // Model/enum name parity above is the hard gate.
  console.warn(
    "[schema:check] Normalized schema text differs (field attributes/order). Review manually if models were changed.",
  );
}

if (failed) {
  console.error("[schema:check] FAILED — keep prisma/ and prisma-sqlite/ models in sync.");
  process.exit(1);
}

console.log(
  `[schema:check] OK — ${mysqlModels.length} models, ${mysqlEnums.length} enums match between MySQL and SQLite.`,
);
