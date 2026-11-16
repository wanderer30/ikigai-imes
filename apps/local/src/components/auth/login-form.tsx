"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, Paperclip } from "lucide-react";
import { loginSchema, type LoginInput } from "@/lib/validation/auth.schema";
import { logLoginAction } from "@/lib/actions/auth.actions";
import { safeCallbackUrl } from "@/lib/utils/safe-callback-url";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";

export function LoginForm() {
  const searchParams = useSearchParams();
  const callbackUrl = safeCallbackUrl(searchParams.get("callbackUrl"));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: "", password: "" },
  });

  async function onSubmit(values: LoginInput) {
    setLoading(true);
    setError(null);

    const result = await signIn("credentials", {
      username: values.username,
      password: values.password,
      redirect: false,
    });

    setLoading(false);

    if (result?.error) {
      setError("Invalid username or password");
      return;
    }

    // Fire-and-forget: audit logging shouldn't block or risk the login
    // transition. Awaiting a server action here previously surfaced as
    // "An unexpected response was received from the server" when it raced
    // against the page navigating away mid-request.
    logLoginAction().catch((err) => console.warn("[login-audit]", err));

    // signIn() can resolve before the session cookie it sets is actually
    // visible to a subsequent request — navigating immediately risks
    // middleware seeing no session yet and bouncing back to /login (which
    // then needed a manual refresh to clear). Poll the session endpoint
    // until the cookie is confirmed readable, then do a full browser
    // navigation (not router.push) so the dashboard request definitely
    // carries it.
    const session = await waitForSession();
    if (
      session?.user?.mustChangePassword ||
      session?.user?.passwordGateError
    ) {
      window.location.href = "/change-password";
      return;
    }
    window.location.href = callbackUrl;
  }

  async function waitForSession(): Promise<{
    user?: {
      mustChangePassword?: boolean;
      passwordGateError?: boolean;
    };
  } | null> {
    for (let attempt = 0; attempt < 10; attempt++) {
      const res = await fetch("/api/auth/session", { cache: "no-store" });
      const session = await res.json().catch(() => null);
      if (session?.user) return session;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return null;
  }

  return (
    <div className="relative w-full">
      <div className="papyrus-tape" aria-hidden />
      <div className="papyrus-paper-lifted relative rounded-sm p-8">
        <div
          className="absolute -top-3 left-1/2 -translate-x-1/2 text-[#94a3b8]"
          aria-hidden
        >
          <Paperclip className="size-5 rotate-45" />
        </div>

        <div className="mb-6 flex flex-col items-center text-center">
          <BrandLogo variant="auto" markSize={40} className="mb-4" priority />
          <h2 className="font-heading text-xl font-semibold text-foreground">
            Welcome back
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Please enter your details
          </p>
        </div>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="username"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Username</FormLabel>
                  <FormControl>
                    <Input autoComplete="username" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Password</FormLabel>
                  <FormControl>
                    <div className="relative">
                      <Input
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        className="pr-9"
                        {...field}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute inset-y-0 right-0 flex items-center px-2.5 text-muted-foreground hover:text-foreground"
                        tabIndex={-1}
                        aria-label={
                          showPassword ? "Hide password" : "Show password"
                        }
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {error ? (
              <p className="text-sm text-destructive">{error}</p>
            ) : null}
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Signing in..." : "Sign In"}
            </Button>
          </form>
        </Form>
      </div>
    </div>
  );
}
