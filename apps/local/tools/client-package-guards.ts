/**
 * Packaging gates for the Windows client package (build-exe.ts).
 * Kept free of side effects so unit tests can cover rejection paths.
 */
import {
  existsSync,
  readdirSync,
  statSync,
  type Dirent,
} from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

export const REQUIRED_NODE_MAJOR = 22;

/** Portable runtime downloaded into the client package (must stay on major 22). */
export const PACKAGED_NODE_VERSION = "22.20.0";

const EXACT_EXCLUDE = new Set([
  "node_modules",
  ".next",
  ".git",
  "dist-client",
  "client packages",
  "licensing",
  // Dev/machine log trees must never enter the isolated build or ship in packages.
  // Runtime still creates <install>/logs via the logger + launcher (MES_DATA_DIR).
  "logs",
]);

/**
 * Top-level names under apps/local that must not be copied into the isolated
 * build tree. `.env.example` is allowed; all other `.env*` files are excluded.
 */
export function shouldExcludePackagingTopLevel(name: string): boolean {
  if (!name) return false;
  if (EXACT_EXCLUDE.has(name)) return true;
  if (name === ".env.example") return false;
  if (name === ".env" || name.startsWith(".env.")) return true;
  return false;
}

/** Relative package paths that must not ship (pre-existing / traced log trees). */
export function isPackagedLogArtifactPath(relativePath: string): boolean {
  const normalized = relativePath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized) return false;
  const lower = normalized.toLowerCase();
  if (lower === "logs" || lower.startsWith("logs/")) return true;
  if (lower === "app/logs" || lower.startsWith("app/logs/")) return true;
  if (/\.log$/i.test(path.posix.basename(normalized))) return true;
  return false;
}

/**
 * Walk a package output directory for shipped log dirs/files.
 * Skips node_modules and .git. Reports paths only — never file contents.
 */
export function findPackagedLogArtifacts(
  packageRoot: string,
  maxFiles = 50,
): string[] {
  const found: string[] = [];

  function walk(dir: string): void {
    if (found.length >= maxFiles) return;
    let entries: Dirent[];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (found.length >= maxFiles) return;
      const abs = path.join(dir, entry.name);
      const rel = path.relative(packageRoot, abs);
      if (entry.isDirectory()) {
        if (entry.name === "node_modules" || entry.name === ".git") continue;
        if (isPackagedLogArtifactPath(rel)) {
          found.push(rel);
          continue;
        }
        walk(abs);
        continue;
      }
      if (entry.isFile() && isPackagedLogArtifactPath(rel)) {
        found.push(rel);
      }
    }
  }

  if (existsSync(packageRoot) && statSync(packageRoot).isDirectory()) {
    walk(packageRoot);
  }
  return found;
}

export function assertNoPackagedLogFiles(packageRoot: string): void {
  const hits = findPackagedLogArtifacts(packageRoot);
  if (hits.length === 0) return;
  const sample = hits.slice(0, 10).join(", ");
  throw new Error(
    `Client package contains log files or log directories that must not ship: ${sample}` +
      (hits.length > 10 ? ` (+${hits.length - 10} more)` : "") +
      ". Packaging must exclude app/logs and pre-existing *.log files; runtime creates logs under <install>/logs.",
  );
}

export function assertBuilderNodeMajor(
  version: string = process.versions.node,
  requiredMajor: number = REQUIRED_NODE_MAJOR,
): void {
  const major = Number.parseInt(String(version).split(".")[0] ?? "", 10);
  if (!Number.isFinite(major) || major !== requiredMajor) {
    throw new Error(
      `Client packaging requires Node.js ${requiredMajor}.x (builder reports v${version}). ` +
        `Install Node ${requiredMajor} LTS (see apps/local/.nvmrc) and re-run.`,
    );
  }
}

export function parseNodeMajor(versionOutput: string): number | null {
  const match = String(versionOutput).trim().match(/v?(\d+)\./);
  if (!match) return null;
  return Number.parseInt(match[1]!, 10);
}

/** Narrow exec injectables for tests; default `execFileSync` still satisfies this. */
export type PackagedNodeExecFile = (
  file: string,
  args: readonly string[],
  options: { encoding: "utf8"; windowsHide: boolean },
) => string;

/**
 * Run `node.exe -p process.versions.node` (or --version) and require major 22.
 * Never logs private key material — only paths/versions.
 */
export function assertPackagedNodeRuntime(
  nodeExePath: string,
  requiredMajor: number = REQUIRED_NODE_MAJOR,
  execFile: PackagedNodeExecFile = execFileSync,
): string {
  if (!existsSync(nodeExePath)) {
    throw new Error(
      `Packaged Node runtime missing: ${nodeExePath}. Packaging cannot continue.`,
    );
  }

  let raw: string;
  try {
    raw = execFile(nodeExePath, ["-p", "process.versions.node"], {
      encoding: "utf8",
      windowsHide: true,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Packaged Node runtime is invalid or failed to start (${nodeExePath}): ${message}`,
    );
  }

  const major = parseNodeMajor(raw);
  if (major !== requiredMajor) {
    throw new Error(
      `Packaged node-runtime/node.exe must be Node.js ${requiredMajor}.x; got ${String(raw).trim() || "(empty)"}`,
    );
  }
  return String(raw).trim();
}

const FORBIDDEN_NAME =
  /(^|[/\\])(signing-key|private[_-]?key|id_rsa)([^/\\]*)?$/i;
const FORBIDDEN_EXT = /\.pem$/i;

/** True when a relative path looks like a private signing material file. */
export function isForbiddenPrivateKeyPath(relativePath: string): boolean {
  const normalized = relativePath.replace(/\\/g, "/");
  const base = path.posix.basename(normalized);
  // Public verification material is shipped as license-public-key.txt — allow.
  if (/license-public-key/i.test(base)) return false;
  if (FORBIDDEN_EXT.test(base)) return true;
  if (FORBIDDEN_NAME.test(normalized)) return true;
  return false;
}

/**
 * True when a path is a license unit-test fixture that must never ship
 * (__fixtures__ trees, test-*.pem, test-private-key*).
 * Production `license-public-key*` remains allowed by {@link isForbiddenPrivateKeyPath}.
 */
export function isLicenseTestFixturePath(relativePath: string): boolean {
  const normalized = relativePath.replace(/\\/g, "/");
  const lower = normalized.toLowerCase();
  const base = path.posix.basename(normalized);
  if (/(^|\/)__fixtures__(\/|$)/i.test(normalized)) return true;
  if (/^test-private-key(\.|$)/i.test(base)) return true;
  if (/^test-public-key(\.|$)/i.test(base)) return true;
  if (/^test-.*\.pem$/i.test(base)) return true;
  if (lower.includes("test-only") && /\.pem$/i.test(base)) return true;
  return false;
}

/**
 * Walk a package for license test fixtures / test PEMs.
 * Skips node_modules and .git. Reports paths only.
 */
export function findLicenseTestFixtureFiles(
  packageRoot: string,
  maxFiles = 50,
): string[] {
  const found: string[] = [];

  function walk(dir: string): void {
    if (found.length >= maxFiles) return;
    let entries: Dirent[];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (found.length >= maxFiles) return;
      const abs = path.join(dir, entry.name);
      const rel = path.relative(packageRoot, abs);
      if (entry.isDirectory()) {
        if (entry.name === "node_modules" || entry.name === ".git") continue;
        if (isLicenseTestFixturePath(rel)) {
          found.push(rel);
          continue;
        }
        walk(abs);
        continue;
      }
      if (entry.isFile() && isLicenseTestFixturePath(rel)) {
        found.push(rel);
      }
    }
  }

  if (existsSync(packageRoot) && statSync(packageRoot).isDirectory()) {
    walk(packageRoot);
  }
  return found;
}

export function assertNoLicenseTestFixturesInPackage(packageRoot: string): void {
  const hits = findLicenseTestFixtureFiles(packageRoot);
  if (hits.length === 0) return;
  const sample = hits.slice(0, 10).join(", ");
  throw new Error(
    `Client package contains license test fixtures that must not ship: ${sample}` +
      (hits.length > 10 ? ` (+${hits.length - 10} more)` : "") +
      ". Keep test keys under src/lib/license/__fixtures__ only.",
  );
}

/**
 * Walk a package output directory and return relative paths that must not ship.
 * Reports paths only — never file contents.
 */
export function findForbiddenPrivateKeyFiles(
  packageRoot: string,
  maxFiles = 50,
): string[] {
  const found: string[] = [];

  function walk(dir: string): void {
    if (found.length >= maxFiles) return;
    let entries: Dirent[];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (found.length >= maxFiles) return;
      const abs = path.join(dir, entry.name);
      const rel = path.relative(packageRoot, abs);
      if (entry.isDirectory()) {
        if (entry.name === "node_modules" || entry.name === ".git") continue;
        walk(abs);
        continue;
      }
      if (entry.isFile() && isForbiddenPrivateKeyPath(rel)) {
        found.push(rel);
      }
    }
  }

  if (existsSync(packageRoot) && statSync(packageRoot).isDirectory()) {
    walk(packageRoot);
  }
  return found;
}

export function assertNoPrivateKeysInPackage(packageRoot: string): void {
  const hits = findForbiddenPrivateKeyFiles(packageRoot);
  if (hits.length === 0) return;
  const sample = hits.slice(0, 10).join(", ");
  throw new Error(
    `Client package contains forbidden private key material (paths only): ${sample}` +
      (hits.length > 10 ? ` (+${hits.length - 10} more)` : "") +
      ". Remove these files and ensure licensing/private is never copied.",
  );
}

export function findEnvFilesInPackage(
  packageRoot: string,
  maxFiles = 50,
): string[] {
  const found: string[] = [];

  function walk(dir: string): void {
    if (found.length >= maxFiles) return;
    let entries: Dirent[];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (found.length >= maxFiles) return;
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "node_modules" || entry.name === ".git") continue;
        walk(abs);
        continue;
      }
      if (
        entry.isFile() &&
        (entry.name === ".env" || entry.name.startsWith(".env.")) &&
        entry.name !== ".env.example"
      ) {
        found.push(path.relative(packageRoot, abs));
      }
    }
  }

  if (existsSync(packageRoot) && statSync(packageRoot).isDirectory()) {
    walk(packageRoot);
  }
  return found;
}

export function assertNoEnvFilesInPackage(packageRoot: string): void {
  const hits = findEnvFilesInPackage(packageRoot);
  if (hits.length === 0) return;
  throw new Error(
    `Client package contains excluded environment files: ${hits.slice(0, 10).join(", ")}. ` +
      "Packaging must not ship .env* secrets.",
  );
}

export const CLIENT_PACKAGE_LOCK_FILENAME = "client-package-package-lock.json";

export function packagedNodeDistName(
  version: string = PACKAGED_NODE_VERSION,
): string {
  return `node-v${version}-win-x64`;
}

export function packagedNodeZipUrl(
  version: string = PACKAGED_NODE_VERSION,
): string {
  return `https://nodejs.org/dist/v${version}/${packagedNodeDistName(version)}.zip`;
}
