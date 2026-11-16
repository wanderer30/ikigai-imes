/**
 * Next.js instrumentation hook.
 *
 * This file MUST live at src/instrumentation.ts (not the project root).
 * This app uses src/app, and Next.js 15.5 production `next build` collects
 * the hook from join(appDir, "..") === src/. A root-level instrumentation.ts
 * is loaded by `next dev` but is omitted from standalone output, so packaged
 * mDNS never starts.
 */
export async function register() {
  // Licensing is enforced only in the shipped production build. The packaged
  // launcher (tools/launcher.js) already gates startup on a valid license and
  // spawns the server with NODE_ENV=production, so this in-server check remains
  // active for real deployments. Skipping it in development lets `next dev` run
  // without a machine-bound license.json.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { createLogger, installProcessErrorHandlers } = await import(
      "@/lib/logger"
    );
    installProcessErrorHandlers();
    const log = createLogger("instrumentation");
    log.info("Application process starting", {
      nodeEnv: process.env.NODE_ENV,
      logDir: process.env.MES_LOG_DIR ?? "(default)",
    });

    try {
      const { db } = await import("@/lib/db");
      await db.$connect();
      log.info("Database connection probe succeeded");
    } catch (error) {
      const dbLog = createLogger("db");
      const message = error instanceof Error ? error.message : String(error);
      dbLog.error("Database connection probe failed", {
        operation: "db.$connect",
        errorMessage: message,
        err: error instanceof Error ? error : { message },
      });
      // Do not exit — launcher owns migrate/fail-loud for packaged runs.
    }

    try {
      const { startMesMdnsAdvertise } = await import("@/lib/mdns-advertise");
      const result = await startMesMdnsAdvertise();
      if (!result.ok) {
        log.error("mDNS bootstrap failed", { detail: result.detail });
      }
    } catch (error) {
      log.error("mDNS bootstrap failed", {
        err: error instanceof Error ? error : { message: String(error) },
      });
      console.error(
        "[mdns] FAILED to start. Pi mDNS discovery will not work. HTTP on the LAN IP still works.",
      );
    }

    // Complementary mDNS/Prisma cleanup on SIGTERM/SIGINT only — does not call
    // process.exit or set NEXT_MANUAL_SIG_HANDLE (preserves Next HTTP drain).
    try {
      const { installDefaultComplementaryShutdownHandlers } = await import(
        "@/lib/process-shutdown"
      );
      await installDefaultComplementaryShutdownHandlers();
    } catch (error) {
      log.warn("Complementary shutdown handlers failed to install", {
        err: error instanceof Error ? error : { message: String(error) },
      });
    }

    if (process.env.NODE_ENV === "production") {
      const { verifyLicenseOrExit } = await import("@/lib/license");
      verifyLicenseOrExit();
    }
  }
}
