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
//   5. Open the browser at a friendly local hostname (e.g. the client's name)
//      instead of localhost, when possible — see ensureFriendlyHostname().
//
// Layout this expects next to the exe:
//   node-runtime/node.exe            <- bundled portable Node
//   app/server.js                    <- Next standalone server
//   app/node_modules/prisma/...      <- Prisma CLI (used to run migrations)
//   app/prisma/migrations/...        <- SQLite migrations + schema.prisma
//   app/prisma/seed.cjs              <- compiled seed script (CommonJS)
//   licenses/license-public-key.txt  <- PEM public key (baked in at package time)
//   licenses/license-key.txt         <- client pastes their key here (first run only)
//   licenses/license.json            <- created on first run
//   data/app.sqlite                  <- created on first run
//   config/app-config.json           <- { hostnameSlug } baked in at package time

const { createPublicKey, verify } = require("node:crypto");
const { createHash } = require("node:crypto");
const { execSync, spawn, spawnSync } = require("node:child_process");
const { readFileSync, writeFileSync, existsSync, mkdirSync } = require("node:fs");
const { networkInterfaces, platform, arch } = require("node:os");
const http = require("node:http");
const path = require("node:path");
const readline = require("node:readline");

const ROOT = path.dirname(process.execPath);
const LICENSES_DIR = path.join(ROOT, "licenses");
const LICENSE_PATH = path.join(LICENSES_DIR, "license.json");
const LICENSE_KEY_FILE_PATH = path.join(LICENSES_DIR, "license-key.txt");
const PUBLIC_KEY_PATH = path.join(LICENSES_DIR, "license-public-key.txt");
const DATA_DIR = path.join(ROOT, "data");
const DB_PATH = path.join(DATA_DIR, "app.sqlite");
const APP_DIR = path.join(ROOT, "app");
const NODE_EXE = path.join(ROOT, "node-runtime", "node.exe");
const SERVER_JS = path.join(APP_DIR, "server.js");
const APP_CONFIG_PATH = path.join(ROOT, "config", "app-config.json");
const HOSTS_FILE_PATH = path.join(
  process.env.SystemRoot || "C:\\Windows",
  "System32",
  "drivers",
  "etc",
  "hosts"
);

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

function readLicenseBlobFromFile() {
  if (!existsSync(LICENSE_KEY_FILE_PATH)) return null;
  try {
    const contents = readFileSync(LICENSE_KEY_FILE_PATH, "utf8").trim();
    return contents.length > 0 ? contents : null;
  } catch {
    return null;
  }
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
  mkdirSync(LICENSES_DIR, { recursive: true });

  if (existsSync(LICENSE_PATH)) {
    let license;
    try {
      license = JSON.parse(readFileSync(LICENSE_PATH, "utf8"));
    } catch {
      fail(`licenses\\license.json is corrupt. Delete it and put license-key.txt back in licenses\\ to re-activate.`);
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

  // First run: license key must be provided as licenses\license-key.txt
  // (no interactive paste prompt — avoids Windows console paste issues in
  // packaged binaries entirely).
  const fileBlob = readLicenseBlobFromFile();
  if (!fileBlob) {
    fail(
      `No license key found.\n` +
        `Save the license key your vendor sent you into a file named\n` +
        `"license-key.txt" (plain text, no formatting) inside the "licenses"\n` +
        `folder next to launcher.exe, then run launcher.exe again.`
    );
    return;
  }

  const license = decodeLicenseBlob(fileBlob);
  if (!license) {
    fail(`licenses\\license-key.txt doesn't contain a valid license key (couldn't decode it).`);
    return;
  }

  const result = verifyLicenseObject(license);
  if (!result.ok) {
    fail(result.reason);
    return;
  }

  writeFileSync(LICENSE_PATH, JSON.stringify(license, null, 2));
  console.log(`\nLicense accepted — client "${result.client}", valid until ${result.expiresAt}.`);
  console.log("(Read from licenses\\license-key.txt — you can delete that file now if you like.)");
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

function waitForServerReady(port, onReady) {
  const deadline = Date.now() + 60_000;

  function poll() {
    const req = http.get({ host: "127.0.0.1", port, path: "/", timeout: 2000 }, (res) => {
      res.resume();
      onReady();
    });
    req.on("error", retry);
    req.on("timeout", () => {
      req.destroy();
      retry();
    });
  }

  function retry() {
    if (Date.now() > deadline) return; // give up quietly; user can open the URL manually
    setTimeout(poll, 500);
  }

  poll();
}

function openBrowser(url) {
  try {
    spawnSync("cmd", ["/c", "start", "", url]);
  } catch {
    // non-fatal — user can open the URL manually
  }
}

function readHostnameSlug() {
  try {
    const config = JSON.parse(readFileSync(APP_CONFIG_PATH, "utf8"));
    const slug = config.hostnameSlug;
    // Keep this conservative — it ends up in a system hosts file, not just
    // a URL, so only allow the same safe charset build-exe.ts generates.
    if (typeof slug === "string" && /^[a-z0-9-]+$/.test(slug)) return slug;
    return null;
  } catch {
    return null;
  }
}

// Best-effort: give the client a friendly local hostname (e.g.
// "http://crunchy-manufacturing:3000") instead of localhost, by adding a
// loopback entry to the Windows hosts file. This needs admin rights, which
// launcher.exe does not request by default. If the write fails for any
// reason (no admin rights, UAC declined, read-only file, etc.) this quietly
// falls back to localhost — never blocks or fails startup.
function ensureFriendlyHostname(slug) {
  const fallback = "localhost";
  if (!slug) return fallback;

  try {
    const hosts = readFileSync(HOSTS_FILE_PATH, "utf8");
    const entryPattern = new RegExp(`^\\s*127\\.0\\.0\\.1\\s+${slug}\\s*$`, "m");
    if (entryPattern.test(hosts)) {
      console.log(`Using friendly local address: http://${slug}`);
      return slug;
    }

    const separator = hosts.endsWith("\n") ? "" : "\n";
    writeFileSync(
      HOSTS_FILE_PATH,
      `${hosts}${separator}127.0.0.1\t${slug}\n`,
      "utf8"
    );
    console.log(`Using friendly local address: http://${slug} (added to hosts file).`);
    return slug;
  } catch {
    console.log(
      `Using http://${fallback} — couldn't set up http://${slug} (needs admin rights;\n` +
        `re-run launcher.exe as administrator once to enable it, or ignore this).`
    );
    return fallback;
  }
}

function startServer() {
  console.log("\nStarting application server...");
  const port = process.env.PORT || "3000";
  const hostname = ensureFriendlyHostname(readHostnameSlug());
  const env = {
    ...process.env,
    DATABASE_URL: `file:${DB_PATH}`,
    LICENSE_FILE_PATH: LICENSE_PATH,
    PORT: port,
    HOSTNAME: "127.0.0.1",
    NODE_ENV: "production",
    // Auth.js builds redirect URLs (e.g. the /login bounce) from this, not
    // from the incoming request's Host header — without it, every redirect
    // silently rewrites back to localhost regardless of what hostname the
    // browser was actually opened at.
    AUTH_URL: `http://${hostname}:${port}`,
  };

  const child = spawn(NODE_EXE, [SERVER_JS], { cwd: APP_DIR, env, stdio: "inherit" });

  waitForServerReady(Number(port), () => {
    const url = `http://${hostname}:${port}`;
    console.log(`\nOpening ${url} in your browser...`);
    openBrowser(url);
  });

  child.on("exit", (code) => {
    process.exit(code ?? 0);
  });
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
  console.log("\nYour browser will open automatically once the app is ready.");
  console.log("Keep this window open while using the app. Close it to stop the app.\n");
  startServer();
}

main().catch((err) => {
  console.error(err);
  promptEnterToExit(1);
});
