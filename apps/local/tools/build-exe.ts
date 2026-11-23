/**
 * Builds the no-Docker client package: launcher.exe + portable Node runtime +
 * compiled Next.js standalone app (SQLite-backed), with no application
 * source code included.
 *
 * Runs an isolated build in a temp directory (a fresh copy of the repo,
 * excluding node_modules/.next/.git) so that:
 *   - the SQLite Prisma client generated here never touches your dev
 *     node_modules (which stays MySQL-generated for `pnpm dev`)
 *   - the final output only contains compiled JS, never .ts files
 *
 * Workspace packages (@mes/shared, @mes/store) are copied into
 * vendor/ and rewritten to file: deps so the isolated copy can `npm ci`
 * using the committed tools/client-package-package-lock.json (required).
 * Usage:
 *   npx tsx tools/build-exe.ts --client "Acme Manufacturing" [--expires 2027-07-07] [--drive D]
 *
 * --drive picks which drive absorbs the several GB of scratch space needed
 * (dependency install + build cache) — defaults to C. Point it at a drive
 * with more free space to avoid filling up C: mid-build (this has crashed
 * machines that were low on disk space).
 *
 * No license is issued here (the client's machine fingerprint isn't known
 * yet). --expires just records your intended expiry in client-info.txt so
 * you don't have to remember/re-decide it later when you do have their
 * fingerprint and run tools/create-license.bat.
 *
 * Output: apps/local/client packages/<client name>/ (drive C) or
 *   <drive>:\digital-paperwork-build\client packages\<client name>\
 *   launcher.exe          (client's only entry point — first run + every run after)
 *   node-runtime/node.exe (portable Node 22.x — version asserted at pack time)
 *   app/  (compiled server + prisma migrations, no .ts files)
 *   licenses/license-public-key.txt   (baked in at package time)
 *   licenses/license-key.txt          (client drops their key in here)
 *   licenses/license.json             (created on activation)
 *   config/app-config.json            (launcher runtime config, e.g. hostname slug)
 *   tools/fingerprint.bat
 *   client-info.txt
 *   README.txt
 *
 * This is the PRODUCTION SQLite client package. Do not confuse it with
 * tools/demo-launcher (MySQL + pnpm dev) or apps/demo.
 */
import { execSync } from "node:child_process";
import * as esbuild from "esbuild";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import os from "node:os";
import { ensureStandaloneInstrumentation } from "./ensure-standalone-instrumentation";
import {
  CLIENT_PACKAGE_LOCK_FILENAME,
  PACKAGED_NODE_VERSION,
  REQUIRED_NODE_MAJOR,
  assertBuilderNodeMajor,
  assertNoEnvFilesInPackage,
  assertNoLicenseTestFixturesInPackage,
  assertNoPackagedLogFiles,
  assertNoPrivateKeysInPackage,
  assertPackagedNodeRuntime,
  packagedNodeDistName,
  packagedNodeZipUrl,
  shouldExcludePackagingTopLevel,
} from "./client-package-guards";
import {
  assertProductionLicenseKeyPair,
  extractPublicKeyPemFromModuleSource,
  spkiSha256,
} from "./license-key-pairing";

function parseArgs(argv: string[]): Record<string, string> {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) {
      args[argv[i].slice(2)] = argv[i + 1];
      i++;
    }
  }
  return args;
}

const root = path.resolve(__dirname, "..");
/** Monorepo root (apps/local → apps → repo). Needed to vendor @mes/* packages. */
const repoRoot = path.resolve(root, "../..");
const args = parseArgs(process.argv.slice(2));
const { client, expires, drive } = args;

if (!client) {
  console.error('Usage: npx tsx tools/build-exe.ts --client "Name" [--expires YYYY-MM-DD] [--drive C]');
  process.exit(1);
}

if (expires && Number.isNaN(Date.parse(expires))) {
  console.error(`--expires "${expires}" is not a valid date. Use YYYY-MM-DD.`);
  process.exit(1);
}

const driveLetter = (drive ?? "C").trim().replace(/:$/, "").toUpperCase();
if (!/^[A-Z]$/.test(driveLetter)) {
  console.error(`--drive "${drive}" is not a valid drive letter.`);
  process.exit(1);
}
const buildDriveRoot = `${driveLetter}:\\`;
if (!existsSync(buildDriveRoot)) {
  console.error(`Drive ${driveLetter}: does not exist.`);
  process.exit(1);
}

async function main(client: string, expires: string | undefined) {
const slug = client.toLowerCase().replace(/[^a-z0-9]+/g, "-");

assertBuilderNodeMajor();

console.log("Running schema:check (MySQL ↔ SQLite model parity)...");
execSync("npx tsx tools/check-schema-parity.ts", {
  cwd: root,
  stdio: "inherit",
});

// Scratch space (dependency install + build cache) needs several GB —
// let the user pick which drive absorbs that churn to avoid filling up C:.
// Nested one level under the drive root (not directly at e.g. "D:\...") —
// Windows/PowerShell blocks deleting folders that sit right at a drive
// root as a protected-path safety rail, which breaks cleanup between runs.
const buildDriveWorkDir = path.join(buildDriveRoot, "digital-paperwork-build");
const buildRoot = path.join(buildDriveWorkDir, "digital-paperwork-build-exe");
const srcCopyDir = path.join(buildRoot, "src-copy");
const outDir =
  driveLetter === "C"
    ? path.join(root, "client packages", client)
    : path.join(buildDriveWorkDir, "client packages", client);

console.log("Preparing isolated build copy (keeps your dev environment untouched)...");
rmSync(srcCopyDir, { recursive: true, force: true });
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

// This app lives in a pnpm workspace (@mes/shared, @mes/store). The
// isolated copy is not a workspace, so rewrite those deps to local folders
// and install via npm using tools/client-package-package-lock.json when present.
console.log("Vendoring workspace packages into the isolated copy...");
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

// Vendored workspace packages are TypeScript sources for Next transpile only —
// don't typecheck them as part of this app (they're owned by packages/*).
const tsconfigPath = path.join(srcCopyDir, "tsconfig.json");
const tsconfig = JSON.parse(readFileSync(tsconfigPath, "utf8")) as {
  exclude?: string[];
};
tsconfig.exclude = Array.from(
  new Set([...(tsconfig.exclude ?? []), "node_modules", "vendor"])
);
writeFileSync(tsconfigPath, `${JSON.stringify(tsconfig, null, 2)}\n`);

const lockSource = path.join(root, "tools", CLIENT_PACKAGE_LOCK_FILENAME);
const lockDest = path.join(srcCopyDir, "package-lock.json");
if (!existsSync(lockSource)) {
  throw new Error(
    `Missing required ${path.join("tools", CLIENT_PACKAGE_LOCK_FILENAME)}. ` +
      `Generate it on Node.js ${REQUIRED_NODE_MAJOR}.x with:\n` +
      `  pnpm --filter @mes/local exec tsx tools/generate-client-package-lock.ts\n` +
      `Then commit that file. Packaging uses npm ci only (no npm install fallback).`,
  );
}
console.log(
  `Installing dependencies with npm ci (${CLIENT_PACKAGE_LOCK_FILENAME})...`,
);
cpSync(lockSource, lockDest);
execSync("npm ci", { cwd: srcCopyDir, stdio: "inherit" });

console.log("Generating SQLite Prisma client (overrides MySQL client in this copy only)...");
execSync("npx prisma generate --schema prisma-sqlite/schema.prisma", {
  cwd: srcCopyDir,
  stdio: "inherit",
});

// Typecheck as a separate pass before the memory-heavy webpack build. This
// doesn't skip Next's own build-time typecheck (kept on for full safety) —
// it just fails fast on type errors before spending time/memory on a build
// attempt that was always going to fail anyway.
console.log("Type-checking...");
execSync("npx tsc --noEmit", { cwd: srcCopyDir, stdio: "inherit" });

// Prisma client is SQLite for the package; create a throwaway DB so Next
// prerender can query without picking up a MySQL DATABASE_URL from the host.
const buildSqliteUrl = "file:./data/build.sqlite";
mkdirSync(path.join(srcCopyDir, "data"), { recursive: true });
const sqliteBuildEnv = {
  ...process.env,
  DATABASE_URL: buildSqliteUrl,
  // Auth.js may read this at build time; runtime launcher sets its own env.
  AUTH_SECRET:
    process.env.AUTH_SECRET ?? "mes-digital-forms-build-placeholder-secret",
};

console.log("Applying SQLite migrations for the build-time database...");
execSync("npx prisma migrate deploy --schema prisma-sqlite/schema.prisma", {
  cwd: srcCopyDir,
  stdio: "inherit",
  env: sqliteBuildEnv,
});

console.log("Building Next.js production app...");
execSync("npx next build", {
  cwd: srcCopyDir,
  stdio: "inherit",
  env: {
    ...sqliteBuildEnv,
    // Cap Node's heap so an OOM surfaces as a catchable error instead of
    // exhausting system memory and freezing/crashing the host.
    NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --max-old-space-size=6144`.trim(),
  },
});

console.log("Ensuring standalone includes instrumentation.js (mDNS bootstrap)...");
ensureStandaloneInstrumentation({
  nextDir: path.join(srcCopyDir, ".next"),
  standaloneDir: path.join(srcCopyDir, ".next", "standalone"),
});

console.log("Compiling seed scripts to plain CommonJS...");
const seedOutDir = path.join(srcCopyDir, ".next", "standalone", "prisma-seed-build");
mkdirSync(seedOutDir, { recursive: true });

/** Base users/roles + Assembly paper forms + Pi Device (visible Fill Forms department). */
const SEED_SCRIPTS = [
  { entry: path.join(srcCopyDir, "prisma", "seed.ts"), out: "seed.cjs" },
  {
    entry: path.join(srcCopyDir, "prisma", "seeds", "management-board.ts"),
    out: "seed-management-board.cjs",
  },
  {
    entry: path.join(
      srcCopyDir,
      "prisma",
      "seeds",
      "production-daily-defect-loss-report.ts",
    ),
    out: "seed-defect-loss.cjs",
  },
  {
    entry: path.join(
      srcCopyDir,
      "prisma",
      "seeds",
      "production-control-record-assembly.ts",
    ),
    out: "seed-pcr-assembly.cjs",
  },
  {
    entry: path.join(srcCopyDir, "prisma", "seeds", "seed-device.ts"),
    out: "seed-devices.cjs",
  },
] as const;

for (const script of SEED_SCRIPTS) {
  await esbuild.build({
    entryPoints: [script.entry],
    bundle: true,
    platform: "node",
    format: "cjs",
    packages: "external",
    outfile: path.join(seedOutDir, script.out),
  });
}

console.log("Assembling app/ output (compiled files only, no source)...");
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const appDir = path.join(outDir, "app");
mkdirSync(appDir, { recursive: true });

cpSync(path.join(srcCopyDir, ".next", "standalone"), appDir, { recursive: true });
cpSync(path.join(srcCopyDir, ".next", "static"), path.join(appDir, ".next", "static"), {
  recursive: true,
});
cpSync(path.join(srcCopyDir, "public"), path.join(appDir, "public"), { recursive: true });
rmSync(path.join(appDir, "prisma-seed-build"), { recursive: true, force: true });
// Next file tracing can pull a cwd `logs/` into standalone → app/logs. Never ship
// machine logs; runtime writes to <install>/logs via MES_DATA_DIR (not app/logs).
rmSync(path.join(appDir, "logs"), { recursive: true, force: true });
rmSync(path.join(outDir, "logs"), { recursive: true, force: true });

// Bundle only what's needed to run migrations: the schema + migrations dir.
// No source .ts anywhere here — schema.prisma is a declarative config file,
// not application source.
const prismaOutDir = path.join(appDir, "prisma");
mkdirSync(prismaOutDir, { recursive: true });
cpSync(path.join(srcCopyDir, "prisma-sqlite", "schema.prisma"), path.join(prismaOutDir, "schema.prisma"));
cpSync(path.join(srcCopyDir, "prisma-sqlite", "migrations"), path.join(prismaOutDir, "migrations"), {
  recursive: true,
});
for (const script of SEED_SCRIPTS) {
  cpSync(path.join(seedOutDir, script.out), path.join(prismaOutDir, script.out));
}

// Standalone's package.json may still list file:./vendor/@mes/* from the
// isolated build. Those are already compiled into Next chunks — leave them
// in the package and Windows copy fails on broken junctions. Strip them
// before installing the Prisma CLI.
const appPkgPath = path.join(appDir, "package.json");
if (existsSync(appPkgPath)) {
  const appPkg = JSON.parse(readFileSync(appPkgPath, "utf8")) as {
    dependencies?: Record<string, string>;
    scripts?: Record<string, string>;
  };
  for (const name of ["@mes/shared", "@mes/store"]) {
    delete appPkg.dependencies?.[name];
  }
  if (appPkg.scripts?.postinstall) delete appPkg.scripts.postinstall;
  writeFileSync(appPkgPath, `${JSON.stringify(appPkg, null, 2)}\n`);
}
rmSync(path.join(appDir, "vendor"), { recursive: true, force: true });
rmSync(path.join(appDir, "node_modules", "@mes"), { recursive: true, force: true });

// Prisma CLI is needed at runtime for `migrate deploy`. Copying only
// node_modules/prisma + @prisma is incomplete (missing deps like `effect`).
// Install a full Prisma CLI tree into the standalone app folder instead.
console.log("Installing Prisma CLI (with dependencies) into app/...");
const prismaPkg = JSON.parse(
  readFileSync(path.join(srcCopyDir, "node_modules", "prisma", "package.json"), "utf8")
) as { version: string };
execSync(
  `npm install prisma@${prismaPkg.version} --omit=dev --no-audit --no-fund`,
  { cwd: appDir, stdio: "inherit" }
);

// npm may recreate empty vendor links — drop them again so USB/Wi‑Fi copy works.
rmSync(path.join(appDir, "vendor"), { recursive: true, force: true });
rmSync(path.join(appDir, "node_modules", "@mes"), { recursive: true, force: true });

console.log(
  `Downloading portable Node.js runtime v${PACKAGED_NODE_VERSION} (pinned; not builder process.version)...`,
);
const nodeRuntimeDir = path.join(outDir, "node-runtime");
mkdirSync(nodeRuntimeDir, { recursive: true });
const nodeDistName = packagedNodeDistName(PACKAGED_NODE_VERSION);
const nodeZipUrl = packagedNodeZipUrl(PACKAGED_NODE_VERSION);
const tmpZipPath = path.join(os.tmpdir(), `${nodeDistName}.zip`);

function isUsableZip(filePath: string): boolean {
  if (!existsSync(filePath)) return false;
  try {
    const { size } = statSync(filePath);
    // Official win-x64 zips are tens of MB; a reset connection often leaves a stub.
    return size > 1_000_000;
  } catch {
    return false;
  }
}

if (!isUsableZip(tmpZipPath)) {
  try {
    rmSync(tmpZipPath, { force: true });
  } catch {
    // ignore missing/locked stub
  }
  console.log(`Fetching ${nodeZipUrl}`);
  execSync(
    `curl -L --retry 8 --retry-delay 3 --retry-all-errors --connect-timeout 30 --fail -o "${tmpZipPath}" "${nodeZipUrl}"`,
    { stdio: "inherit" },
  );
  if (!isUsableZip(tmpZipPath)) {
    throw new Error(
      `Downloaded Node runtime looks incomplete: ${tmpZipPath}. Check the network and re-run the package build.`,
    );
  }
} else {
  console.log(`Using cached runtime zip: ${tmpZipPath}`);
}
execSync(
  `powershell -NoProfile -Command "Expand-Archive -Path '${tmpZipPath}' -DestinationPath '${nodeRuntimeDir}' -Force"`,
  { stdio: "inherit" }
);
const packagedNodeExe = path.join(nodeRuntimeDir, "node.exe");
cpSync(path.join(nodeRuntimeDir, nodeDistName, "node.exe"), packagedNodeExe);
rmSync(path.join(nodeRuntimeDir, nodeDistName), { recursive: true, force: true });

const packagedNodeVersion = assertPackagedNodeRuntime(packagedNodeExe);
console.log(`Packaged node-runtime/node.exe OK (v${packagedNodeVersion.replace(/^v/, "")})`);

console.log("Building launcher.exe (license prompt + process launcher)...");
execSync(
  `npx pkg "${path.join(root, "tools", "launcher.js")}" --targets node22-win-x64 --output "${path.join(outDir, "launcher.exe")}"`,
  { stdio: "inherit" }
);

console.log("Verifying production signing key pairs with embedded public key...");
const pairing = assertProductionLicenseKeyPair(root);
console.log(`License keypair OK (SPKI SHA-256 ${pairing.spkiSha256.slice(0, 12)}…)`);

console.log("Embedding license public key (safe to ship — verification only)...");
const publicKeyModule = readFileSync(
  path.join(root, "src", "lib", "license-public-key.ts"),
  "utf8"
);
const embeddedPublicPem = extractPublicKeyPemFromModuleSource(publicKeyModule);
if (spkiSha256(embeddedPublicPem) !== pairing.spkiSha256) {
  throw new Error(
    "Internal error: embedded public key SPKI does not match pairing check result.",
  );
}
const licensesDir = path.join(outDir, "licenses");
mkdirSync(licensesDir, { recursive: true });
writeFileSync(path.join(licensesDir, "license-public-key.txt"), embeddedPublicPem);

const toolsDir = path.join(outDir, "tools");
mkdirSync(toolsDir, { recursive: true });
cpSync(path.join(root, "tools", "fingerprint.bat"), path.join(toolsDir, "fingerprint.bat"));
cpSync(path.join(root, "tools", "backup-mes.bat"), path.join(toolsDir, "backup-mes.bat"));
cpSync(path.join(root, "tools", "restore-mes.bat"), path.join(toolsDir, "restore-mes.bat"));
cpSync(
  path.join(root, "tools", "mes-sqlite-maintenance.cjs"),
  path.join(toolsDir, "mes-sqlite-maintenance.cjs"),
);
const packageDocsDir = path.join(outDir, "docs");
mkdirSync(packageDocsDir, { recursive: true });
cpSync(
  path.join(root, "docs", "BACKUP_RESTORE.md"),
  path.join(packageDocsDir, "BACKUP_RESTORE.md"),
);

writeFileSync(
  path.join(outDir, "README.txt"),
  [
    `Deployment package for: ${client}`,
    "",
    "No Docker or separate database install required.",
    "",
    "First-time setup:",
    "  1. Double-click tools\\fingerprint.bat and send the printed value to your vendor.",
    "  2. Your vendor sends back a license key (a long text string) or a",
    "     license-key.txt file.",
    "  3. Save it as license-key.txt (plain text, no formatting) inside the",
    "     \"licenses\" folder next to launcher.exe.",
    "  4. (Optional) To have the app open at a friendly address —",
    `     http://${slug}:3000 — instead of localhost:3000, right-click`,
    "     launcher.exe and choose \"Run as administrator\" this first time",
    "     only. If you skip this, everything still works, just at",
    "     localhost:3000 instead.",
    "  5. Double-click launcher.exe (or run as administrator per step 4).",
    "     It reads the key from licenses\\license-key.txt automatically —",
    "     this only happens once.",
    "  6. Wait for 'Starting application server...' — your browser will open",
    "     automatically once the app is ready.",
    "",
    "Every subsequent time: just double-click launcher.exe again — it starts the",
    "app and opens it in your browser automatically. Keep the console window open",
    "while using the app; closing it stops the app.",
    "",
    "Tablets / phones on the same Wi-Fi:",
    "  Easiest: on the PC browser, scan the QR code on the login screen (or",
    "  click the QR icon in the top bar after signing in). You can also use the",
    "  address printed in the launcher console (http://192.168.x.x:3000).",
    "  The tablet must be on the same Wi-Fi / network as this PC, and",
    "  launcher.exe must stay open. If Windows Firewall asks to allow access",
    "  the first time, choose Allow (TCP port 3000).",
    "",
    "Raspberry Pi on the same LAN:",
    "  This app advertises itself as mDNS service _ikigai-mes._tcp.",
    "  The launcher console prints MES_INSTANCE. The Pi should browse that",
    "  service (or set MES_URL=http://<this-pc-lan-ip>:3000 as a manual override).",
    "  First launch writes data\\pi-device-token.txt — copy that plaintext token",
    "  onto the Pi (deviceCode PI-LINE-01). SQLite stores only a hash, never the token.",
    "  Windows Firewall must also allow UDP 5353 (mDNS). Wi-Fi \"client isolation\"",
    "  / AP isolation will block the Pi from reaching this PC.",
    "",
    "This app only runs on the machine it was licensed for. Moving these files to",
    "another computer will make the app refuse to start — contact your vendor for",
    "a new license if you're migrating to new hardware.",
    "",
    "SQLite backup / restore (this package only — not SQL Server):",
    "  Stop MES first (close the launcher console). Then use:",
    "    tools\\backup-mes.bat   — copy data to a folder OUTSIDE this install",
    "    tools\\restore-mes.bat  — restore from a verified MES-backup-... folder",
    "  Full procedure: docs\\BACKUP_RESTORE.md",
    "  Restoring onto a different PC may need license reactivation and Pi setup.",
    "",
    "Support / troubleshooting:",
    "  If something goes wrong, send your vendor the entire \"logs\" folder next",
    "  to launcher.exe. It contains:",
    "    logs\\app.log       — application events",
    "    logs\\error.log     — warnings and errors only",
    "    logs\\launcher.log  — startup, migrate, seed, license",
    "  Include the approximate time of the problem when you contact support.",
    "  Do not send backup folders that contain secrets or tokens unless asked.",
    "",
  ].join("\n")
);

// Read by launcher.js at runtime to pick a friendly local hostname
// (e.g. http://crunchy-manufacturing:3000) instead of localhost. Kept as a
// separate small JSON file rather than baked into launcher.exe itself,
// since pkg-compiled binaries are per-build and this keeps launcher.js
// fully generic/reusable across clients. Lives in config/ (not app/, which
// is wiped and regenerated from .next/standalone every build, and not
// licenses/, which is licensing-specific) — a home for launcher-owned
// runtime settings that isn't either of those.
const configDir = path.join(outDir, "config");
mkdirSync(configDir, { recursive: true });
writeFileSync(
  path.join(configDir, "app-config.json"),
  JSON.stringify({ hostnameSlug: slug }, null, 2)
);

writeFileSync(
  path.join(outDir, "client-info.txt"),
  [
    `client=${client}`,
    `slug=${slug}`,
    `intendedExpiry=${expires ?? "(not set — pass --expires when building to record one)"}`,
    `packagedAt=${new Date().toISOString()}`,
    "",
    "No license has been issued yet. Once the client sends their machine",
    "fingerprint (from tools\\fingerprint.bat), run tools\\create-license.bat",
    "using the client name and intended expiry above.",
    "",
  ].join("\n")
);

console.log(
  "Verifying package output (no .env* secrets, no private keys, no packaged logs, no license test fixtures)...",
);
assertNoEnvFilesInPackage(outDir);
assertNoPrivateKeysInPackage(outDir);
assertNoPackagedLogFiles(outDir);
assertNoLicenseTestFixturesInPackage(outDir);

console.log(`\nClient package ready: ${outDir}`);
console.log(
  "PRODUCTION SQLite client package — compiled JS, portable Node 22, launcher.exe. " +
    "Do not ship tools/demo-launcher or apps/demo instead of this folder.",
);
if (expires) {
  console.log(`Intended expiry (${expires}) recorded in client-info.txt for when you issue the license.`);
}
}

main(client, expires).catch((err) => {
  console.error(err);
  process.exit(1);
});
