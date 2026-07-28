"use client";

import { useEffect, useState } from "react";

/** True only after the component has mounted — use to defer client-only UI/state. */
export function useIsClient() {
  const [isClient, setIsClient] = useState(false);

  useEffect(() => {
    setIsClient(true);
  }, []);

  return isClient;
}
