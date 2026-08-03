"use client";

import { cn } from "@/lib/utils";

type NameSelectProps = {
  value: string;
  onChange: (value: string) => void;
  options: string[];
  placeholder?: string;
  className?: string;
};

export function NameSelect({
  value,
  onChange,
  options,
  placeholder = "Select…",
  className,
}: NameSelectProps) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn(
        "w-full border-none bg-transparent p-0 text-sm outline-none focus:ring-0 dark:bg-transparent dark:text-gray-100",
        !value && "text-gray-400 dark:text-gray-500",
        className,
      )}
    >
      <option value="">{placeholder}</option>
      {options.map((name) => (
        <option key={name} value={name}>
          {name}
        </option>
      ))}
    </select>
  );
}
