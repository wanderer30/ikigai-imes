/**
 * Generates TEST-ONLY license fixtures under src/lib/license/__fixtures__/.
 *
 * Uses a dedicated Ed25519 keypair in that folder — never the production
 * signing key at licensing/private/signing-key.pem.
 *
 *   pnpm exec tsx tools/generate-license-fixtures.ts
 */
import {
  createPrivateKey,
  generateKeyPairSync,
  sign,
} from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "..");
const fixturesDir = path.join(root, "src", "lib", "license", "__fixtures__");

/** Fixed 64-char hex used as "this machine" in unit tests. */
export const FIXTURE_FINGERPRINT =
  "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const OTHER_FINGERPRINT =
  "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

type LicensePayload = {
  client: string;
  fingerprint: string;
  issuedAt: string;
  expiresAt: string;
};

function signPayload(
  payload: LicensePayload,
  privateKeyPem: string,
): { payload: LicensePayload; signature: string } {
  const payloadJson = JSON.stringify(payload);
  const signature = sign(
    null,
    Buffer.from(payloadJson),
    createPrivateKey(privateKeyPem),
  ).toString("base64");
  return { payload, signature };
}

function ensureTestKeypair(): { publicPem: string; privatePem: string } {
  mkdirSync(fixturesDir, { recursive: true });
  const privatePath = path.join(fixturesDir, "test-private-key.pem");
  const publicPath = path.join(fixturesDir, "test-public-key.pem");

  if (existsSync(privatePath) && existsSync(publicPath)) {
    return {
      privatePem: readFileSync(privatePath, "utf8"),
      publicPem: readFileSync(publicPath, "utf8"),
    };
  }

  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const privatePem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const publicPem = publicKey.export({ type: "spki", format: "pem" }).toString();
  writeFileSync(privatePath, privatePem, { mode: 0o600 });
  writeFileSync(publicPath, publicPem);
  console.log("Generated TEST-ONLY Ed25519 keypair in __fixtures__/");
  return { privatePem, publicPem };
}

function main(): void {
  const { privatePem } = ensureTestKeypair();

  const issuedAt = "2026-01-01T00:00:00.000Z";
  const validExpires = "2099-01-01T00:00:00.000Z";
  const expiredExpires = "2020-01-01T00:00:00.000Z";

  const valid = signPayload(
    {
      client: "Fixture Client",
      fingerprint: FIXTURE_FINGERPRINT,
      issuedAt,
      expiresAt: validExpires,
    },
    privatePem,
  );

  const expired = signPayload(
    {
      client: "Fixture Client",
      fingerprint: FIXTURE_FINGERPRINT,
      issuedAt,
      expiresAt: expiredExpires,
    },
    privatePem,
  );

  const mismatch = signPayload(
    {
      client: "Fixture Client",
      fingerprint: OTHER_FINGERPRINT,
      issuedAt,
      expiresAt: validExpires,
    },
    privatePem,
  );

  // Corrupt signature while keeping a well-formed base64-looking string.
  const invalidSignature = {
    payload: { ...valid.payload },
    signature: Buffer.from("not-a-valid-ed25519-signature-bytes!!").toString("base64"),
  };

  writeFileSync(
    path.join(fixturesDir, "valid.license.json"),
    `${JSON.stringify(valid, null, 2)}\n`,
  );
  writeFileSync(
    path.join(fixturesDir, "expired.license.json"),
    `${JSON.stringify(expired, null, 2)}\n`,
  );
  writeFileSync(
    path.join(fixturesDir, "machine-mismatch.license.json"),
    `${JSON.stringify(mismatch, null, 2)}\n`,
  );
  writeFileSync(
    path.join(fixturesDir, "invalid-signature.license.json"),
    `${JSON.stringify(invalidSignature, null, 2)}\n`,
  );

  const licenseKey = Buffer.from(JSON.stringify(valid)).toString("base64");
  writeFileSync(path.join(fixturesDir, "valid.license-key.txt"), licenseKey);

  writeFileSync(
    path.join(fixturesDir, "README.md"),
    `# License verification fixtures (TEST ONLY)

These files are **test-only**. They must never be used to license a production
client package and must never be copied into \`client packages/\`.

- \`test-private-key.pem\` / \`test-public-key.pem\` — dedicated Ed25519 pair for fixtures
- Production signing key remains at \`licensing/private/signing-key.pem\` (gitignored)
- Canonical test fingerprint (64 hex chars): \`${FIXTURE_FINGERPRINT}\`

Regenerate after changing payload shape:

\`\`\`bat
pnpm exec tsx tools/generate-license-fixtures.ts
\`\`\`
`,
  );

  console.log(`Fixtures written to ${fixturesDir}`);
  console.log(`  FIXTURE_FINGERPRINT=${FIXTURE_FINGERPRINT}`);
}

main();
