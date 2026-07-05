"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, Plus, Settings2, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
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
  simple?: boolean;
};

export function SectionCard({
  section,
  index,
  total,
  disabled,
  simple = false,
}: SectionCardProps) {
  const updateSectionTitle = useFormBuilderStore((s) => s.updateSectionTitle);
  const updateSectionColumns = useFormBuilderStore((s) => s.updateSectionColumns);
  const moveSectionUp = useFormBuilderStore((s) => s.moveSectionUp);
  const moveSectionDown = useFormBuilderStore((s) => s.moveSectionDown);
  const removeSection = useFormBuilderStore((s) => s.removeSection);
  const addField = useFormBuilderStore((s) => s.addField);
  const sections = useFormBuilderStore((s) => s.sections);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showLayout, setShowLayout] = useState(!simple);

  const columnOptions = [1, 2, 3, 4] as const;
  const showSectionChrome = !simple || total > 1 || section.columns > 1;

  function handleDelete() {
    if (section.fields.length > 1 && section.fields.some((f) => f.label.trim())) {
      setConfirmDelete(true);
      return;
    }
    removeSection(section.clientId);
  }

  return (
    <>
      <div
        className={cn(
          showSectionChrome && "rounded-lg border border-slate-200 dark:border-slate-700",
        )}
      >
        {showSectionChrome ? (
          <div className="border-b border-slate-200 p-4 dark:border-slate-700">
            <div className="flex flex-wrap items-center gap-2">
              {total > 1 ? (
                <Input
                  value={section.title}
                  disabled={disabled}
                  onChange={(e) => updateSectionTitle(section.clientId, e.target.value)}
                  className="max-w-xs h-9 font-medium"
                  placeholder="Section name"
                />
              ) : (
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  {section.title || "Fields"}
                </p>
              )}

              {!disabled && total > 1 ? (
                <div className="ml-auto flex items-center gap-0.5">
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
                </div>
              ) : null}
            </div>

            {(showLayout || section.columns > 1) && !disabled ? (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-xs text-slate-500">Columns per row:</span>
                {columnOptions.map((col) => (
                  <button
                    key={col}
                    type="button"
                    disabled={disabled}
                    onClick={() => updateSectionColumns(section.clientId, col)}
                    className={cn(
                      "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                      section.columns === col
                        ? "border-slate-800 bg-slate-800 text-white dark:border-slate-200 dark:bg-slate-200 dark:text-slate-900"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-400",
                    )}
                  >
                    {col}
                  </button>
                ))}
              </div>
            ) : simple && !disabled ? (
              <button
                type="button"
                className="mt-2 flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
                onClick={() => setShowLayout(true)}
              >
                <Settings2 className="size-3.5" />
                Change column layout
              </button>
            ) : null}
          </div>
        ) : null}

        <div className={cn(showSectionChrome ? "p-4" : "space-y-3")}>
          <div className="space-y-3">
            {section.fields.map((field, fieldIndex) => (
              <FieldCard
                key={field.clientId}
                field={field}
                sectionId={section.clientId}
                sectionColumns={section.columns}
                index={fieldIndex}
                total={section.fields.length}
                disabled={disabled}
                compact
              />
            ))}
          </div>

          {!disabled ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-4 w-full sm:w-auto"
              onClick={() => addField(section.clientId)}
            >
              <Plus className="mr-2 size-4" />
              Add field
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
