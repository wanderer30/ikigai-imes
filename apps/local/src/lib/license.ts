import { createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { hostname } from "node:os";
import path from "node:path";
import { LICENSE_PUBLIC_KEY_PEM } from "@/lib/license-public-key";
import { currentFingerprint } from "@/lib/fingerprint";
import { createLogger } from "@/lib/logger";

interface LicensePayload {
  client: string;
  fingerprint: string;
  issuedAt: string;
  expiresAt: string;
}

interface LicenseFile {
  payload: LicensePayload;
  signature: string;
}

const log = createLogger("license");

function fail(message: string): never {
  log.error("License check failed", { reason: message });
  console.error("\n============================================");
  console.error(" LICENSE CHECK FAILED");
  console.error("============================================");
  console.error(message);
  console.error("Contact your vendor to obtain a valid license file.");
  console.error("============================================\n");
  process.exit(1);
}

export function verifyLicenseOrExit(): void {
  const licensePath =
    process.env.LICENSE_FILE_PATH ?? path.join(process.cwd(), "license.json");

  let raw: string;
  try {
    raw = readFileSync(licensePath, "utf8");
  } catch {
    fail(`No license file found at ${licensePath}.`);
  }

  let license: LicenseFile;
  try {
    license = JSON.parse(raw!);
  } catch {
    fail(`License file at ${licensePath} is not valid JSON (corrupt or tampered).`);
  }

  if (!license!.payload || !license!.signature) {
    fail("License file is malformed (missing payload or signature).");
  }

  const publicKey = createPublicKey(LICENSE_PUBLIC_KEY_PEM);
  const payloadJson = JSON.stringify(license!.payload);
  const signatureValid = verify(
    null,
    Buffer.from(payloadJson),
    publicKey,
    Buffer.from(license!.signature, "base64")
  );

  if (!signatureValid) {
    fail("License signature is invalid (file has been tampered with or was not issued for this app).");
  }

  const { fingerprint, expiresAt, client } = license!.payload;

  const actualFingerprint = currentFingerprint();
  if (fingerprint !== actualFingerprint) {
    fail(
      `License is bound to a different machine.\n` +
        `  Expected fingerprint: ${fingerprint}\n` +
        `  This machine's fingerprint: ${actualFingerprint}\n` +
        `Run tools/fingerprint-cli.ts on this machine and request a new license if hardware has changed.`
    );
  }

  if (Date.now() > Date.parse(expiresAt)) {
    fail(`License for "${client}" expired on ${expiresAt}. Request a renewed license.`);
  }

  log.info("License OK", {
    client,
    expiresAt,
    host: hostname(),
  });
}
