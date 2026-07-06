"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  MiniMap,
  Panel,
  addEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { toast } from "sonner";
import {
  addEdgeAction,
  addProcessAction,
  removeEdgeAction,
  removeProcessAction,
  saveFlowLayoutAction,
  saveNodePositionsAction,
  setInitialProcessAction,
} from "@/lib/actions/workflow.actions";
import { BackLink } from "@/components/layout/app-header";
import { FormPalette, type PaletteForm } from "@/components/workflows/FormPalette";
import { ProcessNode, type ProcessNodeData } from "@/components/workflows/ProcessNode";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const nodeTypes = { process: ProcessNode };

type ProcessData = {
  id: string;
  name: string;
  formId: string;
  order: number;
  isInitial: boolean;
  positionX: number;
  positionY: number;
  fieldCount: number;
};

type EdgeData = {
  id: string;
  sourceId: string;
  targetId: string;
};

type FlowEditorProps = {
  workflowId: string;
  workflowName: string;
  processes: ProcessData[];
  edges: EdgeData[];
  publishedForms: PaletteForm[];
};

function toFlowNodes(processes: ProcessData[]): Node[] {
  return processes.map((p) => ({
    id: p.id,
    type: "process",
    position: { x: p.positionX, y: p.positionY },
    data: {
      label: p.name,
      stepNumber: p.order,
      fieldCount: p.fieldCount,
      isInitial: p.isInitial,
      formId: p.formId,
    } satisfies ProcessNodeData,
  }));
}

function toFlowEdges(edges: EdgeData[]): Edge[] {
  return edges.map((e) => ({
    id: e.id,
    source: e.sourceId,
    target: e.targetId,
    animated: true,
  }));
}

function FlowCanvas({
  workflowId,
  processes,
  edges: initialEdges,
  publishedForms,
}: Omit<FlowEditorProps, "workflowName">) {
  const router = useRouter();
  const { screenToFlowPosition } = useReactFlow();
  const [nodes, setNodes, onNodesChange] = useNodesState(toFlowNodes(processes));
  const [edges, setEdges, onEdgesChange] = useEdgesState(toFlowEdges(initialEdges));

  useEffect(() => {
    setNodes(toFlowNodes(processes));
    setEdges(toFlowEdges(initialEdges));
  }, [processes, initialEdges, setNodes, setEdges]);

  const [saving, setSaving] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const debouncedSavePositions = useCallback(
    (nextNodes: Node[]) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(async () => {
        await saveNodePositionsAction(
          workflowId,
          nextNodes.map((n) => ({
            id: n.id,
            positionX: n.position.x,
            positionY: n.position.y,
          })),
        );
      }, 1000);
    },
    [workflowId],
  );

  const onNodeDragStop = useCallback(
    (_event: unknown, node: Node) => {
      setNodes((nds) => {
        const updated = nds.map((n) => (n.id === node.id ? node : n));
        debouncedSavePositions(updated);
        return updated;
      });
    },
    [debouncedSavePositions, setNodes],
  );

  const onConnect = useCallback(
    async (connection: Connection) => {
      if (!connection.source || !connection.target) return;
      const result = await addEdgeAction(
        workflowId,
        connection.source,
        connection.target,
      );
      if (!result.success) {
        toast.error(result.error ?? "Cannot create a loop in the process flow");
        return;
      }
      setEdges((eds) =>
        addEdge(
          {
            ...connection,
            id: result.data?.id ?? `${connection.source}-${connection.target}`,
            animated: true,
          },
          eds,
        ),
      );
      router.refresh();
    },
    [workflowId, setEdges, router],
  );

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }, []);

  const onDrop = useCallback(
    async (event: React.DragEvent) => {
      event.preventDefault();
      const raw = event.dataTransfer.getData("application/workflow-form");
      if (!raw) return;

      const form = JSON.parse(raw) as PaletteForm;
      const position = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });

      const result = await addProcessAction(
        workflowId,
        form.id,
        position.x,
        position.y,
      );

      if (!result.success) {
        toast.error(result.error ?? "Failed to add process");
        return;
      }

      router.refresh();
    },
    [workflowId, screenToFlowPosition, router],
  );

  async function handleSave() {
    setSaving(true);
    const result = await saveFlowLayoutAction(
      workflowId,
      nodes.map((n) => ({
        id: n.id,
        positionX: n.position.x,
        positionY: n.position.y,
        isInitial: (n.data as ProcessNodeData).isInitial,
      })),
      edges.map((e) => ({ sourceId: e.source, targetId: e.target })),
    );
    setSaving(false);
    if (!result.success) {
      toast.error(result.error ?? "Failed to save");
      return;
    }
    toast.success("Flow saved");
    router.refresh();
  }

  function autoLayout() {
    const gapX = 280;
    const gapY = 160;
    const cols = Math.max(1, Math.ceil(Math.sqrt(nodes.length)));
    const laid = nodes.map((node, i) => ({
      ...node,
      position: {
        x: (i % cols) * gapX + 40,
        y: Math.floor(i / cols) * gapY + 40,
      },
    }));
    setNodes(laid);
    debouncedSavePositions(laid);
  }

  async function handleSetInitial(nodeId: string) {
    const result = await setInitialProcessAction(workflowId, nodeId);
    if (!result.success) {
      toast.error(result.error ?? "Failed");
      return;
    }
    setNodes((nds) =>
      nds.map((n) => ({
        ...n,
        data: {
          ...(n.data as ProcessNodeData),
          isInitial: n.id === nodeId,
        },
      })),
    );
    toast.success("Initial step updated");
  }

  async function handleRemoveNode(nodeId: string) {
    const result = await removeProcessAction(workflowId, nodeId);
    if (!result.success) {
      toast.error(result.error ?? "Failed to remove");
      return;
    }
    router.refresh();
  }

  async function handleEdgesDelete(deleted: Edge[]) {
    for (const edge of deleted) {
      await removeEdgeAction(workflowId, edge.id);
    }
    router.refresh();
  }

  const selectedNode = nodes.find((n) => n.selected);

  return (
    <div className="flex h-[calc(100vh-8rem)] min-h-[500px] overflow-hidden rounded-lg border border-gray-200 dark:border-gray-800">
      <div className="w-56 shrink-0">
        <FormPalette forms={publishedForms} />
      </div>
      <div className="relative flex-1">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onNodeDragStop={onNodeDragStop}
          onDragOver={onDragOver}
          onDrop={onDrop}
          onEdgesDelete={handleEdgesDelete}
          nodeTypes={nodeTypes}
          fitView
          className="bg-gray-50 dark:bg-gray-950"
          deleteKeyCode={["Backspace", "Delete"]}
        >
          <Background gap={16} className="dark:opacity-30" />
          <Controls className="!bg-white dark:!bg-gray-900" />
          <MiniMap
            className="!bg-white dark:!bg-gray-900"
            nodeColor={() => "#3b82f6"}
          />
          <Panel position="top-left" className="m-2 flex flex-wrap gap-2">
            <Button size="sm" onClick={handleSave} disabled={saving}>
              {saving ? "Saving..." : "Save"}
            </Button>
            <Button size="sm" variant="outline" onClick={autoLayout}>
              Auto-layout
            </Button>
            {selectedNode ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={<Button size="sm" variant="outline" />}
                >
                  Step actions
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuItem
                    onClick={() => handleSetInitial(selectedNode.id)}
                  >
                    Set as Initial Step
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => handleRemoveNode(selectedNode.id)}
                  >
                    Remove
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </Panel>
        </ReactFlow>
      </div>
    </div>
  );
}

export function FlowEditor(props: FlowEditorProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <BackLink href="/workflows">Workflows</BackLink>
          <h2 className="font-heading text-lg font-semibold">{props.workflowName}</h2>
        </div>
        <ButtonLink
          href={`/workflows/${props.workflowId}/settings`}
          variant="outline"
          size="sm"
        >
          Settings
        </ButtonLink>
      </div>
      <ReactFlowProvider>
        <FlowCanvas {...props} />
      </ReactFlowProvider>
    </div>
  );
}
