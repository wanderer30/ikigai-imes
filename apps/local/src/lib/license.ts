import { createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { hostname } from "node:os";
import path from "node:path";
import { LICENSE_PUBLIC_KEY_PEM } from "@/lib/license-public-key";
import { currentFingerprint } from "@/lib/fingerprint";
import { createLogger } from "@/lib/logger";

export interface LicensePayload {
  client: string;
  fingerprint: string;
  issuedAt: string;
  expiresAt: string;
}

export interface LicenseFile {
  payload: LicensePayload;
  signature: string;
}

export type EvaluateLicenseOptions = {
  publicKeyPem: string;
  /** Fingerprint of the machine under check (64-char hex). */
  fingerprint: string;
  /** Unix epoch milliseconds used for expiry comparison. Defaults to Date.now(). */
  now?: number;
};

export type EvaluateLicenseResult =
  | { ok: true; client: string; expiresAt: string }
  | { ok: false; message: string };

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

/**
 * Pure license evaluation (same order and messages as production).
 * Order: shape → Ed25519 verify → fingerprint → expiry.
 */
export function evaluateLicense(
  license: LicenseFile,
  options: EvaluateLicenseOptions,
): EvaluateLicenseResult {
  if (!license.payload || !license.signature) {
    return {
      ok: false,
      message: "License file is malformed (missing payload or signature).",
    };
  }

  const publicKey = createPublicKey(options.publicKeyPem);
  const payloadJson = JSON.stringify(license.payload);
  const signatureValid = verify(
    null,
    Buffer.from(payloadJson),
    publicKey,
    Buffer.from(license.signature, "base64"),
  );

  if (!signatureValid) {
    return {
      ok: false,
      message:
        "License signature is invalid (file has been tampered with or was not issued for this app).",
    };
  }

  const { fingerprint, expiresAt, client } = license.payload;

  if (fingerprint !== options.fingerprint) {
    return {
      ok: false,
      message:
        `License is bound to a different machine.\n` +
        `  Expected fingerprint: ${fingerprint}\n` +
        `  This machine's fingerprint: ${options.fingerprint}\n` +
        `Run tools/fingerprint-cli.ts on this machine and request a new license if hardware has changed.`,
    };
  }

  const now = options.now ?? Date.now();
  if (now > Date.parse(expiresAt)) {
    return {
      ok: false,
      message: `License for "${client}" expired on ${expiresAt}. Request a renewed license.`,
    };
  }

  return { ok: true, client, expiresAt };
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

  const result = evaluateLicense(license!, {
    publicKeyPem: LICENSE_PUBLIC_KEY_PEM,
    fingerprint: currentFingerprint(),
  });

  if (!result.ok) {
    fail(result.message);
  }

  log.info("License OK", {
    client: result.client,
    expiresAt: result.expiresAt,
    host: hostname(),
  });
}
