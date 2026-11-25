"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

type DeviceTokenDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deviceCode: string;
  plaintextToken: string;
};

export function DeviceTokenDialog({
  open,
  onOpenChange,
  deviceCode,
  plaintextToken,
}: DeviceTokenDialogProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(plaintextToken);
      setCopied(true);
      toast.success("Token copied");
    } catch {
      toast.error("Unable to copy token");
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setCopied(false);
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Device token for {deviceCode}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Copy this token into the Pi&apos;s protected{" "}
          <code className="text-xs">/etc/ikigai-mes/relaylog.env</code> as{" "}
          <code className="text-xs">DEVICE_TOKEN</code>. It is shown only once
          and cannot be retrieved later.
        </p>
        <Input readOnly value={plaintextToken} className="font-mono text-xs" />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={handleCopy}>
            {copied ? "Copied" : "Copy token"}
          </Button>
          <Button type="button" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
