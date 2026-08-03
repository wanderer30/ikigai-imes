"use client";

import { useEffect, useState } from "react";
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

type FilterDraft = {
  search: string;
  category: string;
  action: string;
  actorId: string;
  dateFrom: string;
  dateTo: string;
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

  const [draft, setDraft] = useState<FilterDraft>(() => ({
    search,
    category: category ?? "all",
    action: action ?? "all",
    actorId: actorId ?? "all",
    dateFrom: dateFrom ?? "",
    dateTo: dateTo ?? "",
  }));

  useEffect(() => {
    setDraft({
      search,
      category: category ?? "all",
      action: action ?? "all",
      actorId: actorId ?? "all",
      dateFrom: dateFrom ?? "",
      dateTo: dateTo ?? "",
    });
  }, [search, category, action, actorId, dateFrom, dateTo]);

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

  function applyFilters(e?: React.FormEvent) {
    e?.preventDefault();
    updateParams({
      search: draft.search || undefined,
      category: draft.category !== "all" ? draft.category : undefined,
      action: draft.action !== "all" ? draft.action : undefined,
      actorId: draft.actorId !== "all" ? draft.actorId : undefined,
      dateFrom: draft.dateFrom || undefined,
      dateTo: draft.dateTo || undefined,
      page: "1",
    });
  }

  const categoryActions = draft.category !== "all"
    ? AUDIT_ACTION_CATEGORIES[draft.category as keyof typeof AUDIT_ACTION_CATEGORIES]
    : undefined;

  const hasActiveFilters = Boolean(
    search || category || action || actorId || dateFrom || dateTo,
  );

  return (
    <div className="sticky top-0 z-10 -mx-1 mb-4 rounded-lg border border-slate-200 bg-white/95 p-3 backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95">
      <form onSubmit={applyFilters}>
        <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
          <div className="relative min-w-0 flex-1 lg:min-w-[220px]">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              placeholder="Search by user or record name..."
              value={draft.search}
              onChange={(e) => setDraft((prev) => ({ ...prev, search: e.target.value }))}
              className="h-9 pl-9"
            />
          </div>

          <Select
            items={{
              all: "All categories",
              ...Object.fromEntries(
                Object.keys(AUDIT_ACTION_CATEGORIES).map((cat) => [cat, cat]),
              ),
            }}
            value={draft.category}
            onValueChange={(val) =>
              setDraft((prev) => ({
                ...prev,
                category: val ?? "all",
                action: "all",
              }))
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
            value={draft.action}
            onValueChange={(val) =>
              setDraft((prev) => ({ ...prev, action: val ?? "all" }))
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
            value={draft.actorId}
            onValueChange={(val) =>
              setDraft((prev) => ({ ...prev, actorId: val ?? "all" }))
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
            value={draft.dateFrom}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, dateFrom: e.target.value }))
            }
            className="h-9 w-full lg:w-36"
            aria-label="Date from"
          />
          <Input
            type="date"
            value={draft.dateTo}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, dateTo: e.target.value }))
            }
            className="h-9 w-full lg:w-36"
            aria-label="Date to"
          />

          <Button type="submit" size="sm" className="h-9 shrink-0">
            Apply
          </Button>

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
      </form>
    </div>
  );
}
