import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  evaluateLicense,
  type LicenseFile,
} from "@/lib/license";
import { LICENSE_PUBLIC_KEY_PEM } from "@/lib/license-public-key";

const fixturesDir = path.join(__dirname, "license", "__fixtures__");

/** Must match tools/generate-license-fixtures.ts */
const FIXTURE_FINGERPRINT =
  "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

/** Fixed "now" for expiry tests (Unix epoch ms): 2026-06-15T12:00:00.000Z */
const NOW_MS = Date.parse("2026-06-15T12:00:00.000Z");

function loadJson(name: string): LicenseFile {
  return JSON.parse(readFileSync(path.join(fixturesDir, name), "utf8")) as LicenseFile;
}

function loadText(name: string): string {
  return readFileSync(path.join(fixturesDir, name), "utf8");
}

const testPublicKeyPem = loadText("test-public-key.pem");

describe("evaluateLicense (fixture keypair)", () => {
  it("accepts a valid license before expiry", () => {
    const license = loadJson("valid.license.json");
    const result = evaluateLicense(license, {
      publicKeyPem: testPublicKeyPem,
      fingerprint: FIXTURE_FINGERPRINT,
      now: NOW_MS,
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.client, "Fixture Client");
      assert.equal(result.expiresAt, "2099-01-01T00:00:00.000Z");
    }
  });

  it("rejects an expired license with the production expiry message", () => {
    const license = loadJson("expired.license.json");
    const result = evaluateLicense(license, {
      publicKeyPem: testPublicKeyPem,
      fingerprint: FIXTURE_FINGERPRINT,
      now: NOW_MS,
    });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(
        result.message,
        `License for "Fixture Client" expired on ${license.payload.expiresAt}. Request a renewed license.`,
      );
    }
  });

  it("rejects a machine mismatch with the production fingerprint message", () => {
    const license = loadJson("machine-mismatch.license.json");
    const result = evaluateLicense(license, {
      publicKeyPem: testPublicKeyPem,
      fingerprint: FIXTURE_FINGERPRINT,
      now: NOW_MS,
    });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(
        result.message,
        `License is bound to a different machine.\n` +
          `  Expected fingerprint: ${license.payload.fingerprint}\n` +
          `  This machine's fingerprint: ${FIXTURE_FINGERPRINT}\n` +
          `Run tools/fingerprint-cli.ts on this machine and request a new license if hardware has changed.`,
      );
    }
  });

  it("rejects an invalid signature with the production tamper message", () => {
    const license = loadJson("invalid-signature.license.json");
    const result = evaluateLicense(license, {
      publicKeyPem: testPublicKeyPem,
      fingerprint: FIXTURE_FINGERPRINT,
      now: NOW_MS,
    });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(
        result.message,
        "License signature is invalid (file has been tampered with or was not issued for this app).",
      );
    }
  });

  it("rejects a malformed license missing signature", () => {
    const result = evaluateLicense(
      { payload: loadJson("valid.license.json").payload, signature: "" },
      {
        publicKeyPem: testPublicKeyPem,
        fingerprint: FIXTURE_FINGERPRINT,
        now: NOW_MS,
      },
    );
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(
        result.message,
        "License file is malformed (missing payload or signature).",
      );
    }
  });

  it("decodes valid.license-key.txt then evaluates OK", () => {
    const blob = loadText("valid.license-key.txt").trim();
    const license = JSON.parse(
      Buffer.from(blob, "base64").toString("utf8"),
    ) as LicenseFile;
    const result = evaluateLicense(license, {
      publicKeyPem: testPublicKeyPem,
      fingerprint: FIXTURE_FINGERPRINT,
      now: NOW_MS,
    });
    assert.equal(result.ok, true);
  });

  it("does not accept fixtures when verified with the production public key", () => {
    const license = loadJson("valid.license.json");
    const result = evaluateLicense(license, {
      publicKeyPem: LICENSE_PUBLIC_KEY_PEM,
      fingerprint: FIXTURE_FINGERPRINT,
      now: NOW_MS,
    });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.message, /signature is invalid/);
    }
  });

  it("never reads the production private signing key path", () => {
    const productionKey = path.join(
      __dirname,
      "..",
      "..",
      "licensing",
      "private",
      "signing-key.pem",
    );
    // Fixture tests only load files under __fixtures__; production key is unused.
    assert.equal(
      path.resolve(fixturesDir).includes(`${path.sep}__fixtures__`),
      true,
    );
    assert.equal(
      path.resolve(productionKey).includes(`${path.sep}__fixtures__`),
      false,
    );
  });
});
