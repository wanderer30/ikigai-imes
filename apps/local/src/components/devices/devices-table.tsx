"use client";

import { useState } from "react";
import { MoreHorizontal, Pencil, Plus, Power, KeyRound } from "lucide-react";
import { toast } from "sonner";
import {
  rotateDeviceTokenAction,
  updateDeviceAction,
} from "@/lib/actions/device-admin.actions";
import { standardAssemblyLineLabel } from "@/lib/assembly/standard-assembly-lines";
import type { DeviceAdminRow } from "@/lib/services/device-admin.service";
import {
  devicePresenceLabel,
  devicePresenceStatus,
} from "@/lib/services/device-presence";
import { statusBadge } from "@/lib/ui/theme";
import { DataPanel, NestedTable } from "@/components/layout/app-header";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DeviceFormDialog } from "@/components/devices/device-form-dialog";
import { DeviceTokenDialog } from "@/components/devices/device-token-dialog";

type DevicesTableProps = {
  devices: DeviceAdminRow[];
};

export function DevicesTable({ devices }: DevicesTableProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selected, setSelected] = useState<DeviceAdminRow | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [tokenDialog, setTokenDialog] = useState<{
    deviceCode: string;
    plaintextToken: string;
  } | null>(null);

  function handleCreate() {
    setSelected(null);
    setDialogOpen(true);
  }

  function handleEdit(device: DeviceAdminRow) {
    setSelected(device);
    setDialogOpen(true);
  }

  async function handleToggleActive(device: DeviceAdminRow) {
    setPendingId(device.id);
    const result = await updateDeviceAction(device.id, {
      isActive: !device.isActive,
    });
    setPendingId(null);
    if (!result.success) {
      toast.error(result.error ?? "Failed to update status");
      return;
    }
    toast.success(device.isActive ? "Device deactivated" : "Device activated");
    window.location.reload();
  }

  async function handleRotate(device: DeviceAdminRow) {
    if (
      !window.confirm(
        `Rotate token for ${device.deviceCode}? The Pi must be updated with the new token.`,
      )
    ) {
      return;
    }
    setPendingId(device.id);
    const result = await rotateDeviceTokenAction(device.id);
    setPendingId(null);
    if (!result.success) {
      toast.error(result.error ?? "Failed to rotate token");
      return;
    }
    setTokenDialog({
      deviceCode: result.data.device.deviceCode,
      plaintextToken: result.data.plaintextToken,
    });
  }

  return (
    <>
      <DataPanel>
        <div className="flex justify-end">
          <Button type="button" onClick={handleCreate} className="h-10">
            <Plus className="mr-2 size-4" />
            Register device
          </Button>
        </div>
        <NestedTable>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Device code</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Assembly line</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Last seen</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {devices.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-muted-foreground">
                    No devices registered yet.
                  </TableCell>
                </TableRow>
              ) : (
                devices.map((device) => (
                  <TableRow key={device.id}>
                    <TableCell className="font-mono text-sm">
                      {device.deviceCode}
                    </TableCell>
                    <TableCell>{device.name}</TableCell>
                    <TableCell>
                      {device.lineCode
                        ? standardAssemblyLineLabel(device.lineCode)
                        : "Unassigned"}
                    </TableCell>
                    <TableCell>
                      <span
                        className={statusBadge(
                          device.isActive ? "primary" : "muted",
                        )}
                      >
                        {device.isActive ? "Active" : "Inactive"}
                      </span>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-sm">
                      {(() => {
                        const presence = devicePresenceStatus(device.lastSeenAt);
                        const tone =
                          presence === "online"
                            ? "primary"
                            : presence === "offline"
                              ? "soft"
                              : "muted";
                        return (
                          <div className="flex flex-col gap-1 items-start">
                            <span className={statusBadge(tone)}>
                              {devicePresenceLabel(presence)}
                            </span>
                            {device.lastSeenAt
                              ? new Date(device.lastSeenAt).toLocaleString()
                              : null}
                          </div>
                        );
                      })()}
                    </TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-8"
                              disabled={pendingId === device.id}
                            />
                          }
                        >
                          <MoreHorizontal className="size-4" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => handleEdit(device)}>
                            <Pencil className="size-4" />
                            Edit
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => handleToggleActive(device)}>
                            <Power className="size-4" />
                            {device.isActive ? "Deactivate" : "Activate"}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem onClick={() => handleRotate(device)}>
                            <KeyRound className="size-4" />
                            Rotate token
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </NestedTable>
      </DataPanel>

      <DeviceFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        device={selected}
        onCreatedToken={(deviceCode, plaintextToken) =>
          setTokenDialog({ deviceCode, plaintextToken })
        }
        onSuccess={() => window.location.reload()}
      />

      <DeviceTokenDialog
        open={!!tokenDialog}
        onOpenChange={(open) => {
          if (!open) {
            setTokenDialog(null);
            // Reload after the one-time token dialog closes (create or rotate).
            window.location.reload();
          }
        }}
        deviceCode={tokenDialog?.deviceCode ?? ""}
        plaintextToken={tokenDialog?.plaintextToken ?? ""}
      />
    </>
  );
}
