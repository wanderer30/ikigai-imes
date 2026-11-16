import { redirect } from "next/navigation";
import { ChangePasswordForm } from "@/components/auth/change-password-form";
import { requireAuthAllowPasswordChange } from "@/lib/session";

export default async function ChangePasswordPage() {
  const session = await requireAuthAllowPasswordChange().catch(() => null);
  if (!session?.user) {
    redirect("/login");
  }

  if (!session.user.mustChangePassword && !session.user.passwordGateError) {
    redirect("/dashboard");
  }

  return (
    <main className="flex min-h-svh items-center justify-center bg-background p-6">
      <ChangePasswordForm
        username={session.user.username}
        gateError={Boolean(session.user.passwordGateError)}
      />
    </main>
  );
}
