export async function register() {
  // Licensing is enforced only in the shipped production build. The packaged
  // launcher (tools/launcher.js) already gates startup on a valid license and
  // spawns the server with NODE_ENV=production, so this in-server check remains
  // active for real deployments. Skipping it in development lets `next dev` run
  // without a machine-bound license.json.
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NODE_ENV === "production"
  ) {
    const { verifyLicenseOrExit } = await import("@/lib/license");
    verifyLicenseOrExit();
  }
}
