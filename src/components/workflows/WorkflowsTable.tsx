"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { MoreHorizontal, Pencil, Archive, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  archiveWorkflowAction,
  deleteWorkflowAction,
} from "@/lib/actions/workflow.actions";
import { formatSubmissionDate } from "@/lib/utils/dates";
import { DataPanel, NestedTable } from "@/components/layout/app-header";
import { ButtonLink } from "@/components/ui/button-link";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

type WorkflowRow = {
  id: string;
  name: string;
  status: string;
  processCount: number;
  creatorName: string;
  createdAt: Date;
};

export function WorkflowsTable({ workflows }: { workflows: WorkflowRow[] }) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);

  async function handleArchive(id: string) {
    setPending(id);
    const result = await archiveWorkflowAction(id);
    setPending(null);
    if (!result.success) {
      toast.error(result.error ?? "Failed to archive");
      return;
    }
    toast.success("Workflow archived");
    router.refresh();
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this workflow? This cannot be undone.")) return;
    setPending(id);
    const result = await deleteWorkflowAction(id);
    setPending(null);
    if (!result.success) {
      toast.error(result.error ?? "Failed to delete");
      return;
    }
    toast.success("Workflow deleted");
    router.refresh();
  }

  if (workflows.length === 0) {
    return (
      <DataPanel>
        <div className="py-12 text-center text-sm text-muted-foreground">
          No workflows yet. Create one to link forms together in a sequence.
        </div>
      </DataPanel>
    );
  }

  return (
    <DataPanel>
      <NestedTable>
        <Table>
          <TableHeader>
            <TableRow className="border-b border-slate-200 bg-white hover:bg-white dark:border-slate-700 dark:bg-slate-900">
              <TableHead className="h-9 px-3 text-xs font-normal text-slate-500">
                Name
              </TableHead>
              <TableHead className="h-9 px-3 text-xs font-normal text-slate-500">
                Status
              </TableHead>
              <TableHead className="h-9 px-3 text-xs font-normal text-slate-500">
                Processes
              </TableHead>
              <TableHead className="h-9 px-3 text-xs font-normal text-slate-500">
                Created By
              </TableHead>
              <TableHead className="h-9 px-3 text-xs font-normal text-slate-500">
                Created
              </TableHead>
              <TableHead className="h-9 w-12 px-3" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {workflows.map((wf) => (
              <TableRow
                key={wf.id}
                className="border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
              >
                <TableCell className="px-3 py-2.5">
                  <ButtonLink
                    href={`/workflows/${wf.id}`}
                    variant="link"
                    className="h-auto p-0 font-medium"
                  >
                    {wf.name}
                  </ButtonLink>
                </TableCell>
                <TableCell className="px-3 py-2.5">
                  <span
                    className={cn(
                      "rounded-md px-2 py-0.5 text-xs font-medium",
                      wf.status === "ACTIVE"
                        ? "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-400"
                        : "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400",
                    )}
                  >
                    {wf.status}
                  </span>
                </TableCell>
                <TableCell className="px-3 py-2.5 text-slate-600 dark:text-slate-400">
                  {wf.processCount}
                </TableCell>
                <TableCell className="px-3 py-2.5 text-slate-600 dark:text-slate-400">
                  {wf.creatorName}
                </TableCell>
                <TableCell className="px-3 py-2.5 text-slate-600 dark:text-slate-400">
                  {formatSubmissionDate(wf.createdAt)}
                </TableCell>
                <TableCell className="px-3 py-2.5 text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0"
                          disabled={pending === wf.id}
                        />
                      }
                    >
                      <MoreHorizontal className="size-4" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onClick={() => router.push(`/workflows/${wf.id}`)}
                      >
                        <Pencil className="mr-2 size-4" />
                        Edit flow
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => router.push(`/workflows/${wf.id}/settings`)}
                      >
                        Settings
                      </DropdownMenuItem>
                      {wf.status === "ACTIVE" ? (
                        <DropdownMenuItem onClick={() => handleArchive(wf.id)}>
                          <Archive className="mr-2 size-4" />
                          Archive
                        </DropdownMenuItem>
                      ) : null}
                      <DropdownMenuItem onClick={() => handleDelete(wf.id)}>
                        <Trash2 className="mr-2 size-4" />
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </NestedTable>
    </DataPanel>
  );
}
