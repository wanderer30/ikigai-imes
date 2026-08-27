"use server";

import { actionOk } from "@/lib/actions/action-result";
import { createLogger } from "@/lib/logger";

const log = createLogger("client-error");

/** Process-local rate limit: max reports per rolling window (unauthenticated action). */
const RATE_LIMIT_MAX = 30;
const RATE_LIMIT_WINDOW_MS = 60_000;
const reportTimestamps: number[] = [];

type ClientErrorReport = {
  message?: string;
  digest?: string;
  pathname?: string;
  source?: "error-boundary" | "global-error";
};

function allowClientErrorReport(): boolean {
  const now = Date.now();
  while (reportTimestamps.length > 0 && reportTimestamps[0]! < now - RATE_LIMIT_WINDOW_MS) {
    reportTimestamps.shift();
  }
  if (reportTimestamps.length >= RATE_LIMIT_MAX) return false;
  reportTimestamps.push(now);
  return true;
}

/**
 * Persist client React error-boundary failures into durable server logs.
 * Never throws — reporting must not break the error UI.
 * Rate-limited to limit LAN abuse / disk fill (action is unauthenticated).
 */
export async function reportClientErrorAction(report: ClientErrorReport) {
  try {
    if (!allowClientErrorReport()) {
      return actionOk();
    }
    const message =
      typeof report.message === "string" && report.message.trim()
        ? report.message.trim().slice(0, 500)
        : "(no message)";
    log.error("Client error boundary", {
      operation: "reportClientError",
      source: report.source ?? "error-boundary",
      digest:
        typeof report.digest === "string"
          ? report.digest.slice(0, 120)
          : undefined,
      pathname:
        typeof report.pathname === "string"
          ? report.pathname.slice(0, 300)
          : undefined,
      errorMessage: message,
    });
  } catch {
    // Logging must never crash the error page
  }
  return actionOk();
}
