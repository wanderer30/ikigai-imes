import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { requireAuth } from "@/lib/session";
import {
  listPersonnelEntriesByCategory,
  seedDefaultPersonnelNamesIfEmpty,
} from "@/lib/services/personnel.service";
import { AppHeader, PageContent } from "@/components/layout/app-header";
import { PersonnelConfigureClient } from "@/components/configure/PersonnelConfigureClient";

export default async function ConfigurePersonnelPage() {
  const session = await requireAuth();
  if (session.user.role !== UserRole.ADMIN) {
    redirect("/dashboard");
  }

  await seedDefaultPersonnelNamesIfEmpty();
  const groups = await listPersonnelEntriesByCategory();

  return (
    <PageContent>
      <AppHeader description="Manage name lists used in form dropdowns" />
      <PersonnelConfigureClient groups={groups} />
    </PageContent>
  );
}
