"use client";

import { useState, useTransition } from "react";
import { PersonnelCategory } from "@prisma/client";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  addPersonnelNameAction,
  deletePersonnelNameAction,
} from "@/lib/actions/personnel.actions";
import { PERSONNEL_CATEGORY_LABELS } from "@/lib/services/personnel.service";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { surfaces } from "@/lib/ui/theme";

type PersonnelEntry = {
  id: string;
  category: PersonnelCategory;
  name: string;
};

type PersonnelConfigureClientProps = {
  groups: {
    category: PersonnelCategory;
    label: string;
    entries: PersonnelEntry[];
  }[];
};

export function PersonnelConfigureClient({ groups }: PersonnelConfigureClientProps) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {groups.map((group) => (
        <PersonnelGroupPanel key={group.category} group={group} />
      ))}
    </div>
  );
}

function PersonnelGroupPanel({
  group,
}: {
  group: PersonnelConfigureClientProps["groups"][number];
}) {
  const [name, setName] = useState("");
  const [isPending, startTransition] = useTransition();

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;

    startTransition(async () => {
      const result = await addPersonnelNameAction(group.category, trimmed);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      setName("");
      toast.success(`${PERSONNEL_CATEGORY_LABELS[group.category]} updated`);
    });
  }

  function handleDelete(id: string) {
    startTransition(async () => {
      const result = await deletePersonnelNameAction(id);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success("Name removed");
    });
  }

  return (
    <section className={cn("rounded-lg border p-4", surfaces.card)}>
      <h2 className="mb-3 text-sm font-semibold text-foreground">{group.label}</h2>
      <form onSubmit={handleAdd} className="mb-4 flex gap-2">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={`Add ${group.label.slice(0, -1).toLowerCase()} name…`}
          className="h-9"
          disabled={isPending}
        />
        <Button type="submit" size="sm" disabled={isPending || !name.trim()}>
          Add
        </Button>
      </form>
      {group.entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">No names configured yet.</p>
      ) : (
        <ul className="space-y-1">
          {group.entries.map((entry) => (
            <li
              key={entry.id}
              className="flex items-center justify-between rounded-md border px-3 py-2 text-sm"
            >
              <span>{entry.name}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 text-muted-foreground hover:text-destructive"
                onClick={() => handleDelete(entry.id)}
                disabled={isPending}
                aria-label={`Remove ${entry.name}`}
              >
                <Trash2 className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
