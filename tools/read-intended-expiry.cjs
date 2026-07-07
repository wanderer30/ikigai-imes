// Helper for tools/create-license.bat: looks up the intended expiry recorded
// by build-exe.ts in dist-client/<slug>/client-info.txt, using the same slug
// rule as build-exe.ts so the two stay in sync.
const { readFileSync, existsSync } = require("node:fs");
const path = require("node:path");

const client = process.argv[2];
if (!client) process.exit(0);

const slug = client.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const infoPath = path.join(__dirname, "..", "dist-client", slug, "client-info.txt");

if (!existsSync(infoPath)) process.exit(0);

const content = readFileSync(infoPath, "utf8");
const match = content.match(/^intendedExpiry=(.+)$/m);
if (!match) process.exit(0);

const value = match[1].trim();
if (!value || value.startsWith("(")) process.exit(0);

console.log(value);
