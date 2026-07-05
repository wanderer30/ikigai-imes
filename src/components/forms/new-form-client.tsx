"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createFormAction } from "@/lib/actions/form.actions";
import { AppHeader, PageContent, PageCard } from "@/components/layout/app-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export function NewFormClient() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const result = await createFormAction({
      name,
      description: description || null,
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
      <AppHeader description="Create a new form template" />
      <PageCard className="max-w-lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">Form Name</Label>
            <Input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="description">Description</Label>
            <Textarea
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          {error ? <p className="text-sm text-slate-600 dark:text-slate-400">{error}</p> : null}
          <div className="flex gap-2">
            <Button
              type="submit"
              disabled={loading}
              className="bg-blue-600 text-white hover:bg-blue-700"
            >
              {loading ? "Creating..." : "Create & Open Builder"}
            </Button>
            <Button type="button" variant="outline" onClick={() => router.push("/forms/manage")}>
              Cancel
            </Button>
          </div>
        </form>
      </PageCard>
    </PageContent>
  );
}
