/**
 * Computes a machine fingerprint for the host it's run on.
 *
 * Run this ON YOUR OWN machine if you need a fingerprint outside of the
 * client package flow (e.g. testing). For an actual client, they run
 * tools/fingerprint.bat from their delivered package instead — this script
 * is the dev-side equivalent using the same logic as src/lib/fingerprint.ts.
 *
 *   npx tsx tools/fingerprint-cli.ts
 *
 * It prints a fingerprint string. Send that string back to whoever issues
 * licenses (issue-license.ts) — it gets embedded in the signed license file
 * and checked again every time the app boots.
 */
import { hostname, platform, arch } from "node:os";
import { currentFingerprint } from "../src/lib/fingerprint";

const fingerprint = currentFingerprint();

console.log("Machine fingerprint (send this to the license issuer):\n");
console.log(fingerprint);
console.log(`\nHost: ${hostname()} (${platform()}/${arch()})`);
