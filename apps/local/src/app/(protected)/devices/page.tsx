import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { requireAuth } from "@/lib/session";
import { listDevices } from "@/lib/services/device-admin.service";
import { AppHeader, PageContent } from "@/components/layout/app-header";
import { DevicesTable } from "@/components/devices/devices-table";

export default async function DevicesPage() {
  const session = await requireAuth();
  if (session.user.role !== UserRole.ADMIN) {
    redirect("/forms");
  }

  const devices = await listDevices();

  return (
    <PageContent>
      <AppHeader description="Register Raspberry Pi gateways and assign assembly lines" />
      <DevicesTable devices={devices} />
    </PageContent>
  );
}
