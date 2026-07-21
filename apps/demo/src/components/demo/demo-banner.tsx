"use client";

import { useTransition } from "react";
import { RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { resetDemoAction } from "@/lib/actions/demo.actions";

export function DemoBanner() {
  const [pending, startTransition] = useTransition();

  function onReset() {
    startTransition(async () => {
      try {
        await resetDemoAction();
        toast.success("Demo data reset. Sign in again if needed.");
        window.location.href = "/login";
      } catch {
        toast.error("Could not reset demo data.");
      }
    });
  }

  return (
    <div className="flex items-center justify-between gap-3 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm text-amber-950 dark:text-amber-100">
      <p>
        <span className="font-medium">Demo mode</span>
        {" — "}
        data is temporary and cleared when this browser session ends.
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={onReset}
        className="shrink-0 border-amber-600/40 bg-background/60"
      >
        <RotateCcw className="size-3.5" />
        {pending ? "Resetting…" : "Reset demo"}
      </Button>
    </div>
  );
}
