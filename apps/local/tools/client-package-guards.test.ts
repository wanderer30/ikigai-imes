import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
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
  findEnvFilesInPackage,
  findForbiddenPrivateKeyFiles,
  findLicenseTestFixtureFiles,
  findPackagedLogArtifacts,
  isForbiddenPrivateKeyPath,
  isLicenseTestFixturePath,
  isPackagedLogArtifactPath,
  parseNodeMajor,
  shouldExcludePackagingTopLevel,
} from "./client-package-guards";

const tempDirs: string[] = [];

after(() => {
  for (const dir of tempDirs) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
});

function tempDir(prefix: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

describe("shouldExcludePackagingTopLevel", () => {
  it("excludes secrets and build artifacts but keeps .env.example", () => {
    assert.equal(shouldExcludePackagingTopLevel("licensing"), true);
    assert.equal(shouldExcludePackagingTopLevel("node_modules"), true);
    assert.equal(shouldExcludePackagingTopLevel("logs"), true);
    assert.equal(shouldExcludePackagingTopLevel(".env"), true);
    assert.equal(shouldExcludePackagingTopLevel(".env.local"), true);
    assert.equal(shouldExcludePackagingTopLevel(".env.production"), true);
    assert.equal(shouldExcludePackagingTopLevel(".env.production.local"), true);
    assert.equal(shouldExcludePackagingTopLevel(".env.example"), false);
    assert.equal(shouldExcludePackagingTopLevel("src"), false);
    assert.equal(shouldExcludePackagingTopLevel("client packages"), true);
  });
});

describe("Node major gates", () => {
  it("accepts builder Node 22 and rejects other majors", () => {
    assert.doesNotThrow(() => assertBuilderNodeMajor("22.20.0"));
    assert.throws(() => assertBuilderNodeMajor("26.8.1"), /requires Node.js 22/);
    assert.throws(() => assertBuilderNodeMajor("20.11.0"), /requires Node.js 22/);
  });

  it("parses packaged node version output", () => {
    assert.equal(parseNodeMajor("v22.20.0"), 22);
    assert.equal(parseNodeMajor("22.20.0"), 22);
    assert.equal(parseNodeMajor("bogus"), null);
  });

  it("asserts packaged node.exe major via injected exec", () => {
    const dir = tempDir("mes-node-exe-");
    const exe = path.join(dir, "node.exe");
    writeFileSync(exe, "placeholder");

    const version = assertPackagedNodeRuntime(exe, REQUIRED_NODE_MAJOR, () => "22.20.0\n");
    assert.equal(version, "22.20.0");

    assert.throws(
      () =>
        assertPackagedNodeRuntime(exe, REQUIRED_NODE_MAJOR, () => "26.8.1\n"),
      /must be Node.js 22/,
    );

    assert.throws(
      () => assertPackagedNodeRuntime(path.join(dir, "missing.exe")),
      /missing/,
    );
  });

  it("pins a Node 22 portable dist version constant", () => {
    assert.equal(REQUIRED_NODE_MAJOR, 22);
    assert.match(PACKAGED_NODE_VERSION, /^22\.\d+\.\d+$/);
  });
});

describe("private key and env package asserts", () => {
  it("flags private PEM / signing-key paths but not the public key txt", () => {
    assert.equal(isForbiddenPrivateKeyPath("licensing/private/signing-key.pem"), true);
    assert.equal(isForbiddenPrivateKeyPath("secrets/id_rsa"), true);
    assert.equal(isForbiddenPrivateKeyPath("licenses/license-public-key.txt"), false);
    assert.equal(isForbiddenPrivateKeyPath("app/server.js"), false);
  });

  it("rejects private keys present in a fixture package tree", () => {
    const root = tempDir("mes-pkg-pem-");
    mkdirSync(path.join(root, "licenses"), { recursive: true });
    writeFileSync(
      path.join(root, "licenses", "license-public-key.txt"),
      "-----BEGIN PUBLIC KEY-----\nOK\n-----END PUBLIC KEY-----\n",
    );
    writeFileSync(path.join(root, "signing-key.pem"), "PRIVATE");
    assert.deepEqual(findForbiddenPrivateKeyFiles(root), ["signing-key.pem"]);
    assert.throws(() => assertNoPrivateKeysInPackage(root), /signing-key\.pem/);
    // Error must not echo private key contents.
    try {
      assertNoPrivateKeysInPackage(root);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      assert.equal(message.includes("PRIVATE"), false);
    }
  });

  it("rejects .env* files in package output except .env.example", () => {
    const root = tempDir("mes-pkg-env-");
    writeFileSync(path.join(root, ".env.production"), "SECRET=1");
    writeFileSync(path.join(root, ".env.example"), "OK=1");
    assert.deepEqual(findEnvFilesInPackage(root), [".env.production"]);
    assert.throws(() => assertNoEnvFilesInPackage(root), /\.env\.production/);
  });

  it("rejects __fixtures__ trees and test-only PEMs but still allows license-public-key", () => {
    assert.equal(isLicenseTestFixturePath("app/src/lib/license/__fixtures__"), true);
    assert.equal(isLicenseTestFixturePath("app/__fixtures__/valid.license.json"), true);
    assert.equal(isLicenseTestFixturePath("secrets/test-private-key.pem"), true);
    assert.equal(isLicenseTestFixturePath("secrets/test-public-key.pem"), true);
    assert.equal(isLicenseTestFixturePath("licenses/license-public-key.txt"), false);
    assert.equal(isForbiddenPrivateKeyPath("licenses/license-public-key.txt"), false);
    assert.equal(isForbiddenPrivateKeyPath("app/test-private-key.pem"), true);

    const root = tempDir("mes-pkg-lic-fix-");
    mkdirSync(path.join(root, "app", "lib", "license", "__fixtures__"), { recursive: true });
    writeFileSync(
      path.join(root, "app", "lib", "license", "__fixtures__", "test-private-key.pem"),
      "TEST ONLY",
    );
    mkdirSync(path.join(root, "licenses"), { recursive: true });
    writeFileSync(path.join(root, "licenses", "license-public-key.txt"), "PUBLIC");

    const hits = findLicenseTestFixtureFiles(root).map((h) => h.replace(/\\/g, "/"));
    assert.ok(hits.some((h) => h.includes("__fixtures__")));
    assert.throws(() => assertNoLicenseTestFixturesInPackage(root), /__fixtures__/);
    // Existing private-key guard still flags test PEMs by extension.
    assert.throws(() => assertNoPrivateKeysInPackage(root), /test-private-key|\.pem/);

    const publicOnly = tempDir("mes-pkg-lic-pub-");
    mkdirSync(path.join(publicOnly, "licenses"), { recursive: true });
    writeFileSync(path.join(publicOnly, "licenses", "license-public-key.txt"), "PUBLIC");
    assert.deepEqual(findLicenseTestFixtureFiles(publicOnly), []);
    assert.doesNotThrow(() => assertNoLicenseTestFixturesInPackage(publicOnly));
    assert.doesNotThrow(() => assertNoPrivateKeysInPackage(publicOnly));
  });

  it("flags app/logs trees and *.log files but ignores node_modules noise", () => {
    assert.equal(isPackagedLogArtifactPath("app/logs"), true);
    assert.equal(isPackagedLogArtifactPath("app/logs/app.log"), true);
    assert.equal(isPackagedLogArtifactPath("logs/error.log"), true);
    assert.equal(isPackagedLogArtifactPath("orphan.log"), true);
    assert.equal(isPackagedLogArtifactPath("app/server.js"), false);

    const root = tempDir("mes-pkg-logs-");
    mkdirSync(path.join(root, "app", "logs"), { recursive: true });
    writeFileSync(path.join(root, "app", "logs", "app.log"), "dev machine noise");
    mkdirSync(path.join(root, "node_modules", "fake"), { recursive: true });
    writeFileSync(path.join(root, "node_modules", "fake", "debug.log"), "ignored");
    writeFileSync(path.join(root, "app", "server.js"), "ok");

    const hits = findPackagedLogArtifacts(root);
    assert.ok(hits.some((h) => h.replace(/\\/g, "/") === "app/logs"));
    assert.equal(
      hits.some((h) => h.replace(/\\/g, "/").includes("node_modules")),
      false,
    );
    assert.throws(() => assertNoPackagedLogFiles(root), /app[/\\]logs/);

    const clean = tempDir("mes-pkg-logs-clean-");
    mkdirSync(path.join(clean, "app"), { recursive: true });
    writeFileSync(path.join(clean, "app", "server.js"), "ok");
    assert.deepEqual(findPackagedLogArtifacts(clean), []);
    assert.doesNotThrow(() => assertNoPackagedLogFiles(clean));
  });
});

describe("packaging wiring contracts", () => {
  it("build-exe gates schema:check, requires lockfile + npm ci, and Node 22 runtime assert", () => {
    const source = readFileSync(path.join(__dirname, "build-exe.ts"), "utf8");
    assert.match(source, /check-schema-parity/);
    assert.match(source, /assertBuilderNodeMajor/);
    assert.match(source, /assertPackagedNodeRuntime/);
    assert.match(source, /assertNoEnvFilesInPackage/);
    assert.match(source, /assertNoPrivateKeysInPackage/);
    assert.match(source, /assertNoPackagedLogFiles/);
    assert.match(source, /assertNoLicenseTestFixturesInPackage/);
    assert.match(source, /assertProductionLicenseKeyPair/);
    assert.match(source, /rmSync\(path\.join\(appDir, "logs"\)/);
    assert.match(source, /npm ci/);
    assert.match(source, /Missing required/);
    assert.match(source, /no npm install fallback/);
    assert.doesNotMatch(
      source,
      /falling back to npm install/,
    );
    assert.match(source, new RegExp(CLIENT_PACKAGE_LOCK_FILENAME.replace(/\./g, "\\.")));
    assert.match(source, /PACKAGED_NODE_VERSION/);
    assert.match(source, /shouldExcludePackagingTopLevel/);
    assert.match(source, /PRODUCTION SQLite/);
  });

  it("generate-client-package-lock.ts documents Node 22 lock generation", () => {
    const source = readFileSync(
      path.join(__dirname, "generate-client-package-lock.ts"),
      "utf8",
    );
    assert.match(source, /assertBuilderNodeMajor/);
    assert.match(source, /CLIENT_PACKAGE_LOCK_FILENAME/);
  });

  it("create-client-package.bat identifies production vs demo", () => {
    const bat = readFileSync(
      path.join(__dirname, "create-client-package.bat"),
      "utf8",
    );
    assert.match(bat, /PRODUCTION/);
    assert.match(bat, /demo-launcher/);
    assert.match(bat, /Node\.js 22/);
  });

  it("read-intended-expiry looks under client packages", () => {
    const source = readFileSync(
      path.join(__dirname, "read-intended-expiry.cjs"),
      "utf8",
    );
    assert.match(source, /client packages/);
    assert.match(source, /client-info\.txt/);
  });
});
