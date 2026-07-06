"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { createWorkflowAction } from "@/lib/actions/workflow.actions";
import { PageCard, PageContent } from "@/components/layout/app-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export function NewWorkflowClient() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Name is required");
      return;
    }
    setLoading(true);
    const result = await createWorkflowAction({
      name: name.trim(),
      description: description.trim() || undefined,
    });
    setLoading(false);
    if (!result.success || !result.data) {
      toast.error(result.error ?? "Failed to create workflow");
      return;
    }
    toast.success("Workflow created");
    router.push(`/workflows/${result.data.id}`);
  }

  return (
    <PageContent>
      <PageCard className="mx-auto max-w-lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">Workflow name</Label>
            <Input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Molding Production Flow"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="description">Description (optional)</Label>
            <Textarea
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
            />
          </div>
          <div className="flex gap-2">
            <Button type="submit" disabled={loading}>
              {loading ? "Creating..." : "Create Workflow"}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => router.push("/workflows")}
            >
              Cancel
            </Button>
          </div>
        </form>
      </PageCard>
    </PageContent>
  );
}
