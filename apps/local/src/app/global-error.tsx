"use client";

import { useEffect } from "react";
import { reportClientErrorAction } from "@/lib/actions/client-error.actions";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[global-error]", error.digest ?? error.message);
    reportClientErrorAction({
      message: error.message,
      digest: error.digest,
      pathname:
        typeof window !== "undefined" ? window.location.pathname : undefined,
      source: "global-error",
    }).catch((err) => console.warn("[client-error-report]", err));
  }, [error]);

  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: 32 }}>
        <h1>Application error</h1>
        <p>A critical error occurred. Please restart the application.</p>
        {error.digest ? <p>Reference: {error.digest}</p> : null}
        <button type="button" onClick={reset}>
          Try again
        </button>
      </body>
    </html>
  );
}
