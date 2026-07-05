"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createFormAction } from "@/lib/actions/form.actions";
import { AppHeader, PageContent, PageCard } from "@/components/layout/app-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function NewFormClient() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;

    setLoading(true);
    setError(null);

    const result = await createFormAction({
      name: name.trim(),
      description: null,
    });

    setLoading(false);

    if (!result.success || !result.data) {
      setError(result.error ?? "Failed to create form");
      return;
    }

    router.push(`/forms/${result.data.id}`);
  }

  return (
    <PageContent>
      <AppHeader description="Give your form a name, then add fields in the builder." />
      <PageCard className="max-w-md">
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="name">Form name</Label>
            <Input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Daily Production Report"
              className="h-11 text-base"
              autoFocus
              required
            />
          </div>

          {error ? <p className="text-sm text-red-600 dark:text-red-400">{error}</p> : null}

          <div className="flex gap-2">
            <Button
              type="submit"
              disabled={loading || !name.trim()}
              className="h-10 bg-blue-600 px-6 text-white hover:bg-blue-700"
            >
              {loading ? "Creating..." : "Continue"}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-10"
              onClick={() => router.push("/forms/manage")}
            >
              Cancel
            </Button>
          </div>
        </form>
      </PageCard>
    </PageContent>
  );
}
