/**
 * Issues a signed license file for one client machine.
 *
 * Run this on YOUR machine (needs licensing/private/signing-key.pem, which
 * never leaves your machine and is never shipped to the client).
 *
 *   npx tsx tools/issue-license.ts \
 *     --client "Acme Manufacturing" \
 *     --fingerprint <fingerprint-from-target-machine> \
 *     --expires 2027-07-07 \
 *     --out licensing/issued/acme-manufacturing.license.json
 *
 * The output file is what you send to the client / place in their package
 * folder. It contains no secret — it's a signed statement, safe to hand over.
 */
import { createPrivateKey, sign } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { assertProductionLicenseKeyPair } from "./license-key-pairing";

interface LicensePayload {
  client: string;
  fingerprint: string;
  issuedAt: string;
  expiresAt: string;
}

function parseArgs(argv: string[]): Record<string, string> {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) {
      const key = argv[i].slice(2);
      const value = argv[i + 1];
      args[key] = value;
      i++;
    }
  }
  return args;
}

const root = path.resolve(__dirname, "..");
const args = parseArgs(process.argv.slice(2));

const { client, fingerprint, expires, out } = args;

if (!client || !fingerprint || !expires) {
  console.error(
    "Usage: npx tsx tools/issue-license.ts --client <name> --fingerprint <hex> --expires <YYYY-MM-DD> [--out <path>]"
  );
  process.exit(1);
}

if (Number.isNaN(Date.parse(expires))) {
  console.error(`--expires "${expires}" is not a valid date. Use YYYY-MM-DD.`);
  process.exit(1);
}

const privateKeyPath = path.join(root, "licensing", "private", "signing-key.pem");
if (!existsSync(privateKeyPath)) {
  console.error(
    `No signing key found at ${privateKeyPath}.\nRun tools/keygen.ts first (once, ever).`
  );
  process.exit(1);
}

try {
  assertProductionLicenseKeyPair(root);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}

const privateKey = createPrivateKey(readFileSync(privateKeyPath, "utf8"));

const payload: LicensePayload = {
  client,
  fingerprint: fingerprint.trim().toLowerCase(),
  issuedAt: new Date().toISOString(),
  expiresAt: new Date(expires).toISOString(),
};

const payloadJson = JSON.stringify(payload);
const signature = sign(null, Buffer.from(payloadJson), privateKey).toString("base64");

const license = { payload, signature };

const slug = client.toLowerCase().replace(/[^a-z0-9]+/g, "-");

const outPath = out
  ? path.resolve(root, out)
  : path.join(root, "licensing", "issued", slug, `${slug}.license.json`);

mkdirSync(path.dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(license, null, 2));

const licenseKey = Buffer.from(JSON.stringify(license)).toString("base64");
const keyOutPath = outPath.replace(/\.json$/, "") + ".key.txt";
writeFileSync(keyOutPath, licenseKey);

// Also write a copy named exactly "license-key.txt" — the literal filename
// launcher.js looks for next to launcher.exe. Writing it under this name
// here means there's never a manual rename step (and never a mismatch)
// between what this tool produces and what the launcher expects.
const readyToShipPath = path.join(path.dirname(outPath), "license-key.txt");
writeFileSync(readyToShipPath, licenseKey);

console.log(`License issued for "${client}".`);
console.log(`  Fingerprint: ${payload.fingerprint}`);
console.log(`  Expires:     ${payload.expiresAt}`);
console.log(`  File:        ${outPath}`);
console.log(`  License key: ${keyOutPath}`);
console.log(`  Ready to ship: ${readyToShipPath}`);
console.log(`\nSend the client the "license-key.txt" file above — drop it straight into`);
console.log(`their package folder next to launcher.exe, no renaming needed.`);
console.log(`\n${licenseKey}\n`);
