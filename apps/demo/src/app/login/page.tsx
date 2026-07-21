import { Suspense } from "react";
import { LoginForm } from "@/components/auth/login-form";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { DemoBanner } from "@/components/demo/demo-banner";

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <DemoBanner />
      <div className="relative flex flex-1 items-center justify-center papyrus-canvas p-4">
        <div className="absolute right-4 top-4 z-10">
          <ThemeToggle />
        </div>
        <div className="w-full max-w-md space-y-4">
          <p className="text-center text-sm text-muted-foreground">
            Demo accounts:{" "}
            <code className="text-foreground">admin / admin123</code>
            {" · "}
            <code className="text-foreground">user / user123</code>
          </p>
          <Suspense
            fallback={
              <div className="text-sm text-muted-foreground">Loading...</div>
            }
          >
            <LoginForm />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
