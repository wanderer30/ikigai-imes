"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { ClipboardList } from "lucide-react";
import { cn } from "@/lib/utils";

export type ProcessNodeData = {
  label: string;
  stepNumber: number;
  fieldCount: number;
  isInitial: boolean;
  formId: string;
};

function ProcessNodeComponent({ data, selected }: NodeProps) {
  const nodeData = data as ProcessNodeData;

  return (
    <div
      className={cn(
        "min-w-[200px] rounded-lg border-2 bg-white px-3 py-2.5 shadow-sm dark:bg-gray-900",
        nodeData.isInitial
          ? "border-primary"
          : "border-gray-300 dark:border-gray-600",
        selected && "ring-2 ring-primary/40",
      )}
    >
      <Handle type="target" position={Position.Top} className="!bg-primary" />
      {nodeData.isInitial ? (
        <span className="mb-1 inline-block rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
          Initial
        </span>
      ) : null}
      <div className="flex items-start gap-2">
        <ClipboardList className="mt-0.5 size-4 shrink-0 text-primary" />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-foreground">
            {nodeData.label}
          </p>
          <p className="text-xs text-muted-foreground">
            Step {nodeData.stepNumber} · {nodeData.fieldCount} fields
          </p>
        </div>
      </div>
      <Handle type="source" position={Position.Bottom} className="!bg-primary" />
    </div>
  );
}

export const ProcessNode = memo(ProcessNodeComponent);
