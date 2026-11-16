import { redirect } from "next/navigation";
import { UserRole } from "@prisma/client";
import {
  PasswordChangeRequiredError,
  requireAuth,
  isDeveloper,
} from "@/lib/session";
import { getPublishedFormDepartments } from "@/lib/services/form.service";
import { filterVisibleDepartments } from "@/lib/constants/feature-flags";
import type { FormDepartment } from "@/lib/constants/form-departments";
import { createLogger } from "@/lib/logger";
import { AppShell } from "@/components/layout/app-shell";

const log = createLogger("protected-layout");

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let session;
  try {
    session = await requireAuth();
  } catch (error) {
    if (error instanceof PasswordChangeRequiredError) {
      redirect("/change-password");
    }
    redirect("/login");
  }

  let availableDepartments: FormDepartment[] = [];
  try {
    availableDepartments = filterVisibleDepartments(
      await getPublishedFormDepartments(),
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log.error("Failed to load published form departments", {
      errorMessage: message,
      err: error instanceof Error ? error : { message },
    });
  }

  return (
    <AppShell
      userRole={session.user.role as UserRole}
      userName={session.user.name ?? session.user.username}
      isDeveloper={isDeveloper(session.user.role as UserRole, session.user.username)}
      availableDepartments={availableDepartments}
    >
      {children}
    </AppShell>
  );
}
