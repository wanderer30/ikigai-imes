// Helper for tools/create-license.bat: looks up the intended expiry recorded
// by build-exe.ts in client packages/<Client Name>/client-info.txt (raw client
// folder name). Also tries the slugified folder for older layouts.
const { readFileSync, existsSync } = require("node:fs");
const path = require("node:path");

const client = process.argv[2];
if (!client) process.exit(0);

const slug = client.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const packagesRoot = path.join(__dirname, "..", "client packages");
const candidates = [
  path.join(packagesRoot, client, "client-info.txt"),
  path.join(packagesRoot, slug, "client-info.txt"),
  // Legacy path (pre client-packages rename)
  path.join(__dirname, "..", "dist-client", slug, "client-info.txt"),
];

const infoPath = candidates.find((p) => existsSync(p));
if (!infoPath) process.exit(0);

const content = readFileSync(infoPath, "utf8");
const match = content.match(/^intendedExpiry=(.+)$/m);
if (!match) process.exit(0);

const value = match[1].trim();
if (!value || value.startsWith("(")) process.exit(0);

console.log(value);
