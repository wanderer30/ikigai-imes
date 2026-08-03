"use client";

import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

type WorkerNameMultiSelectProps = {
  value: string;
  onChange: (value: string) => void;
  options: string[];
  placeholder?: string;
  className?: string;
};

function parseSelected(value: string): string[] {
  if (!value.trim()) return [];
  return value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

function formatSelected(names: string[]): string {
  return names.join(", ");
}

export function WorkerNameMultiSelect({
  value,
  onChange,
  options,
  placeholder = "Select workers…",
  className,
}: WorkerNameMultiSelectProps) {
  const [open, setOpen] = useState(false);
  const selected = useMemo(() => parseSelected(value), [value]);

  function toggleName(name: string) {
    const next = selected.includes(name)
      ? selected.filter((item) => item !== name)
      : [...selected, name];
    onChange(formatSelected(next));
  }

  return (
    <div className={cn("relative", className)}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "flex w-full items-center justify-between gap-2 text-left text-sm",
          "bg-transparent outline-none",
        )}
      >
        <span className={cn("truncate", !value && "text-gray-400 dark:text-gray-500")}>
          {value || placeholder}
        </span>
        <ChevronDown
          className={cn("size-3.5 shrink-0 text-gray-400 transition-transform", open && "rotate-180")}
        />
      </button>

      {open ? (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 cursor-default"
            aria-label="Close worker list"
            onClick={() => setOpen(false)}
          />
          <div className="absolute left-0 z-50 mt-1 max-h-48 w-full min-w-[220px] overflow-y-auto rounded-md border border-gray-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-900">
            {options.length === 0 ? (
              <p className="px-3 py-2 text-xs text-gray-500 dark:text-gray-400">
                No workers available. Add users in Manage Users.
              </p>
            ) : (
              options.map((name) => (
                <label
                  key={name}
                  className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm hover:bg-gray-50 dark:hover:bg-gray-800"
                >
                  <input
                    type="checkbox"
                    checked={selected.includes(name)}
                    onChange={() => toggleName(name)}
                    className="size-3.5 rounded border-gray-300"
                  />
                  <span>{name}</span>
                </label>
              ))
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
