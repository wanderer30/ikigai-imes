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
//   5. Bind the server to 0.0.0.0, auto-detect this PC's LAN IPv4, set AUTH_URL
//      to that address, and open the browser there so tablets on the same
//      Wi‑Fi can use the same URL (see detectLanIPv4). Optional PC-only
//      friendly hostname via ensureFriendlyHostname().
//
// Layout this expects next to the exe:
//   node-runtime/node.exe            <- bundled portable Node
//   app/server.js                    <- Next standalone server
//   app/node_modules/prisma/...      <- Prisma CLI (used to run migrations)
//   app/prisma/migrations/...        <- SQLite migrations + schema.prisma
//   app/prisma/seed.cjs              <- users/roles
//   app/prisma/seed-*.cjs            <- Assembly paper forms (idempotent)
//   licenses/license-public-key.txt  <- PEM public key (baked in at package time)
//   licenses/license-key.txt         <- client pastes their key here (first run only)
//   licenses/license.json            <- created on first run
//   data/app.sqlite                  <- created on first run
//   data/pi-device-token.txt         <- plaintext Pi Bearer token (hash only in SQLite)
//   config/app-config.json           <- { hostnameSlug } baked in at package time

const { createPublicKey, verify } = require("node:crypto");
const { createHash, randomBytes } = require("node:crypto");
const { execSync, spawn, spawnSync } = require("node:child_process");
const { readFileSync, writeFileSync, existsSync, mkdirSync, appendFileSync, renameSync, unlinkSync, statSync } = require("node:fs");
const { networkInterfaces, platform, arch } = require("node:os");
const http = require("node:http");
const path = require("node:path");
const {
  attachChildShutdown,
  installLauncherSignalHandlers,
} = require("./launcher-shutdown");

const ROOT = path.dirname(process.execPath);
const LICENSES_DIR = path.join(ROOT, "licenses");
const LICENSE_PATH = path.join(LICENSES_DIR, "license.json");
const LICENSE_KEY_FILE_PATH = path.join(LICENSES_DIR, "license-key.txt");
const PUBLIC_KEY_PATH = path.join(LICENSES_DIR, "license-public-key.txt");
const DATA_DIR = path.join(ROOT, "data");
const LOGS_DIR = path.join(ROOT, "logs");
const DB_PATH = path.join(DATA_DIR, "app.sqlite");
const AUTH_SECRET_PATH = path.join(DATA_DIR, "auth-secret.txt");
const PI_DEVICE_TOKEN_PATH = path.join(DATA_DIR, "pi-device-token.txt");
const APP_LOG_PATH = path.join(LOGS_DIR, "launcher.log");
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

function fileLog(level, message) {
  const line = `${new Date().toISOString()} [${level}] ${message}\n`;
  try {
    mkdirSync(LOGS_DIR, { recursive: true });
    if (existsSync(APP_LOG_PATH)) {
      try {
        if (statSync(APP_LOG_PATH).size > 5_000_000) {
          const rotated = `${APP_LOG_PATH}.1`;
          try {
            if (existsSync(rotated)) unlinkSync(rotated);
          } catch {
            // ignore
          }
          renameSync(APP_LOG_PATH, rotated);
        }
      } catch {
        // ignore
      }
    }
    appendFileSync(APP_LOG_PATH, line, "utf8");
  } catch {
    // Disk failures must not stop startup
  }
  if (level === "ERROR") console.error(message);
  else console.log(message);
}

/** Prisma SQLite URLs need forward slashes even on Windows. */
function sqliteDatabaseUrl() {
  return `file:${DB_PATH.replace(/\\/g, "/")}`;
}

/**
 * Auth.js requires AUTH_SECRET in production. Persist one per install so
 * sessions stay valid across restarts (and we don't ship a shared secret).
 * On Windows, tighten NTFS ACL after write — mode 0o600 is ineffective on NTFS.
 */
function restrictSecretFileAcl(filePath) {
  if (process.platform !== "win32") return;
  try {
    const user = process.env.USERNAME || process.env.USER;
    if (!user) return;
    // Reset inherited ACLs, then allow only SYSTEM and the current user.
    execSync(`icacls "${filePath}" /inheritance:r`, {
      stdio: "ignore",
      windowsHide: true,
    });
    execSync(`icacls "${filePath}" /grant:r "SYSTEM:F" /grant:r "${user}:F"`, {
      stdio: "ignore",
      windowsHide: true,
    });
  } catch (err) {
    console.warn(
      `[launcher] Could not restrict ACL on ${path.basename(filePath)}:`,
      err instanceof Error ? err.message : err,
    );
  }
}

function ensureAuthSecret() {
  mkdirSync(DATA_DIR, { recursive: true });
  if (existsSync(AUTH_SECRET_PATH)) {
    const existing = readFileSync(AUTH_SECRET_PATH, "utf8").trim();
    if (existing.length >= 32) {
      restrictSecretFileAcl(AUTH_SECRET_PATH);
      return existing;
    }
  }
  const secret = randomBytes(32).toString("hex");
  writeFileSync(AUTH_SECRET_PATH, secret, { encoding: "utf8", mode: 0o600 });
  restrictSecretFileAcl(AUTH_SECRET_PATH);
  return secret;
}

/**
 * Persist a per-install Pi Bearer token on disk (operator copies it to the Pi).
 * SQLite stores only bcrypt tokenHash via seed-devices.cjs — never this plaintext.
 * Reuse the file on later launches so re-seed does not rotate a paired Pi.
 */
function ensurePiDeviceToken() {
  mkdirSync(DATA_DIR, { recursive: true });
  if (existsSync(PI_DEVICE_TOKEN_PATH)) {
    const existing = readFileSync(PI_DEVICE_TOKEN_PATH, "utf8").trim();
    if (existing.length >= 24) {
      restrictSecretFileAcl(PI_DEVICE_TOKEN_PATH);
      return existing;
    }
  }
  const token = randomBytes(32).toString("base64url");
  writeFileSync(PI_DEVICE_TOKEN_PATH, `${token}\n`, {
    encoding: "utf8",
    mode: 0o600,
  });
  restrictSecretFileAcl(PI_DEVICE_TOKEN_PATH);
  return token;
}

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
    // Must block — readline.question is async and would let startup continue.
    if (process.platform === "win32") {
      spawnSync(process.env.ComSpec || "cmd.exe", ["/c", "pause"], {
        stdio: "inherit",
      });
    } else {
      spawnSync("sh", ["-c", "read _"], { stdio: "inherit" });
    }
  } catch {
    // ignore
  }
  process.exit(code);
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

  const piDeviceToken = ensurePiDeviceToken();
  const env = {
    ...process.env,
    DATABASE_URL: sqliteDatabaseUrl(),
    // Seed only — not passed to the Next server (must not appear in the browser).
    MES_DEVICE_TOKEN: piDeviceToken,
  };

  fileLog("INFO", "Applying database migrations...");
  const prismaCli = path.join(APP_DIR, "node_modules", "prisma", "build", "index.js");
  if (!existsSync(prismaCli)) {
    fileLog("ERROR", `Prisma CLI not found at: ${prismaCli}`);
    return false;
  }

  const migrate = spawnSync(
    NODE_EXE,
    [prismaCli, "migrate", "deploy", "--schema", path.join(APP_DIR, "prisma", "schema.prisma")],
    { cwd: APP_DIR, env, stdio: "inherit" }
  );
  if (migrate.status !== 0) {
    fileLog("ERROR", "Database migration failed.");
    return false;
  }

  // Always run seed scripts: base upserts roles/users; form seeds skip if
  // already present. Recovers installs that migrated but never got forms
  // (Assembly Fill Forms would show empty).
  fileLog("INFO", "Ensuring default accounts (passwords not logged)");
  fileLog("INFO", `Pi device token file ready (value not logged): ${PI_DEVICE_TOKEN_PATH}`);
  console.log("Ensuring default accounts (change passwords after first login)...");
  const seedScripts = [
    "seed.cjs",
    "seed-management-board.cjs",
    "seed-defect-loss.cjs",
    "seed-pcr-assembly.cjs",
    "seed-devices.cjs",
  ];
  for (const name of seedScripts) {
    const seedPath = path.join(APP_DIR, "prisma", name);
    if (!existsSync(seedPath)) {
      // Older packages only shipped seed.cjs — fail loudly on missing form seeds
      // when this is a new package layout (all but seed.cjs optional for back-compat).
      if (name === "seed.cjs" || name === "seed-devices.cjs") {
        fileLog("ERROR", `Database seed script missing: ${seedPath}`);
        return false;
      }
      fileLog(
        "WARN",
        `Optional seed missing (${name}) — rebuild client package to include Assembly forms.`,
      );
      continue;
    }
    console.log(`Running ${name}...`);
    fileLog("INFO", `Running database seed: ${name}`);
    const seed = spawnSync(NODE_EXE, [seedPath], {
      cwd: APP_DIR,
      env,
      stdio: "inherit",
    });
    if (seed.status !== 0) {
      fileLog("ERROR", `Database seed failed: ${name}`);
      return false;
    }
  }
  return true;
}

function waitForServerReady(port, publicUrl, onReady) {
  const deadline = Date.now() + 60_000;
  let settled = false;
  let retryTimer = null;

  function finish() {
    if (settled) return;
    settled = true;
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    onReady();
  }

  function poll() {
    if (settled) return;
    const req = http.get({ host: "127.0.0.1", port, path: "/", timeout: 2000 }, (res) => {
      res.resume();
      finish();
    });
    req.on("error", () => {
      // destroy() after timeout also emits "error" — retry() dedupes via timer
      retry();
    });
    req.on("timeout", () => {
      req.destroy();
    });
  }

  function retry() {
    if (settled || retryTimer) return;
    if (Date.now() > deadline) {
      fileLog(
        "ERROR",
        `Server did not become ready within 60s on port ${port}. Open ${publicUrl} manually or check logs/.`
      );
      return;
    }
    retryTimer = setTimeout(() => {
      retryTimer = null;
      poll();
    }, 500);
  }

  poll();
}

function openBrowser(url) {
  try {
    // PORT is validated as digits-only before building the URL.
    // Empty title arg ("") so `start` does not treat the URL as a window title.
    spawnSync("cmd", ["/c", "start", "", url], { windowsHide: true });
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
// Note: this only helps on THIS PC. Tablets on the LAN use the auto-detected
// IP address instead (see detectLanIPv4).
function ensureFriendlyHostname(slug) {
  const fallback = "localhost";
  if (!slug) return fallback;

  try {
    const hosts = readFileSync(HOSTS_FILE_PATH, "utf8");
    const entryPattern = new RegExp(`^\\s*127\\.0\\.0\\.1\\s+${slug}\\s*$`, "m");
    if (entryPattern.test(hosts)) {
      console.log(`PC-only friendly address available: http://${slug}`);
      return slug;
    }

    const separator = hosts.endsWith("\n") ? "" : "\n";
    writeFileSync(
      HOSTS_FILE_PATH,
      `${hosts}${separator}127.0.0.1\t${slug}\n`,
      "utf8"
    );
    console.log(`PC-only friendly address available: http://${slug} (added to hosts file).`);
    return slug;
  } catch {
    console.log(
      `PC-only friendly address http://${slug} not set (needs admin rights once;\n` +
        `tablets still use the LAN IP below — ignore this if you don't need the name).`
    );
    return fallback;
  }
}

const VIRTUAL_IFACE_RE =
  /vethernet|virtualbox|vmware|hyper-v|wsl|loopback|docker|vbox|tap-windows|bluetooth/i;

function isPrivateIPv4(ip) {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return false;
  const [a, b] = parts;
  if (a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

/**
 * Pick this PC's LAN IPv4 so tablets on the same Wi‑Fi can open the app.
 * No client config — we choose a private, non-internal address and skip
 * common virtual/VPN adapters when possible.
 */
function detectLanIPv4() {
  const nets = networkInterfaces();
  const privatePreferred = [];
  const other = [];

  for (const name of Object.keys(nets).sort()) {
    if (VIRTUAL_IFACE_RE.test(name)) continue;
    for (const net of nets[name] ?? []) {
      const family = net.family === "IPv4" || net.family === 4;
      if (!family || net.internal || !net.address) continue;
      if (net.address.startsWith("169.254.")) continue; // link-local
      const entry = { name, address: net.address };
      if (isPrivateIPv4(net.address)) privatePreferred.push(entry);
      else other.push(entry);
    }
  }

  return privatePreferred[0]?.address ?? other[0]?.address ?? null;
}

function readPackagedAppVersion() {
  try {
    const pkgPath = path.join(APP_DIR, "package.json");
    if (!existsSync(pkgPath)) return null;
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
    return typeof pkg.version === "string" && pkg.version.trim()
      ? pkg.version.trim()
      : null;
  } catch {
    return null;
  }
}

/**
 * Keep in sync with apps/local/src/lib/mes-identity.ts
 * (`resolveMesInstanceName`): `{slug|mes}-{12-char fingerprint}`.
 */
function mesInstanceName(slug) {
  const id = currentFingerprint().slice(0, 12).toLowerCase();
  const prefix =
    String(slug || "mes")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50) || "mes";
  return `${prefix}-${id}`;
}

function startServer() {
  fileLog("INFO", "Starting application server...");
  const rawPort = process.env.PORT || "3000";
  const port = /^\d+$/.test(String(rawPort)) ? String(rawPort) : "3000";
  // Optional PC-only nicety (hosts file). Tablets always use the LAN IP.
  const hostnameSlug = readHostnameSlug();
  ensureFriendlyHostname(hostnameSlug);
  const lanIp = detectLanIPv4();
  // Public URL for browsers + Auth.js redirects. Prefer LAN IP so tablets
  // and the PC share one working address. Fall back to localhost offline.
  const publicHost = lanIp || "localhost";
  const publicUrl = `http://${publicHost}:${port}`;
  const appVersion = readPackagedAppVersion();
  const mesInstance = mesInstanceName(hostnameSlug);

  const env = {
    ...process.env,
    DATABASE_URL: sqliteDatabaseUrl(),
    LICENSE_FILE_PATH: LICENSE_PATH,
    PORT: port,
    // Listen on all interfaces so tablets on the same LAN can connect.
    HOSTNAME: "0.0.0.0",
    NODE_ENV: "production",
    // Auth.js requires this in production — without it you get a generic
    // "Server error" page instead of login.
    AUTH_SECRET: ensureAuthSecret(),
    // Auth.js builds redirect URLs from this. Must be the LAN URL (not
    // localhost) or tablet login redirects break.
    AUTH_URL: publicUrl,
    MES_DATA_DIR: DATA_DIR,
    MES_LOG_DIR: LOGS_DIR,
    MES_INSTANCE: mesInstance,
    ...(hostnameSlug ? { MES_HOSTNAME_SLUG: hostnameSlug } : {}),
    ...(appVersion ? { MES_APP_VERSION: appVersion } : {}),
  };
  // Seed-only secret — never inherit into the Next.js process.
  delete env.MES_DEVICE_TOKEN;

  const child = spawn(NODE_EXE, [SERVER_JS], { cwd: APP_DIR, env, stdio: "inherit" });

  // Graceful SIGTERM → wait for exit → taskkill /T /F only after timeout.
  // Keeps the launcher alive until the child exits (no sync wait loop).
  const { beginShutdown } = attachChildShutdown({
    child,
    log: fileLog,
  });
  installLauncherSignalHandlers(beginShutdown);

  waitForServerReady(Number(port), publicUrl, () => {
    fileLog("INFO", `App is ready at ${publicUrl}`);
    console.log("\n============================================");
    console.log(" App is ready");
    console.log("============================================");
    if (lanIp) {
      console.log(`  This PC / tablets (same Wi-Fi):  ${publicUrl}`);
      console.log(`  Raspberry Pi discovery:          _ikigai-mes._tcp`);
      console.log(`  MES instance (MES_INSTANCE):     ${mesInstance}`);
      console.log(`  Identity URL:                    ${publicUrl}/api/devices/identify`);
      console.log(`  Pi device code:                  PI-LINE-01`);
      console.log(`  Pi token file (plaintext):       ${PI_DEVICE_TOKEN_PATH}`);
      console.log("  SQLite stores only a hash of that token, never the plaintext.");
      console.log();
      console.log("  On a tablet or phone connected to the SAME Wi-Fi / network,");
      console.log("  open that address in the browser. No extra setup needed.");
      console.log("  If Windows asks to allow network access, choose Allow.");
      console.log("  Pi discovery also needs UDP 5353 (mDNS) allowed for this app.");
    } else {
      console.log(`  This PC only (no LAN IP detected):  ${publicUrl}`);
      console.log(`  Pi device code:                  PI-LINE-01`);
      console.log(`  Pi token file (plaintext):       ${PI_DEVICE_TOKEN_PATH}`);
      console.log();
      console.log("  Connect this PC to Wi-Fi / Ethernet, then restart launcher.exe");
      console.log("  to get a tablet address automatically.");
    }
    console.log(`  Support logs:  ${LOGS_DIR}`);
    console.log("============================================\n");
    console.log(`Opening ${publicUrl} in your browser...`);
    openBrowser(publicUrl);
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
  if (!ensureDatabase()) {
    promptEnterToExit(1);
    return;
  }
  console.log("\nYour browser will open automatically once the app is ready.");
  console.log("Keep this window open while using the app.");
  console.log("Press Ctrl+C to stop the app (waits for the server to shut down cleanly).\n");
  console.log("Note: Ending launcher.exe via Task Manager may leave node.exe running.\n");
  startServer();
}

main().catch((err) => {
  console.error(err);
  promptEnterToExit(1);
});
