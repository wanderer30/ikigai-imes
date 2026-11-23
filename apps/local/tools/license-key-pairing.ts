/**
 * Production license key-pairing checks.
 *
 * Compares the Ed25519 public key derived from the production private key
 * with the public PEM the app embeds for verification. Never logs private
 * key material — only SPKI SHA-256 fingerprints on failure.
 */
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  type KeyObject,
} from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/** SHA-256 of SPKI DER for a public key PEM or KeyObject. Never logs key material. */
export function spkiSha256(publicKeyPemOrKey: string | KeyObject): string {
  let key: KeyObject;
  if (typeof publicKeyPemOrKey === "string") {
    key = createPublicKey(publicKeyPemOrKey);
  } else if (publicKeyPemOrKey.type === "private") {
    key = createPublicKey(publicKeyPemOrKey);
  } else {
    key = publicKeyPemOrKey;
  }
  const der = key.export({ type: "spki", format: "der" });
  return createHash("sha256").update(der).digest("hex");
}

/** Extract the PEM template literal from license-public-key.ts source. */
export function extractPublicKeyPemFromModuleSource(moduleSource: string): string {
  const match = moduleSource.match(/`([\s\S]*?)`/);
  if (!match?.[1]) {
    throw new Error("Could not extract PEM from license-public-key.ts");
  }
  return match[1];
}

export type PairingCheckResult =
  | { ok: true; spkiSha256: string }
  | { ok: false; derivedSpkiSha256: string; embeddedSpkiSha256: string; message: string };

/**
 * Derive the public key from a private PEM and compare SPKI to the embedded public PEM.
 * Does not accept fixture paths — callers must pass production paths/PEMs.
 */
export function checkLicenseKeyPair(
  privateKeyPem: string,
  embeddedPublicKeyPem: string,
): PairingCheckResult {
  const privateKey = createPrivateKey(privateKeyPem);
  const derivedSpkiSha256 = spkiSha256(privateKey);
  const embeddedSpkiSha256 = spkiSha256(embeddedPublicKeyPem);

  if (derivedSpkiSha256 === embeddedSpkiSha256) {
    return { ok: true, spkiSha256: derivedSpkiSha256 };
  }

  return {
    ok: false,
    derivedSpkiSha256,
    embeddedSpkiSha256,
    message:
      "Production signing private key does not match the embedded license public key.\n" +
      `  Private-derived SPKI SHA-256: ${derivedSpkiSha256}\n` +
      `  Embedded public SPKI SHA-256: ${embeddedSpkiSha256}\n` +
      "Licenses issued with this private key will fail verification in the packaged app.\n" +
      "Restore the matching public key (or the matching private key) before issuing or packaging.",
  };
}

/**
 * Load production private key + embedded public module and assert they pair.
 * Throws on missing private key or mismatch. Never prints private key contents.
 */
export function assertProductionLicenseKeyPair(appsLocalRoot: string): { spkiSha256: string } {
  const privateKeyPath = path.join(appsLocalRoot, "licensing", "private", "signing-key.pem");
  const publicKeyModulePath = path.join(appsLocalRoot, "src", "lib", "license-public-key.ts");

  if (!existsSync(privateKeyPath)) {
    throw new Error(
      `No signing key found at ${privateKeyPath}.\n` +
        "Production issue/packaging requires licensing/private/signing-key.pem.",
    );
  }
  if (!existsSync(publicKeyModulePath)) {
    throw new Error(`Missing embedded public key module at ${publicKeyModulePath}.`);
  }

  const privateKeyPem = readFileSync(privateKeyPath, "utf8");
  const embeddedPublicKeyPem = extractPublicKeyPemFromModuleSource(
    readFileSync(publicKeyModulePath, "utf8"),
  );
  const result = checkLicenseKeyPair(privateKeyPem, embeddedPublicKeyPem);
  if (result.ok === false) {
    throw new Error(result.message);
  }
  return { spkiSha256: result.spkiSha256 };
}
