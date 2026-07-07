// Entry point packaged into launcher.exe (via @yao-pkg/pkg). Kept deliberately
// small and dependency-free (no TypeScript, no node_modules) so pkg's bundling
// is trivial and reliable — the actual Next.js app runs as a normal folder of
// JS via a bundled Node runtime, spawned as a child process below.
//
// Responsibilities:
//   1. First run: prompt for a pasted license blob, verify it, save license.json.
//   2. Every run: verify license.json (signature, machine fingerprint, expiry).
//   3. First run: initialize the SQLite database (migrate + seed).
//   4. Spawn the bundled Node runtime to run the standalone Next.js server.
//
// Layout this expects next to the exe:
//   node-runtime/node.exe            <- bundled portable Node
//   app/server.js                    <- Next standalone server
//   app/node_modules/prisma/...      <- Prisma CLI (used to run migrations)
//   app/prisma/migrations/...        <- SQLite migrations + schema.prisma
//   app/prisma/seed.cjs              <- compiled seed script (CommonJS)
//   license-public-key.txt           <- PEM public key (baked in at package time)
//   data/app.sqlite                  <- created on first run
//   license.json                     <- created on first run

const { createPublicKey, verify } = require("node:crypto");
const { createHash } = require("node:crypto");
const { execSync, spawnSync } = require("node:child_process");
const { readFileSync, writeFileSync, existsSync, mkdirSync } = require("node:fs");
const { networkInterfaces, platform, arch } = require("node:os");
const path = require("node:path");
const readline = require("node:readline");

const ROOT = path.dirname(process.execPath);
const LICENSE_PATH = path.join(ROOT, "license.json");
const PUBLIC_KEY_PATH = path.join(ROOT, "license-public-key.txt");
const DATA_DIR = path.join(ROOT, "data");
const DB_PATH = path.join(DATA_DIR, "app.sqlite");
const APP_DIR = path.join(ROOT, "app");
const NODE_EXE = path.join(ROOT, "node-runtime", "node.exe");
const SERVER_JS = path.join(APP_DIR, "server.js");

function readMachineId() {
  try {
    return readFileSync("/etc/machine-id", "utf8").trim();
  } catch {
    // ignore
  }
  try {
    const out = execSync(
      'reg query "HKLM\\SOFTWARE\\Microsoft\\Cryptography" /v MachineGuid',
      { encoding: "utf8" }
    );
    const match = out.match(/MachineGuid\s+REG_SZ\s+(\S+)/);
    if (match) return match[1];
  } catch {
    // ignore
  }
  return "";
}

function primaryMacAddress() {
  const nets = networkInterfaces();
  const candidates = [];
  for (const name of Object.keys(nets).sort()) {
    for (const net of nets[name] ?? []) {
      if (!net.internal && net.mac && net.mac !== "00:00:00:00:00:00") {
        candidates.push(net.mac);
      }
    }
  }
  candidates.sort();
  return candidates[0] ?? "";
}

function currentFingerprint() {
  const parts = [readMachineId(), primaryMacAddress(), platform(), arch()];
  return createHash("sha256").update(parts.join("|")).digest("hex");
}

function fail(message) {
  console.error("\n============================================");
  console.error(" LICENSE CHECK FAILED");
  console.error("============================================");
  console.error(message);
  console.error("Contact your vendor to obtain a valid license.");
  console.error("============================================\n");
  promptEnterToExit(1);
}

function promptEnterToExit(code) {
  console.error("Press Enter to close this window...");
  try {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question("", () => {
      rl.close();
      process.exit(code);
    });
  } catch {
    process.exit(code);
  }
}

function loadPublicKey() {
  const pem = readFileSync(PUBLIC_KEY_PATH, "utf8");
  return createPublicKey(pem);
}

function verifyLicenseObject(license) {
  if (!license || !license.payload || !license.signature) {
    return { ok: false, reason: "License is malformed (missing payload or signature)." };
  }

  const publicKey = loadPublicKey();
  const payloadJson = JSON.stringify(license.payload);
  const signatureValid = verify(
    null,
    Buffer.from(payloadJson),
    publicKey,
    Buffer.from(license.signature, "base64")
  );

  if (!signatureValid) {
    return { ok: false, reason: "License signature is invalid (tampered or not issued for this app)." };
  }

  const { fingerprint, expiresAt, client } = license.payload;
  const actualFingerprint = currentFingerprint();

  if (fingerprint !== actualFingerprint) {
    return {
      ok: false,
      reason:
        `License is bound to a different machine.\n` +
        `  Expected fingerprint: ${fingerprint}\n` +
        `  This machine's fingerprint: ${actualFingerprint}`,
    };
  }

  if (Date.now() > Date.parse(expiresAt)) {
    return { ok: false, reason: `License for "${client}" expired on ${expiresAt}.` };
  }

  return { ok: true, client, expiresAt };
}

function promptForLicenseBlob() {
  return new Promise((resolve) => {
    console.log("============================================");
    console.log(" First-time setup: enter your license key");
    console.log("============================================");
    console.log("Paste the license key provided by your vendor, then press Enter.\n");

    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question("License key: ", (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function decodeLicenseBlob(blob) {
  try {
    const json = Buffer.from(blob, "base64").toString("utf8");
    return JSON.parse(json);
  } catch {
    return null;
  }
}

async function ensureLicense() {
  if (existsSync(LICENSE_PATH)) {
    let license;
    try {
      license = JSON.parse(readFileSync(LICENSE_PATH, "utf8"));
    } catch {
      fail(`license.json is corrupt. Delete it and re-enter your license key.`);
      return;
    }
    const result = verifyLicenseObject(license);
    if (!result.ok) {
      fail(result.reason);
      return;
    }
    console.log(`License OK — client "${result.client}", valid until ${result.expiresAt}.`);
    return;
  }

  // First run: prompt once, verify, persist.
  const blob = await promptForLicenseBlob();
  const license = decodeLicenseBlob(blob);
  if (!license) {
    fail("That doesn't look like a valid license key (couldn't decode it).");
    return;
  }

  const result = verifyLicenseObject(license);
  if (!result.ok) {
    fail(result.reason);
    return;
  }

  writeFileSync(LICENSE_PATH, JSON.stringify(license, null, 2));
  console.log(`\nLicense accepted — client "${result.client}", valid until ${result.expiresAt}.`);
  console.log("This key will not be asked for again on this machine.\n");
}

function ensureDatabase() {
  mkdirSync(DATA_DIR, { recursive: true });
  const isFirstRun = !existsSync(DB_PATH);

  const env = {
    ...process.env,
    DATABASE_URL: `file:${DB_PATH}`,
  };

  console.log("Applying database migrations...");
  const prismaCli = path.join(APP_DIR, "node_modules", "prisma", "build", "index.js");
  const migrate = spawnSync(
    NODE_EXE,
    [prismaCli, "migrate", "deploy", "--schema", path.join(APP_DIR, "prisma", "schema.prisma")],
    { cwd: APP_DIR, env, stdio: "inherit" }
  );
  if (migrate.status !== 0) {
    console.error("Database migration failed.");
    promptEnterToExit(1);
    return;
  }

  if (isFirstRun) {
    console.log("Seeding initial data (default accounts)...");
    const seed = spawnSync(NODE_EXE, [path.join(APP_DIR, "prisma", "seed.cjs")], {
      cwd: APP_DIR,
      env,
      stdio: "inherit",
    });
    if (seed.status !== 0) {
      console.error("Database seed failed.");
      promptEnterToExit(1);
      return;
    }
  }
}

function startServer() {
  console.log("\nStarting application server...");
  const env = {
    ...process.env,
    DATABASE_URL: `file:${DB_PATH}`,
    LICENSE_FILE_PATH: LICENSE_PATH,
    PORT: process.env.PORT || "3000",
    HOSTNAME: "127.0.0.1",
    NODE_ENV: "production",
  };

  const result = spawnSync(NODE_EXE, [SERVER_JS], { cwd: APP_DIR, env, stdio: "inherit" });
  process.exit(result.status ?? 0);
}

function printFingerprintAndExit() {
  console.log("============================================");
  console.log(" Machine fingerprint");
  console.log("============================================");
  console.log();
  console.log("This computes a fingerprint of THIS machine, the same way the app");
  console.log("checks it at every startup. Send the printed value to your vendor");
  console.log("so they can issue a license for this machine.");
  console.log();
  console.log(currentFingerprint());
  console.log();
  promptEnterToExit(0);
}

async function main() {
  if (process.argv.includes("--fingerprint")) {
    printFingerprintAndExit();
    return;
  }

  await ensureLicense();
  ensureDatabase();
  console.log("\nOnce started, open http://localhost:3000 in your browser.");
  console.log("Keep this window open while using the app. Close it to stop the app.\n");
  startServer();
}

main().catch((err) => {
  console.error(err);
  promptEnterToExit(1);
});
