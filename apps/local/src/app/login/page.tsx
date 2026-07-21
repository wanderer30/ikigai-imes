import { Suspense } from "react";
import { LoginForm } from "@/components/auth/login-form";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export default function LoginPage() {
  return (
    <div className="relative flex min-h-screen items-center justify-center papyrus-canvas p-4">
      <div className="absolute right-4 top-4 z-10">
        <ThemeToggle />
      </div>
      <Suspense
        fallback={
          <div className="text-sm text-muted-foreground">Loading...</div>
        }
      >
        <LoginForm />
      </Suspense>
    </div>
  );
}
