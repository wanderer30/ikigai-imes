"use client";

import { useEffect, useState, type FormEvent } from "react";
import { STANDARD_ASSEMBLY_LINES } from "@/lib/assembly/standard-assembly-lines";
import {
  createDeviceAction,
  updateDeviceAction,
} from "@/lib/actions/device-admin.actions";
import type { DeviceAdminRow } from "@/lib/services/device-admin.service";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type DeviceFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  device?: DeviceAdminRow | null;
  onCreatedToken?: (deviceCode: string, plaintextToken: string) => void;
  onSuccess: () => void;
};

export function DeviceFormDialog({
  open,
  onOpenChange,
  device,
  onCreatedToken,
  onSuccess,
}: DeviceFormDialogProps) {
  const isEdit = !!device;
  const [deviceCode, setDeviceCode] = useState("");
  const [name, setName] = useState("");
  const [lineCode, setLineCode] = useState<"1" | "2" | "3">("1");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (device) {
      setDeviceCode(device.deviceCode);
      setName(device.name);
      setLineCode(
        device.lineCode === "2" || device.lineCode === "3" ? device.lineCode : "1",
      );
    } else {
      setDeviceCode("");
      setName("");
      setLineCode("1");
    }
    setError(null);
  }, [device, open]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      if (isEdit && device) {
        const result = await updateDeviceAction(device.id, {
          name,
          lineCode,
        });
        if (!result.success) {
          setError(result.error ?? "Update failed");
          return;
        }
      } else {
        const result = await createDeviceAction({
          deviceCode,
          name,
          lineCode,
        });
        if (!result.success) {
          setError(result.error ?? "Create failed");
          return;
        }
        // Show the one-time token before any reload so the operator can copy it.
        onCreatedToken?.(result.data.device.deviceCode, result.data.plaintextToken);
        onOpenChange(false);
        return;
      }
      onOpenChange(false);
      onSuccess();
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit device" : "Register Raspberry Pi"}</DialogTitle>
        </DialogHeader>
        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="space-y-2">
            <label className="text-sm font-medium" htmlFor="deviceCode">
              Device code
            </label>
            <Input
              id="deviceCode"
              value={deviceCode}
              onChange={(e) => setDeviceCode(e.target.value)}
              disabled={isEdit || pending}
              placeholder="PI-LINE-01"
              required
            />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium" htmlFor="deviceName">
              Display name
            </label>
            <Input
              id="deviceName"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={pending}
              placeholder="Assembly Line 1 Raspberry Pi"
              required
            />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Assembly line</label>
            <Select
              value={lineCode}
              onValueChange={(value) => {
                if (value === "1" || value === "2" || value === "3") {
                  setLineCode(value);
                }
              }}
              disabled={pending}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select line" />
              </SelectTrigger>
              <SelectContent>
                {STANDARD_ASSEMBLY_LINES.map((line) => (
                  <SelectItem key={line.lineKey} value={line.lineKey}>
                    {line.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {isEdit ? "Save" : "Register"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
