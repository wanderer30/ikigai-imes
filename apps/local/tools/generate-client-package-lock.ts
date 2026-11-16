/**
 * Generates tools/client-package-package-lock.json for reproducible client packs.
 *
 * Must run under Node.js 22.x (same major as packaging). Rewrites deps the same
 * way build-exe.ts does, then runs `npm install` once in an isolated copy and
 * copies package-lock.json to tools/client-package-package-lock.json.
 *
 * Usage (from apps/local, on Node 22):
 *   pnpm exec tsx tools/generate-client-package-lock.ts
 */
import { execSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  CLIENT_PACKAGE_LOCK_FILENAME,
  REQUIRED_NODE_MAJOR,
  assertBuilderNodeMajor,
  shouldExcludePackagingTopLevel,
} from "./client-package-guards";

const root = path.resolve(__dirname, "..");
const repoRoot = path.resolve(root, "../..");

assertBuilderNodeMajor();

const workDir = path.join(
  os.tmpdir(),
  `mes-client-package-lock-${process.pid}`,
);
const srcCopyDir = path.join(workDir, "src-copy");

console.log(`Preparing isolated tree at ${srcCopyDir}...`);
rmSync(workDir, { recursive: true, force: true });
mkdirSync(srcCopyDir, { recursive: true });

cpSync(root, srcCopyDir, {
  recursive: true,
  filter: (source) => {
    const rel = path.relative(root, source);
    if (!rel) return true;
    const topLevel = rel.split(path.sep)[0] ?? "";
    return !shouldExcludePackagingTopLevel(topLevel);
  },
});

const vendorDir = path.join(srcCopyDir, "vendor");
mkdirSync(vendorDir, { recursive: true });
for (const name of ["shared", "store"] as const) {
  const from = path.join(repoRoot, "packages", name);
  if (!existsSync(from)) {
    throw new Error(`Missing workspace package: ${from}`);
  }
  cpSync(from, path.join(vendorDir, name), {
    recursive: true,
    filter: (source) => {
      const base = path.basename(source);
      return base !== "node_modules" && base !== ".turbo" && base !== "dist";
    },
  });
}

const storePkgPath = path.join(vendorDir, "store", "package.json");
const storePkg = JSON.parse(readFileSync(storePkgPath, "utf8")) as {
  dependencies?: Record<string, string>;
};
if (storePkg.dependencies?.["@mes/shared"] === "workspace:*") {
  storePkg.dependencies["@mes/shared"] = "file:../shared";
  writeFileSync(storePkgPath, `${JSON.stringify(storePkg, null, 2)}\n`);
}

const localPkgPath = path.join(srcCopyDir, "package.json");
const localPkg = JSON.parse(readFileSync(localPkgPath, "utf8")) as {
  dependencies?: Record<string, string>;
};
localPkg.dependencies = {
  ...localPkg.dependencies,
  "@mes/shared": "file:./vendor/shared",
  "@mes/store": "file:./vendor/store",
};
writeFileSync(localPkgPath, `${JSON.stringify(localPkg, null, 2)}\n`);

console.log("Running npm install to produce package-lock.json...");
execSync("npm install --package-lock-only", {
  cwd: srcCopyDir,
  stdio: "inherit",
});

const lockDest = path.join(srcCopyDir, "package-lock.json");
if (!existsSync(lockDest)) {
  // Some npm versions need a full install to emit the lock with file: deps.
  console.log("package-lock.json missing after --package-lock-only; running npm install...");
  execSync("npm install", { cwd: srcCopyDir, stdio: "inherit" });
}
if (!existsSync(lockDest)) {
  throw new Error("npm did not produce package-lock.json");
}

const outPath = path.join(root, "tools", CLIENT_PACKAGE_LOCK_FILENAME);
cpSync(lockDest, outPath);
console.log(`\nWrote ${outPath}`);
console.log(
  `Commit this file. Client packaging requires it and runs npm ci only (Node ${REQUIRED_NODE_MAJOR}.x).`,
);

rmSync(workDir, { recursive: true, force: true });
