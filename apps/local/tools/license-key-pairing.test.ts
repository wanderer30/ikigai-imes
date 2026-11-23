/**
 * CI-safe pairing tests: mismatch detection never needs the production private key.
 * Optional local match check runs only when licensing/private/signing-key.pem exists.
 */
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { LICENSE_PUBLIC_KEY_PEM } from "../src/lib/license-public-key";
import {
  assertProductionLicenseKeyPair,
  checkLicenseKeyPair,
  extractPublicKeyPemFromModuleSource,
  spkiSha256,
} from "./license-key-pairing";

const root = path.resolve(__dirname, "..");
const productionPrivatePath = path.join(root, "licensing", "private", "signing-key.pem");

describe("license-key-pairing (CI-safe)", () => {
  it("detects a mismatch between an ephemeral private key and the embedded public key", () => {
    const { privateKey } = generateKeyPairSync("ed25519");
    const privatePem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const result = checkLicenseKeyPair(privatePem, LICENSE_PUBLIC_KEY_PEM);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.notEqual(result.derivedSpkiSha256, result.embeddedSpkiSha256);
      assert.match(result.message, /does not match the embedded license public key/);
      assert.doesNotMatch(result.message, /BEGIN PRIVATE KEY/);
    }
  });

  it("accepts a matching ephemeral pair", () => {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const privatePem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const publicPem = publicKey.export({ type: "spki", format: "pem" }).toString();
    const result = checkLicenseKeyPair(privatePem, publicPem);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.spkiSha256, spkiSha256(publicPem));
    }
  });

  it("extracts the same PEM the app module exports", () => {
    const moduleSource = readFileSync(
      path.join(root, "src", "lib", "license-public-key.ts"),
      "utf8",
    );
    const extracted = extractPublicKeyPemFromModuleSource(moduleSource);
    assert.equal(spkiSha256(extracted), spkiSha256(LICENSE_PUBLIC_KEY_PEM));
  });

  it("does not treat fixture public key as the production embedded key", () => {
    const fixturePub = readFileSync(
      path.join(root, "src", "lib", "license", "__fixtures__", "test-public-key.pem"),
      "utf8",
    );
    assert.notEqual(spkiSha256(fixturePub), spkiSha256(LICENSE_PUBLIC_KEY_PEM));
  });
});

describe("license-key-pairing (local production private, optional)", () => {
  it(
    "asserts production private key pairs with LICENSE_PUBLIC_KEY_PEM when present",
    { skip: !existsSync(productionPrivatePath) },
    () => {
      const { spkiSha256: hash } = assertProductionLicenseKeyPair(root);
      assert.equal(hash, spkiSha256(LICENSE_PUBLIC_KEY_PEM));
      assert.equal(hash.length, 64);
    },
  );
});
