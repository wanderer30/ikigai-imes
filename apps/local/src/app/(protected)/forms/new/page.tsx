import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import { requireAuth, isDeveloper } from "@/lib/session";
import { FormModePickerClient } from "@/components/forms/simple-builder/FormModePickerClient";

export default async function NewFormPage() {
  const session = await requireAuth();
  if (
    session.user.role !== UserRole.ADMIN ||
    !isDeveloper(session.user.role as UserRole, session.user.username)
  ) {
    redirect("/forms/assembly");
  }

  return <FormModePickerClient />;
}
