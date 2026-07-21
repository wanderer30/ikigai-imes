import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { requireAuth } from "@/lib/session";
import { FormModePickerClient } from "@/components/forms/simple-builder/FormModePickerClient";

export default async function NewFormPage() {
  const session = await requireAuth();
  if (session.user.role !== UserRole.ADMIN) {
    redirect("/forms");
  }

  return <FormModePickerClient />;
}
