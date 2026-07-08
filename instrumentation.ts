export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { verifyLicenseOrExit } = await import("@/lib/license");
    verifyLicenseOrExit();
  }
}
