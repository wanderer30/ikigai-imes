"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, GripVertical, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { getSectionGridClass } from "@/lib/services/form-sections";
import {
  useFormBuilderStore,
  type BuilderSection,
} from "@/lib/stores/form-builder.store";
import { FieldCard } from "@/components/forms/builder/FieldCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type SectionCardProps = {
  section: BuilderSection;
  index: number;
  total: number;
  disabled: boolean;
};

function ColumnPreview({ columns }: { columns: 1 | 2 | 3 | 4 }) {
  return (
    <div className="flex gap-1">
      {Array.from({ length: columns }).map((_, i) => (
        <div
          key={i}
          className="h-6 flex-1 rounded border border-dashed border-slate-300 bg-slate-100 dark:border-slate-600 dark:bg-slate-800"
        />
      ))}
    </div>
  );
}

export function SectionCard({ section, index, total, disabled }: SectionCardProps) {
  const updateSectionTitle = useFormBuilderStore((s) => s.updateSectionTitle);
  const updateSectionColumns = useFormBuilderStore((s) => s.updateSectionColumns);
  const moveSectionUp = useFormBuilderStore((s) => s.moveSectionUp);
  const moveSectionDown = useFormBuilderStore((s) => s.moveSectionDown);
  const removeSection = useFormBuilderStore((s) => s.removeSection);
  const addField = useFormBuilderStore((s) => s.addField);
  const sections = useFormBuilderStore((s) => s.sections);

  const [confirmDelete, setConfirmDelete] = useState(false);

  const columnOptions = [1, 2, 3, 4] as const;
  const gridClass = getSectionGridClass(section.columns);

  function handleDelete() {
    if (section.fields.length > 1 && section.fields.some((f) => f.label.trim())) {
      setConfirmDelete(true);
      return;
    }
    removeSection(section.clientId);
  }

  return (
    <>
      <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 dark:border-slate-700">
          <div className="flex flex-wrap items-center gap-2">
            <GripVertical className="size-4 text-slate-300 dark:text-slate-600" />
            <Input
              value={section.title}
              disabled={disabled}
              onChange={(e) => updateSectionTitle(section.clientId, e.target.value)}
              className="max-w-xs font-medium"
              placeholder="Section title"
            />
            <div className="ml-auto flex items-center gap-1">
              {!disabled ? (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    disabled={index === 0}
                    onClick={() => moveSectionUp(section.clientId)}
                  >
                    <ChevronUp className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    disabled={index === total - 1}
                    onClick={() => moveSectionDown(section.clientId)}
                  >
                    <ChevronDown className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    disabled={sections.length <= 1}
                    onClick={handleDelete}
                  >
                    <Trash2 className="size-4 text-slate-400" />
                  </Button>
                </>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-medium text-slate-500">Layout:</span>
            <div className="flex gap-1">
              {columnOptions.map((col) => (
                <button
                  key={col}
                  type="button"
                  disabled={disabled}
                  onClick={() => updateSectionColumns(section.clientId, col)}
                  className={cn(
                    "rounded-md border px-3 py-1 text-xs font-medium transition-colors",
                    section.columns === col
                      ? "border-blue-600 bg-blue-600 text-white"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300",
                  )}
                >
                  {col}
                </button>
              ))}
            </div>
            <span className="text-xs text-slate-400">col{section.columns === 1 ? "" : "s"}</span>
          </div>

          <ColumnPreview columns={section.columns} />
        </div>

        <div className="p-4">
          <div className={cn("grid gap-3", gridClass)}>
            {section.fields.map((field, fieldIndex) => (
              <div
                key={field.clientId}
                className={cn(
                  field.columnSpan >= section.columns
                    ? "col-span-full"
                    : field.columnSpan === 3
                      ? "col-span-full lg:col-span-3"
                      : field.columnSpan === 2
                        ? "col-span-full md:col-span-2"
                        : "col-span-1",
                )}
              >
                <FieldCard
                  field={field}
                  sectionId={section.clientId}
                  sectionColumns={section.columns}
                  index={fieldIndex}
                  total={section.fields.length}
                  disabled={disabled}
                />
              </div>
            ))}
          </div>

          {!disabled ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-4"
              onClick={() => addField(section.clientId)}
            >
              <Plus className="mr-2 size-4" />
              Add Field
            </Button>
          ) : null}
        </div>
      </div>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete section &quot;{section.title}&quot;?</AlertDialogTitle>
            <AlertDialogDescription>
              This section has {section.fields.length} field(s). They will be removed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-blue-600 text-white hover:bg-blue-700"
              onClick={() => {
                removeSection(section.clientId);
                setConfirmDelete(false);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
