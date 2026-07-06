"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";

export type PaletteForm = {
  id: string;
  name: string;
  fieldCount: number;
};

type FormPaletteProps = {
  forms: PaletteForm[];
};

export function FormPalette({ forms }: FormPaletteProps) {
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return forms;
    return forms.filter((f) => f.name.toLowerCase().includes(q));
  }, [forms, search]);

  function onDragStart(
    event: React.DragEvent,
    form: PaletteForm,
  ) {
    event.dataTransfer.setData(
      "application/workflow-form",
      JSON.stringify(form),
    );
    event.dataTransfer.effectAllowed = "move";
  }

  return (
    <div className="flex h-full flex-col border-r border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
      <div className="border-b border-gray-200 p-3 dark:border-gray-800">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Forms
        </p>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 w-full rounded-md border border-input bg-background pl-8 pr-2 text-sm outline-none focus:ring-1 focus:ring-ring"
          />
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-2">
        <p className="mb-2 px-1 text-[10px] font-medium uppercase text-muted-foreground">
          Published forms
        </p>
        <ul className="space-y-1">
          {filtered.map((form) => (
            <li key={form.id}>
              <div
                draggable
                onDragStart={(e) => onDragStart(e, form)}
                className="cursor-grab rounded-md border border-gray-200 bg-gray-50 px-2.5 py-2 text-sm active:cursor-grabbing dark:border-gray-700 dark:bg-gray-800/50"
              >
                <p className="truncate font-medium text-foreground">{form.name}</p>
                <p className="text-xs text-muted-foreground">{form.fieldCount} fields</p>
              </div>
            </li>
          ))}
        </ul>
        {filtered.length === 0 ? (
          <p className="px-1 py-4 text-center text-xs text-muted-foreground">
            No published forms found
          </p>
        ) : null}
      </div>
      <p className="border-t border-gray-200 p-2 text-[10px] text-muted-foreground dark:border-gray-800">
        Drag forms onto the canvas
      </p>
    </div>
  );
}
