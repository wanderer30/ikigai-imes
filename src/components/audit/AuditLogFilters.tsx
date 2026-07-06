"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";
import {
  AUDIT_ACTION_CATEGORIES,
  AUDIT_ACTION_LABELS,
} from "@/lib/constants/audit-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type UserOption = { id: string; fullName: string };

type AuditLogFiltersProps = {
  users: UserOption[];
  search: string;
  category?: string;
  action?: string;
  actorId?: string;
  dateFrom?: string;
  dateTo?: string;
};

export function AuditLogFilters({
  users,
  search,
  category,
  action,
  actorId,
  dateFrom,
  dateTo,
}: AuditLogFiltersProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [searchInput, setSearchInput] = useState(search);

  function updateParams(updates: Record<string, string | undefined>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(updates)) {
      if (value === undefined || value === "" || value === "all") {
        params.delete(key);
      } else {
        params.set(key, value);
      }
    }
    router.push(`/audit-log?${params.toString()}`);
  }

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    updateParams({ search: searchInput || undefined, page: "1" });
  }

  const categoryActions = category
    ? AUDIT_ACTION_CATEGORIES[category as keyof typeof AUDIT_ACTION_CATEGORIES]
    : undefined;

  const hasActiveFilters = Boolean(
    search || category || action || actorId || dateFrom || dateTo,
  );

  return (
    <div className="sticky top-0 z-10 -mx-1 mb-4 rounded-lg border border-slate-200 bg-white/95 p-3 backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95">
      <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
        <form onSubmit={handleSearch} className="relative min-w-0 flex-1 lg:min-w-[220px]">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <Input
            placeholder="Search by user or record name..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="h-9 pl-9"
          />
        </form>

        <Select
          items={{ all: "All categories", ...Object.fromEntries(
            Object.keys(AUDIT_ACTION_CATEGORIES).map((cat) => [cat, cat]),
          ) }}
          value={category ?? "all"}
          onValueChange={(val) =>
            updateParams({
              category: !val || val === "all" ? undefined : val,
              action: undefined,
              page: "1",
            })
          }
        >
          <SelectTrigger className="h-9 w-full lg:w-44">
            <SelectValue placeholder="Category" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {Object.keys(AUDIT_ACTION_CATEGORIES).map((cat) => (
              <SelectItem key={cat} value={cat}>
                {cat}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          items={{
            all: "All actions",
            ...Object.fromEntries(
              (categoryActions ? categoryActions : Object.keys(AUDIT_ACTION_LABELS)).map(
                (act) => [act, AUDIT_ACTION_LABELS[act]],
              ),
            ),
          }}
          value={action ?? "all"}
          onValueChange={(val) =>
            updateParams({ action: !val || val === "all" ? undefined : val, page: "1" })
          }
        >
          <SelectTrigger className="h-9 w-full lg:w-44">
            <SelectValue placeholder="Action" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All actions</SelectItem>
            {(categoryActions
              ? categoryActions
              : Object.keys(AUDIT_ACTION_LABELS)
            ).map((act) => (
              <SelectItem key={act} value={act}>
                {AUDIT_ACTION_LABELS[act]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          items={{
            all: "All users",
            ...Object.fromEntries(users.map((user) => [user.id, user.fullName])),
          }}
          value={actorId ?? "all"}
          onValueChange={(val) =>
            updateParams({ actorId: !val || val === "all" ? undefined : val, page: "1" })
          }
        >
          <SelectTrigger className="h-9 w-full lg:w-44">
            <SelectValue placeholder="User" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All users</SelectItem>
            {users.map((user) => (
              <SelectItem key={user.id} value={user.id}>
                {user.fullName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Input
          type="date"
          value={dateFrom ?? ""}
          onChange={(e) =>
            updateParams({ dateFrom: e.target.value || undefined, page: "1" })
          }
          className="h-9 w-full lg:w-36"
          aria-label="Date from"
        />
        <Input
          type="date"
          value={dateTo ?? ""}
          onChange={(e) =>
            updateParams({ dateTo: e.target.value || undefined, page: "1" })
          }
          className="h-9 w-full lg:w-36"
          aria-label="Date to"
        />

        {hasActiveFilters ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => router.push("/audit-log")}
            className="h-9 shrink-0"
          >
            <X className="mr-1.5 size-3.5" />
            Clear
          </Button>
        ) : null}
      </div>
    </div>
  );
}
